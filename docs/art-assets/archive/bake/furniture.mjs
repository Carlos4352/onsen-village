// Run with Node 22.15+ from any folder. Originals are read only.
import {crc32,deflateSync} from 'node:zlib'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {Box3} from 'three'
import {smoothBarrels,loadHigh,readAsset,vec,weldKey} from './furniture-source.mjs'
import {retopology} from './furniture-topology.mjs'
import {unwrap,project,size} from './furniture-project.mjs'

const base=fileURLToPath(new URL('../../../../本地交付/',import.meta.url))
const output=join(base,'低模烘焙'),maps=join(output,'furniture')
const labels={G06:'木长凳',G07:'朱伞',G08:'竹篱',G09:'汤旗',G10:'纸灯'}
const imageNames=['baseColor','normal','orm']
await mkdir(maps,{recursive:true})

function word(n,be=false){const b=Buffer.alloc(4);be?b.writeUInt32BE(n):b.writeUInt32LE(n);return b}
function pngChunk(name,data){
  const body=Buffer.concat([Buffer.from(name),data])
  return Buffer.concat([word(data.length,true),body,word(crc32(body),true)])
}
function rgbPng(rgb){
  const rows=Buffer.alloc(size*(size*3+1))
  for(let i=0;i<size;i++)rgb.copy(rows,i*(size*3+1)+1,i*size*3,(i+1)*size*3)
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    pngChunk('IHDR',Buffer.concat([word(size,true),word(size,true),Buffer.from([8,2,0,0,0])])),
    pngChunk('IDAT',deflateSync(rows,{level:9})),pngChunk('IEND',Buffer.alloc(0))])
}
function pad(bytes,fill=0){return Buffer.concat([bytes,Buffer.alloc((4-bytes.length%4)%4,fill)])}
function makeGLB(id,data,pngs,high){
  const name=id+' '+labels[id],parts=[],bufferViews=[],accessors=[]
  let length=0
  function add(b,target){
    const entry={buffer:0,byteOffset:length,byteLength:b.byteLength,target}
    const chunk=pad(b);length+=chunk.length;parts.push(chunk)
    return bufferViews.push(entry)-1
  }
  function attr(a,type,bounds){
    const isIndex=type==='SCALAR'
    const bufferView=add(Buffer.from(a.buffer,a.byteOffset,a.byteLength),isIndex?34963:34962)
    return accessors.push({bufferView,type,count:a.length/(isIndex?1:+type.at(-1)),componentType:isIndex?5123:5126,...bounds})-1
  }
  const index=[],verts=new Map(),P=[],N=[],T=[],U=[]
  for(let i=0;i<data.positions.length/3;i++){
    const a=data.positions.subarray(i*3,i*3+3),b=data.normals.subarray(i*3,i*3+3)
    const c=data.tangents.subarray(i*4,i*4+4),d=data.uv.subarray(i*2,i*2+2)
    const key=[...a,...b,...c,...d].join(',')
    if(!verts.has(key)){
      verts.set(key,verts.size);P.push(...a);N.push(...b);T.push(...c);U.push(...d)
    }
    index.push(verts.get(key))
  }
  const box=new Box3().setFromArray(P)
  const attributes={
    POSITION:attr(new Float32Array(P),'VEC3',{min:box.min.toArray(),max:box.max.toArray()}),
    NORMAL:attr(new Float32Array(N),'VEC3'),TANGENT:attr(new Float32Array(T),'VEC4'),
    TEXCOORD_0:attr(new Float32Array(U),'VEC2')
  }
  const indices=attr(new Uint16Array(index),'SCALAR')
  const images=pngs.map((b,i)=>({name:id+'_'+imageNames[i],mimeType:'image/png',bufferView:add(b)}))
  const gltf={
    asset:{version:'2.0',generator:'BOR furniture / high-to-low CPU projection'},
    scene:0,scenes:[{nodes:[0]}],nodes:[{name,mesh:0}],
    meshes:[{name,primitives:[{attributes,indices,material:0}],extras:{sourceSHA256:high.sha256,normalConvention:'OpenGL +Y',units:'m'}}],
    buffers:[{byteLength:length}],bufferViews,accessors,images,
    samplers:[{magFilter:9729,minFilter:9987,wrapS:33071,wrapT:33071}],
    textures:images.map((_,source)=>({source,sampler:0})),
    materials:[{name:name+' · 烘焙',pbrMetallicRoughness:{
      baseColorTexture:{index:0,texCoord:0},metallicRoughnessTexture:{index:2,texCoord:0},metallicFactor:0,roughnessFactor:1
    },normalTexture:{index:1,texCoord:0,scale:1},occlusionTexture:{index:2,texCoord:0}}]
  }
  const json=pad(Buffer.from(JSON.stringify(gltf)),32)
  return Buffer.concat([Buffer.from('glTF'),word(2),word(28+json.length+length),word(json.length),
    Buffer.from('JSON'),json,word(length),Buffer.from('BIN\0'),...parts])
}
function check(bytes,high,images){
  const {gltf:g,view,accessor}=readAsset(bytes)
  const primitive=g.meshes[0].primitives[0],atts=primitive.attributes
  const I=accessor(primitive.indices),P=accessor(atts.POSITION),N=accessor(atts.NORMAL),U=accessor(atts.TEXCOORD_0),T=accessor(atts.TANGENT)
  const validate=(ok,msg)=>{if(!ok)throw Error(msg)}
  validate(!g.extensionsRequired&&g.images.every((img,i)=>view(img.bufferView).equals(images[i])),'贴图回读失败')
  validate(I.length%3===0&&I.length/3<1000&&U.every(u=>u>=0&&u<=1),'面数或 UV 越界')
  const keys=[]
  let orthogonality=0
  for(let i=0;i<P.length/3;i++){
    const n=vec().fromArray(N,i*3),t=vec().fromArray(T,i*4)
    orthogonality=Math.max(orthogonality,Math.abs(n.dot(t)),Math.abs(1-t.length()),Math.abs(1-n.length()))
    keys.push(weldKey(vec().fromArray(P,i*3)))
    validate(Math.abs(T[4*i+3])===1,'切线手性异常')
  }
  validate(orthogonality<1e-5,'切线框架异常')
  const edges=new Map()
  for(let i=0;i<I.length;i+=3){
    const ids=[I[i],I[i+1],I[i+2]]
    const [a,b,c]=ids.map(i=>vec().fromArray(P,i*3))
    validate(b.sub(a).cross(c.sub(a)).lengthSq()>1e-16,'退化面')
    for(let j=0;j<3;j++){
      const x=keys[ids[j]],y=keys[ids[(j+1)%3]]
      const k=x<y?x+' '+y:y+' '+x
      const edge=edges.get(k)??[0,0]
      edge[0]++;edge[1]+=x<y?1:-1;edges.set(k,edge)
    }
  }
  const edgeErrors=[...edges.values()].filter(([count,balance])=>count!==2||balance!==0).length
  validate(edgeErrors===0,'焊接后发现开边或绕序问题 '+edgeErrors)
  const bounds=new Box3().setFromArray(P)
  const delta=[...bounds.min.clone().sub(high.bounds.min).toArray(),...bounds.max.clone().sub(high.bounds.max).toArray()]
  return {vertices:P.length/3,triangles:I.length/3,edgeErrors,orthogonality,
    dimensions:bounds.getSize(vec()).toArray(),boundsDeltaMm:delta.map(d=>Math.round(d*10000)/10),bytes:bytes.length}
}

const selection=process.argv.slice(2)
for(const id of (selection.length?selection:Object.keys(labels))){
  if(!(id in labels))throw Error('未知家具 '+id)
  const high=await loadHigh(join(base,'庭园源件',id+'.glb'))
  const smoothedSourceGroups=smoothBarrels(id,high)
  const charts=retopology(id,high)
  if(new Set(charts.flatMap(ch=>ch.ids)).size!==high.parts.length)throw Error('有零件未参与烘焙 '+id)
  const mesh=await unwrap(charts)
  const {layers,stats}=project(high,charts)
  const images=layers.map(rgbPng)
  const bytes=makeGLB(id,mesh,images,high)
  check(bytes,high,images)
  for(const [i,img] of images.entries())await writeFile(join(maps,id+'-'+imageNames[i]+'.png'),img)
  const file=join(output,id+'.glb')
  await writeFile(file,bytes)
  const result={id,label:labels[id],sourceSHA256:high.sha256,highTriangles:high.all.length,
    ...check(await readFile(file),high,images),charts:charts.length,texelsPerMetre:mesh.density,
    textureSize:size,smoothedSourceGroups,normalMap:'+Y OpenGL, MikkTSpace, unit scale',projection:stats}
  await writeFile(join(maps,id+'-report.json'),JSON.stringify(result,null,2)+'\n')
  console.log(id,result.highTriangles,'→',result.triangles,'tris',stats.rayHitRate.toFixed(4),'ray',stats.angularRms.toFixed(1),'degrees RMS',result.boundsDeltaMm)
}
