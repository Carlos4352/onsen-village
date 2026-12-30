// Run after all four bakes. Read authored node instances, not just unique meshes.
// Prepare the complete set before replacing any game asset.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
const root=new URL('../../../../',import.meta.url)
const cooked=new URL('本地交付/低模烘焙/',root)
const high=new URL('本地交付/庭园源件/',root)
const target=new URL('public/assets/coast/',root)
const ids=['B03','B04','C01','C02','C03','C04','C05','C06','C07','C14',
  'G01','G02','G03','G04','G05','G06','G07','G08','G09','G10']
function measure(bytes){
  const end=20+bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,end))
  let triangles=0,vertices=0
  function visit(i){
    const node=doc.nodes[i]
    for(const p of doc.meshes[node.mesh]?.primitives??[]){
      vertices+=doc.accessors[p.attributes.POSITION].count
      triangles+=doc.accessors[p.indices??p.attributes.POSITION].count/3
    }
    node.children?.forEach(visit)
  }
  doc.scenes[doc.scene??0].nodes.forEach(visit)
  return {doc,triangles,vertices,end}
}
const shots=ids.map(id=>{
  const key=id==='B03'?'lamp':id==='B04'?'desk':id.toLowerCase()
  const before=measure(readFileSync(new URL(id+'.glb',high)))
  const bytes=readFileSync(new URL(id+'.glb',cooked))
  const {doc,triangles,vertices,end}=measure(bytes)
  if(!Number.isInteger(triangles)||triangles<1||triangles>=1000||triangles>=before.triangles||
    id==='C07'&&triangles+6*76>=1000)throw Error(id+' 超出单件三角面预算')
  const maps=[]
  for(const material of doc.materials){
    const pbr=material.pbrMetallicRoughness
    for(const [name,slot] of Object.entries({base:pbr.baseColorTexture,normal:material.normalTexture,
      orm:pbr.metallicRoughnessTexture,emissive:material.emissiveTexture})){
      if(!slot){
        if(['normal','base'].includes(name))throw Error(id+' 缺少 '+name)
        continue
      }
      const index=doc.textures[slot.index].source,image=doc.images[index],view=doc.bufferViews[image.bufferView]
      if(image.mimeType!=='image/png'||image.uri||doc.buffers[0].uri)throw Error(id+' 需要内嵌 PNG')
      if(maps.some(m=>m.index===index))continue
      const offset=end+8+(view.byteOffset??0)
      const data=bytes.subarray(offset,offset+view.byteLength)
      maps.push({name,index,width:data.readUInt32BE(16),height:data.readUInt32BE(20),data})
    }
  }
  const name=({B03:'梨灯',B04:'露天接待檐'})[id]??before.doc.nodes[0].extras.label
  const record={id,key,name,source:before.triangles,triangles,vertices,materials:doc.materials.length,
    bytes:bytes.length,version:createHash('sha256').update(bytes).digest('hex').slice(0,12),
    maps:maps.map(({name,width,height})=>({name,width,height}))}
  return {record,bytes,maps}
})
for(const {record,bytes,maps} of shots){
  const {id,key}=record
  writeFileSync(new URL(key+'-lod1.glb',target),bytes)
  const folder=new URL('贴图/'+id+'/',cooked)
  mkdirSync(folder,{recursive:true})
  for(const {index,name,data} of maps)writeFileSync(new URL(index+'-'+name+'.png',folder),data)
  console.log(id,record.source,'→',record.triangles,record.version)
}
writeFileSync(new URL('../../budget.json',import.meta.url),JSON.stringify(shots.map(s=>s.record),null,2)+'\n')
