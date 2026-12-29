import {Color} from 'three/webgpu';
import {Surface} from './coastMasonry';
import type {DualTile} from '../../domain/dualGrid';
import {dot,gap,length,normal,offset,sub,times,unit} from '../../domain/quadGrid';
import {key,variation} from '../../domain/tilemap';
import type {Vec2} from '../../domain/types';
import type {SquareRelief} from '../../domain/squareRelief';

type Arm={delta:Vec2;start:boolean;peak:number;span:number;turn:number;high:number};
type Profile={arms:Map<Vec2,Arm>;shift:Vec2;separate:Map<readonly Vec2[],Vec2>;highest:number};
type Level={id:string;y:number;start:boolean;plateau?:number};
const sample=(seed:number,k:string)=>variation(seed,k)/0x100000000;

/** One fan per shared corner. The two ends of a cut use the same direction
 * and hash, even if the adjoining cells were excavated in reverse order. */
export function digProfile(tile:DualTile,paint:ReadonlyMap<string,{height:number}>,seed:number,
  relief?:SquareRelief,wetCorners?:ReadonlyMap<string,number>):Profile|undefined{
  if(!tile.dugMask)return;
  const seen=new Map<Vec2,Level>(),arms=new Map<Vec2,Arm>();
  const top:Vec2[]=[];
  let highest=-Infinity;
  for(const sector of tile.sectors){
    const id=key(sector.tile),level=paint.get(id);
    if(!level||wetCorners?.has(id))continue; // Keep fitted diagonal endpoints and dry returns fixed.
    const form=relief?.get(sector.tile);
    const plateau=form?.kind==='flat'?form.level:undefined;
    for(const j of [1,3]){
      const p=sector.points[j],a={id,y:level.height,start:j===1,plateau},b=seen.get(p);
      if(!b){seen.set(p,a);continue;}
      // A fault or ramp has its own straight boundary and cannot inherit
      // an excavation's sideways ground distortion.
      if(a.y===b.y||(relief&&(a.plateau===undefined||b.plateau!==a.plateau)))continue;
      const [high,low]=a.y>b.y?[a,b]:[b,a];
      const salt=variation(seed,'cut/'+high.id+'/'+low.id);
      const span=(salt&8)?.125:0,peak=(2+(salt>>>5)%(span?4:5))/8;
      const run=Math.min(peak-.055,.945-peak-span);
      const width=Math.min(.026+.047*sample(salt,'depth'),.235*run);
      const depth=Math.min(1.3,2*gap(tile.center,p))*width*(salt%3===0?-.57:1);
      const direction=normal(unit(sub(p,tile.center)));
      arms.set(p,{start:high.start,delta:times(direction,high.start?-depth:depth),
        peak,span,turn:0,high:high.y});
      if(high.y>highest){highest=high.y;top.length=0;}
      if(high.y===highest)top.push(p);
    }
  }
  if(!arms.size)return;
  const separate=new Map<readonly Vec2[],Vec2>();
  const blend=(p:Vec2,q:Vec2)=>{
    const a=sub(p,tile.center),b=sub(q,tile.center);
    const cosine=dot(unit(a),unit(b));
    if(cosine<=-.28)return; // Preserve an already generous diagonal.
    const reach=.31+.24*sample(seed,'lip/'+tile.vertex);
    const bias=.092*(2*sample(seed,'lean/'+tile.vertex)-1);
    // Use physical reach on unequal sides. Limiting slope and asymmetry
    // stops a short return folding under a long arm at high-valence fans.
    const short=Math.min(length(a),length(b));
    const swing=Math.min(.16*reach,Math.abs(bias))*Math.sign(bias);
    const sa=(reach+swing)*short/length(a),sb=(reach-swing)*short/length(b);
    const amount=cosine>.32?.279:.244;
    arms.get(p)!.turn=1/sa;
    arms.get(q)!.turn=1/sb;
    return offset(times(a,amount*sa),b,amount*sb);
  };
  const shift={x:0,z:0};
  const flat=!relief||tile.sectors.every(s=>relief.get(s.tile).kind==='flat'&&
    relief.get(s.tile).level===relief.get(tile.sectors[0].tile).level);
  if(flat&&top.length===2&&!tile.boundary&&!tile.poolMask){
    // An ordinary turn moves the entire fan, including the opposite lawn.
    return {arms,shift:blend(top[0],top[1])??shift,separate,highest};
  }
  // Two pits touching at a point must have their own tips. Leave the
  // junction in place and open only the lower sectors under a turf bridge.
  for(const {points,tile:id} of tile.sectors){
    const a=arms.get(points[1]),b=arms.get(points[3]);
    const y=paint.get(key(id))?.height;
    if(a&&b&&a.high===b.high&&y!==undefined&&y<a.high){
      const local=blend(points[1],points[3]);
      if(local)separate.set(points,local);
    }
  }
  return {arms,shift,separate,highest};
}

// The same chipped, straight-sided tongue runs all the way across the
// midpoint. Leave clear shoulders for the two independent corner transitions.
function tongue(p:Vec2,arm:Arm,r:number,fade:number) {
  const t=arm.start?r*.5:1-r*.5;
  const k=Math.max(0,Math.min(1,(t-.055)/(arm.peak-.055),(.945-t)/(.945-arm.peak-arm.span)));
  return offset(p,arm.delta,k*fade);
}

/** Displace both incident surfaces, including the interior samples. Fade
 * the bend along the bisector so that vertices never pile up at its tip. */
export function cutPoint(profile:Profile,points:readonly Vec2[],p:Vec2,u:number,v:number) {
  const a=profile.arms.get(points[1]),b=profile.arms.get(points[3]);
  const distance=Math.abs(u*(a?.turn??0)-v*(b?.turn??0));
  p=offset(p,profile.separate.get(points)??profile.shift,(1-u)*(1-v)*Math.max(0,1-distance));
  if(a)p=tongue(p,a,u,1-v);
  if(b)p=tongue(p,b,v,1-u);
  return p;
}

type Strip={points:readonly Vec2[];lo:number;hi:number;turf:boolean;run:number[];from:string;to:string};
type End={dir:Vec2;ids:number[]};

/** Fit one connected layer of soil at a time. The turf edge, root mat
 * and clay follow the cut all the way around an excavation. */
export class ExcavationWalls {
  private readonly strips:Strip[]=[];
  add(points:readonly Vec2[],lo:number,hi:number,turf:boolean){
    const run=[0];
    for(let i=1;i<points.length;i++)run.push(run[i-1]+gap(points[i-1],points[i]));
    const end=(p:Vec2)=>p.x+'/'+p.z+'/'+hi;
    this.strips.push({points,lo,hi,turf,run,from:end(points[0]),to:end(points.at(-1)!)});
  }

  geometry(){
    if(!this.strips.length)return;
    const surface=new Surface(),ends=new Map<string,End[]>();
    const outgoing=new Map<string,Strip>(),unseen=new Set(this.strips);
    const incoming=new Set(this.strips.map(e=>e.to));
    for(const edge of this.strips)outgoing.set(edge.from,edge);
    // Open runs end against a bank, a step or the island edge. Close a
    // loop on a whole number of repeats, uniformly along its arclength.
    const draw=(start:Strip)=>{
      let edge:Strip|undefined=start,total=0;
      const chain:Strip[]=[];
      while(edge&&unseen.delete(edge)){
        chain.push(edge);total+=edge.run.at(-1)!;edge=outgoing.get(edge.to);
      }
      if(!chain.length)return;
      const rate=edge===start?Math.max(1,Math.round(total/1.3))/total:1/1.3;
      let distance=0;
      for(const strip of chain){
        const {points,lo,hi,turf,run}=strip;
        const layers=Math.ceil((hi-lo-.105)/.30);
        let previous:number[]=[];
        for(const [i,p] of points.entries()){
          const wave=Math.sin(11*p.x-9*p.z)+.6*Math.cos(23*p.z+6*p.x);
          const root=.031+.009*wave,clay=.094+.014*wave;
          const ids:number[]=[],u=(distance+run[i])*rate;
          const add=(depth:number,tint:number)=>{
            const h=hi-depth;
            ids.push(surface.vertex(p,h,tint,u,-h/1.3,1+.045*wave,u*1.3,-h));
          };
          add(0,turf?0x99ad5a:0x9a6743);
          add(root,turf?0x737d38:0x98603f);
          add(root+.018,0x62402d);
          add(clay,0xad7650);
          for(let j=1;j<=layers;j++){
            const f=j/layers;
            const tint=new Color(0x905d3e).lerp(new Color(0x493233),f).getHex();
            add(clay+(hi-lo-clay)*f,tint);
          }
          if(i)for(let j=1;j<ids.length;j++)surface.quad(previous[j],ids[j],ids[j-1],previous[j-1]);
          if(i===0||i===points.length-1){
            const key=i?strip.to:strip.from;
            if(!ends.has(key))ends.set(key,[]);
            const dir=unit(i?sub(p,points[i-1]):sub(points[1],p));
            ends.get(key)!.push({ids,dir});
          }
          previous=ids;
        }
        distance+=run.at(-1)!;
      }
    };
    for(const strip of this.strips)if(!incoming.has(strip.from))draw(strip);
    for(const strip of unseen)draw(strip);
    const g=surface.geom(),n=g.getAttribute('normal');
    for(const pair of ends.values()){
      if(pair.length!==2||dot(pair[0].dir,pair[1].dir)<=0)continue;
      const a=pair[0].dir,b=pair[1].dir,d=unit({x:a.x+b.x,z:a.z+b.z});
      for(const end of pair)for(const i of end.ids)n.setXYZ(i,d.z,0,-d.x);
    }
    g.computeTangents();
    return g;
  }
}
