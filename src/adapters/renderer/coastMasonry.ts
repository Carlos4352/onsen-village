import * as T from 'three/webgpu';
import type {CoastView} from '../../domain/coast';
import {baseY,groundY,rampAt} from '../../domain/coastElevation';
import {bindSquare,mapSquare,mapSweep} from '../../domain/quadCage';
import {crossing,dot,gap,mid,normal,offset,sideStarts,standingPoint,sub,unit,type Quad} from '../../domain/quadGrid';
import type {Piece} from '../../domain/quadFit';
import {same,tangent} from '../../domain/tilemap';
import type {Vec2} from '../../domain/types';

// Trim the two incident edges independently. Neighbours traversing the
// same edge in reverse still agree on the two ends of its straight part.
export function roundedCorner(prev:Vec2,at:Vec2,next:Vec2,radius:number,steps=3){
  const a=sub(prev,at),b=sub(next,at);
  const r=Math.min(.26,radius/gap(prev,at)),s=Math.min(.26,radius/gap(next,at));
  return Array.from({length:steps+1},(_,i)=>{
    const t=i/steps;
    return offset(offset(at,a,r*(1-t)**2),b,s*t*t);
  });
}

export type StoneBed=number|((p:Vec2)=>number);
export const bedY=(bed:StoneBed,p:Vec2)=>typeof bed==='number'?bed:bed(p);

// The atlas controls local relief (UV0). Pigment uses metres in UV1, on
// horizontal surfaces in XZ and on vertical cuts along the run and height.
export class Surface {
  readonly pos:number[]=[];
  readonly footprints:{points:readonly Vec2[];groundY:StoneBed}[]=[];
  readonly indices:number[]=[];
  private readonly tint:number[]=[];
  private readonly uv:number[]=[];
  private readonly paint:number[]=[];
  vertex(p:Vec2,h:number,color:number|T.Color,u:number,v:number,brightness=1,s=p.x,t=p.z){
    const i=this.pos.length/3;
    this.pos.push(p.x,h,p.z);
    this.uv.push(u,v);this.paint.push(s/1.3,t/1.3);
    const c=new T.Color(color).multiplyScalar(brightness);
    this.tint.push(c.r,c.g,c.b);
    return i;
  }
  quad(a:number,b:number,c:number,d:number){this.indices.push(a,c,b,a,d,c);}
  top(points:readonly Vec2[],y:number,color:number,tip=color){
    const corners=points.map((pt,i)=>this.vertex(pt,y,i===0?tip:color,
      (i===0||i===3?270:492)/512,(i<2?420:490)/512));
    this.quad(corners[0],corners[1],corners[2],corners[3]);
  }
  wall(points:readonly Vec2[],lo:number,hi:number,base:number,tip:number){
    // Short courses keep the stratification at a similar scale in deep pits.
    const layers=Math.ceil((hi-lo)/.32),run=[0];
    for(let i=1;i<points.length;i++)run.push(run[i-1]+gap(points[i-1],points[i]));
    const dark=new T.Color(base),light=new T.Color(tip);
    for(let n=0;n<layers;n++){
      const start=n/layers,end=(n+1)/layers;
      const row=(k:number,v:number)=>{
        const y=lo+(hi-lo)*k,color=dark.clone().lerp(light,k).getHex();
        return points.map((p,i)=>this.vertex(p,y,color,(268+231*run[i]/run.at(-1)!)/512,v,1,run[i],-y));
      };
      const lower=row(start,490/512),upper=row(end,419/512);
      for(let i=1;i<points.length;i++)this.quad(lower[i-1],lower[i],upper[i],upper[i-1]);
    }
  }
  /** Trim a bank return where a sloped edge crosses its level. */
  taper(a:Vec2,b:Vec2,loA:number,loB:number,hiA:number,hiB:number){
    const da=hiA-loA,db=hiB-loB;
    if(da<=0&&db<=0)return;
    if(da<0||db<0){
      const ratio=da/(da-db),cut=offset(a,sub(b,a),ratio),y=loA+(loB-loA)*ratio;
      if(da<0){a=cut;loA=hiA=y;}
      else{b=cut;loB=hiB=y;}
    }
    const length=gap(a,b);
    const foot=(p:Vec2,h:number,u:number)=>this.vertex(p,h,0x614436,(268+231*u)/512,490/512,1,u*length,-h);
    const top=(p:Vec2,h:number,u:number)=>this.vertex(p,h,0x95704c,(268+231*u)/512,419/512,1,u*length,-h);
    const from=foot(a,loA,0),to=top(b,hiB,1);
    if(db>0)this.indices.push(from,to,foot(b,loB,1));
    if(da>0)this.indices.push(from,top(a,hiA,0),to);
  }
  private readonly runs=new Map<number,number>();
  private previousEnd?:Vec2;
  bank(g:T.BufferGeometry,piece:Piece,groundY=0){
    const pos=g.getAttribute('position'),uv=g.getAttribute('uv');
    const sweep=g.getAttribute('_sweep'),color=g.getAttribute('color');
    if(!sweep||!color||!g.index)throw Error('岸件缺少截面参数、顶点色或索引');
    if(this.previousEnd&&gap(this.previousEnd,piece.a.at)>1e-6)this.runs.clear();
    this.previousEnd=piece.b.at;
    const start=this.pos.length/3;
    // All bands sample the same ordered stations. Measure the fitted run,
    // so even a 45 mm return never compresses a whole metre of painted stone.
    const stations=new Map<number,number>();
    let last:Vec2|undefined,band=-1;
    const reference=[-.16,0,.016,.02,-.14,-.318,-.32];
    for(let i=0;i<pos.count;i++){
      const t=sweep.getX(i),depth=sweep.getY(i);
      if(sweep.getZ(i)!==band){
        band=sweep.getZ(i);stations.clear();last=undefined;
      }
      if(!stations.has(t)){
        const center=mapSweep(piece,t,reference[band]);
        const run=(this.runs.get(band)??0)+(last?gap(last,center):0);
        stations.set(t,run);this.runs.set(band,run);last=center;
      }
      const p=mapSweep(piece,t,depth),y=groundY+pos.getY(i),s=stations.get(t)!;
      this.pos.push(p.x,y,p.z);
      this.uv.push(.063+s/1.32,uv.getY(i));
      if(band===4||band===0)this.paint.push(p.x/1.3,p.z/1.3);
      else this.paint.push(s/1.3,-y/1.3);
      const value=1+Math.sin(t*Math.PI)*((piece.variant%17)-8)*.008;
      this.tint.push(color.getX(i)*value,color.getY(i)*value,color.getZ(i)*value);
    }
    for(let i=0;i<g.index.count;i++)this.indices.push(start+g.index.getX(i));
  }
  geom(textured=true){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.tint,3));
    g.setIndex(this.indices);g.computeVertexNormals();
    if(textured){
      g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
      g.setAttribute('uv1',new T.Float32BufferAttribute(this.paint,2));
      if(this.indices.length)g.computeTangents();
    }
    return g;
  }
}

// Rounded quadratic corners around a slightly irregular inset flagstone.
// Each ring has the same sample count. The centre fan cannot span a chipped edge.
function flag(road:Surface,p:readonly Vec2[],color:number,salt:number,groundY:StoneBed){
  road.footprints.push({points:p,groundY});
  const sample=(u:number,v:number,height:number,tint:number,s:number,t:number)=>{
    const at=mapSquare(bindSquare(u,v),p);
    return road.vertex(at,bedY(groundY,at)+height,color,(8+s*240)/512,(308+t*196)/512,tint);
  };
  const ring=(inset:number,y:number,tint:number,margin:number)=>{
    const ids:number[]=[];
    for(let corner=0;corner<4;corner++){
      const radius=.098+.041*Math.sin(salt+corner*5.31);
      for(const step of [0,1/3,2/3,1]){
        const a=radius*step*step,b=radius*(1-step)**2;
        const axes=[a,b,1-a,1-b];
        const x=axes[(4-corner)%4],z=axes[(5-corner)%4];
        const wear=.006*Math.sin(salt+corner*7+step*3);
        const side=(t:number)=>inset+wear+t*(1-2*(inset+wear));
        ids.push(sample(side(x),side(z),y+wear*.32,tint,
          margin+x*(1-2*margin),margin+z*(1-2*margin)));
      }
    }
    return ids;
  };
  const bottom=ring(.012,-.041,.51,-.012),rim=ring(.023,-.009,.89,0),top=ring(.049,.006,1.07,.045);
  const center=sample(.5,.5,.009,1.02,.5,.5);
  for(let i=0;i<bottom.length;i++){
    const j=(i+1)%bottom.length;
    road.quad(bottom[i],bottom[j],rim[j],rim[i]);
    road.quad(rim[i],rim[j],top[j],top[i]);
    road.indices.push(center,top[j],top[i]);
  }
}

type PathView={
  station:CoastView['station'];
  elevations?:CoastView['elevations'];
  ramps?:CoastView['ramps'];
  pools:readonly Pick<CoastView['pools'][number],'shape'|'door'>[];
};
export function roadEnd(view:PathView,q:Quad,side:number) {
  const dry=q.id,across=q.sides[side];
  const door=view.pools.find(p=>p.door&&across&&same(p.door.water,across)&&same(p.door.dry,dry))?.door;
  return door?offset(door.slot,normal(tangent(door)),-.345):crossing(q,side);
}

export function pavedPath(road:Surface,q:Quad,view:PathView,mask:number,salt:number) {
  const terrain={elevations:view.elevations??[],ramps:view.ramps};
  const ramp=rampAt(terrain,q.id);
  const y:StoneBed=ramp?p=>groundY(terrain,q.id,p):baseY(terrain,q.id);
  const walls=view.pools.flatMap(p=>[p.shape.outer,...p.shape.islands].flatMap(loop=>loop.edges))
    .filter(e=>same(e.dry,q.id)||q.sides.some(s=>s&&same(s,e.dry)));
  const colors=[0xe7d1b0,0xc3b8ae,0xd9c6ab,0xefd8ba,0xd6cbbd,0xd9b08c];
  const starts=sideStarts(q),center=standingPoint(q);
  // A homothetic hub keeps all sockets parallel to their host edges.
  // Shrink it as a whole on tight faces so no corner can turn inside out.
  let size=.47;
  for(const e of walls)if(same(e.dry,q.id)){
    const distance=dot(sub(e.start,center),normal(tangent(e)));
    size=Math.min(size,1-.36/distance);
  }
  if(size<.025)return;
  const hub=starts.map(i=>offset(center,sub(q.points[i],center),size));
  const color=same(q.id,view.station)?0xdc8257:colors[salt%colors.length];
  if(ramp)polygonStone(road,q.points.map(p=>offset(center,sub(p,center),size)),center,color,y);
  else if(hub.length===4)flag(road,hub,color,salt,y);
  else polygonStone(road,hub,center,color,y);
  for(const [k,i] of starts.entries()){
    if(!(mask&1<<i))continue;
    const j=(k+1)%hub.length,to=q.points[starts[j]],dir=unit(sub(to,q.points[i]));
    const end=roadEnd(view,q,i),begin=mid(hub[k],hub[j]);
    const span=dot(sub(begin,end),normal(dir));
    if(span<.048)continue;
    // Both neighbours trim the same joint to the same interval. This also
    // keeps side branches out of the ladder and its jambs at a crossroads.
    const trim=(axis:Vec2,lo:number,hi:number)=>{
      for(const e of walls){
        if(!same(e.dry,q.id)&&!(q.sides[i]&&same(q.sides[i]!,e.dry)))continue;
        const n=normal(tangent(e)),slope=dot(axis,n),margin=dot(sub(e.start,end),n)-.344;
        if(slope>1e-8)hi=Math.min(hi,margin/slope);
        else if(slope< -1e-8)lo=Math.max(lo,margin/slope);
        else if(margin<0)hi=lo;
      }
      return {lo,hi};
    };
    const width=(p:Vec2)=>Math.min(.3,gap(end,p)*.94);
    const tint=colors[(salt+i+1)%colors.length];
    // On a ramp the socket bends at the true shared midpoint. Split the
    // paving there to keep each connector on one plane of the slope.
    if(ramp||rampAt(terrain,q.sides[i])){
      const joint=ramp?offset(center,sub(end,center),size):begin;
      for(const half of [k,j]){
        const limit=q.points[starts[half]],axis=unit(sub(limit,end));
        const {lo,hi}=trim(axis,0,width(limit));
        if(hi-lo<.03)continue;
        const side=offset(end,axis,hi),at=lo?offset(end,axis,lo):end;
        const inner=lo?offset(joint,sub(hub[half],joint),lo/hi):joint;
        if(half===k)flag(road,[side,at,inner,hub[k]],tint,salt+i+1,y);
        else flag(road,[at,side,hub[j],inner],colors[(salt+i+2)%colors.length],salt+i+2,y);
      }
      continue;
    }
    const {lo,hi}=trim(dir,-width(q.points[i]),width(to));
    if(hi-lo<.03)continue;
    const a=offset(end,dir,lo),b=offset(end,dir,hi);
    const p=[a,b,hub[j],hub[k]];
    if(span<.23||hi-lo<.35){flag(road,p,tint,salt+i+1,y);continue;}
    const split1=offset(a,dir,(hi-lo)*(i%2?.39:.61));
    const split2=mapSquare(bindSquare(i%2?.44:.56,1),p);
    flag(road,[a,split1,split2,hub[k]],tint,salt+i+2,y);
    flag(road,[split1,b,hub[j],split2],colors[(salt+i+2)%colors.length],salt+i+3,y);
  }
}

function polygonStone(road:Surface,points:Vec2[],center:Vec2,color:number,groundY:StoneBed){
  road.footprints.push({points,groundY});
  const n=points.length;
  const outline=points.flatMap((p,i)=>roundedCorner(points[(i+n-1)%n],p,points[(i+1)%n],.06));
  const layer=(scale:number,y:number,shade:number)=>outline.map(p=>{
    const q=offset(center,sub(p,center),scale);
    return road.vertex(q,bedY(groundY,q)+y,color,.25+(q.x-center.x)*.32,.79+(q.z-center.z)*.32,shade);
  });
  const base=layer(.97,-.041,.49),rim=layer(.94,.002,.8),top=layer(.87,.017,1);
  const middle=road.vertex(center,bedY(groundY,center)+.022,color,.25,.79,1.04);
  for(let i=0;i<base.length;i++){
    const j=(i+1)%base.length;
    road.quad(base[i],base[j],rim[j],rim[i]);road.quad(rim[i],rim[j],top[j],top[i]);
    road.indices.push(middle,top[j],top[i]);
  }
}
