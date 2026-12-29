import * as T from 'three/webgpu';
import {coastModelUrl} from './coastModelUrl';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export const modelIds=['ground','bank_straight','bank_concave','bank_convex','bank_steps','bank_ladder','lamp','moss','desk','pail'] as const;
export type ModelId=typeof modelIds[number];
type Asset = {geometry:T.BufferGeometry; material:T.Material|T.Material[]; relative:T.Matrix4};

// One instanced mesh per silhouette. Curved blades and cupped flowers use
// opaque faces so they also cast stable shadows on the compatibility backend.
function foliage(flower:boolean) {
  const points:number[]=[],indices:number[]=[];
  const count=flower?6:5;
  for(let i=0;i<count;i++){
    const theta=i*(flower?Math.PI/3:2.4),c=Math.cos(theta),s=Math.sin(theta);
    const add=(r:number,h:number,w=0)=>{
      points.push(c*r-s*w,h,s*r+c*w);return points.length/3-1;
    };
    const h=flower?.14:.62+.33*Math.cos(i*4.36);
    const r=flower?.36:.18+.136*i;
    const a=add(0,0),b=add(r*.55,h*.71,flower?.15:.086),d=add(r*.55,h*.71,flower?-.15:-.086);
    const tip=add(r,h);
    indices.push(a,b,d,d,b,tip);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setIndex(indices);g.computeVertexNormals();return g;
}

// Low, asymmetric cap stone with an undercut, chipped shoulder and a moss-catching top.
function basalt(){
  const p:number[]=[],f:number[]=[];
  const outline=[[-.5,-.14],[-.24,-.42],[.19,-.46],[.43,-.27],[.49,.1],[.2,.46],[-.16,.39],[-.47,.22]];
  for(const [s,h,shift] of [[.87,-.51,0],[1,.06,0],[.85,.32,-.04],[.49,.49,-.073]]){
    outline.forEach(([x,z],n)=>p.push(x*s+shift,h+.058*Math.sin(n*5.1),z*s+.012*Math.sin(n*1.9)));
  }
  for(let i=0;i<8;i++){
    const j=(i+1)%8;
    for(let k=0;k<24;k+=8)f.push(i+k,i+k+8,j+k,j+k,i+k+8,j+k+8);
    if(i>0&&i<7)f.push(0,i,i+1,24,24+i+1,24+i);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setIndex(f);g.computeVertexNormals();return g;
}

export class CoastAssets {
  private readonly library=new Map<ModelId,Asset[]>();
  readonly tuft=foliage(false);
  readonly blossom=foliage(true);
  readonly cube=new T.BoxGeometry();
  readonly stone=basalt();
  readonly rock=new T.DodecahedronGeometry(.5,0);
  readonly ball=new T.IcosahedronGeometry(.5,1);
  readonly bar=new T.CylinderGeometry(.5,.5,1,8);
  readonly cone=new T.ConeGeometry(.5,1,9);
  readonly ring=new T.TorusGeometry(.45,.022,5,28);
  readonly shade=new T.MeshStandardMaterial({roughness:.94,flatShading:true});
  readonly leaves=new T.MeshStandardMaterial({roughness:.94,flatShading:true,side:T.DoubleSide});
  readonly light=new T.MeshBasicMaterial();
  private readonly materials=new Map<number,T.MeshStandardMaterial>();
  material(color:number) {
    let m=this.materials.get(color);
    if(!m){ m=new T.MeshStandardMaterial({color,roughness:.82});this.materials.set(color,m); }
    return m;
  }
  async load(ids:readonly ModelId[]=modelIds,read?:(id:ModelId)=>Promise<T.Object3D>) {
    const loader=new GLTFLoader();
    for(const id of ids) {
      if(this.library.has(id))continue;
      const scene=read?await read(id):(await loader.loadAsync(coastModelUrl(id))).scene;
      scene.updateMatrixWorld();
      const pieces:Asset[]=[];
      scene.traverse(o=>{
        const mesh=o as T.Mesh;
        if(mesh.isMesh)pieces.push({geometry:mesh.geometry,material:mesh.material,relative:mesh.matrixWorld.clone()});
      });
      if(!pieces.length)throw Error('模型缺少网格 '+id);
      this.library.set(id,pieces);
    }
  }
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
    this.shade.dispose();this.leaves.dispose();this.light.dispose();
    this.materials.forEach(m=>m.dispose());
    for(const g of [this.tuft,this.blossom,this.cube,this.stone,this.rock,this.ball,this.bar,this.cone,this.ring])g.dispose();
  }
}

/** Batch static transforms per geometry. A terrain rebuild never disposes shared GLB buffers. */
export class Batch {
  private groups=new Map<T.BufferGeometry,{
    mat:T.Material|T.Material[]; data:{pose:T.Matrix4;tint:number}[];
  }>();
  private cursor=new T.Object3D();
  private baseY=0;
  constructor(private readonly kit:CoastAssets) {}
  /** Lift an entire rigid prop without changing its pivot or internal component transforms. */
  atHeight(y:number,draw:()=>void){
    const previous=this.baseY;
    this.baseY+=y;
    try{draw();}finally{this.baseY=previous;}
  }
  private put(g:T.BufferGeometry,mat:T.Material|T.Material[],pose:T.Matrix4,tint:number) {
    let batch=this.groups.get(g);
    if(!batch){batch={mat,data:[]};this.groups.set(g,batch);}
    batch.data.push({pose,tint});
  }
  private pose(x:number,y:number,z:number,w:number,h:number,d:number,ry:number,rz:number,rx:number) {
    this.cursor.position.set(x,y+this.baseY,z);this.cursor.scale.set(w,h,d);
    this.cursor.rotation.set(rx,ry,rz,'YXZ');this.cursor.updateMatrix();
    return this.cursor.matrix.clone();
  }
  draw(g:T.BufferGeometry,color:number,x:number,y:number,z:number,
    w=1,h=1,d=1,ry=0,rz=0,rx=0) {
    const mat=g===this.kit.tuft||g===this.kit.blossom?this.kit.leaves:this.kit.shade;
    this.put(g,mat,this.pose(x,y,z,w,h,d,ry,rz,rx),color);
  }
  box(color:number,x:number,y:number,z:number,w:number,h:number,d:number,ry=0,rz=0,rx=0) {
    this.draw(this.kit.cube,color,x,y,z,w,h,d,ry,rz,rx);
  }
  model(id:ModelId,x:number,y:number,z:number,ry=0,w=1,h=1,d=1,tint=0xffffff){
    const pose=this.pose(x,y,z,w,h,d,ry,0,0);
    for(const a of this.kit.parts(id))this.put(a.geometry,a.material,pose.clone().multiply(a.relative),tint);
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
