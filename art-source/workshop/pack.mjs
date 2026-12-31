import {Box3} from 'three/webgpu'
import {crc32,deflateSync} from 'node:zlib'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {size} from './atlas.mjs'

const labels=['baseColor','normal','orm']
function word(x,be=false){
  const b=Buffer.alloc(4)
  be?b.writeUInt32BE(x):b.writeUInt32LE(x)
  return b
}
function pngChunk(type,bytes){
  const b=Buffer.concat([Buffer.from(type),bytes])
  return Buffer.concat([word(bytes.length,true),b,word(crc32(b),true)])
}
function png(rgb) {
  const stride=size*3
  const raw=Buffer.alloc((stride+1)*size)
  for(let y=0;y<size;y++){
    const offset=(stride+1)*y
    raw[offset]=1
    for(let x=0;x<stride;x++){
      const i=y*stride+x
      raw[offset+1+x]=rgb[i]-(x<3?0:rgb[i-3])
    }
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    pngChunk('IHDR',Buffer.concat([word(size,true),word(size,true),Buffer.from([8,2,0,0,0])])),
    pngChunk('IDAT',deflateSync(raw,{level:8})),pngChunk('IEND',Buffer.alloc(0))])
}
const pad=(bytes,fill=0)=>Buffer.concat([bytes,Buffer.alloc((4-bytes.length%4)%4,fill)])
function binary(models,images){
  const chunks=[],bufferViews=[],accessors=[],meshes=[],nodes=[]
  let length=0
  const add=(bytes,target)=>{
    const v={buffer:0,byteOffset:length,byteLength:bytes.byteLength,target}
    const chunk=pad(bytes)
    length+=chunk.length
    chunks.push(chunk)
    return bufferViews.push(v)-1
  }
  function attr(values,dim,bounds) {
    const isIndex=dim===1
    const bytes=isIndex?new Uint16Array(values):new Float32Array(values)
    const bufferView=add(Buffer.from(bytes.buffer),isIndex?34963:34962)
    return accessors.push({bufferView,type:isIndex?'SCALAR':'VEC'+dim,count:values.length/dim,
      componentType:isIndex?5123:5126,...bounds})-1
  }
  let row=0,x=0
  for(const {id,p,n,tris,charts,color,stats} of models){
    const positions=[],normals=[],uv=[],tangents=[],index=[],hues=[]
    if(images){
      const ids=new Map()
      for(const ch of charts)for(const f of ch.tris)for(const v of f){
        const a=v.p.toArray(),b=v.n.toArray(),t=[...v.t.toArray(),v.sign],u=[v.x/size,v.y/size]
        const key=[...a,...b,...t,...u].map(Math.fround).join(',')
        if(!ids.has(key)){
          ids.set(key,ids.size)
          positions.push(...a);normals.push(...b);tangents.push(...t);uv.push(...u)
        }
        index.push(ids.get(key))
      }
    }else{
      p.forEach((v,i)=>{
        positions.push(...v.toArray());normals.push(...n[i].toArray());hues.push(...color[i].toArray())
      })
      for(const face of tris)index.push(...face.ix)
    }
    if(positions.length/3>65535)throw Error(id+' 分件过大')
    const box=new Box3().setFromArray(positions)
    const attributes={
      POSITION:attr(positions,3,{min:box.min.toArray(),max:box.max.toArray()}),
      NORMAL:attr(normals,3),
    }
    if(images){
      attributes.TANGENT=attr(tangents,4)
      attributes.TEXCOORD_0=attr(uv,2)
    }else attributes.COLOR_0=attr(hues,3)
    const w=box.max.x-box.min.x
    if(x+w>4.3){x=0;row+=1.37}
    nodes.push({name:id,mesh:meshes.length,translation:[x-box.min.x,0,row]})
    meshes.push({name:id,primitives:[{attributes,indices:attr(index,1),material:0}],extras:{...stats,units:'m'}})
    x+=w+.14
  }
  const gltf={asset:{version:'2.0',generator:'BOR workshop | local high mesh transfer'},
    scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,meshes,accessors,bufferViews}
  if(images){
    gltf.images=images.map((b,i)=>({name:'workshop_'+labels[i],mimeType:'image/png',bufferView:add(b)}))
    gltf.samplers=[{magFilter:9729,minFilter:9987,wrapS:33071,wrapT:33071}]
    gltf.textures=images.map((_,source)=>({source,sampler:0}))
    gltf.materials=[{name:'Workshop',pbrMetallicRoughness:{baseColorTexture:{index:0},
      metallicRoughnessTexture:{index:2},metallicFactor:0,roughnessFactor:1},
      normalTexture:{index:1},occlusionTexture:{index:2}}]
  } else gltf.materials=[{name:'Workshop source',pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:.64}}]
  gltf.buffers=[{byteLength:length}]
  const json=pad(Buffer.from(JSON.stringify(gltf)),32)
  return Buffer.concat([Buffer.from('glTF'),word(2),word(28+json.length+length),word(json.length),
    Buffer.from('JSON'),json,word(length),Buffer.from('BIN\0'),...chunks])
}
export function pack(models,maps,output,assets){
  const images=maps.map(png)
  images.forEach((b,i)=>writeFileSync(join(output,labels[i]+'.png'),b))
  const glb=binary(models,images)
  writeFileSync(join(output,'workshop-high.glb'),binary(models))
  writeFileSync(join(output,'workshop-low.glb'),glb)
  writeFileSync(join(assets,'workshop.glb'),glb)
  console.log('已烘焙',models.length,'件',glb.length,'字节')
}
