// UV charts, tangent frame and deterministic CPU projection; no procedural height field.
// UV(0,0) is the top-left image corner throughout, including the final GLB.
import {generateTangents,ready} from 'three/addons/libs/mikktspace.module.js'
import {vec} from './furniture-source.mjs'
import {Box3} from 'three'

export const size=512
const gutter=4
const clamp=x=>Math.min(1,Math.max(0,x))
const byte=x=>Math.round(clamp(x)*255)
const colorByte=x=>byte(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055)
const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y
const contains=(a,b)=>a.x<=b.x&&a.y<=b.y&&a.x+a.w>=b.x+b.w&&a.y+a.h>=b.y+b.h

// Maximal free rectangles, longest chart first. A UV rotation belongs to the
// tangent calculation and is never applied as a post-process to a normal map.
function fit(charts,density){
  const boxes=charts.map((ch,i)=>({i,w:Math.max(5,Math.ceil(ch.w*density))+2*gutter,
    h:Math.max(5,Math.ceil(ch.h*density))+2*gutter}))
  boxes.sort((a,b)=>Math.max(b.w,b.h)-Math.max(a.w,a.h)||b.w*b.h-a.w*a.h)
  let free=[{x:0,y:0,w:size,h:size}]
  const placements=[]
  for(const box of boxes){
    let best=Infinity,b
    for(const rect of free)for(const rotate of [false,true]){
      const w=rotate?box.h:box.w,h=rotate?box.w:box.h
      if(w>rect.w||h>rect.h)continue
      const score=Math.min(rect.w-w,rect.h-h)*size*size+rect.w*rect.h-w*h
      if(score<best){best=score;b={x:rect.x,y:rect.y,w,h,rotate}}
    }
    if(!b)return null
    const next=[]
    for(const a of free){
      if(!overlap(a,b)){next.push(a);continue}
      if(a.x<b.x)next.push({...a,w:b.x-a.x})
      if(a.y<b.y)next.push({...a,h:b.y-a.y})
      if(a.x+a.w>b.x+b.w)next.push({...a,x:b.x+b.w,w:a.x+a.w-b.x-b.w})
      if(a.y+a.h>b.y+b.h)next.push({...a,y:b.y+b.h,h:a.y+a.h-b.y-b.h})
    }
    free=next.filter((a,i)=>!next.some((r,j)=>i!==j&&contains(r,a)&&(j<i||!contains(a,r))))
    placements[box.i]=b
  }
  return placements
}
export async function unwrap(charts){
  let lo=0,hi=2048,best
  for(let n=0;n<16;n++){
    const scale=(lo+hi)/2
    const result=fit(charts,scale)
    if(result){lo=scale;best=result}else hi=scale
  }
  if(!best)throw Error('UV 图集容不下所有岛')
  const positions=[],normals=[],uv=[],corners=[]
  for(const [idx,ch] of charts.entries()){
    const b=best[idx]
    ch.rect=b
    for(const face of ch.tris)for(const v of face){
      const sx=b.rotate?1-v.v:v.u,sy=b.rotate?v.u:v.v
      const x=b.x+gutter+sx*(b.w-2*gutter),y=b.y+gutter+sy*(b.h-2*gutter)
      v.x=x;v.y=y
      positions.push(...v.p.toArray());normals.push(...v.n.toArray());uv.push(x/size,y/size);corners.push(v)
    }
  }
  await ready
  const fp=new Float32Array(positions),fn=new Float32Array(normals),fu=new Float32Array(uv)
  const tangents=generateTangents(fp,fn,fu)
  // A corner referenced by more than one triangle may have a Mikk split.
  let index=0
  for(const c of charts)for(const f of c.tris)for(let i=0;i<3;i++){
    const t=vec().fromArray(tangents,index),sign=tangents[index+3]
    if(Math.abs(t.length()-1)>.0001||Math.abs(f[i].n.dot(t))>.0001||Math.abs(sign)!==1)
      throw Error('MikkTSpace 切线退化')
    f[i]={...f[i],t,sign};index+=4
  }
  return {density:lo,positions:fp,normals:fn,uv:fu,tangents}
}

const sub=(a,b)=>a.clone().sub(b)
const mix3=(v,a,b,c,r,s,t)=>v.copy(a).multiplyScalar(r).addScaledVector(b,s).addScaledVector(c,t)
function prepare(face){
  if(face.a)return face
  const {a,b,c}=face.tri,ab=sub(b,a),ac=sub(c,a),cross=vec().crossVectors(ab,ac)
  const div=1/cross.lengthSq()
  face.a=a;face.e1=vec().crossVectors(ac,cross).multiplyScalar(div)
  face.e2=vec().crossVectors(cross,ab).multiplyScalar(div)
  face.bounds=new Box3().setFromPoints([a,b,c])
  return face
}

export function project(high,charts,samples=2){
  const pixels=size*size, layers=Array.from({length:3},()=>Buffer.alloc(pixels*3))
  const sums=new Float32Array(pixels*8),owner=new Int32Array(pixels).fill(-1)
  const stats={samples:0,rays:0,closest:0,occupied:0,angularRms:0,angularPeak:0,maxCageMm:0,meanProjectionMm:0}
  const p=vec(),dir=vec(),n=vec(),t=vec(),b=vec(),hn=vec(),rgb=vec(),delta=vec(),point=vec(),bar=vec()
  const used=new Set()
  for(const [island,ch] of charts.entries()){
    const all=ch.ids.flatMap(i=>high.parts[i].triangles).map(prepare)
    for(const [A,B,C] of ch.tris){
      const box=new Box3().setFromPoints([A.p,B.p,C.p]).expandByScalar(.051)
      const near=all.filter(f=>f.bounds.intersectsBox(box))
      if(!near.length)throw Error('投射组为空 '+ch.ids)
      const ux=B.x-A.x,uy=B.y-A.y,vx=C.x-A.x,vy=C.y-A.y
      const det=ux*vy-vx*uy
      const faceNormal=vec().crossVectors(sub(B.p,A.p),sub(C.p,A.p)).normalize()
      if(Math.abs(det)<1e-9||faceNormal.dot(A.n)+faceNormal.dot(B.n)+faceNormal.dot(C.n)<0)
        throw Error('低模绕序或 UV 异常 '+ch.ids+' '+[A.x,A.y,B.x,B.y,C.x,C.y])
      if(![A,B,C].every(v=>v.sign===Math.sign(det)))throw Error('TBN 手性错误 '+ch.ids)
      const minX=Math.floor(Math.min(A.x,B.x,C.x)),maxX=Math.ceil(Math.max(A.x,B.x,C.x))
      const minY=Math.floor(Math.min(A.y,B.y,C.y)),maxY=Math.ceil(Math.max(A.y,B.y,C.y))
      for(let y=minY;y<maxY;y++)for(let x=minX;x<maxX;x++){
        const pixel=x+y*size,k=8*pixel
        for(let j=0;j<samples;j++)for(let i=0;i<samples;i++){
          const dx=x+(i+.5)/samples-A.x,dy=y+(j+.5)/samples-A.y
          const s=(dx*vy-dy*vx)/det,tau=(dy*ux-dx*uy)/det,r=1-s-tau
          if(Math.min(r,s,tau)<-1e-9)continue
          if(owner[pixel]!==-1&&owner[pixel]!==island)throw Error('UV 岛相互覆盖')
          owner[pixel]=island
          mix3(p,A.p,B.p,C.p,r,s,tau)
          mix3(dir,A.ray,B.ray,C.ray,r,s,tau).normalize()
          mix3(n,A.n,B.n,C.n,r,s,tau).normalize()
          mix3(t,A.t,B.t,C.t,r,s,tau); t.addScaledVector(n,-n.dot(t)).normalize()
          b.crossVectors(n,t).multiplyScalar(A.sign)
          // Project from +51 mm to -51 mm. Keep the outermost front-facing
          // intersection. Only the matching high-poly components participate.
          let hit,weightB,weightC,distance=-.051
          for(const f of near){
            const d=f.n.dot(dir)
            if(d<=.0005||f.n.dot(n)<-.005)continue
            const ax=p.x-f.a.x,ay=p.y-f.a.y,az=p.z-f.a.z
            const q=-(ax*f.n.x+ay*f.n.y+az*f.n.z)/d
            if(q<distance||q>.051)continue
            const hx=ax+dir.x*q,hy=ay+dir.y*q,hz=az+dir.z*q
            const u=hx*f.e1.x+hy*f.e1.y+hz*f.e1.z
            if(u< -1e-6||u>1.000001)continue
            const v=hx*f.e2.x+hy*f.e2.y+hz*f.e2.z
            if(v< -1e-6||u+v>1.000001)continue
            hit=f;weightB=u;weightC=v;distance=q
          }
          if(hit)stats.rays++
          else {
            // Thin silhouettes can extend past the source. Transfer the real
            // closest point on a compatible high triangle, never a flat color.
            let best=Infinity
            for(const f of near){
              if(f.n.dot(n)<0)continue
              f.tri.closestPointToPoint(p,point)
              const score=point.distanceToSquared(p)+.000009*(1-f.n.dot(n))
              if(score>=best)continue
              best=score;hit=f
              delta.subVectors(point,f.a)
              weightB=delta.dot(f.e1);weightC=delta.dot(f.e2)
              distance=point.distanceTo(p)
            }
            if(!hit)throw Error('未找到同向源三角面 '+ch.ids)
            stats.closest++
          }
          const [a,c,d]=hit.v,wa=1-weightB-weightC
          mix3(hn,a.n,c.n,d.n,wa,weightB,weightC).normalize()
          mix3(rgb,a.c,c.c,d.c,wa,weightB,weightC)
          const normalZ=hn.dot(n)
          if(normalZ<-.01)throw Error('源法线超出切线半球 '+ch.ids)
          sums[k]+=rgb.x;sums[k+1]+=rgb.y;sums[k+2]+=rgb.z
          sums[k+3]+=hn.dot(t);sums[k+4]+=hn.dot(b);sums[k+5]+=Math.max(0,normalZ)
          sums[k+6]+=hit.roughness;sums[k+7]++
          used.add(hit)
          stats.samples++
          stats.meanProjectionMm+=1000*Math.abs(distance)
          stats.maxCageMm=Math.max(stats.maxCageMm,1000*Math.abs(distance))
        }
      }
    }
  }
  const queue=new Uint32Array(pixels)
  let end=0
  for(let i=0;i<pixels;i++){
    const k=i*8,d=i*3,w=sums[k+7]
    if(!w)continue
    queue[end++]=i
    const nn=bar.fromArray(sums,k+3).normalize()
    const deg=Math.acos(clamp(nn.z))*180/Math.PI
    stats.angularRms+=deg**2;stats.angularPeak=Math.max(stats.angularPeak,deg)
    for(let c=0;c<3;c++){
      layers[0][d+c]=colorByte(sums[k+c]/w)
      layers[1][d+c]=byte(nn.getComponent(c)*.5+.5)
    }
    // Opaque dielectric. No AO was projected; R is explicitly neutral.
    layers[2][d]=255;layers[2][d+1]=byte(sums[k+6]/w);layers[2][d+2]=0
  }
  stats.occupied=end
  stats.meanProjectionMm/=stats.samples
  stats.angularRms=Math.sqrt(stats.angularRms/end)
  stats.rayHitRate=stats.rays/stats.samples;stats.uniqueSourceFaces=used.size
  // Grow nearest valid texels into all margins for bilinear and mip sampling.
  for(let head=0;head<end;head++){
    const i=queue[head]
    for(const j of [i-1,i+1,i-size,i+size]){
      if(j<0||j>=pixels||owner[j]>=0||Math.abs(j%size-i%size)>1)continue
      queue[end++]=j;owner[j]=owner[i]
      for(const map of layers)map.copyWithin(j*3,i*3,i*3+3)
    }
  }
  if(!stats.occupied||end!==pixels)throw Error('UV 空图')
  return {layers,stats}
}
