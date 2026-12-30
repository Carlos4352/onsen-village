import {Color,MathUtils,type BufferGeometry} from 'three/webgpu';
import type {CoastView} from '../../domain/coast';
import type {Vec2} from '../../domain/types';
import type {Batch} from './coastAssets';

type Flag=readonly Vec2[];
type Foot={x:number;z:number;radius:number};
type Block={flags:Flag[];feet:Foot[]};
const at=(x:number,z:number)=>Math.floor(x)+Math.floor(z)*65536;

// Distance to the actual footprint of a flagstone, including shortened boards
// approaching a rigid ladder. A shared edge or a T junction gets a single wash.
function distance(x:number,z:number,p:Flag){
  let inside=false,nearest=Infinity;
  for(let i=0;i<p.length;i++){
    const a=p[i],b=p[(i+1)%p.length],dx=b.x-a.x,dz=b.z-a.z,u=x-a.x,v=z-a.z;
    const k=MathUtils.clamp((dx*u+dz*v)/(dx*dx+dz*dz||1),0,1);
    nearest=Math.min(nearest,(u-dx*k)**2+(v-dz*k)**2);
    if((a.z>z)!==(b.z>z)&&u<dx*v/dz)inside=!inside;
  }
  return inside?0:Math.sqrt(nearest);
}

/** Paint the dry side only. Save the clean colours before every wash so an
 * incremental update can erase a road or a decoration without a residual rim.
 * Geometry, tangents, indices and UVs remain those of the A01 assembly. */
export class LawnDetail {
  private clean?:Float32Array;
  restore(mesh?:BufferGeometry) {
    if(mesh&&this.clean)mesh.getAttribute('color').array.set(this.clean);
  }
  apply(mesh:BufferGeometry,view:CoastView,flags:readonly Flag[],batch:Batch) {
    const pos=mesh.getAttribute('position'),rgb=mesh.getAttribute('color');
    if(!this.clean||this.clean.length!==rgb.array.length)this.clean=new Float32Array(rgb.array.length);
    this.clean.set(rgb.array);
    rgb.needsUpdate=true;
    if(!flags.length&&!view.lamps.length)return;
    const bins=new Map<number,Block>();
    function cover(x0:number,z0:number,x1:number,z1:number,add:(b:Block)=>void) {
      for(let z=Math.floor(z0);z<=z1;z++)for(let x=Math.floor(x0);x<=x1;x++){
        const id=at(x,z);
        if(!bins.has(id))bins.set(id,{flags:[],feet:[]});
        add(bins.get(id)!);
      }
    }
    for(const p of flags){
      const xs=p.map(q=>q.x),zs=p.map(q=>q.z);
      cover(Math.min(...xs)-.26,Math.min(...zs)-.26,Math.max(...xs)+.26,Math.max(...zs)+.26,b=>b.flags.push(p));
    }
    for(const t of view.lamps){
      const {x,z}=view.grid.center(t);
      const radius=['pine','hydrangea','rockery','bamboo','basin'].includes(t.decoration)?.62:.38;
      cover(x-radius,z-radius,x+radius,z+radius,b=>b.feet.push({x,z,radius}));
    }
    const color=new Color(),soil=new Color(0xc0884c),moss=new Color(0x205738);
    const blend=new Float32Array(pos.count);
    for(let i=0;i<pos.count;i++){
      if(Math.abs(pos.getY(i)+.04)>1e-5)continue;
      const x=pos.getX(i),z=pos.getZ(i),bin=bins.get(at(x,z));
      if(!bin)continue;
      let d=Infinity,shade=0;
      for(const p of bin.flags)d=Math.min(d,distance(x,z,p));
      for(const p of bin.feet){
        const r=Math.hypot(x-p.x,z-p.z)/p.radius;
        shade=Math.max(shade,1-MathUtils.smoothstep(r,0,1));
      }
      // Amber bedding peeks out beneath each slab. Moss darkens towards the
      // stem, leaving the lit side of a shrub well defined on the low preset.
      const irregular=.023*Math.sin(x*23+z*16)+.027*Math.sin(z*13-x*8+view.seed);
      const dirt=1-MathUtils.smoothstep(d+irregular,.03,.135);
      blend[i]=dirt;
      color.fromBufferAttribute(rgb,i).lerp(moss,shade*.72).lerp(soil,dirt)
        .multiplyScalar((.69+.31*MathUtils.smoothstep(d,0,.09))*(1-.24*shade));
      rgb.setXYZ(i,color.r,color.g,color.b);
    }
    if(!flags.length)return;
    // Follow the 50% contour through the triangles, even at clipped corners.
    // Clover sprays make a scalloped silhouette only where grass meets stone.
    const index=mesh.index!,edge=(a:number,b:number)=>{
      const k=(.5-blend[a])/(blend[b]-blend[a]);
      return {x:MathUtils.lerp(pos.getX(a),pos.getX(b),k),z:MathUtils.lerp(pos.getZ(a),pos.getZ(b),k)};
    };
    for(let i=0;i<index.count;i+=3){
      let a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
      const l=blend[a]>.5,m=blend[b]>.5,n=blend[c]>.5;
      if(l===m&&m===n)continue;
      if(l===m)[a,c]=[c,a];else if(l===n)[a,b]=[b,a];
      const p=edge(a,b),q=edge(a,c);
      const length=Math.hypot(p.x-q.x,p.z-q.z);
      if(length<.019)continue;
      const count=Math.ceil(length/.061);
      for(let j=0;j<count;j++){
        const t=(j+.5)/count,x=p.x+(q.x-p.x)*t,z=p.z+(q.z-p.z)*t;
        // Grow in short patches with bare gaps. Never trace the full road.
        const k=Math.sin(x*62+z*41+view.seed),s=.439+.152*k;
        if(Math.sin(12*x+21*z)+.68*Math.cos(31*x-7*z)+.4*k<.18)continue;
        batch.herb('clover',k>.52?0xc9e591:0x92c486,x+.024*k,-.039,z+.02*Math.sin(x*83),s,s,s,x*18-z*35);
      }
    }
  }
}
