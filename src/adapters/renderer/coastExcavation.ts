import {Color,type BufferGeometry} from 'three/webgpu';
import {Surface} from './coastMasonry';
import type {DualTile} from '../../domain/dualGrid';
import {dot,gap,length,normal,offset,sub,times,unit} from '../../domain/quadGrid';
import {key,variation} from '../../domain/tilemap';
import type {Vec2} from '../../domain/types';

type Arm={delta:Vec2;start:boolean;peak:number;span:number;turn:number;high:number;half:boolean};
type Profile={arms:Map<Vec2,Arm>;shift:Vec2;separate:Map<readonly Vec2[],Vec2>;highest:number};
type Level={id:string;y:number;start:boolean};
const sample=(seed:number,k:string)=>variation(seed,k)/0x100000000;

/** One fan per shared corner. The two ends of a cut use the same direction
 * and hash, even if the adjoining cells were excavated in reverse order. */
export function digProfile(tile:DualTile,paint:ReadonlyMap<string,{height:number}>,seed:number):Profile|undefined{
  if(!tile.dugMask)return;
  const seen=new Map<Vec2,Level>(),arms=new Map<Vec2,Arm>();
  const top:Vec2[]=[];
  let highest=-Infinity;
  for(const sector of tile.sectors){
    const id=key(sector.tile),level=paint.get(id);
    if(!level)continue; // The pool fitter owns its whole section.
    for(const j of [1,3]){
      const p=sector.points[j],a={id,y:level.height,start:j===1},b=seen.get(p);
      if(!b){seen.set(p,a);continue;}
      if(a.y===b.y)continue;
      const [high,low]=a.y>b.y?[a,b]:[b,a];
      const salt=variation(seed,'cut/'+high.id+'/'+low.id);
      const span=(salt&8)?.125:0,peak=(2+(salt>>>5)%(span?4:5))/8;
      const run=Math.min(peak-.055,.945-peak-span);
      const width=Math.min(.026+.047*sample(salt,'depth'),.235*run);
      const depth=Math.min(1.3,2*gap(tile.center,p))*width*(salt%3===0?-.57:1);
      const direction=normal(unit(sub(p,tile.center)));
      arms.set(p,{start:high.start,delta:times(direction,high.start?-depth:depth),
        peak,span,turn:0,high:high.y,half:!!sector.rim});
      if(high.y>highest){highest=high.y;top.length=0;}
      if(high.y===highest)top.push(p);
    }
  }
  if(!arms.size)return;
  const separate=new Map<readonly Vec2[],Vec2>();
  const blend=(p:Vec2,q:Vec2)=>{
    const a=sub(p,tile.center),b=sub(q,tile.center);
    const cosine=dot(unit(a),unit(b));
    if(cosine<=-.78)return; // Preserve an already generous diagonal.
    const reach=.39+.22*sample(seed,'lip/'+tile.vertex);
    const bias=.092*(2*sample(seed,'lean/'+tile.vertex)-1);
    // Use physical reach on unequal sides. Limiting slope and asymmetry
    // stops a short return folding under a long arm at high-valence fans.
    const short=Math.min(length(a),length(b));
    const swing=Math.min(.16*reach,Math.abs(bias))*Math.sign(bias);
    const sa=(reach+swing)*short/length(a),sb=(reach-swing)*short/length(b);
    // A quadratic shoulder uses a quarter of each reach at the join.
    // Retain a small positive Jacobian even at a tightly pinched corner.
    const amount=.239;
    arms.get(p)!.turn=1/sa;
    arms.get(q)!.turn=1/sb;
    return offset(times(a,amount*sa),b,amount*sb);
  };
  const shift={x:0,z:0};
  if(top.length===2&&!tile.boundary&&!tile.poolMask){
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
  // A relaxed grid centre need not be equidistant from its neighbours.
  // End each half-cut at the shared midpoint on a dual parcel.
  const distance=arm.half?r:r*.5,t=arm.start?distance:1-distance;
  const k=Math.max(0,Math.min(1,(t-.055)/(arm.peak-.055),(.945-t)/(.945-arm.peak-arm.span)));
  return offset(p,arm.delta,k*fade);
}

/** Displace both incident surfaces, including the interior samples. */
export function cutPoint(profile:Profile,points:readonly Vec2[],p:Vec2,u:number,v:number,scale=1) {
  const a=profile.arms.get(points[1]),b=profile.arms.get(points[3]);
  // The offset decays quadratically to a tangent at each arm. Adjacent
  // sectors share the same function of distance on their common edge.
  const ramp=(t:number,arm?:Arm)=>arm?.turn?Math.max(0,1-t*arm.turn)**2:1-t;
  p=offset(p,profile.separate.get(points)??profile.shift,scale*ramp(u,a)*ramp(v,b));
  if(a)p=tongue(p,a,u,1-v);
  if(b)p=tongue(p,b,v,1-u);
  return p;
}

type Strip={
  points:readonly Vec2[];lo:number;hi:number;turf:boolean;run:number[];from:string;to:string;
  rim:Shoulder[];top?:readonly {id:number}[];
};
type Shoulder={out:Vec2;width:number};

// A true fillet in a vertical section. Its first sample lies on the turf,
// its final tangent faces the cut. Return to the original floor footprint
// below the root mat so neither the selected cell nor the floor needs moving.
const arc=[0,Math.PI/6,Math.PI/3,Math.PI/2].map(a=>({sin:Math.sin(a),cos:Math.cos(a)}));
const lipRadius=(drop:number)=>Math.min(.068,.28*drop);
function shoulder(a:Vec2,b:Vec2,width:number):Shoulder{
  const dir=dot(a,b)<-.8?b:unit({x:a.x+b.x,z:a.z+b.z});
  return {out:{x:dir.z,z:-dir.x},width:dot(a,b)<-.8?0:width};
}

// Use the same bisector at both ends of a join. Pin the ends of open
// shelves and three-height junctions to the vertical line they share.
function fitShoulders(strips:Strip[]){
  const joins=new Map<string,{strip:Strip;index:number;dir:Vec2}[]>();
  for(const strip of strips){
    const {points,lo,hi,rim}=strip;
    const directions=points.slice(1).map((p,i)=>unit(sub(p,points[i])));
    for(let i=0;i<points.length;i++){
      const prev=directions[i-1],next=directions[i];
      if(prev&&next)rim[i]=shoulder(prev,next,lipRadius(hi-lo));
      else{
        const key=i?strip.to:strip.from;
        if(!joins.has(key))joins.set(key,[]);
        joins.get(key)!.push({strip,index:i,dir:prev??next});
        rim[i]=shoulder(prev??next,prev??next,0);
      }
    }
  }
  for(const pair of joins.values()){
    if(pair.length!==2)continue;
    const [a,b]=pair;
    if(a.strip.lo!==b.strip.lo||(!a.index)===(!b.index))continue;
    const common=shoulder(a.dir,b.dir,lipRadius(a.strip.hi-a.strip.lo));
    a.strip.rim[a.index]=b.strip.rim[b.index]=common;
  }
  // Reserve at least 24% of each sampled span after offsetting. Only
  // approaching normals shorten a span, so long convex arcs stay round.
  for(const {points,rim,run} of strips)for(let j=1;j<rim.length;j++){
    const a=rim[j-1],b=rim[j],d=unit(sub(points[j],points[j-1]));
    const closing=Math.max(0,dot(a.out,d))+Math.max(0,-dot(b.out,d));
    if(!closing)continue;
    const limit=.76*(run[j]-run[j-1])/closing;
    a.width=Math.min(a.width,limit);b.width=Math.min(b.width,limit);
  }
  // Do not put a full radius one 20 mm sample from a pinned junction.
  // Propagate each local minimum to both neighbours in metres. Two passes
  // cross the shared endpoint even if strips came in the opposite order.
  for(let pass=0;pass<2;pass++)for(const {rim,run} of strips){
    for(let i=1;i<rim.length;i++){
      rim[i].width=Math.min(rim[i].width,rim[i-1].width+.31*(run[i]-run[i-1]));
    }
    for(let i=rim.length-1;i>0;i--){
      rim[i-1].width=Math.min(rim[i-1].width,rim[i].width+.31*(run[i]-run[i-1]));
    }
  }
}

/** Fit one connected layer of soil at a time. The turf edge, root mat
 * and clay follow the cut all the way around an excavation. */
export class ExcavationWalls {
  private readonly strips:Strip[]=[];
  add(points:readonly Vec2[],lo:number,hi:number,turf:boolean,top?:readonly {id:number}[]){
    const run=[0];
    for(let i=1;i<points.length;i++)run.push(run[i-1]+gap(points[i-1],points[i]));
    const end=(p:Vec2)=>p.x+'/'+p.z+'/'+hi;
    this.strips.push({points,lo,hi,turf,run,top,rim:[],from:end(points[0]),to:end(points.at(-1)!)});
  }

  geometry(ground?:BufferGeometry){
    if(!this.strips.length)return;
    fitShoulders(this.strips);
    const surface=new Surface(),normals:number[]=[];
    const colors=ground?.getAttribute('color'),pigment=new Color();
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
        const {points,lo,hi,turf,run,rim,top}=strip;
        const drop=hi-lo,radius=lipRadius(drop),layers=Math.max(1,Math.ceil((drop-.11)/.31));
        let previous:number[]=[];
        for(const [i,p] of points.entries()){
          const {out,width}=rim[i],u=(distance+run[i])*rate;
          const wave=Math.sin(11*p.x-9*p.z)+.6*Math.cos(23*p.z+6*p.x);
          const ids:number[]=[];
          const add=(depth:number,shift:number,color:number|Color,horizontal:number,y:number,brightness=1)=>{
            const h=hi-depth,q=offset(p,out,shift);
            const v=depth<=radius?Math.acos(1-depth/radius)*radius:
              depth+radius*(Math.PI/2-1);
            ids.push(surface.vertex(q,h,color,u,(v-hi)/1.3,brightness,u*1.3,v-hi));
            const scale=1/Math.hypot(horizontal,y);
            normals.push(out.x*horizontal*scale,y*scale,out.z*horizontal*scale);
          };
          if(colors&&top)pigment.fromBufferAttribute(colors,top[i].id);
          else pigment.setHex(turf?0x79b63d:0x9a6743);
          for(const [j,{sin,cos}] of arc.entries()){
            const depth=radius*(1-cos);
            if(j===1)pigment.multiplyScalar(.96+.03*wave);
            if(j===2)pigment.lerp(new Color(turf?0x48662b:0x7a482f),.73);
            if(j===3)pigment.setHex(0x684631).multiplyScalar(1+.055*wave);
            add(depth,width*sin,pigment,radius*sin,j?width*cos:radius);
          }
          const clay=Math.min(.109+.012*wave,.68*drop);
          for(let j=0;j<=layers;j++){
            const f=j/layers,depth=clay+(drop-clay)*f;
            const t=j===layers?1:(depth-radius)/(drop-radius);
            const shift=width*(1-t*t*(3-2*t)),slope=6*width*t*(t-1)/(drop-radius);
            pigment.setHex(0xab754e).lerp(new Color(0x493233),f);
            add(depth,shift,pigment,1,slope,1+.045*wave);
          }
          if(i)for(let j=1;j<ids.length;j++)surface.quad(previous[j],ids[j],ids[j-1],previous[j-1]);
          previous=ids;
        }
        distance+=run.at(-1)!;
      }
    };
    for(const strip of this.strips)if(!incoming.has(strip.from))draw(strip);
    for(const strip of unseen)draw(strip);
    const g=surface.geom(),n=g.getAttribute('normal');
    n.array.set(normals);
    g.computeTangents();
    return g;
  }
}
