// 同一张图集上的裁片。glTF (0,0) 位于图像左上，切线和烘焙使用相同的 UV 方向。
import {Vector3} from 'three/webgpu'
import {generateTangents,ready} from 'three/addons/libs/mikktspace.module.js'

export const size=2048
const pad=5
const weights={TeaDesk:.57,Desk:.57,Rails:.55,BedLeft:.64,BedRight:.64,Grill:.75,Skewer:1.42,
  Kettle:1.58,Mortar:1.85,Pestle:2.1,Brush:2,Lip:2.4,Cup:1.55,Basket:1.1,Tester:1.22,Bundle:1.12}
function place(list,scale){
  const pieces=list.map(ch=>{
    const factor=scale*(weights[ch.model]??1)
    const a=Math.ceil(factor*ch.w),b=Math.ceil(factor*ch.h)
    const w=Math.max(6,a,b)+pad*2,h=Math.max(6,Math.min(a,b))+pad*2
    return {ch,w,h,rotate:a<b}
  }).sort((a,b)=>b.h-a.h||b.w-a.w)
  // Skyline 配合长边沿 U 的条带，处理木边、刷毛、烤网这类窄裁片。
  const top=new Uint16Array(size)
  for(const {ch,w,h,rotate} of pieces){
    let x=-1,y=Infinity
    for(let u=0;u+w<=size;u++) {
      if(u>0&&top[u]===top[u-1])continue
      let level=top[u]
      for(let i=u+1;i<u+w&&level<y;i++)level=Math.max(level,top[i])
      if(level<y){x=u;y=level}
    }
    if(x<0||y+h>size)return false
    top.fill(y+h,x,x+w)
    ch.rect={x:x+pad,y:y+pad,w:w-pad*2,h:h-pad*2,rotate}
  }
  return true
}
export async function unwrap(models){
  const charts=models.flatMap(({id,charts})=>charts.map(c=>Object.assign(c,{model:id})))
  let lo=1,hi=2048
  for(let i=0;i<18;i++){
    const s=(lo+hi)/2
    if(place(charts,s))lo=s
    else hi=s
  }
  if(!place(charts,lo))throw Error('UV 图集放不下')
  await ready
  for(const model of models){
    const positions=[],normals=[],uv=[]
    for(const ch of model.charts)for(const f of ch.tris)for(const v of f){
      const {x,y,w,h,rotate}=ch.rect
      v.x=x+(rotate?1-v.v:v.u)*w
      v.y=y+(rotate?v.u:v.v)*h
      positions.push(...v.p.toArray());normals.push(...v.n.toArray());uv.push(v.x/size,v.y/size)
    }
    const tangents=generateTangents(new Float32Array(positions),new Float32Array(normals),new Float32Array(uv))
    let i=0
    for(const ch of model.charts)for(const tri of ch.tris)for(let j=0;j<3;j++){
      // glTF 的 V 轴朝下。与 Three 的 computeMikkTSpaceTangents 一样反转手性，法线绿通道保持 OpenGL +Y。
      const t=new Vector3().fromArray(tangents,i),sign=-tangents[i+3]
      if(!(Math.abs(t.length()-1)<.0001&&Math.abs(t.dot(tri[j].n))<.0001&&Math.abs(sign)===1))
        throw Error('MikkTSpace 切线退化 '+model.id)
      tri[j]={...tri[j],t,sign};i+=4
    }
  }
  return lo
}
