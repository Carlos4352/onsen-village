import * as T from 'three/webgpu'
import {gap,mid,offset,standingPoint,sub,type IslandGrid} from '../../domain/quadGrid'
import {clamp,type Vec2} from '../../domain/types'
import type {WaterCell,WaterView} from '../../domain/watercourse'
import {turfDrop} from './duoSurface'
import {tideY} from './duoShore'
import {point,shift,Shapes} from './spring3d/shapes'

type V=T.Vector3
type Wake={a:V;b:V;phase:number;rate:number;width:number}

export const waterY=(c:WaterCell)=>c.levelY-turfDrop+(c.capacity?.005:.012)
const mix=(a:Vec2,b:Vec2,t:number)=>offset(a,sub(b,a),t)
const ripple=(p:Vec2)=>Math.sin(p.x*12+Math.sin(p.z*7))*Math.sin(p.z*15+p.x*3)
const mint=new T.Color(0x9ce4c8),lagoon=new T.Color(0x289fa8),shallow=new T.Color(0x59cdbd)
const glass=new T.Color(0x8bded2),grass=new T.Color(0x3e918b)
const sample=new T.Color()

/** All cells share a translucent batch. Extend a wet edge to its real
 * neighbour. At the edge of a thin puddle, fade out in irregular lobes. */
function sheet(grid:IslandGrid,w:WaterView,outline:(id:number)=>readonly Vec2[]){
  const positions:number[]=[],colors:number[]=[]
  const wet=new Map(w.cells.map(c=>[c.id,c]))
  const wakes:Wake[]=[]
  const vertex=(p:Vec2,y:number,tint:T.Color,alpha:number)=>{
    positions.push(p.x,y,p.z)
    colors.push(tint.r,tint.g,tint.b,alpha)
  }
  for(const c of w.cells){
    const q=grid.cells[c.id],center=standingPoint(q),rim=outline(c.id),y=waterY(c)
    const depth=c.levelY-c.floorY,pit=c.capacity>0
    const penetration=clamp(depth/.004,0,1)
    const tint=pit?sample.lerpColors(shallow,lagoon,clamp(depth/.34,0,1)):sample.lerpColors(grass,glass,penetration*.68)
    const opacity=pit?.62+.24*clamp(depth/.21,0,1):.38+.36*penetration
    const interior=new T.Color().copy(tint)
    const boundary=rim.map((p,i)=>{
      const next=rim[(i+1)%rim.length]
      const side=grid.sideAt(q.id,mid(p,next))
      const other=q.sides[side]
      return other&&wet.get(other.i)
    })
    const ring=rim.map((v,i)=>{
      const n=boundary[i]??boundary[(i+rim.length-1)%rim.length]
      const waving=ripple(v)
      const reach=pit||n?1:clamp(.48+penetration*.42+.128*waving,.36,.99)
      const p=mix(center,v,reach)
      const shared=n&&Math.abs(waterY(n)-y)<.16
      const h=shared?(waterY(n!)+y)*.5:y
      const color=interior.clone().lerp(mint,(n?.075:.31)+.07*waving)
      return {p,h,color,a:n||pit?opacity:opacity*.14}
    })
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length]
      vertex(center,y,interior,opacity)
      vertex(b.p,b.h,b.color,b.a)
      vertex(a.p,a.h,a.color,a.a)
      if(!pit||boundary[i]||gap(a.p,b.p)<.06)continue
      // Separated foam scallops, never a glowing perimeter.
      const r=ripple(mid(a.p,b.p))
      if(r<-.22)continue
      const u=mix(center,mix(a.p,b.p,.05),.964),v=mix(center,mix(a.p,b.p,.66+r*.2),.966)
      const tip=mix(center,mix(u,v,.42),.972)
      vertex(u,y+.004,mint,.38);vertex(v,y+.004,mint,.38);vertex(tip,y+.004,glass,.66)
    }
  }

  for(const {from,to,liters,edge} of w.currents){
    const src=wet.get(from),dst=to!==undefined?wet.get(to):undefined
    if(!src||liters<.075||to!==undefined&&!dst)continue
    const p=standingPoint(grid.cells[from]),a=point(p,waterY(src)+.011)
    const cross=edge.points[1],towards=sub(cross,p)
    const b=dst?point(standingPoint(grid.cells[dst.id]),waterY(dst)+.011):
      point(offset(cross,towards,.55),tideY+.014)
    const rate=.22+.62*clamp(liters/19,0,1),width=.047+.094*clamp(liters/20,0,1)
    const m=point(cross,(a.y+b.y)*.5)
    if(!dst||Math.abs(a.y-b.y)>.16){
      m.y=a.y
      const reach=point(offset(cross,towards,.22),b.y)
      const side=new T.Vector3(b.z-a.z,0,a.x-b.x).normalize().multiplyScalar(width*1.2)
      const l=m.clone().sub(side),r=m.clone().add(side),s=reach.clone().sub(side),t=reach.clone().add(side)
      vertex(l,l.y,shallow,.76);vertex(s,s.y,mint,.75);vertex(r,r.y,glass,.85)
      vertex(s,s.y,mint,.75);vertex(t,t.y,mint,.74);vertex(r,r.y,glass,.85)
    }
    const phase=((from*7+(to??0)*11)%17)/17
    wakes.push({a,b:m,phase,rate,width})
    if(dst)wakes.push({a:m,b,phase:phase+.47,rate,width:width*.76})
  }
  return {positions,colors,wakes}
}

function crest(){
  const s=new Shapes()
  for(const sign of [-1,1]){
    const p=new T.Vector3(0,0,.36),q=shift(p,.47*sign,0,-.09)
    s.strip(p,q,.13,0xebfff4,.09)
    s.strip(q,shift(q,.5*sign,0,-.29),.09,0xbfeeee,.012)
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
  tick(w:WaterView,time:number){
    if(this.previous!==w)this.update(w)
    const obj=this.glyph
    this.marks.count=this.wakes.length
    for(let i=0;i<this.wakes.length;i++){
      const {a,b,phase,rate,width}=this.wakes[i],t=(time*rate+phase)%1
      obj.position.lerpVectors(a,b,t)
      obj.rotation.y=Math.atan2(b.x-a.x,b.z-a.z)
      obj.scale.setScalar(width*Math.sin(t*Math.PI)**.6)
      obj.updateMatrix()
      this.marks.setMatrixAt(i,obj.matrix)
    }
    if(this.wakes.length)this.marks.instanceMatrix.needsUpdate=true
  }
  dispose(){
    this.root.removeFromParent()
    this.face.geometry.dispose();this.face.material.dispose()
    this.marks.geometry.dispose();(this.marks.material as T.Material).dispose();this.marks.dispose()
  }
}
