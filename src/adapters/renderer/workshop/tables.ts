import * as T from 'three/webgpu'
import type { State, Station } from '../../../domain/workshop.ts'
import { counter, herbs, teaFlavors } from './props.ts'
import { tea } from './tea.ts'
import { dango } from './dango.ts'
import { garden } from './garden.ts'
import type { WorkshopKit } from './baked.ts'
import { beginWorkshopDrag, dragHandle } from './drag.ts'

export const cameras = {
  garden: { angle:55, width:3.18, height:1.92, look:.23 },
  dango: { angle:35, width:1.98, height:1.24, look:.12 },
  tea: { angle:45, width:1.98, height:1.24, look:.09 },
  herbs: { angle:50, width:1.98, height:1.24, look:.10 },
} as const

type Placement = { id:Station, x:number, z:number, yaw:number }
type Table = { mount:T.Group, items:T.Group, state:State, play?:(now:number)=>boolean }
type Motion = (t:number, cmd:string, old:State)=>void
const builders = { garden, tea, dango, herbs }

// 模型以台面为局部原点，+Z 是玩家站的一侧。茶具额外垫在木托盘上。
function contents(id:Station, state:State) {
  const items = builders[id](state)
  if (id==='tea') {
    items.position.y=.024
    items.add(teaFlavors(state))
  }
  return items
}

function animation(items:T.Group, cmd:string, state:State, old:State) {
  const frame = items.userData.animate as Motion|undefined
  if (!cmd || !frame) return
  const pours = /^pour[01]$/.test(cmd) ? state.tea.length-old.tea.length : 0
  if (!pours && !/^(flip|flipPair|back|fire|firePair|smell|grind|fine|add[012]|makeHerb|seal|harvest|seed[0-3]|keep[0-3]|rotate[0-3]|nextTrain)$/.test(cmd)) return
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    frame(1,cmd,old)
    return
  }
  const duration = pours>1 ? 1580 : cmd==='smell' ? 1280 : cmd==='makeHerb' ? 1440 : 660
  const start = performance.now()
  frame(0,cmd,old)
  return (now:number)=>{
    const t = T.MathUtils.clamp((now-start)/duration,0,1)
    frame(t,cmd,old)
    return t<1
  }
}

// 只释放本工位拥有的程序几何。共享 GLB 由工位套件统一释放。
export function disposeParts(group:T.Group) {
  const materials = new Set<T.Material>()
  const shapes = new Set<T.BufferGeometry>()
  group.removeFromParent()
  group.traverse(node=>{
    if (!(node instanceof T.Mesh) || node.userData.workshopShared) return
    if (node instanceof T.InstancedMesh) node.dispose()
    shapes.add(node.geometry)
    const m=node.material
    if (Array.isArray(m)) m.forEach(a=>materials.add(a))
    else materials.add(m)
  })
  group.clear()
  for (const m of materials) m.dispose()
  for (const s of shapes) s.dispose()
}

/** 岛上常驻的实物和一台近景相机。图册也是调用方，只放一个工位。 */
export class WorkshopTables {
  readonly root = new T.Group()
  private tables = new Map<Station,Table>()
  private lens = new T.PerspectiveCamera(33,1,.04,26)
  private ray = new T.Raycaster()

  constructor(layout:readonly Placement[], state:State, private kit?: WorkshopKit) {
    this.lens.name='__CAM'
    for (const {id,x,z,yaw} of layout) {
      const mount = new T.Group()
      mount.name=id
      mount.position.set(x,id==='garden'?0:.82,z)
      mount.rotation.y=yaw
      if (id!=='garden') mount.add(counter(id))
      const items = contents(id,state)
      mount.add(items)
      this.kit?.apply(mount,id)
      this.root.add(mount)
      this.tables.set(id,{mount,items,state})
    }
  }

  // 新指令（包括撤销）只替换这桌的活动件与动画，旧动画不会再回写。
  update(id:Station, state:State, cmd='') {
    const table = this.tables.get(id)!
    disposeParts(table.items)
    table.items=contents(id,state)
    table.mount.add(table.items)
    this.kit?.apply(table.items,id)
    table.play=animation(table.items,cmd,state,table.state)
    table.state=state
  }

  tick(nowMs:number) {
    let playing=false
    for (const table of this.tables.values()) {
      if (!table.play) continue
      if (table.play(nowMs)) playing=true
      else table.play=undefined
    }
    return playing
  }

  // 传可用画幅的宽高比。若侧栏占了画布，在返回的相机上设 viewOffset。
  camera(id:Station, aspect:number, pullback=0) {
    const {mount}=this.tables.get(id)!
    const {angle,width,height,look}=cameras[id]
    const lens=this.lens
    if (lens.view?.enabled) lens.clearViewOffset()
    lens.aspect=aspect
    const distance=(1+pullback*.50)*Math.max(width/aspect,height)/(2*Math.tan(lens.fov*Math.PI/360))
    const rad=(angle-pullback*14)*Math.PI/180
    mount.localToWorld(lens.position.set(0,look+distance*Math.sin(rad),distance*Math.cos(rad)))
    lens.lookAt(mount.localToWorld(new T.Vector3(0,look,0)))
    lens.updateProjectionMatrix()
    lens.updateMatrixWorld()
    return lens
  }

  draggable(id:Station,cmd:string) {
    return dragHandle(this.tables.get(id)!.state,cmd)
  }

  // 两个接口均使用整张画布的 NDC，直接复用最近一次取景（含侧栏偏移）。
  beginDrag(id:Station,cmd:string,x:number,y:number) {
    const table = this.tables.get(id)!
    table.play?.(Infinity)
    table.play = undefined
    return beginWorkshopDrag(table.items,this.lens,cmd,table.state,x,y)
  }

  pick(id:Station, x:number, y:number):string|undefined {
    const {items}=this.tables.get(id)!
    items.updateWorldMatrix(true,true)
    this.ray.setFromCamera(new T.Vector2(x,y),this.lens)
    for (const hit of this.ray.intersectObject(items,true)) {
      let cmd:string|undefined, skip=false
      for (let node:T.Object3D|null=hit.object; node; node=node.parent) {
        if (!node.visible || node.userData.passThrough) {skip=true; break}
        cmd ??= node.userData.action
      }
      // 最前方的不透明物没有动作时也会挡住后面的操作目标。
      if (!skip) return cmd
    }
  }

  marker(id:Station, cmd:string) {
    const {items}=this.tables.get(id)!
    let point:{x:number,y:number}|undefined
    items.traverse(node=>{
      const {action,focus}=node.userData
      if (point || action!==cmd || !focus) return
      const {x,y}=items.localToWorld(new T.Vector3().fromArray(focus)).project(this.lens)
      point={x,y}
    })
    return point
  }

  dispose() {
    disposeParts(this.root)
    this.tables.clear()
  }
}
