import * as T from 'three/webgpu';
import {gap} from '../../domain/quadGrid';
import {bindSquare,mapSquare,type Weights} from '../../domain/quadCage';
import type {DualKind,DualTile} from '../../domain/dualGrid';
import {key} from '../../domain/tilemap';
import type {Tile,Vec2} from '../../domain/types';
import {digProfile,cutPoint} from './coastExcavation';
import type {SquareRelief} from '../../domain/squareRelief';
import {splitTurf,type SplitSeam} from './squareTerrain';

type Patch = { triangles:number[]; local:Map<number,Weights> };
export type GroundPaint = {height:number;color:number;tint:number};
type WetCorners=ReadonlyMap<string,number>;

function sameCorners(a:WetCorners,b:WetCorners){
  if(a.size!==b.size)return false;
  for(const [id,turn] of a)if(b.get(id)!==turn)return false;
  return true;
}

function meadow(color:T.Color,sun:number,altitude:number){
  color.r*=.81+.19*sun+.15*altitude;
  color.g*=1.16+.11*sun+.035*altitude;
  color.b*=1.43-.22*sun-.20*altitude;
}

// A shaded falloff on the dry side links adjoining tiles around the same vertex.
// The outer two edges of every sector have zero influence, so its neighbours on
// the other three corners of the primal face can choose a different module.
const shoulders:Record<DualKind,readonly [number,number]>={
  grass:[0,0], earth:[0,0], road:[0xb8a56d,.48], water:[0,0],
  tip:[0x46735a,.9], bank:[0x407259,.88], inlet:[0x406451,.95], split:[0x5b7060,.9],
};

/** Split the actual GLB on its two centre loops, once per loaded kit.
 * Sector 0 starts at 00, sector 1 at 10, etc. Every frame is positively
 * oriented, with +u towards the next edge and +v towards the previous one.
 * The material UV and original vertex index survive the split.
 */
export class DualGroundTemplate {
  private readonly patches:Patch[]=Array.from({length:4},()=>({triangles:[],local:new Map()}));
  private readonly edges:number[][]=[];
  private readonly samples:{u:number;v:number;s:number;t:number}[];

  constructor(geometry:T.BufferGeometry) {
    const w=geometry.getAttribute('_cage_weight'),uv=geometry.getAttribute('uv');
    const p=geometry.getAttribute('position'),index=geometry.index;
    if(!w||w.itemSize!==4||!index||!uv||!p||p.count!==w.count||uv.count!==p.count)
      throw Error('地表母件缺少四角权重、UV 或索引');
    this.samples=Array.from({length:p.count},(_,i)=>({
      u:w.getY(i)+w.getZ(i),v:w.getZ(i)+w.getW(i),s:uv.getX(i),t:uv.getY(i),
    }));
    for(let side=0;side<4;side++){
      const ordered=this.samples.map(({u,v},id)=>{
        const axes=[u,v,1-u,1-v];
        return {id,t:axes[side],d:axes[(side+1)%4]};
      }).filter(s=>Math.abs(s.d)<1e-6).sort((a,b)=>a.t-b.t);
      this.edges.push(ordered.filter((s,i)=>!i||s.t-ordered[i-1].t>1e-6).map(s=>s.id));
    }
    for(let i=0;i<index.count;i+=3) {
      const ids=[index.getX(i),index.getX(i+1),index.getX(i+2)];
      const u=ids.reduce((n,id)=>n+this.samples[id].u,0)/3;
      const v=ids.reduce((n,id)=>n+this.samples[id].v,0)/3;
      const corner=v<.5?(u<.5?0:1):(u<.5?3:2);
      const patch=this.patches[corner];
      for(const id of ids){
        patch.triangles.push(id);
        if(patch.local.has(id))continue;
        const {u,v}=this.samples[id];
        const axes=[u,v,1-u,1-v];
        const a=2*axes[corner],b=2*axes[(corner+1)%4];
        if(!Number.isFinite(a+b)||Math.min(a,b)<-1e-5||Math.max(a,b)>1.00001)
          throw Error('地表母件的三角面跨越对偶分割线，请在 u 和 v 的中点切边');
        // Adjacent frames can point in opposite directions. Snap the
        // weight sums at float precision before sampling either contour.
        const coord=(x:number)=>Math.round(T.MathUtils.clamp(x,0,1)*1e6)/1e6;
        patch.local.set(id,bindSquare(coord(a),coord(b)));
      }
    }
    if(this.patches.some(p=>!p.triangles.length))throw Error('地表母件未覆盖四个对偶扇区');
  }

  private readonly batches=new WeakMap<T.BufferGeometry,{
    remap:Map<string,Int32Array>;tiles:readonly DualTile[];paint:ReadonlyMap<string,GroundPaint>;seed:number;
    relief?:SquareRelief;seams:Map<number,SplitSeam>;wet:WetCorners;
  }>();

  // Allocate the invariant part of the batch only when a pool changes the index set.
  private allocate(tiles:readonly DualTile[],wet:WetCorners,relief?:SquareRelief){
    const uv:number[]=[],indices:number[]=[];
    const remap=new Map<string,Int32Array>();
    const cuts=new Map<string,Tile>(),seams:SplitSeam[]=[];
    for(const tile of tiles)for(const [i,sector] of tile.sectors.entries()){
      const id=key(sector.tile),patch=this.patches[sector.corner];
      if(tile.states[i]==='pool'&&!wet.has(id))continue;
      let ids=remap.get(id);
      if(!ids){
        ids=new Int32Array(this.samples.length).fill(-1);
        remap.set(id,ids);
      }
      // Weld the two centre cuts by index. Keep each dry tile independent.
      for(const source of patch.local.keys()){
        if(ids[source]!==-1)continue;
        const sample=this.samples[source];
        ids[source]=uv.length/2;
        uv.push(sample.s,sample.t);
      }
      if(wet.has(id)||relief?.get(sector.tile).kind==='cut')cuts.set(id,sector.tile);
      else for(const source of patch.triangles)indices.push(ids[source]);
    }
    if(relief)for(const [id,tile] of cuts){
      const turn=wet.get(id),floor=turn===undefined?relief.faces(tile)[1][0].y:undefined;
      splitTurf(this.samples,remap.get(id)!,turn??relief.get(tile).turn,uv,indices,seams,floor);
    }
    const geom=new T.BufferGeometry(),count=uv.length/2;
    geom.setAttribute('position',new T.BufferAttribute(new Float32Array(3*count),3));
    geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geom.setAttribute('uv1',new T.BufferAttribute(new Float32Array(2*count),2));
    geom.setAttribute('color',new T.BufferAttribute(new Float32Array(3*count),3));
    geom.setIndex(indices);
    // Every soil and grass layer is planar. UV1 points along world +X,+Z
    // even where the authored UV0 frame rotates across a shared edge.
    const normals=new Float32Array(3*count),tangents=new Float32Array(4*count);
    for(let i=0;i<count;i++){
      normals[i*3+1]=1;tangents[i*4]=1;tangents[i*4+3]=-1;
    }
    geom.setAttribute('normal',new T.BufferAttribute(normals,3));
    geom.setAttribute('tangent',new T.BufferAttribute(tangents,4));
    return {geom,remap,seams:new Map(seams.map(s=>[s.top,s]))};
  }

  /** Sample the rendered lip itself, including the two corner transitions.
   * This gives the wall exactly the same float positions as both surfaces. */
  edge(mesh:T.BufferGeometry,tile:Tile,side:number) {
    const ids=this.batches.get(mesh)!.remap.get(key(tile))!,p=mesh.getAttribute('position');
    return this.edges[side].map(i=>({x:p.getX(ids[i]),z:p.getZ(ids[i]),id:ids[i]}));
  }

  /** Optionally reuse a previous mesh on the same grid. Paint maps are
   * immutable snapshots. The caller disposes any geometry that is replaced. */
  build(tiles:readonly DualTile[],paint:ReadonlyMap<string,GroundPaint>,previous?:T.BufferGeometry,seed=0,
    relief?:SquareRelief,wet:WetCorners=new Map()){
    const last=previous&&this.batches.get(previous);
    const reuse=last&&last.relief===relief&&sameCorners(last.wet,wet)&&last.seed===seed&&tiles.length===last.tiles.length&&tiles.every((t,i)=>
      t.sectors===last.tiles[i].sectors&&t.poolMask===last.tiles[i].poolMask);
    const {geom,remap,seams}=reuse?{geom:previous!,remap:last.remap,seams:last.seams}:this.allocate(tiles,wet,relief);
    const dirty=reuse?tiles.filter((t,i)=>t!==last.tiles[i]||t.sectors.some(s=>{
      const id=key(s.tile),a=paint.get(id),b=last.paint.get(id);
      return a?.height!==b?.height||a?.color!==b?.color||a?.tint!==b?.tint;
    })):tiles;
    this.batches.set(geom,{remap,tiles,paint,seed,relief,seams,wet});
    if(!dirty.length)return geom;
    const pos=geom.getAttribute('position'),colors=geom.getAttribute('color'),uv=geom.getAttribute('uv1');
    // Ground corners and side midpoints are shared objects. Blend adjacent
    // tints there, but never smear grass down onto a lower excavation.
    const palette=new Map<string,T.Color>(),shared=new Map<Vec2,Map<number,{sum:T.Color;count:number}>>();
    for(const tile of dirty)for(const sector of tile.sectors){
      const id=key(sector.tile),base=paint.get(id);
      if(!base)continue;
      if(!palette.has(id))palette.set(id,new T.Color(base.color).multiplyScalar(base.tint));
      for(const j of [0,1,3]){
        const p=sector.points[j];
        if(!shared.has(p))shared.set(p,new Map());
        const levels=shared.get(p)!;
        if(!levels.has(base.height))levels.set(base.height,{sum:new T.Color(0),count:0});
        const value=levels.get(base.height)!;
        value.sum.add(palette.get(id)!);value.count++;
      }
    }
    for(const levels of shared.values())for(const value of levels.values())value.sum.multiplyScalar(1/value.count);
    const color=new T.Color(),lower=new T.Color(),rim=new T.Color(),worn=new T.Color(0xd2b56b);
    for(const tile of dirty) {
      // A diagonal leaves its far tip entirely dry even though the four
      // neighbouring sectors still reserve their original whole cells.
      const dryTip=wet.size&&tile.poolMask&&tile.sectors.every((s,i)=>
        tile.states[i]!=='pool'||wet.get(key(s.tile))===(s.corner+2)%4);
      const [hue,amount]=shoulders[dryTip?'grass':tile.kind],profile=digProfile(tile,paint,seed,relief,wet);
      rim.setHex(hue);
      for(const [i,sector] of tile.sectors.entries()){
        const id=key(sector.tile);
        if(tile.states[i]==='pool'&&!wet.has(id))continue;
        const base=paint.get(id)!,ids=remap.get(id)!;
        const shades=sector.points.map((p,j)=>j===2?palette.get(id)!:shared.get(p)!.get(base.height)!.sum);
        const influence=tile.states[i]==='dug'?.25:1;
        const form=relief?.get(sector.tile),center=sector.points[2];
        for(const [source,w] of this.patches[sector.corner].local){
          const index=ids[source];
          const rest=mapSquare(w,sector.points);
          const {x,z}=profile?cutPoint(profile,sector.points,rest,w[1]+w[2],w[2]+w[3]):rest;
          const altitude=relief?.height(sector.tile,{x,z})??0;
          pos.setXYZ(index,x,base.height+altitude,z);
          uv.setXY(index,x/1.35,z/1.35);
          color.setRGB(0,0,0);
          for(let j=0;j<4;j++){
            color.r+=shades[j].r*w[j];color.g+=shades[j].g*w[j];color.b+=shades[j].b*w[j];
          }
          let shade=1+.047*Math.sin(x*1.56+z*.94)+.037*Math.sin(z*2.42-x*.65+Math.sin(x*2.1));
          if(relief&&tile.states[i]!=='dug'){
            // A warm upper meadow and a slightly cooler shore share the same
            // world-space pigments along every join, even on the inclines.
            const sun=.5+.5*Math.sin(.72*x-.51*z+Math.sin(.53*z)+.01*(seed%100));
            if(form?.kind==='cut'){
              const seam=seams.get(index);
              if(seam){
                // The opposite endpoint meets a different meadow. Apply
                // its altitude to both pigment and position before rounding.
                const {floor,bottom}=seam;
                meadow(lower.copy(color),sun,floor);
                lower.lerp(rim,w[0]*amount*influence).multiplyScalar(shade);
                colors.setXYZ(bottom,lower.r,lower.g,lower.b);
                pos.setXYZ(bottom,x,floor+base.height,z);
                uv.setXY(bottom,x/1.35,z/1.35);
              }
            }
            meadow(color,sun,altitude);
            if(form?.kind==='ramp'){
              // A worn centreline runs between the two passable ends. The
              // outer edge samples are untouched, so paint joins at the lips.
              const u=(x-center.x)/(sector.points[0].x-center.x);
              const v=(z-center.z)/(sector.points[0].z-center.z);
              const [across,along]=form.turn%2?[v,u]:[u,v];
              const wear=Math.max(0,1-1.42*across**2)*Math.max(0,1-along**4);
              color.lerp(worn,.69*wear*(.91+.09*Math.sin(11*x+7*z)));
            }
          }
          if(tile.states[i]==='dug')shade*=Math.max(.7,1+.18*base.height);
          if(profile&&base.height<profile.highest&&tile.states[i]==='dug'){
            // Only the floor receives contact darkening. Continue it across
            // an equal-height opening without outlining the tile itself.
            const wall=(j:number)=>(profile.arms.get(sector.points[j])?.high??-Infinity)>base.height;
            const near=w[0]+Math.max(wall(1)?w[1]:0,wall(3)?w[3]:0);
            shade*=1-.42*near**7;
          }
          color.lerp(rim,w[0]*amount*influence).multiplyScalar(shade);
          colors.setXYZ(index,color.r,color.g,color.b);
        }
      }
    }
    if(relief&&!reuse){
      // UV1 is world XZ. The tangent for increasing X follows the ramp
      // gradient. Flat plates and cut faces keep their exact original basis.
      const normal=geom.getAttribute('normal'),tangent=geom.getAttribute('tangent');
      for(const d of tiles)for(const s of d.sectors){
        if(s.corner!==0||relief.get(s.tile).kind!=='ramp')continue;
        const [p,x,,z]=relief.faces(s.tile)[0];
        const dx=(x.y-p.y)/(x.x-p.x),dz=(z.y-p.y)/(z.z-p.z);
        const inv=1/Math.hypot(dx,1,dz),ix=1/Math.hypot(1,dx);
        for(const i of remap.get(key(s.tile))!){
          normal.setXYZ(i,-dx*inv,inv,-dz*inv);
          tangent.setXYZW(i,ix,dx*ix,0,-1);
        }
      }
    }
    pos.needsUpdate=uv.needsUpdate=colors.needsUpdate=true;
    geom.boundingBox=geom.boundingSphere=null;
    return geom;
  }
}

type Contact=Vec2&{id:number};

/** Fill the narrow strips over separate pit tips at a pinned junction.
 * All attributes on the outer rail come straight from the higher face. */
export class TurfBridges {
  private readonly pos:number[]=[];
  private readonly uv:number[]=[];
  private readonly rgb:number[]=[];
  private readonly indices:number[]=[];
  join(mesh:T.BufferGeometry,upper:Contact[],lower:Contact[]){
    const pos=mesh.getAttribute('position'),color=mesh.getAttribute('color');
    const vertex=(p:Contact,id:number)=>{
      this.pos.push(p.x,pos.getY(id),p.z);
      this.rgb.push(color.getX(id),color.getY(id),color.getZ(id));
      this.uv.push(p.x/1.35,p.z/1.35);
      return this.pos.length/3-1;
    };
    let prev=-1,inside=-1;
    for(let i=0;i<upper.length;i++){
      const p=upper[i],q=lower[i],open=gap(p,q)>1e-5;
      if(!open&&prev===inside)continue;
      if(i&&prev===inside)prev=inside=vertex(upper[i-1],upper[i-1].id);
      const a=vertex(p,p.id),b=open?vertex(q,p.id):a;
      if(i&&prev!==inside)this.indices.push(prev,b,inside);
      if(i&&a!==b)this.indices.push(prev,a,b);
      prev=a;inside=b;
    }
  }
  geometry(){
    if(!this.indices.length)return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    g.setAttribute('uv1',new T.Float32BufferAttribute(this.uv,2));
    g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3));
    g.setIndex(this.indices);
    g.computeVertexNormals();g.computeTangents();
    return g;
  }
}
