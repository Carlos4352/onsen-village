import * as T from 'three/webgpu'
import { crops, sauces, herbInfo, teaInfo, type State } from '../../../domain/workshop.ts'

export interface WorkshopDrag {
  move(x:number, y:number):string
  end(x:number, y:number):string | undefined
  cancel():void
}
type Preview = (ray:T.Ray, x:number, y:number) => [hint:string, command?:string]
const V = T.Vector3
const atHeight = (ray:T.Ray, y:number) => ray.at((y-ray.origin.y)/ray.direction.y,new V())
const clamp = T.MathUtils.clamp

// 与悬停光标共用拾取入口。未置办杯托时，料碟只可选整壶口味。
export function dragHandle(state:State,cmd:string) {
  if(cmd==='plate') return state.split?.grade===0
  if(/^tea[012]$/.test(cmd)) return state.tools.includes('tray')
  return /^(spout|brush|bowl[012]|grind)$/.test(cmd)
}

// 近景射线转到工位局部空间。拖动只摆模型，松开才发一条指令，取消只还原姿态。
export function beginWorkshopDrag(items:T.Group, camera:T.Camera, cmd:string, state:State,
                                  x:number, y:number):WorkshopDrag|undefined {
  if(!dragHandle(state,cmd)) return
  items.updateWorldMatrix(true,true)
  const inverse=new T.Matrix4().copy(items.matrixWorld).invert()
  const pointer=new T.Raycaster()
  const rayAt=(u:number,v:number)=>{
    pointer.setFromCamera(new T.Vector2(u,v),camera)
    return pointer.ray.applyMatrix4(inverse)
  }
  const find=(name:string)=>items.getObjectByName(name)!
  const focus=(o:T.Object3D)=>new V().fromArray(o.userData.focus)
  function hold(object:T.Object3D, preview:Preview, undo?:()=>void):WorkshopDrag {
    const before=object.position.clone(), rotation=object.quaternion.clone()
    let active=true
    function restore(){
      if(!active) return
      active=false
      object.position.copy(before)
      object.quaternion.copy(rotation)
      undo?.()
    }
    return {
      move:(u,v)=>active ? preview(rayAt(u,v),u,v)[0] : '',
      end(u,v){
        if(!active) return
        const command=preview(rayAt(u,v),u,v)[1]
        restore()
        return command
      },
      cancel:restore,
    }
  }

  const index=Number(cmd.at(-1))
  if(cmd==='spout') {
    if(teaInfo(state).full) return
    const pot=find('月纹提梁壶')
    const preview=pot.userData.preview as (point?:T.Vector3,side?:number,lean?:number)=>void
    const cups=[focus(find('__CUP_L')),focus(find('__CUP_R'))]
    const grip=atHeight(rayAt(x,y),.18).sub(pot.position)
    return hold(pot,ray=>{
      // 鼠标对准哪一只杯就把壶嘴移到它上方。先靠近再倾斜，杯子始终留在托盘上。
      const left=ray.distanceToPoint(cups[0]), right=ray.distanceToPoint(cups[1])
      const side=left<right?0:1
      const lean=1-T.MathUtils.smoothstep(Math.min(left,right),.164,.35)
      const point=atHeight(ray,.18).sub(grip)
      // 壶嘴在手的左边，给左侧多留一段距离，拖出托盘也不越过镜头边缘。
      point.set(clamp(point.x,-.38,.53),.205,clamp(point.z,-.22,.29))
      preview(point,side,lean)
      return lean===1 ? ['松手向'+(side?'右':'左')+'杯倒一口','pour'+side] : ['把茶壶拖到杯口']
    },()=>preview())
  }

  if(cmd.startsWith('tea')){
    const bowl=find('__BOWL_'+(index+1)),dose=bowl.getObjectByName('__DOSE')!
    const cups=[focus(find('__CUP_L')),focus(find('__CUP_R'))]
    return hold(dose,ray=>{
      const side=cups.findIndex(p=>ray.distanceToPoint(p)<.172)
      const point=side<0?atHeight(ray,.175):cups[side].clone().setY(.18)
      dose.position.copy(bowl.worldToLocal(items.localToWorld(point)))
      return side<0 ? ['拖到左杯或右杯'] : ['松手给'+(side?'右杯':'左杯')+'加'+crops[index],'tray'+side+index]
    })
  }
  if(cmd==='brush') {
    const brush=find('__BRUSH')
    const dishes=sauces.map((_,i)=>focus(find('__SAUCE_'+(i+1))))
    const balls=(brush.userData.balls as number[][]).map(p=>new V().fromArray(p))
    const paint=brush.userData.preview as (dip:number,touched:number)=>void
    let dip=state.dip, touched=0
    const stroke=():[string,string]=>state.detailBrush
      ? ['松手只刷碰到的团子 · '+sauces[dip],'paint'+dip+touched]
      : ['松手刷好整串'+sauces[dip],'brush'+dip]
    return hold(brush,ray=>{
      const dish=atHeight(ray,.052)
      const hit=dishes.findIndex(p=>p.distanceTo(dish)<.145)
      if(hit>=0) {
        if(hit!==dip) touched=0
        dip=hit
        brush.position.copy(dish)
        brush.rotation.set(0,0,.75)
        paint(dip,touched)
        return ['蘸了'+sauces[dip]+'，拖到团子上','dip'+dip]
      }
      // 让刷毛落在团子的球面上，扫过哪一颗就先给哪一颗上色。
      // 球面投影在交界处会略有重叠，按最近球心选择，避免小刷误刷前一颗。
      const distances=balls.map(p=>ray.distanceToPoint(p))
      const nearest=Math.min(...distances)
      const ball=nearest<.137?distances.indexOf(nearest):-1
      if(ball>=0) {
        const contact=ray.intersectSphere(new T.Sphere(balls[ball],.124),new V())
        brush.position.copy(contact ?? ray.closestPointToPoint(balls[ball],new V()))
        brush.rotation.set(.59,0,.93)
        if(dip>=0) {
          touched |= 1<<ball
          paint(dip,touched)
          return stroke()
        }
        return ['刷子还没蘸酱']
      }
      // 横扫两颗以上后，允许在串的两端稍微收过头。甩到台面远处仍然取消。
      const swept=touched!==0 && (touched & (touched-1))!==0
      if(swept && balls.some(p=>ray.distanceToPoint(p)<.207)){
        brush.position.copy(ray.closestPointToPoint(balls[1],new V()))
        brush.rotation.set(.59,0,.93)
        return stroke()
      }
      const point=atHeight(ray,.23)
      brush.position.set(clamp(point.x,-.73,.63),.23,clamp(point.z,-.39,.48))
      brush.rotation.set(0,0,.73)
      return [dip<0?'拖到酱碟里蘸酱':'已蘸'+sauces[dip]+'，扫过团子']
    },()=>paint(state.dip,0))
  }

  const center=focus(find('__MORTAR'))
  if(cmd==='plate'){
    const plate=find('__SPLIT'),half=find('__HALF')
    return hold(half,ray=>{
      const caught=ray.distanceToPoint(center)<.244
      const point=caught?center.clone().setY(.26):atHeight(ray,.19)
      half.position.copy(plate.worldToLocal(items.localToWorld(point)))
      return caught?['松手把留的半份倒回去','returnDose']:['把留的半份拖进石钵']
    })
  }
  if(cmd.startsWith('bowl')) {
    const bowl=find('__BOWL_'+(index+1))
    const dose=bowl.getObjectByName('__DOSE')!
    const plate=state.tools.includes('dish') ? focus(find('__SPLIT')):undefined
    return hold(dose,ray=>{
      const split=plate && ray.distanceToPoint(plate)<.125
      const caught=ray.distanceToPoint(center)<.244
      const point=caught ? center.clone() : atHeight(ray,.19)
      point.x=clamp(point.x,-.69,.69)
      point.z=clamp(point.z,-.39,.4)
      if(caught) point.y=.26
      dose.position.copy(bowl.worldToLocal(items.localToWorld(point)))
      if(state.grind[index]) return ['石钵里已经有'+crops[index]+'了']
      if(split) return state.split?['每钵只能留一味']:['松手留半份'+crops[index],'split'+index]
      return caught ? ['松手放入'+crops[index],'add'+index] : ['把'+crops[index]+'拖进石钵']
    })
  }

  const pestle=find('__PESTLE'), grist=find('__GRIST')
  const ready=herbInfo(state).canGrind
  const mid=items.localToWorld(center.clone()).project(camera)
  const [sx,sy]=[camera.projectionMatrix.elements[0],camera.projectionMatrix.elements[5]]
  const arc=Math.PI*2/3
  let previous:number|undefined, angle=0, done=false, fine=false
  // 用投影后的钵心算角度，屏幕长宽比和侧栏偏移都不会改变手感。
  function rotate(u:number,v:number) {
    const dx=(u-mid.x)/sx, dy=(v-mid.y)/sy
    if(Math.hypot(dx,dy)<.02) { previous=undefined; return }
    const a=Math.atan2(dy,dx)
    if(previous!==undefined) {
      const delta=a-previous
      const step=Math.atan2(Math.sin(delta),Math.cos(delta))
      // 快速直穿钵心会跳近半圈，不算研磨。
      if(Math.abs(step)<Math.PI*.72) angle+=step
    }
    previous=a
    done ||= Math.abs(angle)>=arc-1e-6
    fine ||= !!state.doubleGrind && Math.abs(angle)>=arc*2-1e-6
    return a
  }
  rotate(x,y)
  return hold(pestle,(ray,u,v)=>{
    const a=fine?undefined:rotate(u,v)
    if(a!==undefined) {
      const dx=Math.cos(a), dz=-Math.sin(a)
      pestle.position.set(.048*dx,.093,.048*dz)
      pestle.quaternion.setFromUnitVectors(new V(0,1,0),new V(.56*dx,.83,.56*dz).normalize())
      grist.rotation.y=angle*.5
      grist.scale.y=1-.24*(done ? 1 : Math.abs(angle)/arc)
    }
    if(!ready) return [state.grind.some(Boolean)?'已经磨到细末了':'先把原料放进石钵']
    if(ray.distanceToPoint(center)>.62) return ['移回钵边再松手']
    if(fine) return ['已磨到细末，松手收杵','fine']
    if(done && state.doubleGrind) return ['松手轻捣，继续转到第二格磨细','grind']
    return done ? ['松手，钵里的料一起磨一档','grind'] : ['绕钵心转一档 · '+Math.floor(Math.abs(angle)/arc*100)+'%']
  },()=>{grist.rotation.y=0;grist.scale.y=1})
}
