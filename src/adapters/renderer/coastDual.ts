import * as T from 'three/webgpu';
import {bindSquare,mapSquare,type Weights} from '../../domain/quadCage';
import type {DualKind,DualTile} from '../../domain/dualGrid';
import {key} from '../../domain/tilemap';

type Patch = { triangles:number[]; local:Map<number,Weights> };
export type GroundPaint = {height:number;color:number;tint:number};

// A shaded falloff on the dry side links adjoining tiles around the same vertex.
// The outer two edges of every sector have zero influence, so its neighbours on
// the other three corners of the primal face can choose a different module.
const shoulders:Record<DualKind,readonly [number,number]>={
  grass:[0,0], earth:[0x99683f,.88], road:[0xb8a56d,.56], water:[0,0],
  tip:[0x46735a,.9], bank:[0x407259,.88], inlet:[0x406451,.95], split:[0x5b7060,.9],
};

/** Split the actual GLB on its two centre loops, once per loaded kit.
 * Sector 0 starts at 00, sector 1 at 10, etc. Every frame is positively
 * oriented, with +u towards the next edge and +v towards the previous one.
 * The material UV and original vertex index survive the split.
 */
export class DualGroundTemplate {
  private readonly patches:Patch[]=Array.from({length:4},()=>({triangles:[],local:new Map()}));
  private readonly samples:{u:number;v:number;y:number;s:number;t:number}[];

  constructor(geometry:T.BufferGeometry) {
    const w=geometry.getAttribute('_cage_weight'),uv=geometry.getAttribute('uv');
    const p=geometry.getAttribute('position'),index=geometry.index;
    if(!w||w.itemSize!==4||!index||!uv||!p||p.count!==w.count||uv.count!==p.count)
      throw Error('地表母件缺少四角权重、UV 或索引');
    this.samples=Array.from({length:p.count},(_,i)=>({
      u:w.getY(i)+w.getZ(i),v:w.getZ(i)+w.getW(i),y:p.getY(i),s:uv.getX(i),t:uv.getY(i),
    }));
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
        patch.local.set(id,bindSquare(T.MathUtils.clamp(a,0,1),T.MathUtils.clamp(b,0,1)));
      }
    }
    if(this.patches.some(p=>!p.triangles.length))throw Error('地表母件未覆盖四个对偶扇区');
  }

  /** One batched grass mesh. Reuse the centre seams by source index to keep
   * smooth normals and exactly the authored triangle count per dry face. */
  build(tiles:readonly DualTile[],paint:ReadonlyMap<string,GroundPaint>){
    const positions:number[]=[],uv:number[]=[],colors:number[]=[],indices:number[]=[];
    const remap=new Map<string,Int32Array>();
    const color=new T.Color(),rim=new T.Color();
    for(const tile of tiles) {
      const [hue,amount]=shoulders[tile.kind];
      rim.setHex(hue);
      for(const [i,sector] of tile.sectors.entries()){
        if(tile.states[i]==='pool')continue;
        const id=key(sector.tile),base=paint.get(id)!;
        const patch=this.patches[sector.corner];
        let ids=remap.get(id);
        if(!ids){
          ids=new Int32Array(this.samples.length).fill(-1);
          remap.set(id,ids);
        }
        for(const [source,w] of patch.local){
          if(ids[source]!==-1)continue;
          const p=mapSquare(w,sector.points),sample=this.samples[source];
          ids[source]=positions.length/3;
          positions.push(p.x,base.height+sample.y,p.z);
          uv.push(sample.s,sample.t);
          const influence=tile.states[i]==='dug'?.25:1;
          color.setHex(base.color).multiplyScalar(base.tint).lerp(rim,w[0]*amount*influence);
          colors.push(color.r,color.g,color.b);
        }
        for(const source of patch.triangles)indices.push(ids[source]);
      }
    }
    const geom=new T.BufferGeometry();
    geom.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    return geom;
  }
}
