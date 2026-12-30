// Small single-primitive glTF writer for the tile kit. Preserve the Blender
// template's rest XZ, index order and _CAGE_WEIGHT in repeat bakes.
import { readFileSync,writeFileSync } from 'node:fs'
import { BufferGeometry,Float32BufferAttribute,Color,Vector3 } from 'three'

const file=id=>new URL('../public/assets/coast/'+id+'-lod1.glb',import.meta.url)
export class Mesh {
  pos=[]; uv=[]; paint=[]; colour=[]; index=[]; sweep=[]; seams=[]
  vertex(p,uv,paint,tint=0xffffff,weight=1) {
    this.pos.push(...p);this.uv.push(...uv);this.paint.push(...paint)
    this.colour.push(...new Color(tint).multiplyScalar(weight).toArray())
    return this.pos.length/3-1
  }
  quad(a,b,c,d) {this.index.push(a,b,c,a,c,d)}
}

export function ground() {
  const buf=readFileSync(file('ground')),end=20+buf.readUInt32LE(12)
  const doc=JSON.parse(buf.toString('utf8',20,end)),primitive=doc.meshes[0].primitives[0]
  function read(id,count) {
    const attr=doc.accessors[id],view=doc.bufferViews[attr.bufferView]
    const start=end+8+(view.byteOffset??0)+(attr.byteOffset??0)
    const out=[]
    for(let n=0;n<attr.count;n++)for(let k=0;k<count;k++){
      const p=start+n*(view.byteStride??count*4)+k*4
      out.push(attr.componentType===5125?buf.readUInt32LE(p):buf.readFloatLE(p))
    }
    return out
  }
  const mesh=new Mesh(),attr=primitive.attributes
  mesh.pos=read(attr.POSITION,3);mesh.uv=read(attr.TEXCOORD_0,2)
  mesh.index=read(primitive.indices,1);mesh.weights=read(attr._CAGE_WEIGHT,4)
  // Also flatten older GrassRest exports. Only a real change of elevation
  // may break the surface. Never bake individual tile shoulders into it.
  for(let i=0;i<mesh.pos.length;i+=3) {
    mesh.pos[i+1]=0
    mesh.paint.push(mesh.pos[i]+.5,mesh.pos[i+2]+.5)
    mesh.colour.push(1,1,1)
  }
  return mesh
}

export function write(id,mesh,maps,turn=0){
  const g=new BufferGeometry(),parts=[],views=[],accessors=[]
  const attr=(name,data,size)=>g.setAttribute(name,new Float32BufferAttribute(data,size))
  const reliefUV=id==='ground'?1:undefined
  attr('position',mesh.pos,3);attr('uv',reliefUV?mesh.paint:mesh.uv,2)
  g.setIndex(mesh.index);g.computeVertexNormals()
  const normal=g.attributes.normal
  for(const [a,b] of mesh.seams){
    const v=new Vector3().fromBufferAttribute(normal,a).add(new Vector3().fromBufferAttribute(normal,b)).normalize()
    normal.setXYZ(a,v.x,v.y,v.z);normal.setXYZ(b,v.x,v.y,v.z)
  }
  g.computeTangents()
  let bytes=0
  function append(payload,target) {
    const index=views.push({buffer:0,byteOffset:bytes,byteLength:payload.length,target})-1
    const padding=Buffer.alloc((4-payload.length%4)%4)
    parts.push(payload,padding);bytes+=payload.length+padding.length
    return index
  }
  function attribute(data,size,bounds=false) {
    if(!data.every(Number.isFinite)||size>1&&data.length*3!==mesh.pos.length*size)throw Error('无效顶点属性 '+id)
    const indexed=size===1
    const values=indexed?new Uint32Array(data):new Float32Array(data)
    const view=append(Buffer.from(values.buffer),indexed?34963:34962)
    const a={bufferView:view,componentType:indexed?5125:5126,count:values.length/size,
      type:['','SCALAR','VEC2','VEC3','VEC4'][size]}
    if(bounds) {
      g.computeBoundingBox()
      a.min=g.boundingBox.min.toArray();a.max=g.boundingBox.max.toArray()
    }
    return accessors.push(a)-1
  }
  const attributes={POSITION:attribute(mesh.pos,3,true),NORMAL:attribute(g.attributes.normal.array,3),
    TANGENT:attribute(g.attributes.tangent.array,4),TEXCOORD_0:attribute(mesh.uv,2),TEXCOORD_1:attribute(mesh.paint,2)}
  if(mesh.colour.length)attributes.COLOR_0=attribute(mesh.colour,3)
  if(mesh.weights)attributes._CAGE_WEIGHT=attribute(mesh.weights,4)
  if(mesh.sweep.length)attributes._SWEEP=attribute(mesh.sweep,3)
  const primitive={attributes,indices:attribute(mesh.index,1),material:0}
  const nodes=[{name:id==='ground'?'GrassRest':id,mesh:0}]
  if(id.startsWith('bank_')) {
    nodes[0].children=[1,2]
    nodes.push({name:id+'__CONNECT_A',translation:[-.5,0,0],rotation:[0,1,0,0]},
      {name:id+'__CONNECT_B',translation:turn?[0,0,.5*turn]:[.5,0,0],
        rotation:turn?[0,-turn*Math.SQRT1_2,0,Math.SQRT1_2]:[0,0,0,1]})
  }
  const images=maps.map((map,i)=>({name:['底色','切线法线','遮蔽与粗糙度'][i],bufferView:append(map),mimeType:'image/png'}))
  const doc={asset:{version:'2.0',generator:'BOR · art-source/bake-tiles.mjs'},scenes:[{nodes:[0]}],scene:0,nodes,
    meshes:[{primitives:[primitive]}],materials:[{name:id==='ground'?'草皮与土层':'汤石与杉木',
      pbrMetallicRoughness:{baseColorFactor:id==='ground'?[...new Color(0x69b943).toArray(),1]:undefined,
        baseColorTexture:{index:0,texCoord:1},metallicRoughnessTexture:{index:2,texCoord:reliefUV},metallicFactor:0},
      normalTexture:{index:1,texCoord:reliefUV},occlusionTexture:{index:2,texCoord:reliefUV}}],
    samplers:[{wrapS:10497,wrapT:10497,magFilter:9729,minFilter:9987}],
    images,textures:images.map((_,source)=>({source,sampler:0})),
    buffers:[{byteLength:bytes}],bufferViews:views,accessors}
  const json=Buffer.from(JSON.stringify(doc))
  const head=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)])
  const word=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b}
  const out=Buffer.concat([Buffer.from('glTF'),word(2),word(28+head.length+bytes),
    word(head.length),Buffer.from('JSON'),head,word(bytes),Buffer.from('BIN\0'),...parts])
  writeFileSync(file(id),out);console.log(id,mesh.pos.length/3,'顶点',mesh.index.length/3,'三角面',out.length,'字节')
}
