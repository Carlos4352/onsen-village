import {squareIsland,squareSide,squareColumns,squareRows} from './squareIsland';
import {key,same,variation,type BankEdge,type BankLoop,type Footprint,type PoolCut,type ShapeError} from './tilemap';
import {err,ok,type Tile,type Vec2} from './types';
import type {Result} from '../ports/types';

export type QuadRules=Readonly<{surveySize:number}>;
export interface Quad {
  readonly id:Tile;             // Column and row in the island grid
  readonly indices:readonly number[];
  readonly points:readonly Vec2[];
  readonly center:Vec2;
  readonly area:number;
  readonly sides:readonly (Tile|undefined)[]; // side n is vertices n -> n+1
}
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
const border={i:-1,j:-1};

/** Exactly two adjacent wet sides define the only legal retained corner. */
export function wetCorner(q:Quad,occupied:ReadonlySet<string>) {
  const wet=q.sides.map(n=>!!n&&occupied.has(key(n)));
  return wet.filter(Boolean).length===2?wet.findIndex((on,n)=>on&&wet[(n+3)%4]):-1;
}

/** Column/row grid, with shared corner indices for seams and dual tiles. */
export class QuadGrid {
  readonly square=true;
  readonly vertices:readonly Vec2[];
  readonly cells:readonly Quad[];
  readonly width:number;
  readonly depth:number;
  readonly station:Tile;
  readonly survey:readonly Tile[];
  private readonly byId=new Map<string,Quad>();

  constructor(readonly seed:number,{surveySize}:QuadRules){
    if(!Number.isSafeInteger(surveySize)||surveySize<1)throw Error('方格探泉区尺寸错误');
    const {vertices,cells,station,survey}=squareIsland(seed,surveySize);
    this.vertices=vertices;this.cells=cells;this.station=station;this.survey=survey;
    this.width=squareSide*squareColumns;this.depth=squareSide*squareRows;
    for(const q of cells)this.byId.set(key(q.id),q);
  }
  contains(t:Tile){return Number.isSafeInteger(t.i)&&Number.isSafeInteger(t.j)&&this.byId.has(key(t));}
  cell(t:Tile){const q=this.byId.get(key(t));if(!q)throw Error('地格不存在');return q;}
  adjacent(t:Tile){return this.cell(t).sides.filter((p):p is Tile=>!!p);}
  at(p:Vec2) {
    const i=Math.floor(p.x/squareSide),j=Math.floor(p.z/squareSide);
    return this.byId.get(key({i,j}))?.id;
  }
  center(t:Tile){return this.cell(t).center;}
  sideAt(t:Tile,p:Vec2) {
    const points=this.cell(t).points;
    let best=Infinity,index=0;
    points.forEach((a,n)=>{
      const v=sub(points[(n+1)%4],a);
      const d=gap(p,offset(a,v,Math.min(1,Math.max(0,dot(sub(p,a),v)/dot(v,v)))));
      if(d<best){best=d;index=n;}
    });
    return index;
  }
  // Pick a connected stroke even when a pointer jumps across several faces in one frame.
  stroke(start:Tile,end:Tile,allowed:(p:Tile)=>boolean=()=>true,
    crosses:(a:Tile,b:Tile)=>boolean=()=>true) {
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
        if(!back.has(key(n))&&allowed(n)&&crosses(t,n)){queue.push(n);back.set(key(n),t);}
      }
    }
    return [];
  }
  trace(input:readonly Tile[],cuts:readonly PoolCut[]=[]):Result<Footprint,ShapeError> {
    if(!input.length)return err('EMPTY');
    const cells=input.slice().sort((a,b)=>a.i-b.i||a.j-b.j),occupied=new Set(cells.map(key));
    if(cells.some(t=>!this.contains(t))||occupied.size!==cells.length)return err('INVALID_CELL');
    const trimmed=cuts.length?new Map<string,PoolCut>():undefined;
    if(trimmed)for(const {i,j,turn} of cuts){
      const id=key({i,j});
      if(!this.contains({i,j})||!occupied.has(id)||trimmed.has(id)||turn<0||
        turn!==wetCorner(this.cell({i,j}),occupied))
        return err('INVALID_CELL');
      trimmed.set(id,Object.freeze({i,j,turn}));
    }
    // The dry corner remains reserved. Guests use only full basins: do not
    // accept a diagonal that would leave the two arms joined by a tip.
    if(cells.length>1){
      const first=trimmed?cells.find(c=>!trimmed.has(key(c))):cells[0];
      if(!first)return err('DISCONNECTED');
      const queue=[first],checked=new Set([key(first)]);
      for(const t of queue)for(const p of this.adjacent(t)){
        const id=key(p);
        if(!occupied.has(id)||checked.has(id)||trimmed?.has(id))continue;
        checked.add(id);queue.push(p);
      }
      if(checked.size!==cells.length-cuts.length)return err('DISCONNECTED');
    }
    const links=new Map<number,{next:number;edge:BankEdge}>();
    let perimeterM=0,areaM2=0;
    for(const water of cells) {
      const q=this.cell(water),cut=trimmed?.get(key(water));
      areaM2+=cut?q.area/2:q.area;
      if(cut&&this.adjacent(water).some(n=>trimmed?.has(key(n))))return err('INVALID_CELL');
      for(let s=0;s<4;s++){
        // A clipped edge has no whole dry tile for a ladder or a road.
        if(cut&&s!==(cut.turn+1)%4)continue;
        const dry=cut?border:q.sides[s]??border;
        if(occupied.has(key(dry)))continue;
        const a=q.indices[s],b=q.indices[(s+(cut?2:1))%4],id=a+'>'+b;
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
    const islands=loops.filter(l=>l.signedArea<0);
    if(trimmed&&islands.some(loop=>loop.edges.some(e=>trimmed.has(key(e.water)))))return err('INVALID_CELL');
    const shape={cells,areaM2,perimeterM,outer,islands};
    return ok(trimmed?{...shape,cuts:Object.freeze([...trimmed.values()])}:shape);
  }
}
