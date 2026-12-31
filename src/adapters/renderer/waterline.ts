import * as T from 'three/webgpu'
import {gap,mid,offset,standingPoint,sub,type IslandGrid} from '../../domain/quadGrid'
import {clamp,type Vec2} from '../../domain/types'
import type {WaterCell,WaterView} from '../../domain/watercourse'
import {turfDrop} from './duoSurface'
import {shoreRails,tideY} from './duoShore'
import {passageKey} from '../../domain/sluice'
import {point,shift,Shapes} from './spring3d/shapes'

type V=T.Vector3
type Wake={a:V;b:V;phase:number;rate:number;width:number;mapEnd?:V}

export const waterY=(c:WaterCell)=>c.levelY-turfDrop+(c.capacity?.005:.012)
const mix=(a:Vec2,b:Vec2,t:number)=>offset(a,sub(b,a),t)
const ripple=(p:Vec2)=>Math.sin(p.x*12+Math.sin(p.z*7))*Math.sin(p.z*15+p.x*3)
const mint=new T.Color(0x9ce4c8),lagoon=new T.Color(0x289fa8),shallow=new T.Color(0x59cdbd)
const glass=new T.Color(0x8bded2),grass=new T.Color(0x3e918b)

/** All cells share a translucent batch. Extend a wet edge to its real
 * neighbour. At the edge of a thin puddle, fade out in irregular lobes. */
function sheet(grid:IslandGrid,w:WaterView,outline:(id:number)=>readonly Vec2[]){
  const positions:number[]=[],colors:number[]=[]
  const wet=new Map(w.cells.map(c=>[c.id,c]))
  const shut=new Set(w.edges.filter(e=>e.setting==='closed'&&e.b!==undefined).map(e=>e.key))
  const separated=(a:number,b:number)=>shut.size>0&&shut.has(passageKey(a,b))
  const wakes:Wake[]=[]
  const vertex=(p:Vec2,y:number,tint:T.Color,alpha:number)=>{
    positions.push(p.x,y,p.z)
    colors.push(tint.r,tint.g,tint.b,alpha)
  }
  // Match all owners at a corner, including the third and fourth parcel.
  // Averaging just the next side made a bright triangular crack at a bend.
  type Sample={p:Vec2;h:number;color:T.Color;a:number}
  type Join={y:number;sum:number;owners:number;ids?:number[];ink:T.Color;a:number;dry:boolean}
  const seams=new Map<number,Join[]>()
  const plots=w.cells.map(c=>{
    const q=grid.cells[c.id],center=standingPoint(q),y=waterY(c)
    const depth=c.levelY-c.floorY,pit=c.capacity>0
    const penetration=clamp(depth/.004,0,1)
    const tint=pit?new T.Color().lerpColors(shallow,lagoon,clamp(depth/.34,0,1)):
      new T.Color().lerpColors(grass,glass,penetration*.68)
    const opacity=pit?.62+.24*clamp(depth/.21,0,1):.31+.38*penetration
    // Below the grass follow the soil bevel. Above it use the same grid
    // boundary on both banks so a flooded lip leaves no green hairline.
    const over=!pit||c.liters>=c.capacity-.5
    const rim=over?q.points:outline(c.id)
    const edges=rim.map((v,i)=>{
      const end=rim[(i+1)%rim.length]
      const side=over?i:grid.sideAt(q.id,mid(v,end))
      const other=q.sides[side]
      const n=other&&wet.get(other.i)
      const shared=n&&!separated(c.id,n.id)&&Math.abs(waterY(n)-y)<.16
      const steps=over?Math.max(1,Math.ceil(gap(v,end)/.12)):1
      return {v,end,shared,steps}
    })
    const ring=edges.flatMap(({v,end,shared,steps},i)=>{
      const prev=edges[(i+edges.length-1)%edges.length]
      return Array.from({length:steps},(_,s)=>{
        const p=s?mix(v,end,s/steps):v
        const id=Math.round(p.x*1e5)*1e7+Math.round(p.z*1e5)
        let owners=seams.get(id)
        if(!owners)seams.set(id,owners=[])
        let join=owners.find(j=>Math.abs(j.y-y)<.16&&!j.ids?.some(id=>separated(id,c.id)))
        if(!join){
          join={y,sum:0,owners:0,ids:shut.size?[]:undefined,ink:new T.Color(0),a:0,dry:false}
          owners.push(join)
        }
        join.sum+=y
        join.ink.add(tint)
        join.a+=opacity
        join.owners++
        join.ids?.push(c.id)
        if(!pit&&(!shared||!s&&!prev.shared))join.dry=true
        return {p,join,shared}
      })
    })
    return {center,y,pit,penetration,tint,opacity,ring}
  })
  function put(v:Sample){vertex(v.p,v.h,v.color,v.a)}
  for(const {center,y,pit,penetration,tint,opacity,ring} of plots){
    const outer=ring.map(({p,join:j,shared})=>{
      const wave=ripple(p),bank=j.owners===1
      const pull=!pit&&bank&&!shared?clamp(.61+penetration*.31+.114*wave,.45,.99):1
      const color=j.ink.clone().multiplyScalar(1/j.owners)
      color.lerp(mint,clamp((bank&&pit?.27:.05)+.07*wave,0,.36))
      return {p:pull===1?p:mix(center,p,pull),h:j.sum/j.owners,color,
        a:j.dry&&!pit?0:j.a/j.owners,bank}
    })
    const edge=pit?undefined:outer.map(({p,h,bank})=>{
      const wave=ripple(p)
      return {p:mix(center,p,.77+.06*wave),h:y+(h-y)*.8,
        color:tint.clone().lerp(mint,bank?.27+.14*wave:.09+.06*wave),a:opacity*(bank?.74:.96)}
    })
    for(let i=0;i<outer.length;i++){
      const k=(i+1)%outer.length,a=outer[i],b=outer[k]
      vertex(center,y,tint,opacity)
      if(edge){
        const u=edge[i],v=edge[k]
        put(v);put(u)
        put(u);put(v);put(a)
        put(a);put(v);put(b)
      }else{put(b);put(a)}
      if(!pit||ring[i].shared||!a.bank||!b.bank||gap(a.p,b.p)<.065)continue
      const r=ripple(mid(a.p,b.p))
      if(r<-.22)continue
      const u=mix(center,mix(a.p,b.p,.05),.964),v=mix(center,mix(a.p,b.p,.66+r*.2),.966)
      const tip=mix(center,mix(u,v,.42),.972)
      vertex(u,y+.004,mint,.38);vertex(v,y+.004,mint,.38);vertex(tip,y+.004,glass,.66)
    }
  }

  const main=new Map<number,number>()
  for(const c of w.currents)main.set(c.from,Math.max(main.get(c.from)??0,c.liters))
  for(const {from,to,liters,edge} of w.currents){
    const src=wet.get(from),dst=to!==undefined?wet.get(to):undefined
    if(!src||liters<.075||to!==undefined&&!dst)continue
    const p=standingPoint(grid.cells[from]),a=point(p,waterY(src)+.011)
    const cross=edge.points[1],towards=sub(cross,p)
    const b=dst?point(standingPoint(grid.cells[dst.id]),waterY(dst)+.011):
      point(offset(cross,towards,.55),Math.min(a.y,tideY+.014))
    const rate=.22+.62*clamp(liters/19,0,1),width=.047+.094*clamp(liters/20,0,1)
    const m=point(cross,(a.y+b.y)*.5)
    if(!dst){
      // A clipped coastal fan has two curved half-edges. Sweep a short
      // apron over the actual lip only while water is leaving this mouth.
      const rim=shoreRails(grid.cells[from]).map(r=>r.at)
      const force=clamp(liters/72,0,1),drop=Math.max(0,waterY(src)-b.y)
      const reach=Math.min(.37,Math.sqrt(drop)*(.35+.34*force))
      const direction=new T.Vector3(towards.x,0,towards.z).normalize()
      const limit=Math.sqrt(force)*.45
      const arc=(across:number,t:number)=>{
        const u=(rim.length-1)*(.5+(across-.5)*2*limit*(1-t*.16))
        const i=Math.floor(u)
        const lip=mix(rim[i],rim[i+1],u-i)
        const r=ripple(lip)*t
        const offsetY=drop*t*t
        const v=point(lip,waterY(src)+.002-offsetY+.005*r)
        v.addScaledVector(direction,(reach+.05)*t-.05+.019*r)
        return v
      }
      m.copy(arc(.5,0));m.y+=.009
      b.copy(arc(.5,1));b.y+=.006
      if(drop>.003){
        const steps=10
        for(let i=0;i<steps;i++){
          const at=i/steps,after=(i+1)/steps
          const alpha=i===0||i===steps-1?.48:.78
          const tint=i%4===1?glass:shallow
          for(const [t,u] of [[0,.32],[.32,.67],[.67,1]]){
            const l=arc(at,t),r=arc(after,t),s=arc(at,u),z=arc(after,u)
            const end=u===1?mint:tint
            vertex(l,l.y,tint,alpha);vertex(s,s.y,end,alpha);vertex(r,r.y,tint,alpha)
            vertex(s,s.y,end,alpha);vertex(z,z.y,end,alpha);vertex(r,r.y,tint,alpha)
          }
          const l=arc(at,1),r=arc(after,1),s=l.clone().lerp(r,.48).addScaledVector(direction,.072+.042*ripple(l))
          vertex(l,l.y,mint,.84);vertex(r,r.y,mint,.84);vertex(s,s.y,glass,.12)
        }
      }
    }else if(Math.abs(a.y-b.y)>.16){
      m.y=a.y
      const reach=point(offset(cross,towards,.22),b.y)
      const side=new T.Vector3(b.z-a.z,0,a.x-b.x).normalize().multiplyScalar(width*1.2)
      const l=m.clone().sub(side),r=m.clone().add(side),s=reach.clone().sub(side),t=reach.clone().add(side)
      vertex(l,l.y,shallow,.76);vertex(s,s.y,mint,.75);vertex(r,r.y,glass,.85)
      vertex(s,s.y,mint,.75);vertex(t,t.y,mint,.74);vertex(r,r.y,glass,.85)
    }
    const phase=((from*7+(to??0)*11)%17)/17
    // The overview needs one legible moving crest per parcel. A branch
    // remains visible on foot, and the mouth always shows its real outflow.
    const mapEnd=!dst||liters>=.4&&liters===main.get(from)?b:undefined
    wakes.push({a,b:m,phase,rate,width,mapEnd})
    if(dst)wakes.push({a:m,b,phase:phase+.47,rate,width:width*.76})
  }
  return {positions,colors,wakes}
}

function crest(){
  const s=new Shapes()
  for(const sign of [-1,1]){
    const p=new T.Vector3(0,0,.36),q=shift(p,.47*sign,0,-.09)
    s.strip(p,q,.205,0xf3fff6,.16)
    s.strip(q,shift(q,.5*sign,0,-.34),.16,0xd5fff2,.038)
  }
  return s.mesh(new T.MeshBasicMaterial({transparent:true,vertexColors:true,side:T.DoubleSide,opacity:.74,depthWrite:false}))
}

/** Reallocate only when a growing flood outgrows a buffer. Wakes can
 * animate on either backend without re-uploading the water surface. */
export class Waterline {
  readonly root=new T.Group()
  private readonly face=new T.Mesh(new T.BufferGeometry(),new T.MeshStandardMaterial({
    roughness:.29,vertexColors:true,transparent:true,side:T.DoubleSide,depthWrite:false,emissive:0x073335
  }))
  private readonly marks:T.InstancedMesh
  private readonly glyph=new T.Object3D()
  private wakes:Wake[]=[]
  private previous?:WaterView

  constructor(private readonly grid:IslandGrid,private readonly outline:(id:number)=>readonly Vec2[]){
    const spark=crest()
    this.marks=new T.InstancedMesh(spark.geometry,spark.material,grid.cells.reduce((s,q)=>s+q.sides.length,0)*2)
    this.marks.count=0
    this.marks.frustumCulled=this.face.frustumCulled=false
    this.face.renderOrder=1
    this.marks.renderOrder=2
    this.face.visible=false
    this.face.receiveShadow=true
    this.root.add(this.face,this.marks)
  }

  private update(w:WaterView){
    this.previous=w
    this.face.visible=!!w.cells.length
    if(!this.face.visible){this.wakes=[];return}
    const {positions,colors,wakes}=sheet(this.grid,w,this.outline)
    this.wakes=wakes
    let g=this.face.geometry
    const count=positions.length/3
    if(!g.attributes.position||g.attributes.position.count<count){
      g.dispose()
      this.face.geometry=g=new T.BufferGeometry()
      const size=2**Math.ceil(Math.log2(Math.max(64,count)))
      const normals=new Float32Array(size*3)
      for(let i=1;i<normals.length;i+=3)normals[i]=1
      g.setAttribute('position',new T.BufferAttribute(new Float32Array(size*3),3).setUsage(T.DynamicDrawUsage))
      g.setAttribute('normal',new T.BufferAttribute(normals,3))
      g.setAttribute('color',new T.BufferAttribute(new Float32Array(size*4),4).setUsage(T.DynamicDrawUsage))
    }
    g.attributes.position.array.set(positions)
    g.attributes.color.array.set(colors)
    g.attributes.position.needsUpdate=g.attributes.color.needsUpdate=true
    g.setDrawRange(0,count)
  }
  tick(w:WaterView,time:number,map=false){
    if(this.previous!==w)this.update(w)
    const obj=this.glyph
    let count=0
    for(const wake of this.wakes){
      const {a,mapEnd,phase,rate,width}=wake
      if(map&&!mapEnd)continue
      const b=map&&mapEnd?mapEnd:wake.b
      const t=(time*rate+phase)%1
      obj.position.lerpVectors(a,b,map?.12+.76*t:t)
      obj.rotation.y=Math.atan2(b.x-a.x,b.z-a.z)
      const pulse=Math.sin(t*Math.PI)**.6
      if(map){
        obj.position.y+=.048
        const k=(.16+width)*(.52+.48*pulse)
        obj.scale.set(k,1,k*1.45)
      }else obj.scale.setScalar(width*pulse)
      obj.updateMatrix()
      this.marks.setMatrixAt(count++,obj.matrix)
    }
    this.marks.count=count
    if(count)this.marks.instanceMatrix.needsUpdate=true
  }
  dispose(){
    this.root.removeFromParent()
    this.face.geometry.dispose();this.face.material.dispose()
    this.marks.geometry.dispose();(this.marks.material as T.Material).dispose();this.marks.dispose()
  }
}
