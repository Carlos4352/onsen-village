import * as T from 'three/webgpu';
import {botanicalMesh,type Plant} from './garden/botany';
import {coastModelUrl} from './coastModelUrl';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export const modelIds=['ground','duo_corner','bank_straight','bank_concave','bank_convex','bank_steps','bank_ladder','lamp','moss','desk','pail',
  'c01','c02','c03','c04','c05','c06','c07','c14','g01','g02','g03','g04','g05','g06','g07','g08','g09','g10'] as const;
export type ModelId=typeof modelIds[number];
const meadow={tuft:'c01',cream:'c02',gold:'c03',clover:'c14'} as const;
type Asset = {geometry:T.BufferGeometry; material:T.Material|T.Material[]; relative:T.Matrix4};

// Low, asymmetric cap stone with an undercut, chipped shoulder and a moss-catching top.
function basalt(){
  const p:number[]=[],f:number[]=[],colors:number[]=[];
  const outline=[[-.5,-.14],[-.24,-.42],[.19,-.46],[.43,-.27],[.49,.1],[.2,.46],[-.16,.39],[-.47,.22]];
  for(const [s,h,shift,k] of [[.87,-.51,0,.32],[1,.06,0,.74],[.91,.316,-.04,.91],[.74,.444,-.067,1.09],[.46,.49,-.073,1.18]]){
    outline.forEach(([x,z],n)=>{
      p.push(x*s+shift,h+.044*Math.sin(n*5.1),z*s+.019*Math.sin(n*1.9));
      const u=k*(1+.09*Math.sin(n*4.1));
      colors.push(u,u*.985,u*(h>0?.91:1.16));
    });
  }
  for(let i=0;i<8;i++){
    const j=(i+1)%8;
    for(let k=0;k<32;k+=8)f.push(i+k,i+k+8,j+k,j+k,i+k+8,j+k+8);
    if(i>0&&i<7)f.push(0,i,i+1,32,32+i+1,32+i);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(f);g.computeVertexNormals();return g;
}

export class CoastAssets {
  private readonly library=new Map<ModelId,Asset[]>();
  private readonly plants=new Map<Plant,T.BufferGeometry>();
  readonly mineral=new T.MeshStandardMaterial({vertexColors:true,roughness:.79});
  readonly botanical=new T.MeshStandardMaterial({vertexColors:true,roughness:.91,side:T.DoubleSide});
  foliage(name:Plant){
    let mesh=this.plants.get(name);
    if(!mesh){mesh=botanicalMesh(name);this.plants.set(name,mesh);}
    return mesh;
  }
  get tuft(){return this.foliage('tuft');}
  get blossom(){return this.foliage('cream');}
  readonly cube=new T.BoxGeometry();
  readonly stone=basalt();
  readonly rock=new T.DodecahedronGeometry(.5,0);
  readonly ball=new T.IcosahedronGeometry(.5,1);
  readonly bar=new T.CylinderGeometry(.5,.5,1,8);
  readonly cone=new T.ConeGeometry(.5,1,9);
  readonly ring=new T.TorusGeometry(.45,.022,5,28);
  readonly shade=new T.MeshStandardMaterial({roughness:.94,flatShading:true});
  private readonly materials=new Map<number,T.MeshStandardMaterial>();
  material(color:number) {
    let m=this.materials.get(color);
    if(!m){ m=new T.MeshStandardMaterial({color,roughness:.82});this.materials.set(color,m); }
    return m;
  }
  async load(ids:readonly ModelId[]=modelIds,read?:(id:ModelId)=>Promise<T.Object3D>) {
    const loader=new GLTFLoader();
    const queue=[...new Set(ids)].filter(id=>!this.library.has(id));
    const next=async(id:ModelId)=>{
      const scene=read?await read(id):(await loader.loadAsync(coastModelUrl(id))).scene;
      scene.updateMatrixWorld();
      const pieces:Asset[]=[];
      scene.traverse(o=>{
        const mesh=o as T.Mesh;
        if(mesh.isMesh)pieces.push({geometry:mesh.geometry,material:mesh.material,relative:mesh.matrixWorld.clone()});
      });
      if(!pieces.length)throw Error('模型缺少网格 '+id);
      this.library.set(id,pieces);
    };
    // Overlap reads without decoding every atlas at the same time.
    const pending=queue.values();
    await Promise.all(Array.from({length:Math.min(4,queue.length)},async()=>{
      for(const id of pending)await next(id);
    }));
  }
  has(id:ModelId){return this.library.has(id);}
  parts(id:ModelId){return this.library.get(id)!;}
  model(id:ModelId){
    const group=new T.Group();
    for(const part of this.parts(id)){
      const m=new T.Mesh(part.geometry,part.material);
      m.castShadow=m.receiveShadow=true;m.applyMatrix4(part.relative);group.add(m);
    }
    return group;
  }
  dispose() {
    const textures=new Set<T.Texture>(),materials=new Set<T.Material>(),geometries=new Set<T.BufferGeometry>();
    for(const parts of this.library.values())for(const {geometry,material} of parts){
      geometries.add(geometry);
      for(const mat of Array.isArray(material)?material:[material])materials.add(mat);
    }
    this.library.clear();
    for(const g of geometries)g.dispose();
    for(const mat of materials){
      for(const item of Object.values(mat))if(item instanceof T.Texture)textures.add(item);
      mat.dispose();
    }
    for(const tex of textures){tex.dispose();if(tex.image instanceof ImageBitmap)tex.image.close();}
    this.shade.dispose();this.botanical.dispose();this.mineral.dispose();
    this.plants.forEach(g=>g.dispose());this.plants.clear();
    this.materials.forEach(m=>m.dispose());
    for(const g of [this.cube,this.stone,this.rock,this.ball,this.bar,this.cone,this.ring])g.dispose();
  }
}

/** Batch static transforms per geometry. A terrain rebuild never disposes shared GLB buffers. */
export class Batch {
  private groups=new Map<T.BufferGeometry,{
    mat:T.Material|T.Material[]; data:{pose:T.Matrix4;tint:number}[];
  }>();
  private cursor=new T.Object3D();
  constructor(private readonly kit:CoastAssets) {}
  private put(g:T.BufferGeometry,mat:T.Material|T.Material[],pose:T.Matrix4,tint:number) {
    let batch=this.groups.get(g);
    if(!batch){batch={mat,data:[]};this.groups.set(g,batch);}
    batch.data.push({pose,tint});
  }
  private pose(x:number,y:number,z:number,w:number,h:number,d:number,ry:number,rz:number,rx:number) {
    this.cursor.position.set(x,y,z);this.cursor.scale.set(w,h,d);
    this.cursor.rotation.set(rx,ry,rz,'YXZ');this.cursor.updateMatrix();
    return this.cursor.matrix.clone();
  }
  draw(g:T.BufferGeometry,color:number,x:number,y:number,z:number,
    w=1,h=1,d=1,ry=0,rz=0,rx=0) {
    const mat=g===this.kit.stone?this.kit.mineral:g.hasAttribute('color')?this.kit.botanical:this.kit.shade;
    this.put(g,mat,this.pose(x,y,z,w,h,d,ry,rz,rx),color);
  }
  box(color:number,x:number,y:number,z:number,w:number,h:number,d:number,ry=0,rz=0,rx=0) {
    this.draw(this.kit.cube,color,x,y,z,w,h,d,ry,rz,rx);
  }
  model(id:ModelId,x:number,y:number,z:number,ry=0,w=1,h=1,d=1,tint=0xffffff){
    const pose=this.pose(x,y,z,w,h,d,ry,0,0);
    for(const a of this.kit.parts(id))this.put(a.geometry,a.material,pose.clone().multiply(a.relative),tint);
  }
  /** Runtime and terrain samples share UVs, colour multipliers and instance transforms.
   * A source capture deliberately omits the baked meshes from its kit. */
  herb(plant:keyof typeof meadow,tint:number,x:number,y:number,z:number,w:number,h:number,d:number,ry:number){
    const id=meadow[plant];
    if(this.kit.has(id))this.model(id,x,y,z,ry,w,h,d,tint);
    else this.draw(this.kit.foliage(plant),tint,x,y,z,w,h,d,ry);
  }
  build(root:T.Group) {
    for(const [g,{mat,data}] of this.groups){
      const inst=new T.InstancedMesh(g,mat,data.length);
      data.forEach(({pose,tint},i)=>{inst.setMatrixAt(i,pose);inst.setColorAt(i,new T.Color(tint));});
      inst.castShadow=inst.receiveShadow=true;
      root.add(inst);
    }
    this.groups.clear();
  }
}
export function clearInstances(root:T.Group) {
  root.traverse(o=>{if(o instanceof T.InstancedMesh)o.dispose();});
  root.clear();
}
