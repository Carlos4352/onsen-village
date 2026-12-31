// CPU 投射只看同一挂点的高模。出水、阴影、活动的火色和液体不参与。
import {Box3,Vector3,Ray} from 'three/webgpu'
import {size} from './atlas.mjs'
const vec=()=>new Vector3()
const {sin,cos,abs,min,max}=Math
const clamp=x=>max(0,min(1,x))
const srgb=x=>Math.round(255*clamp(x<.0031308?12.92*x:1.055*x**(1/2.4)-.055))
const mix3=(dst,a,b,c,u,v,w)=>dst.copy(a).multiplyScalar(u).addScaledVector(b,v).addScaledVector(c,w)
function bvh(faces){
  const box=new Box3()
  for(const f of faces)box.union(f.bounds)
  if(faces.length<=8)return{box,faces}
  const span=box.getSize(vec())
  const k=span.x>=span.y&&span.x>=span.z?'x':span.y>=span.z?'y':'z'
  faces.sort((a,b)=>a.bounds.min[k]+a.bounds.max[k]-b.bounds.min[k]-b.bounds.max[k])
  const n=faces.length>>1
  return {box,l:bvh(faces.slice(0,n)),r:bvh(faces.slice(n))}
}
function sampler(source){
  const {tris,n,color}=source
  const roots=new Map()
  const ray=new Ray(),point=vec(),tmp=vec(),bary=vec(),hitP=vec()
  const original=vec(),tint=vec()
  let best,hit,margin
  function cast(node){
    if(!ray.intersectBox(node.box,tmp)&&!node.box.containsPoint(ray.origin))return
    if(!node.faces){cast(node.l);cast(node.r);return}
    for(const f of node.faces) {
      const {a,b,c}=f.tri
      if(f.axis.dot(ray.direction)>-.02||!ray.intersectTriangle(a,b,c,true,point)) continue
      const dist=point.distanceToSquared(ray.origin)
      if(dist>=best) continue
      best=dist;hit=f;hitP.copy(point)
    }
  }
  function closest(node,p){
    const d=node.box.distanceToPoint(p)
    if(d*d>best)return
    if(!node.faces){
      const left=node.l.box.distanceToPoint(p)<=node.r.box.distanceToPoint(p)
      closest(left?node.l:node.r,p); closest(left?node.r:node.l,p)
      return
    }
    for(const f of node.faces){
      const dot=-f.axis.dot(ray.direction)
      if(dot<0)continue
      f.tri.closestPointToPoint(p,point)
      const score=point.distanceToSquared(p)+.00001*(1-dot)
      if(score<best){best=score;hit=f;hitP.copy(point)}
    }
  }
  return (ch,p,normal)=>{
    let index=ch.bvh
    if(!index){
      const k=ch.mask?.join(',')??'*'
      if(!roots.has(k))roots.set(k,bvh(ch.mask?tris.filter(f=>ch.mask.includes(f.layer)):[...tris]))
      index=ch.bvh=roots.get(k)
    }
    margin=ch.reach??.009
    ray.origin.copy(p).addScaledVector(normal,margin)
    ray.direction.copy(normal).negate()
    best=4*margin*margin;hit=null
    cast(index)
    const direct=!!hit
    if(!hit){best=Infinity;closest(index,p)}
    if(!hit)throw Error('无同向的投射面 '+source.id+' '+ch.mask)
    const [a,b,c]=hit.ix
    hit.tri.getBarycoord(hitP,bary)
    mix3(original,n[a],n[b],n[c],bary.x,bary.y,bary.z).normalize()
    if(original.dot(normal)<.08)original.copy(hit.axis)
    mix3(tint,color[a],color[b],color[c],bary.x,bary.y,bary.z)
    return {original,tint,roughness:hit.roughness,direct,dist:hitP.distanceTo(p)}
  }
}

// 高模取到的原色、法线和粗糙度保留。最后加少量跟着局部空间走的材质细纹。
function detail(type,p,normal,rgb,rough){
  const {x,y,z}=p
  const noise=sin(61*x+19*y+52*z)*cos(28*x+108*y-31*z)+.42*sin(139*x-109*y+98*z)
  const tooth=sin(267*x+429*z+76*y)*sin(181*x-329*y+39*z)
  let value=noise*.011+tooth*.01,dx=0,dy=0,dz=0
  if(type==='wood'||type==='bamboo'||type==='bristle'){
    const fine=type==='wood'?1:2
    const t=(z*221+y*171)*fine+1.5*sin(x*9+z*35)+sin(x*15+y*21)*.8
    const grain=sin(t)+.55*sin(2.03*t+.3*noise)
    value+=.048*grain+.032*sin(z*46+y*24+sin(x*5))-.055*clamp((grain-.71)*3)
    dz=.033*cos(t);dy=.022*cos(t)
    rough+=.044*grain
    if(type==='bristle') {value+=.09*cos(z*1800);dz+=.1*sin(z*1800)}
  }else if(type==='stone'){
    const fleck=sin(451*x-336*y-122*z)*sin(342*y+174*x+218*z)
    const salt=Math.pow(max(0,fleck),5)
    value+=noise*.041+tooth*.055+salt*.24-.12*Math.pow(max(0,-fleck),6)
    dx=.042*noise+.065*fleck;dy=.072*tooth;dz=.065*sin(285*x+403*y+152*z)
    rgb.z*=1+.037*noise;rough+=.055*tooth
  }else if(type==='jade'||type==='porcelain'){
    const band=cos(y*610+.41*sin(x*54+z*42))
    value+=.015*band+.006*tooth;dy=.012*band;rough+=.019*noise
  }else if(type==='cotton'||type==='cord'){
    const a=sin(x*1020+z*974),b=sin(y*1066)
    value+=.042*a*b;dx=.036*a;dy=.026*b;dz=.036*a
  }else if(type==='iron'||type==='fired') {
    value+=.031*noise+.033*tooth;rough+=.056*noise
    dx=.025*tooth;dz=.02*noise
  }
  normal.x+=dx;normal.y+=dy;normal.z+=dz
  normal.normalize()
  rgb.multiplyScalar(1+value)
  return clamp(rough)
}
export function project(models,samples=1){
  const length=size*size
  const maps=Array.from({length:3},()=>Buffer.alloc(3*length))
  const owner=new Int32Array(length).fill(-1)
  const p=vec(),n=vec(),tx=vec(),ty=vec(),avgColor=vec(),avgNormal=vec()
  const queue=new Uint32Array(length)
  let tail=0,chartId=0
  for(const model of models){
    const sample=sampler(model)
    let rays=0,visited=0,pixels=0,error=0,angle=0
    for(const chart of model.charts){
      chartId++
      for(const [a,b,c] of chart.tris){
        const ux=b.x-a.x,uy=b.y-a.y,vx=c.x-a.x,vy=c.y-a.y
        const det=ux*vy-uy*vx
        if(abs(det)<1e-8||[a,b,c].some(o=>o.sign!==-Math.sign(det)))throw Error('UV 手性异常 '+model.id)
        const x0=Math.floor(min(a.x,b.x,c.x)),x1=Math.ceil(max(a.x,b.x,c.x))
        const y0=Math.floor(min(a.y,b.y,c.y)),y1=Math.ceil(max(a.y,b.y,c.y))
        for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
          const coord=y*size+x,idx=coord*3
          if(owner[coord]===chartId)continue
          let hit=0,mr=0
          avgColor.set(0,0,0);avgNormal.set(0,0,0)
          for(let j=0;j<samples;j++)for(let i=0;i<samples;i++){
            const dx=x+(i+.5)/samples-a.x,dy=y+(j+.5)/samples-a.y
            const v=(dx*vy-dy*vx)/det,w=(dy*ux-dx*uy)/det,u=1-v-w
            if(min(u,v,w)<-1e-8)continue
            if(owner[coord]!==-1)throw Error('UV 图岛重叠 '+model.id)
            mix3(p,a.p,b.p,c.p,u,v,w)
            mix3(n,a.n,b.n,c.n,u,v,w).normalize()
            mix3(tx,a.t,b.t,c.t,u,v,w)
            tx.addScaledVector(n,-tx.dot(n)).normalize()
            ty.crossVectors(n,tx).multiplyScalar(a.sign)
            const {original,tint,roughness,direct,dist}=sample(chart,p,n)
            mr+=detail(chart.material,p,original,tint,roughness)
            avgColor.add(tint)
            avgNormal.x+=original.dot(tx)
            avgNormal.y+=original.dot(ty)
            avgNormal.z+=max(.01,original.dot(n))
            rays+=Number(direct);visited++;error+=dist;hit++
          }
          if(!hit)continue
          owner[coord]=chartId
          queue[tail++]=coord
          avgNormal.normalize()
          angle+=Math.acos(clamp(avgNormal.z))**2
          pixels++
          for(let k=0;k<3;k++){
            maps[0][idx+k]=srgb(avgColor.getComponent(k)/hit)
            maps[1][idx+k]=Math.round((.5+avgNormal.getComponent(k)*.5)*255)
          }
          maps[2][idx]=255
          maps[2][idx+1]=Math.round(mr*255/hit)
          maps[2][idx+2]=0
        }
      }
      delete chart.bvh
    }
    model.stats={high:model.count,low:model.charts.reduce((s,c)=>s+c.tris.length,0),pixels,
      direct: +(rays/visited).toFixed(5),meanMm:+(1000*error/visited).toFixed(3),rmsDegrees:+(Math.sqrt(angle/pixels)*180/Math.PI).toFixed(2)}
    console.log(model.id,JSON.stringify(model.stats))
  }
  // 最近有效纹素向图岛外扩，避免低档 mip 采到白边。
  for(let i=0;i<tail;i++) {
    const k=queue[i]
    for(const j of [k-size,k+size,k-1,k+1]){
      if(j<0||j>=length||owner[j]!==-1||abs(k%size-j%size)>1)continue
      owner[j]=owner[k]
      queue[tail++]=j
      for(const map of maps) map.copyWithin(3*j,3*k,3*k+3)
    }
  }
  if(tail!==length)throw Error('空图')
  return maps
}
