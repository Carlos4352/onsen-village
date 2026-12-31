import * as T from 'three/webgpu';
import {clear} from './shapes';
import {Jet} from './jet';

type V=T.Vector3;

// Only the exposed vent and a releasing spring emit vapour. The softened
// density field is shared by every wisp and contains no light or shadow.
function vapor(){
  const n=64,rgba=new Uint8Array(n*n*4).fill(255);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=(x+.5)/n*2-1,v=(y+.5)/n*2-1;
    const bend=u+.12*Math.sin(4*v+1.1)+.04*Math.cos(11*v+3*u);
    const radius=1.32*bend*bend+v*v;
    const lobe=.87+.08*Math.sin(8*u-6*v)+.05*Math.cos(13*v+3*u);
    rgba[(y*n+x)*4+3]=Math.round(255*Math.max(0,1-radius)**2*lobe);
  }
  const map=new T.DataTexture(rgba,n,n);
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;
  return new T.SpriteMaterial({map,color:0xfffaec,transparent:true,depthWrite:false,opacity:.32});
}

export class Water {
  private readonly motion:((t:number)=>void)[]=[];

  private readonly effects=new T.Group();
  private readonly springs=new Map<number,Jet>();
  private mist?:T.SpriteMaterial;
  private readonly spray=new T.MeshStandardMaterial({
    vertexColors:true,roughness:.22,transparent:true,depthWrite:false,opacity:.83,emissive:0x236b70
  });

  constructor(private root:T.Group,private water:T.Material){}

  private layer(){
    if(!this.effects.parent)this.root.add(this.effects);
    return this.effects;
  }

  steam(at:V,scale:number){
    this.wisps(this.layer(),at,scale,6);
  }

  private wisps(parent:T.Group,at:V,scale:number,count:number){
    const mist=this.mist??=vapor();
    const wisps=Array.from({length:count},()=>new T.Sprite(mist));
    parent.add(...wisps);
    this.motion.push(t=>{
      for(const [i,wisp] of wisps.entries()){
        const f=(t*.67+i/wisps.length)%1;
        const a=at.x*3+at.z+i*2.4+f*2.5;
        const spread=scale*(.022+.115*f);
        wisp.position.set(at.x+spread*Math.cos(a)+.106*scale*f*f,
          at.y+scale*(.035+.79*f),at.z+spread*Math.sin(a));
        const size=scale*(.14+.31*f)*Math.sin(f*Math.PI)**.62;
        wisp.scale.set(size,size*1.63,1);
      }
    });
  }

  /** Weak vents remain short at every point in the pulse, including still mode. */
  jet(at:V,height:number,width:number){
    const jet=new Jet(at,this.spray,{height,width});
    this.layer().add(jet.root);
    this.motion.push(t=>jet.tick(t));
  }

  /** Register once per terrain rebuild. at is the vent at the pit floor,
   * surfaceY is the current absolute water height, radiusM is free wall clearance. */
  spring(id:number,at:V,surfaceY:number,flowLPerMinute:number,radiusM=.4){
    if(!this.springs.has(id)){
      const jet=new Jet(at,this.spray,{id,radius:radiusM,foam:this.water});
      this.springs.set(id,jet);
      this.layer().add(jet.root);
      this.motion.push(t=>jet.tick(t));
      this.wisps(jet.root,new T.Vector3(-.06,.02,.03),.92,3);
    }
    this.level(id,surfaceY,flowLPerMinute);
  }

  level(id:number,surfaceY:number,flowLPerMinute:number){
    this.springs.get(id)?.level(surfaceY,flowLPerMinute);
  }

  tick(time:number){
    for(const apply of this.motion)apply(time);
  }

  reset(){
    this.motion.length=0;
    this.springs.clear();
    // Scenery clears all meshes before resetting. Standalone callers may reset directly.
    if(this.effects.parent){
      clear(this.effects);this.effects.removeFromParent();
    }else this.effects.clear();
  }

  dispose(){
    this.reset();this.spray.dispose();this.mist?.map?.dispose();this.mist?.dispose();this.mist=undefined;
  }
}
