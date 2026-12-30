import {relaxDual} from './dualRelax';
import type {DualCell} from './dualGrid';
import {pairTriangles} from './quadPairing';
import {pointInPolygon,polygonArea} from './geometry';
import {key,same,variation,type BankEdge,type BankLoop,type Footprint,type ShapeError} from './tilemap';
import {err,ok,type Tile,type Vec2} from './types';
import type {Result} from '../ports/types';

export type QuadRules=Readonly<{radius:number;pitch:number;iterations:number;surveySize:number;quality?:'pole-aware-v1'}>;
type Face=number[];
export interface GridCell {
  readonly id:Tile;             // stable identity, never a Cartesian position
  readonly indices:readonly number[];
  readonly points:readonly Vec2[];
  readonly center:Vec2;
  readonly area:number;
  readonly sides:readonly (Tile|undefined)[]; // side n is vertices n -> n+1
  /** Only dual parcels have a fan. Its centre is a primal vertex. */
  readonly fan?:DualCell;
}
export type Quad=GridCell;
const plus=(a:Vec2,b:Vec2)=>({x:a.x+b.x,z:a.z+b.z});
export const sub=(a:Vec2,b:Vec2)=>({x:a.x-b.x,z:a.z-b.z});
export const times=(a:Vec2,n:number)=>({x:a.x*n,z:a.z*n});
export const length=(p:Vec2)=>Math.hypot(p.x,p.z);
export const gap=(a:Vec2,b:Vec2)=>length(sub(a,b));
export const mid=(a:Vec2,b:Vec2)=>times(plus(a,b),.5);
export const dot=(a:Vec2,b:Vec2)=>a.x*b.x+a.z*b.z;
export const cross=(a:Vec2,b:Vec2)=>a.x*b.z-a.z*b.x;
export const normal=(a:Vec2)=>({x:-a.z,z:a.x});
export const offset=(o:Vec2,a:Vec2,k:number)=>plus(o,times(a,k));
export const unit=(a:Vec2)=>times(a,1/length(a));
/** Both halves of a shared dual side lead to the same crossing. */
export function crossing(q:GridCell,i:number){
  const n=q.points.length,j=(i+1)%n,other=q.sides[i];
  if(other&&q.sides[j]===other)return q.points[j];
  if(other&&q.sides[(i+n-1)%n]===other)return q.points[i];
  return mid(q.points[i],q.points[j]);
}
/** Two consecutive segments along C–M–C make one road connection. */
export function sideStarts(q:GridCell) {
  return q.sides.flatMap((p,i,list)=>p&&p===list[(i+list.length-1)%list.length]?[]:[i]);
}
/** A clipped shore parcel keeps its anchor at P. Move actors and the road
 * hub a little inland so their centre is never balanced on the waterline. */
export function standingPoint(q:GridCell) {
  return q.fan?.boundary?average([...q.points]):q.center;
}
const average=(p:Vec2[])=>times(p.reduce(plus),1/p.length);
const pair=(a:number,b:number)=>Math.min(a,b)+'/'+Math.max(a,b);
const border={i:-1,j:-1};

function directed(face:Face) {
  return face.map((a,i)=>({a,b:face[(i+1)%face.length]}));
}

// Sample an asymmetric island in horizontal strips of a triangular lattice.
// Each strip spans the central spine. Clip isolated tips so every horizontal
// edge belongs to at least one face (including the first and last rows).
function lattice(radius:number,pitch:number,seed:number) {
  const rows=2*radius;
  const profile=[[2.8,5.3],[1.4,6.7],[1,9.3],[1.6,10.4],[1.2,10.1],
    [-.3,8.7],[-.7,8.4],[.1,9.6],[1.3,9.4],[3.9,8.5],[5.2,7.1]];
  const side=(row:number,end:number)=>{
    const t=row/rows*(profile.length-1),a=Math.floor(t),b=Math.ceil(t);
    const drift=variation(seed,'outline/'+row+'/'+end)/0x100000000-.5;
    const x=(profile[a][end]*(1-(t-a))+profile[b][end]*(t-a))*radius/5;
    return Math.round(x+drift-row*.5)+row*.5;
  };
  const ranges=Array.from({length:rows+1},(_,r)=>{
    const lo=side(r,0);
    return {lo,hi:Math.max(lo+1,side(r,1))};
  });
  const vertices:Vec2[]=[],triangles:Face[]=[],map=new Map<string,number>();
  for(let r=0;r<=rows;r++){
    const first=ranges[r-1]??ranges[r+1],last=ranges[r+1]??first;
    const lo=Math.max(ranges[r].lo,Math.min(first.lo,last.lo)-.5);
    const hi=Math.min(ranges[r].hi,Math.max(first.hi,last.hi)+.5);
    for(let x=lo;x<=hi;x++){
      map.set(x+','+r,vertices.length);
      vertices.push({x:x*pitch,z:r*pitch*Math.sqrt(3)/2});
    }
    if(!r)continue;
    const add=(...ids:(number|undefined)[])=>{
      if(ids.every(n=>n!==undefined))triangles.push(ids as number[]);
    };
    for(let x=lo;x<=hi;x++){
      const lower=map.get(x+','+r);
      const left=map.get((x-.5)+','+(r-1)),right=map.get((x+.5)+','+(r-1));
      add(left,right,lower);
      add(right,map.get((x+1)+','+r),lower);
    }
  }
  const origin=Math.min(...vertices.map(p=>p.x));
  return {vertices:vertices.map(p=>({x:p.x-origin,z:p.z})),triangles};
}

// Shared edge midpoints guarantee conformity at a triangle/quad transition. No T-junctions.
function subdivide(parents:Face[],vertices:Vec2[]) {
  const splits=new Map<string,number>();
  function midpoint(a:number,b:number){
    const k=pair(a,b);
    if(!splits.has(k))splits.set(k,vertices.push(mid(vertices[a],vertices[b]))-1);
    return splits.get(k)!;
  }
  const faces:{id:Tile;indices:Face}[]=[];
  parents.forEach((face,i)=>{
    const center=vertices.push(average(face.map(n=>vertices[n])))-1;
    face.forEach((v,j)=>{
      faces.push({id:{i,j},indices:[v,midpoint(v,face[(j+1)%face.length]),center,
        midpoint(v,face[(j+face.length-1)%face.length])]});
    });
  });
  return faces;
}

// A k-way junction has 2π/k radians to spend on each face. Let ordinary
// corners share the residual instead of shearing the opposite corner.
function cornerTargets(faces:Face[],count:number,shore:ReadonlyMap<number,number>) {
  const valence=new Uint8Array(count);
  for(const f of faces)for(const id of f)valence[id]++;
  return faces.map(f=>{
    const angles=f.map(id=>shore.has(id)?Math.PI/2:2*Math.PI/valence[id]);
    const flexible=f.map((id,i)=>shore.has(id)||valence[id]===4?i:-1).filter(i=>i>=0);
    const free=flexible.length?flexible:[0,1,2,3];
    const error=2*Math.PI-angles.reduce((a,b)=>a+b,0);
    for(const i of free)angles[i]+=error/free.length;
    return angles.map(Math.cos);
  });
}

// Jacobi steps fit oriented squares and average requests at shared vertices.
// The shore follows a soft, smoothed guide. Only the pier needs a level sill.
function relax(vertices:Vec2[],faces:Face[],shore:readonly {a:number;b:number}[],pitch:number,iterations:number,poleAware=false) {
  const prev=new Map(shore.map(e=>[e.b,e.a])),next=new Map(shore.map(e=>[e.a,e.b]));
  const width=Math.max(...vertices.map(p=>p.x));
  const pier=shore.filter(e=>vertices[e.a].z===0&&vertices[e.b].z===0)
    .sort((e,f)=>Math.abs(vertices[e.a].x-width*.39)-Math.abs(vertices[f.a].x-width*.39))[0];
  const fixed=new Set([pier.a,pier.b]);
  let guide=vertices.slice();
  for(let k=0;k<6;k++){
    const copy=guide.slice();
    for(const {a,b} of shore)copy[a]=mid(guide[a],mid(guide[prev.get(a)!],guide[b]));
    guide=copy;
  }
  const targets=poleAware?cornerTargets(faces,vertices.length,next):undefined;
  const cornerRadius=pitch*.45/Math.SQRT2;
  for(let pass=0;pass<iterations;pass++){
    const delta=vertices.map(()=>({x:0,z:0})),counts=vertices.map(()=>0);
    for(const [faceIndex,f] of faces.entries()) {
      const points=f.map(n=>vertices[n]),c=average(points);
      let direction=times(unit(sub(sub(points[0],points[2]),normal(sub(points[1],points[3])))),cornerRadius);
      // Penalize shear independently of edge length. Equal and opposite
      // corrections keep the centre of the face fixed.
      for(let i=0;i<4;i++){
        const a=f[i],b=f[(i+1)%4],d=f[(i+3)%4];
        const edge=sub(vertices[b],vertices[a]),u=unit(edge),v=unit(sub(vertices[d],vertices[a]));
        const skew=dot(u,v),gain=targets?-.20*pitch*(skew-targets[faceIndex][i]):-.052*pitch*skew;
        const du=times(offset(v,u,-skew),gain),dv=times(offset(u,v,-skew),gain);
        delta[b]=plus(delta[b],du);delta[d]=plus(delta[d],dv);
        delta[a]=sub(delta[a],plus(du,dv));
        if(targets){
          // Let ordinary edges vary. Only resist short pinches and long stretches.
          const len=length(edge);
          const pull=.8*(len-Math.max(.36*pitch,Math.min(.60*pitch,len)));
          delta[a]=offset(delta[a],u,pull);delta[b]=offset(delta[b],u,-pull);
        }
      }
      for(const id of f) {
        delta[id]=plus(delta[id],sub(plus(c,direction),vertices[id]));counts[id]++;
        direction=normal(direction);
      }
    }
    // The stronger angle and length corrections need shorter, damped steps.
    let amount=poleAware ? .30 : .62;
    while(amount>.001) {
      const candidate=vertices.map((v,n)=>{
        if(fixed.has(n))return v;
        const p=offset(v,delta[n],amount/counts[n]);
        if(!next.has(n))return p;
        const arc=mid(vertices[prev.get(n)!],vertices[next.get(n)!]);
        const target=offset(offset(p,sub(guide[n],p),amount*.11),sub(arc,v),amount*.38);
        return {x:target.x,z:Math.max(.015*pitch,target.z)};
      });
      // Reject a fold as a whole, never relax two sides of a seam separately.
      if(faces.every(f=>f.every((id,n)=>{
        const u=candidate[id],v=candidate[f[(n+1)%4]],w=candidate[f[(n+2)%4]];
        return cross(sub(v,u),sub(w,v))>pitch*pitch*.012;
      }))){
        candidate.forEach((p,i)=>vertices[i]=p);break;
      }
      amount/=2;
    }
  }
}
export type GridStage = {kind:'triangles'|'paired'|'subdivided'|'relaxed';vertices:readonly Vec2[];faces:readonly number[][]};

/** Shared topology operations. Indices and sides always describe the full
 * perimeter, including the welded midpoint of a bent dual edge. */
export abstract class IslandGrid {
  abstract readonly vertices:readonly Vec2[];
  abstract readonly cells:readonly Quad[];
  abstract readonly width:number;
  abstract readonly depth:number;
  abstract readonly station:Tile;
  abstract readonly survey:readonly Tile[];
  abstract readonly stats:{triangles:number;pairs:number;unpaired:number;parents:number;quads:number;iterations:number;dualIterations:number};
  readonly primal?:QuadGrid;
  protected readonly byId=new Map<string,GridCell>();
  constructor(readonly seed:number){}
  protected landmarks(surveySize:number){
    const nearest=(p:Vec2)=>(a:Quad,b:Quad)=>gap(a.center,p)-gap(b.center,p);
    const station=this.cells.filter(q=>q.points.some((p,i)=>!q.sides[i]&&p.z===0&&q.points[(i+1)%q.points.length].z===0))
      .sort(nearest({x:this.width*.39,z:0}))[0].id;
    const near=nearest({x:this.width*.57,z:this.depth*.46});
    const explore=[...this.cells].sort(near);
    const zone:Tile[]=[];
    for(const q of explore) {
      if(same(q.id,station)||q.sides.includes(undefined))continue;
      if(!zone.length||this.adjacent(q.id).some(a=>zone.some(t=>same(a,t))))zone.push(q.id);
      if(zone.length>=surveySize)break;
    }
    if(zone.length!==surveySize)throw Error('探泉区过大');
    return {station,survey:zone};
  }
  contains(t:Tile){return Number.isSafeInteger(t.i)&&Number.isSafeInteger(t.j)&&this.byId.has(key(t));}
  cell(t:Tile){const q=this.byId.get(key(t));if(!q)throw Error('地格不存在');return q;}
  adjacent(t:Tile){return [...new Set(this.cell(t).sides.filter((p):p is Tile=>!!p))];}
  at(p:Vec2) {return this.cells.find(q=>pointInPolygon(p,q.points))?.id;}
  center(t:Tile){return this.cell(t).center;}
  sideAt(t:Tile,p:Vec2) {
    const points=this.cell(t).points;
    let best=Infinity,index=0;
    points.forEach((a,n)=>{
      const v=sub(points[(n+1)%points.length],a);
      const d=gap(p,offset(a,v,Math.min(1,Math.max(0,dot(sub(p,a),v)/dot(v,v)))));
      if(d<best){best=d;index=n;}
    });
    return index;
  }
  // Pick a connected stroke even when a pointer jumps across several faces in one frame.
  stroke(start:Tile,end:Tile,allowed:(p:Tile,from:Tile)=>boolean=()=>true) {
    if(!this.contains(start)||!this.contains(end))return [];
    const origin=this.center(start),line=sub(this.center(end),origin);
    const distance=(p:Tile)=>Math.abs(cross(line,sub(this.center(p),origin)));
    const queue=[start],back=new Map<string,Tile|null>([[key(start),null]]);
    for(const t of queue){
      if(same(t,end)) {
        const path:Tile[]=[];
        for(let p:Tile|null=t;p;p=back.get(key(p))!)path.push(p);
        return path.reverse();
      }
      for(const n of this.adjacent(t).sort((a,b)=>distance(a)-distance(b))) {
        if(!back.has(key(n))&&allowed(n,t)){queue.push(n);back.set(key(n),t);}
      }
    }
    return [];
  }
  trace(input:readonly Tile[]):Result<Footprint,ShapeError> {
    if(!input.length)return err('EMPTY');
    const cells=input.slice().sort((a,b)=>a.i-b.i||a.j-b.j),occupied=new Set(cells.map(key));
    if(cells.some(t=>!this.contains(t))||occupied.size!==cells.length)return err('INVALID_CELL');
    const queue=[cells[0]],checked=new Set([key(cells[0])]);
    for(const t of queue)for(const p of this.adjacent(t)){
      if(!occupied.has(key(p))||checked.has(key(p)))continue;
      checked.add(key(p));queue.push(p);
    }
    if(checked.size!==cells.length)return err('DISCONNECTED');
    const links=new Map<number,{next:number;edge:BankEdge}>();
    let perimeterM=0,areaM2=0;
    for(const water of cells) {
      const q=this.cell(water);areaM2+=q.area;
      for(let s=0;s<q.points.length;s++){
        const dry=q.sides[s]??border;
        if(occupied.has(key(dry)))continue;
        const a=q.indices[s],b=q.indices[(s+1)%q.indices.length],id=a+'>'+b;
        if(links.has(a))return err('PINCH');
        const start=this.vertices[a],end=this.vertices[b];
        links.set(a,{next:b,edge:{id,start,end,dry,water,corner:'straight',variant:variation(this.seed,id)}});
        perimeterM+=gap(start,end);
      }
    }
    const loops:BankLoop[]=[];
    while(links.size){
      const first=links.keys().next().value!;
      const ring:BankEdge[]=[];
      let here=first,twice=0;
      do{
        const link=links.get(here);
        if(!link)return err('PINCH');
        ring.push(link.edge);twice+=cross(link.edge.start,link.edge.end);
        links.delete(here);here=link.next;
      }while(here!==first);
      const edges=ring.map((e,i):BankEdge=>{
        const prev=ring[(i+ring.length-1)%ring.length];
        const turn=cross(sub(e.start,prev.start),sub(e.end,e.start));
        return {...e,corner:Math.abs(turn)<1e-9?'straight':turn>0?'concave':'convex'};
      });
      loops.push({edges,signedArea:twice/2,vertices:edges.map(e=>e.start)});
    }
    const outer=loops.find(l=>l.signedArea>0);
    if(!outer||loops.filter(l=>l.signedArea>0).length!==1)return err('DISCONNECTED');
    return ok({cells,areaM2,perimeterM,outer,islands:loops.filter(l=>l.signedArea<0)});
  }
}

export class QuadGrid extends IslandGrid {
  readonly vertices:readonly Vec2[];
  readonly cells:readonly Quad[];
  readonly width:number;
  readonly depth:number;
  readonly station:Tile;
  readonly survey:readonly Tile[];
  readonly stats:{triangles:number;pairs:number;unpaired:number;parents:number;quads:number;iterations:number;dualIterations:number};

  constructor(seed:number,rules:QuadRules,record?:(stage:GridStage)=>void,stopAfter?:'primal'){
    super(seed);
    const {radius,pitch,iterations,surveySize}=rules;
    const poleAware=rules.quality==='pole-aware-v1';
    if(rules.quality!==undefined&&rules.quality!=='pole-aware-v1')throw Error('网格算法版本无效');
    if(!Number.isInteger(radius)||radius<2||radius>24||!Number.isFinite(pitch)||pitch<1||pitch>5||
      !Number.isInteger(iterations)||iterations<0||iterations>100||!Number.isInteger(surveySize)||surveySize<1)
      throw Error('不规则四边格参数错误');
    const {vertices,triangles}=lattice(radius,pitch,seed);
    record?.({kind:'triangles',vertices:vertices.slice(),faces:triangles});
    const {parents,pairs}=pairTriangles(triangles,vertices.length,seed,poleAware);
    record?.({kind:'paired',vertices:vertices.slice(),faces:parents});
    const faces=subdivide(parents,vertices);
    const sides=faces.map((): (Tile|undefined)[]=>Array(4).fill(undefined));
    const unmatched=new Map<string,{index:number;side:number;a:number;b:number}>();
    faces.forEach((face,index)=>{
      directed(face.indices).forEach(({a,b},side)=>{
        const k=pair(a,b),other=unmatched.get(k);
        if(!other){unmatched.set(k,{index,side,a,b});return;}
        if(a!==other.b||b!==other.a)throw Error('共享边绕序错误');
        sides[other.index][other.side]=face.id;
        sides[index][side]=faces[other.index].id;
        unmatched.delete(k);
      });
    });
    record?.({kind:'subdivided',vertices:vertices.slice(),faces:faces.map(f=>f.indices)});
    const passes=poleAware?iterations*2:iterations;
    relax(vertices,faces.map(f=>f.indices),[...unmatched.values()],pitch,passes,poleAware);
    const dualIterations=poleAware&&iterations&&stopAfter!=='primal'?240:0;
    const centres=dualIterations?relaxDual(vertices,faces.map(f=>f.indices),pitch,dualIterations):undefined;
    const minX=Math.min(...vertices.map(p=>p.x));
    vertices.forEach((p,i)=>vertices[i]={x:p.x-minX,z:p.z});
    this.width=Math.max(...vertices.map(p=>p.x));
    this.depth=Math.max(...vertices.map(p=>p.z));
    record?.({kind:'relaxed',vertices:vertices.slice(),faces:faces.map(f=>f.indices)});
    this.vertices=vertices;
    this.cells=faces.map(({id,indices},n)=>{
      const points=indices.map(i=>vertices[i]);
      const cell={id,indices,points,center:centres?{x:centres[n].x-minX,z:centres[n].z}:average(points),area:polygonArea(points),sides:sides[n]};
      this.byId.set(key(id),cell);
      return cell;
    });
    this.stats={triangles:triangles.length,pairs,unpaired:triangles.length-2*pairs,parents:parents.length,quads:faces.length,iterations:passes,dualIterations:centres?dualIterations:0};
    const {station,survey}=this.landmarks(surveySize);
    this.station=station;this.survey=survey;
  }
}
