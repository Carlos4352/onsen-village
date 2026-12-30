// Read the vertex-colored, metre-scale, identity-transform collection GLBs.
// Recover individual source parts from coincident vertices (flat facets are split).
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {Vector3, Box3, Triangle} from 'three'
export const vec=(...args)=>new Vector3(...args)
export const centerOf=tri=>tri.getMidpoint(vec())
export const weldKey=v=>v.toArray().map(n=>Math.round(n*1e6)).join(',')
export function readAsset(bytes){
  if(bytes.toString('ascii',0,4)!=='glTF'||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('不是完整 GLB 2.0')
  const end=20+bytes.readUInt32LE(12), gltf=JSON.parse(bytes.subarray(20,end))
  const bin=bytes.subarray(end+8)
  const view=i=>{
    const v=gltf.bufferViews[i]
    return bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength)
  }
  function accessor(i){
    const a=gltf.accessors[i],v=gltf.bufferViews[a.bufferView]
    const k={VEC2:2,VEC3:3,VEC4:4,SCALAR:1}[a.type]
    const Typed={5126:Float32Array,5125:Uint32Array,5123:Uint16Array,5121:Uint8Array}[a.componentType]
    if(!Typed||!k||v.byteStride&&v.byteStride!==Typed.BYTES_PER_ELEMENT*k)throw Error('源件属性布局有变，需校准')
    return new Typed(bin.buffer,bin.byteOffset+(v.byteOffset||0)+(a.byteOffset||0),a.count*k)
  }
  return {gltf,view,accessor}
}
export async function loadHigh(file){
  const bytes=await readFile(file)
  const {gltf,accessor}=readAsset(bytes)
  if(gltf.nodes.some(n=>n.matrix||n.scale||n.translation||n.rotation))throw Error('源件须先应用模型变换')
  const bounds=new Box3(), parts=[],all=[]
  for(const mesh of gltf.meshes)for(const prim of mesh.primitives){
    const att=prim.attributes
    const xyz=accessor(att.POSITION), normal=accessor(att.NORMAL), rgb=accessor(att.COLOR_0)
    const ind=prim.indices===undefined?null:accessor(prim.indices)
    const mat=gltf.materials[prim.material].pbrMetallicRoughness
    if(mat.baseColorTexture||xyz.length!==rgb.length)throw Error('需原始线性 RGB 顶点色')
    const factor=vec().fromArray(mat.baseColorFactor??[1,1,1])
    const vertices=Array.from({length:xyz.length/3},(_,i)=>{
      const p=vec().fromArray(xyz,3*i);bounds.expandByPoint(p)
      return {index:i,p,n:vec().fromArray(normal,3*i),c:vec().fromArray(rgb,3*i).multiply(factor),key:weldKey(p)}
    })
    const parents=new Map()
    const root=x=>{
      if(!parents.has(x))parents.set(x,x)
      while(parents.get(x)!==x)x=parents.get(x)
      return x
    }
    const triangles=[]
    for(let i=0;i<(ind?.length??vertices.length);i+=3){
      const v=[0,1,2].map(k=>vertices[ind?ind[i+k]:i+k])
      const tri=new Triangle(...v.map(t=>t.p))
      if(tri.getArea()<1e-12)continue
      for(let k=1;k<3;k++)parents.set(root(v[k].key),root(v[0].key))
      const data={v,tri,n:tri.getNormal(vec()),roughness:mat.roughnessFactor??1}
      triangles.push(data);all.push(data)
    }
    const groups=new Map()
    for(const t of triangles){
      const key=root(t.v[0].key)
      if(!groups.has(key))groups.set(key,{triangles:[],bounds:new Box3(),points:new Map()})
      const piece=groups.get(key)
      piece.triangles.push(t)
      for(const v of t.v){piece.bounds.expandByPoint(v.p);piece.points.set(v.key,v.p)}
    }
    for(const part of groups.values()){
      part.center=part.bounds.getCenter(vec());part.size=part.bounds.getSize(vec())
      part.id=parts.length
      parts.push(part)
    }
  }
  return {parts,all,bounds,sha256:createHash('sha256').update(bytes).digest('hex')}
}

// Reconstruct smooth normals on the high-resolution bamboo / paper barrels.
// Do not merge disconnected hoops, caps, bindings or the flat timber sides.
// Angle weights avoid a diagonal bias when each quad was split in two.
export function smoothBarrels(id,high){
  const threshold=Math.cos(54*Math.PI/180)
  const tags=[]
  for(const part of high.parts){
    const k=part.id
    if(!(id==='G08'||id==='G10'&&(k>=1&&k<=31||k===37||k===38)))continue
    const faces=new Map()
    for(const f of part.triangles)for(const [i,v] of f.v.entries()){
      const a=f.v[(i+1)%3].p.clone().sub(v.p),b=f.v[(i+2)%3].p.clone().sub(v.p)
      if(!faces.has(v.key))faces.set(v.key,[])
      faces.get(v.key).push({normal:f.n,angle:a.angleTo(b)})
    }
    for(const f of part.triangles)f.v=f.v.map(v=>{
      const normal=vec()
      for(const a of faces.get(v.key))if(a.normal.dot(f.n)>threshold)normal.addScaledVector(a.normal,a.angle)
      return {...v,n:normal.normalize()}
    })
    tags.push(k)
  }
  return tags
}
