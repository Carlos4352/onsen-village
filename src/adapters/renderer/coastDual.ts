import * as T from 'three/webgpu';
import {cross,gap,sub} from '../../domain/quadGrid';
import {bindSquare,mapSquare,type Weights} from '../../domain/quadCage';
import type {DualKind,DualSector,DualTile} from '../../domain/dualGrid';
import {key} from '../../domain/tilemap';
import type {Tile,Vec2} from '../../domain/types';
import {digProfile,cutPoint} from './coastExcavation';

type Patch = { triangles:number[]; local:Map<number,Weights> };
export type GroundPaint = {height:number;color:number;tint:number};

// A shaded falloff on the dry side links adjoining tiles around the same vertex.
// The outer two edges of every sector have zero influence, so its neighbours on
// the other three corners of the primal face can choose a different module.
const shoulders:Record<DualKind,readonly [number,number]>={
  grass:[0,0], earth:[0,0], road:[0,0], water:[0,0],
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
    this.halfEdges=patchEdges(this.patches);
  }
  private readonly halfEdges:number[][][];
  private readonly batches=new WeakMap<T.BufferGeometry,{rims:Map<string,number[][]>;
    remap:Map<string,Int32Array>;tiles:readonly DualTile[];paint:ReadonlyMap<string,GroundPaint>;seed:number;
  }>();

  // Allocate the invariant part of the batch only when a pool changes the index set.
  private allocate(tiles:readonly DualTile[]){
    const uv:number[]=[],indices:number[]=[];
    const remap=new Map<string,Int32Array>(),rims=new Map<string,number[][]>();
    for(const tile of tiles)for(const [i,sector] of tile.sectors.entries()){
      if(tile.states[i]==='pool')continue;
      const id=patchId(sector),patch=this.patches[sector.corner];
      let ids=remap.get(id);
      if(!ids){
        ids=new Int32Array(this.samples.length).fill(-1);
        remap.set(id,ids);
      }
      // Weld centre cuts by index inside a patch.
      for(const source of patch.local.keys()){
        if(ids[source]!==-1)continue;
        const sample=this.samples[source];
        ids[source]=uv.length/2;
        uv.push(sample.s,sample.t);
      }
      for(const source of patch.triangles)indices.push(ids[source]);
      if(sector.rim)recordRim(rims,sector,this.halfEdges[sector.corner],ids);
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
    return {geom,remap,rims};
  }

  /** Sample the rendered lip itself, including the two corner transitions.
   * This gives the wall exactly the same float positions as both surfaces. */
  edge(mesh:T.BufferGeometry,tile:Tile,side:number) {
    const {remap,rims}=this.batches.get(mesh)!,p=mesh.getAttribute('position'),k=key(tile);
    return (rims.get(k)?.[side]??this.edges[side].map(i=>remap.get(k)![i])).map(id=>({x:p.getX(id),z:p.getZ(id),id}));
  }

  // At a short, skew fan, a full corner displacement can invert a small
  // triangle even if the contour looks smooth. The offsets in one sector
  // all point along the same vector, so signed area varies linearly with
  // their common scale. Keep at least 12% of the unbent area in every face.
  private bendScale(tile:DualTile,profile:NonNullable<ReturnType<typeof digProfile>>){
    if(!profile.separate.size&&!profile.shift.x&&!profile.shift.z)return 1;
    let limit=1;
    for(const {points,corner} of tile.sectors){
      const shift=profile.separate.get(points)??profile.shift;
      if(!shift.x&&!shift.z)continue;
      const patch=this.patches[corner],base:Vec2[]=[],full:Vec2[]=[];
      for(const [index,w] of patch.local){
        const p=mapSquare(w,points),u=w[1]+w[2],v=w[2]+w[3];
        base[index]=cutPoint(profile,points,p,u,v,0);
        full[index]=cutPoint(profile,points,p,u,v);
      }
      const ids=patch.triangles;
      for(let j=0;j<ids.length;j+=3){
        const a=ids[j],b=ids[j+1],c=ids[j+2];
        const area=(p:Vec2[])=>cross(sub(p[c],p[a]),sub(p[b],p[a]));
        const before=area(base),after=area(full);
        if(after<.12*before)limit=Math.min(limit,.88*before/(before-after));
      }
    }
    return limit;
  }

  /** Optionally reuse a previous mesh on the same grid. Paint maps are
   * immutable snapshots. The caller disposes any geometry that is replaced. */
  build(tiles:readonly DualTile[],paint:ReadonlyMap<string,GroundPaint>,previous?:T.BufferGeometry,seed=0){
    const last=previous&&this.batches.get(previous);
    const reuse=last&&last.seed===seed&&tiles.length===last.tiles.length&&tiles.every((t,i)=>
      t.sectors===last.tiles[i].sectors&&t.poolMask===last.tiles[i].poolMask);
    const {geom,remap,rims}=reuse?{geom:previous!,remap:last.remap,rims:last.rims}:this.allocate(tiles);
    const dirty=reuse?tiles.filter((t,i)=>t!==last.tiles[i]||t.sectors.some(s=>{
      const id=key(s.tile),a=paint.get(id),b=last.paint.get(id);
      return a?.height!==b?.height||a?.color!==b?.color||a?.tint!==b?.tint;
    })):tiles;
    this.batches.set(geom,{remap,rims,tiles,paint,seed});
    if(!dirty.length)return geom;
    const pos=geom.getAttribute('position'),colors=geom.getAttribute('color'),uv=geom.getAttribute('uv1');
    // Blend the shared corners and midpoints at each height separately.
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
    const color=new T.Color(),rim=new T.Color();
    const meadow=new T.Color(0x37934b),straw=new T.Color(0x8fc450),shift=seed*.719;
    for(const tile of dirty) {
      const [hue,amount]=shoulders[tile.kind],profile=digProfile(tile,paint,seed);
      const bend=profile?this.bendScale(tile,profile):1;
      rim.setHex(hue);
      for(const [i,sector] of tile.sectors.entries()){
        if(tile.states[i]==='pool')continue;
        const id=key(sector.tile),base=paint.get(id)!,ids=remap.get(patchId(sector))!;
        const shades=sector.points.map((p,j)=>j===2?palette.get(id)!:shared.get(p)!.get(base.height)!.sum);
        const influence=tile.states[i]==='dug'?.25:1;
        for(const [source,w] of this.patches[sector.corner].local){
          const index=ids[source];
          const rest=mapSquare(w,sector.points);
          const {x,z}=profile?cutPoint(profile,sector.points,rest,w[1]+w[2],w[2]+w[3],bend):rest;
          pos.setXYZ(index,x,base.height,z);
          uv.setXY(index,x/1.35,z/1.35);
          color.setRGB(0,0,0);
          for(let j=0;j<4;j++){
            color.r+=shades[j].r*w[j];color.g+=shades[j].g*w[j];color.b+=shades[j].b*w[j];
          }
          // Broad patches cross cell borders. Their phase never depends on
          // the selected quad, the active camera or how many times we dig.
          let shade=1+.034*Math.sin(x*1.56+z*.94)+.029*Math.sin(z*2.42-x*.65+Math.sin(x*2.1));
          if(tile.states[i]!=='dug'){
            const bands=.52*Math.sin(.86*x+.58*z+shift)+.32*Math.cos(z*1.77-.39*x)
              +.16*Math.sin(3.54*x-.61*z+Math.sin(z*2.13));
            const weight=T.MathUtils.smoothstep(bands,-.53,.54);
            const green=T.MathUtils.smoothstep(color.g-color.r,0,.09);
            color.lerp(meadow,.56*(1-weight)*green).lerp(straw,.52*weight**2*green);
            shade*=.953+.133*bands;
          }
          if(tile.states[i]==='dug')shade*=Math.max(.7,1+.18*base.height);
          if(profile&&base.height<profile.highest&&tile.states[i]==='dug'){
            // Darken only the cut, never a same-height opening.
            const wall=(j:number)=>(profile.arms.get(sector.points[j])?.high??-Infinity)>base.height;
            const near=w[0]+Math.max(wall(1)?w[1]:0,wall(3)?w[3]:0);
            shade*=1-.42*near**7;
          }
          color.lerp(rim,w[0]*amount*influence).multiplyScalar(shade);
          colors.setXYZ(index,color.r,color.g,color.b);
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

// Each sector uses one GLB quadrant. A five-way fan can repeat a quadrant,
// so the outer half-edge identifies the patch independently of its corner.
function patchId(s:DualSector){
  return s.rim?key(s.tile)+'/'+s.rim[0]:key(s.tile);
}

function patchEdges(patches:Patch[]){
  return patches.map(p=>[0,1,2,3].map(i=>{
    const side=[...p.local].filter(([,w])=>w[i]+w[(i+1)%4]>1-1e-6)
      .map(([id,w])=>({id,t:w[(i+1)%4]})).sort((a,b)=>a.t-b.t);
    return side.filter((a,j)=>!j||a.t-side[j-1].t>1e-6).map(a=>a.id);
  }));
}

function recordRim(rims:Map<string,number[][]>,sector:DualSector,edges:number[][],ids:Int32Array){
  const id=key(sector.tile),list=rims.get(id)??[];
  for(const [side,index] of sector.rim!.entries())if(index>=0)
    list[index]=edges[side].map(source=>ids[source]);
  rims.set(id,list);
}
