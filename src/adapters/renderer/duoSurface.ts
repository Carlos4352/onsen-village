import * as T from 'three/webgpu';
import type {DualSector,DualTile} from '../../domain/dualGrid';
import {gap,sub,offset,unit,type GridCell,type IslandGrid} from '../../domain/quadGrid';
import {key,variation} from '../../domain/tilemap';
import type {Tile,Vec2} from '../../domain/types';
import {CornerBatch,DuoCorner,fitBend,MeshWriter,port,type Port,type Rim} from './duoCorner';
import {shoreRails} from './duoShore';
import type {GroundPaint} from './coastDual';

type Wedge=Place&{s:DualSector;outer:Vec2[]};
type Group=Wedge[];
type Colours=Map<number,{tint:T.Color;n:number}>;
type Place={q:GridCell;h:number;grass:boolean;tint:T.Color};
const next=(a:number,n:number)=>(a+1)%n;
const delta=(a:Vec2,b:Vec2)=>sub(b,a);
const start=(w:Wedge)=>w.s.points[1],end=(w:Wedge)=>w.s.points[3];
const level=(g:Group)=>g[0].h;
const isLand=(h:number)=>Number.isFinite(h);

function groups(w:Wedge[]){
  const result:Group[]=[];
  for(const sector of w){
    const current=result.at(-1);
    if(current&&level(current)===sector.h)current.push(sector);
    else result.push([sector]);
  }
  if(result.length>1&&level(result[0])===level(result.at(-1)!))
    result[0].unshift(...result.pop()!);
  return result;
}

/** One pass per terrain revision. Work at the primal face centre, where
 * exactly four sectors meet even when their owners have 3, 4 or 5 corners.
 * Heights and ownership are read only from the simulation. */
export class DuoSurface {
  private readonly deck=new MeshWriter();
  private readonly edge:CornerBatch;
  private readonly ports=new Map<Vec2,Port>();
  private readonly colors=new Map<Vec2,Colours>();
  private readonly places=new Map<Tile,Place>();
  private readonly shore=new Map<Tile,Vec2[]>();
  private readonly rims=new Map<number,Vec2[][]>();
  private readonly seed:number;
  private readonly seaEnds=new Set<Vec2>();

  constructor(master:DuoCorner,grid:IslandGrid,tiles:readonly DualTile[],paint:ReadonlyMap<string,GroundPaint>,seed:number,showPieces=false){
    this.edge=new CornerBatch(master,showPieces);
    this.seed=seed;
    // Dug earth on a ridge can be higher than intact grass in a valley.
    const dug=new Set<Tile>();
    for(const tile of tiles)tile.sectors.forEach((s,i)=>{if(tile.states[i]==='dug')dug.add(s.tile);});
    for(const q of grid.cells){
      const data=paint.get(key(q.id));
      const h=data?.height??-Infinity;
      const tint=data?new T.Color(data.color).multiplyScalar(data.tint):new T.Color(0);
      this.places.set(q.id,{q,h,grass:!!data&&!dug.has(q.id),tint});
      if(q.fan!.boundary){
        this.seaEnds.add(q.points[1]);this.seaEnds.add(q.points.at(-1)!);
      }
      if(!data)continue;
      for(const p of [q.center,...q.points]){
        const colors=this.colors.get(p)??new Map<number,{tint:T.Color;n:number}>();
        this.colors.set(p,colors);
        const value=colors.get(h)??{tint:new T.Color(0),n:0};
        value.tint.add(tint);value.n++;colors.set(h,value);
      }
    }
    for(const colors of this.colors.values())for(const val of colors.values())val.tint.multiplyScalar(1/val.n);
    for(const place of this.places.values()){
      const {q,h}=place;
      if(q.fan!.boundary&&isLand(h))this.coast(place);
    }
    for(const tile of tiles)this.junction(tile);
  }

  /** Each terrain colour is evaluated in world space. Joining lips and
   * meadow use the same function even across two independently fitted fans. */
  private tint=({h,tint}:Place)=>(p:Vec2)=>{
    // A bent strip creates new points outside the original corner table.
    // Its cap must reuse that exact colour even at a mixed-material join.
    const swatches=this.colors.get(p),color=swatches?.get(h)?.tint??tint;
    if(!swatches)this.colors.set(p,new Map([[h,{tint,n:1}]]));
    else if(!swatches.has(h))swatches.set(h,{tint,n:1});
    const v=1+.047*Math.sin(p.x*1.56+p.z*.94)+.037*Math.sin(p.z*2.42-p.x*.65+Math.sin(p.x*2.1));
    return color.clone().multiplyScalar(v);
  };

  // A dig can join a grassy neighbour at exactly the same elevation.
  // Keep a single deck but give each end of the strip its owner's paint.
  private profile(g:Group){
    const a=g.at(-1)!,b=g[0],left=this.tint(a);
    if(a.grass===b.grass&&a.tint.equals(b.tint))return {grass:a.grass,tint:left};
    const right=this.tint(b),near=(p:Vec2)=>gap(p,end(a))<=gap(p,start(b));
    return {grass:(p:Vec2)=>near(p)?a.grass:b.grass,tint:(p:Vec2)=>near(p)?left(p):right(p)};
  }

  private coast(place:Place){
    const {q,h,grass}=place;
    const rail=shoreRails(q),left=rail[0],right=rail.at(-1)!;
    // A discontinuity at the ocean ends in a plumb cut, not a protruding cap.
    left.pin=this.places.get(q.sides.at(-2)!)!.h!==h;
    right.pin=this.places.get(q.sides[1]!)!.h!==h;
    const draw=(r:Port[])=>this.edge.draw(r,h,-3.25,grass,this.tint(place),q.id.i,true).upper;
    const rim=rail.length===3?[...draw(rail.slice(0,2)),draw(rail.slice(1))[1]]:draw(rail);
    this.shore.set(q.id,rim);
  }

  private wedge(s:DualSector):Wedge {
    const place=this.places.get(s.tile)!,{q}=place;
    const [,b,p,a]=s.points;
    const rim=this.shore.get(q.id);
    if(!rim)return {...place,s,outer:[b,p,a]};
    const k=Math.floor((rim.length-1)/2);
    const before=b===q.points.at(-1)?rim.slice(0,k):[b];
    const after=a===q.points[1]?rim.slice(k+1):[a];
    return {...place,s,outer:[...before,rim[k],...after]};
  }

  private port(w:Wedge,outgoing:boolean){
    const p=outgoing?end(w):start(w);
    const hit=this.ports.get(p);
    if(hit)return hit;
    const {points}=w.q,i=points.indexOf(p),n=points.length;
    const tangent=this.seaEnds.has(p)?
      (outgoing?delta(p,w.s.points[0]):delta(w.s.points[0],p)):
      delta(points[(i+n-1)%n],points[next(i,n)]);
    const result=port(p,tangent,this.seaEnds.has(p));
    this.ports.set(p,result);
    return result;
  }

  private cap(ring:Vec2[],place:Place,tint=this.tint(place)){
    const h=place.h;
    const ids=ring.map(p=>this.deck.add(p,h,tint(p)));
    // A cap can be concave and has mandatory collinear stations at the
    // next patch. Find the triangulation with the best worst triangle,
    // in the precision the GPU will actually see. A fan may fill a pit.
    const n=ring.length,score=new Float64Array(n*n),cut=new Int16Array(n*n);
    const pts=ring.map(({x,z})=>({x:Math.fround(x),z:Math.fround(z)}));
    for(let i=0;i<n-1;i++)score[i*n+i+1]=Infinity;
    for(let span=2;span<n;span++)for(let i=0,j=span;j<n;i++,j++){
      const a=pts[i],b=pts[j],id=i*n+j;
      for(let k=i+1;k<j;k++){
        const c=pts[k],area=(c.x-a.x)*(b.z-a.z)-(c.z-a.z)*(b.x-a.x);
        if(area<=0)continue;
        const weight=Math.min(area,score[i*n+k],score[k*n+j]);
        if(weight>score[id]){score[id]=weight;cut[id]=k;}
      }
    }
    if(!score[n-1])throw Error('角件平顶轮廓发生交叉');
    const write=(i:number,j:number)=>{
      if(j-i<2)return;
      const k=cut[i*n+j];
      this.deck.faces.push(ids[i],ids[j],ids[k]);
      write(i,k);write(k,j);
    };
    write(0,n-1);
  }

  private span(g:Group){
    return g.flatMap(w=>w.outer.slice(1)).slice(0,-1);
  }

  /** Store the owner outline in the same half-edge order as grid.sideAt.
   * A visual bevel never changes which tile a command addresses. */
  private record(g:Group,points:Vec2[]){
    const n=g.length;
    for(let i=0;i<n;i++){
      const {s,q}=g[i];
      const sides=this.rims.get(q.id.i)??[];
      this.rims.set(q.id.i,sides);
      const indices=s.rim!;
      const at=(fraction:number)=>Math.round(fraction*(points.length-1));
      // The internal spokes of a shared plateau remain selectable.
      const centre=s.points[0];
      if(n===1){
        const k=at(.5);
        sides[indices[3]]=points.slice(0,k+1);
        sides[indices[0]]=points.slice(k);
      }else{
        sides[indices[3]]=i===n-1?[points[0],centre]:[end(g[i]),centre];
        sides[indices[0]]=i===0?[centre,points.at(-1)!]:[centre,start(g[i])];
      }
      const shore=this.shore.get(q.id);
      if(shore){
        const join=Math.floor((shore.length-1)/2);
        if(indices[1]>=0)sides[indices[1]]=shore.slice(0,join+1);
        if(indices[2]>=0)sides[indices[2]]=shore.slice(join);
      }
    }
  }

  /** Traverse the highest run first. The other one to three runs meet
   * its lower edge in order. A change of floor ends at a vertical station
   * of the same mesh, without cutting a notch through the grass above. */
  private terrace(runs:Group[],c:Vec2,salt:number){
    const hi=Math.max(...runs.map(level)),i=runs.findIndex(g=>level(g)===hi);
    const high=runs[i],floors=[...runs.slice(i+1),...runs.slice(0,i)];
    const a=this.port(high.at(-1)!,true),b=this.port(high[0],false);
    const rails=fitBend(a,c,b);
    const span=this.span(high);
    const cap=rails.length===6&&span.length===1&&high.length===1?span[0]:undefined;
    const {grass,tint}=this.profile(high);
    const draw=(path:Port[],lo:number|number[])=>this.edge.draw(path,hi,lo,grass,tint,salt,false,cap);
    let rim:Rim,cuts:number[];
    if(floors.length===1){
      rim=draw(rails,level(floors[0]));cuts=[0,rails.length-1];
    }else if(rails.length===2){
      const p=port(c,delta(a.at,b.at));
      const left=draw([a,p],level(floors[0])),right=draw([p,b],level(floors[1]));
      rim={upper:[...left.upper,right.upper[1]],lower:[a.at,c,b.at]};cuts=[0,1,2];
    }else{
      const [first,middle,last]=floors.map(level);
      // The longer run takes the longer half. A short wedge must not
      // cross the inside of the arc to reach the opposite station.
      const wide=floors[0].length>floors[1].length;
      cuts=floors.length===3?[0,2,3,5]:[0,wide?3:2,5];
      rim=draw(rails,[first,first,wide?first:middle,last??middle,last??middle]);
    }
    if(!cap)this.cap([...span,...rim.upper],high[0],tint);
    this.record(high,rim.upper);
    for(const [j,group] of floors.entries()){
      const h=level(group);
      const floor=rim.lower.slice(cuts[j],cuts[j+1]+1).reverse();
      // A subsidiary wall ends flush under the higher bend. Adjacent
      // terraces share the very same end point, even on a clipped coast.
      const join=(other:Group,out:boolean,at:Vec2)=>{
        const w=out?group.at(-1)!:group[0];
        if(h<level(other))return out?end(w):start(w);
        const p=this.port(w,out);
        const tip=port(at,out?delta(p.at,at):delta(at,p.at),true);
        const path=out?[p,tip]:[tip,p];
        return this.edge.draw(path,h,level(other),w.grass,this.tint(w),salt).upper[out?0:1];
      };
      if(j>0)floor.push(join(floors[j-1],false,floor.at(-1)!));
      if(j+1<floors.length)floor.unshift(join(floors[j+1],true,floor[0]));
      this.cap([...this.span(group),...floor],group[0],this.profile(group).tint);
      this.record(group,floor);
    }
  }

  private junction(tile:DualTile){
    const c=tile.center,w=tile.sectors.map(s=>this.wedge(s)),runs=groups(w);
    const salt=variation(this.seed,String(tile.vertex));
    if(!tile.poolMask&&runs.length===4){
      // Two diagonal pits have independent rounded tips. Join the high
      // sectors through the remaining dry polygon, not through a wall.
      for(const i of [0,1]){
        const [a,b,d,e]=[0,1,2,3].map(j=>w[(i+j)%4]);
        if(a.h!==d.h||b.h>=a.h||e.h>=a.h)continue;
        const bridge:Vec2[]=[],edges:Vec2[][]=[];
        for(const [land,pit] of [[a,b],[d,e]]){
          const p=this.port(land,true),r=this.port(w[(w.indexOf(pit)+1)%4],false);
          const shift=unit(sub(pit.s.points[2],c));
          const inset=Math.min(.11,.32*gap(p.at,c),.32*gap(r.at,c));
          const {upper,lower}=this.edge.draw(fitBend(p,offset(c,shift,inset),r),land.h,pit.h,land.grass,this.tint(land),salt);
          bridge.push(...this.span([land]),...upper);edges.push(upper);
          const base=lower.reverse();
          this.cap([...this.span([pit]),...base],pit);
          this.record([pit],base);
        }
        this.cap(bridge,a);
        this.record([a],[...edges[0].slice(0,3),...edges[1].slice(3)]);
        this.record([d],[...edges[1].slice(0,3),...edges[0].slice(3)]);
        return;
      }
    }
    if(!tile.poolMask&&runs.length>1)return this.terrace(runs,c,salt);
    // At a rigid pool bank the strips end at C.
    // Only the width tapers. Height never leaks across to the other tile.
    for(const [i,q] of w.entries()){
      if(!isLand(q.h))continue;
      const before=w[(i+3)%4],after=w[(i+1)%4],outer=q.outer;
      const join=(other:Wedge,outgoing:boolean)=>{
        if(!isLand(other.h)||q.h<=other.h)return;
        const p=this.port(q,outgoing);
        const end=port(c,outgoing?delta(p.at,c):delta(c,p.at),true);
        const rim=this.edge.draw(outgoing?[p,end]:[end,p],q.h,other.h,q.grass,this.tint(q),salt);
        if(outgoing)outer[outer.length-1]=rim.upper[0];else outer[0]=rim.upper[1];
      };
      join(before,false);join(after,true);
      this.cap([...outer,c],q);
      this.record([q],[outer.at(-1)!,c,outer[0]]);
    }
  }

  build(){
    const rims=this.rims;
    return {deck:this.deck.geometry(),edge:this.edge.geometry(),
      outline:(t:Tile)=>rims.get(t.i)?.flatMap(s=>s.slice(0,-1)),
      stats:{convex:this.edge.convex,concave:this.edge.concave,straight:this.edge.strips,
        triangles:(this.deck.faces.length+this.edge.faces.length)/3}};
  }
}
