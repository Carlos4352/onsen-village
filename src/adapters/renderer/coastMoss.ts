import * as T from 'three/webgpu';
import {variation} from '../../domain/tilemap';
import type {Visit} from '../../domain/coastGuests';
import type {Vec2} from '../../domain/types';
import type {CoastAssets} from './coastAssets';

// B01 faces +Z with feet at the local origin. B12 is a separate halo.
const mossScale=1.41,haloHeight=.576;
const tint=(seed:number,id:string)=>variation(seed,id)%2?0xffc465:0xadebda;
export function createMoss(kit:CoastAssets,seed:number,id:string){
  const spirit=kit.model('moss');
  const halo=new T.Mesh(kit.ring,kit.material(tint(seed,id)));
  halo.rotation.x=Math.PI/2;
  halo.position.y=haloHeight;
  halo.scale.setScalar(.24);
  spirit.add(halo);
  spirit.scale.setScalar(mossScale);
  return spirit;
}

type Pose={position:Vec2;y:number;yaw:number};
type Part={mesh:T.InstancedMesh;local:T.Matrix4;halo:boolean};

/** One draw per B01 mesh and one tinted B12 batch, independent of guest count. */
export class MossBatch {
  readonly root=new T.Group();
  private readonly parts:Part[]=[];
  private readonly heads=new Map<string,{x:number;y:number;z:number}>();
  private readonly pose=new T.Matrix4();
  private readonly world=new T.Matrix4();
  private readonly color=new T.Color();
  private capacity=0;
  constructor(private readonly kit:CoastAssets){}
  head(id:string){return this.heads.get(id);}
  private grow(count:number){
    this.dispose();
    this.capacity=Math.max(8,T.MathUtils.ceilPowerOfTwo(count));
    const model=createMoss(this.kit,0,'');
    model.updateMatrixWorld();
    for(const child of model.children){
      if(!(child instanceof T.Mesh))continue;
      const halo=child.geometry===this.kit.ring;
      const mesh=new T.InstancedMesh(child.geometry,halo?this.kit.material(0xffffff):child.material,this.capacity);
      mesh.castShadow=child.castShadow;mesh.receiveShadow=child.receiveShadow;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.parts.push({mesh,local:child.matrixWorld.clone(),halo});
      this.root.add(mesh);
    }
  }
  update(seed:number,guests:readonly Visit[],locate:(g:Visit)=>Pose){
    if(guests.length>this.capacity)this.grow(guests.length);
    this.heads.clear();
    this.root.visible=guests.length>0;
    guests.forEach((g,i)=>{
      const {position:{x,z},y,yaw}=locate(g);
      this.heads.set(g.id,{x,y:y+haloHeight*mossScale+.068,z});
      this.pose.makeRotationY(yaw).setPosition(x,y,z);
      for(const {mesh,local,halo} of this.parts){
        mesh.setMatrixAt(i,this.world.multiplyMatrices(this.pose,local));
        if(halo)mesh.setColorAt(i,this.color.setHex(tint(seed,g.id)));
      }
    });
    for(const {mesh} of this.parts){
      mesh.count=guests.length;
      // Dynamic instances may cross the entire island between frames.
      mesh.boundingSphere=null;
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
  }
  dispose(){
    for(const {mesh} of this.parts)mesh.dispose();
    this.parts.length=0;this.capacity=0;
    this.root.clear();this.heads.clear();
  }
}
