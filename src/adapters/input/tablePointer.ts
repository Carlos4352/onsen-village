import type { WorkshopTables } from '../renderer/workshop/tables.ts'
import { accepts, type Station, type WorkshopInput } from '../../domain/workshop.ts'

type Scene = {tables: WorkshopTables, station: Station}
type Point = {x: number, y: number}
type Press = Point & {
  pointer: number, id: string, origin: Point, dragged: boolean,
  gesture?: ReturnType<WorkshopTables['beginDrag']>
}
type Hooks = {
  scene(): Scene | undefined
  send(command: string, input: WorkshopInput): void
  point(id?: string, location?: Point, hint?: string): void
  redraw(): void
}

/** 岛上和图册共用。坐标相对整张画布，桌面深度由实际相机决定。 */
export function tablePointer(canvas: HTMLCanvasElement, signal: AbortSignal, hooks: Hooks) {
  let press: Press | undefined
  const on = {signal}
  const cursor = (e: PointerEvent) => {
    const r=canvas.getBoundingClientRect()
    return {x:2*(e.clientX-r.left)/r.width-1, y:1-2*(e.clientY-r.top)/r.height}
  }
  const clear = () => {
    const p = press
    press=undefined
    if(p && canvas.hasPointerCapture(p.pointer)) canvas.releasePointerCapture(p.pointer)
    canvas.style.cursor=''
    hooks.point()
  }
  function cancel() {
    if(press?.gesture) {
      press.gesture.cancel()
      hooks.redraw()
    }
    clear()
  }
  canvas.addEventListener('pointerdown', e=>{
    if(press || !e.isPrimary || e.button!==0 || e.ctrlKey || e.altKey || e.metaKey) return
    const scene=hooks.scene()
    if(!scene) return
    const origin=cursor(e)
    const id=scene.tables.pick(scene.station,origin.x,origin.y)
    if(!id || (!scene.tables.draggable(scene.station,id) && !accepts(scene.station,id,'click'))) return
    press={id,origin,x:e.clientX,y:e.clientY,pointer:e.pointerId,dragged:false}
    canvas.setPointerCapture(e.pointerId)
    e.preventDefault()
  },on)
  canvas.addEventListener('pointermove',e=>{
    const scene=hooks.scene()
    if(!scene || !e.isPrimary) return
    const pos=cursor(e)
    if(!press) {
      const id=scene.tables.pick(scene.station,pos.x,pos.y)
      canvas.style.cursor=id && scene.tables.draggable(scene.station,id)?'grab':id && accepts(scene.station,id,'click')?'pointer':''
      hooks.point(id,id?scene.tables.marker(scene.station,id) ?? pos:undefined)
      return
    }
    if(press.pointer!==e.pointerId) return
    if(!press.dragged && Math.hypot(e.clientX-press.x,e.clientY-press.y)>=5){
      press.dragged=true
      if(scene.tables.draggable(scene.station,press.id)) press.gesture=scene.tables.beginDrag(scene.station,press.id,press.origin.x,press.origin.y)
    }
    if(!press.gesture) return
    canvas.style.cursor='grabbing'
    hooks.point(press.id,pos,press.gesture.move(pos.x,pos.y))
    hooks.redraw()
  },on)
  canvas.addEventListener('pointerup', e=>{
    const p=press
    if(!p || p.pointer!==e.pointerId) return
    const scene=hooks.scene()
    const pos=cursor(e)
    if(!scene || Math.abs(pos.x)>1 || Math.abs(pos.y)>1) { cancel();return }
    let cmd: string | undefined
    if(p.gesture) {
      cmd=p.gesture.end(pos.x,pos.y)
      hooks.redraw()
    } else if(!p.dragged && accepts(scene.station,p.id,'click') && Math.hypot(e.clientX-p.x,e.clientY-p.y)<5 && scene.tables.pick(scene.station,pos.x,pos.y)===p.id){
      cmd=p.id
    }
    clear()
    if(cmd) hooks.send(cmd,p.gesture?'drag':'click')
  },on)
  canvas.addEventListener('pointerleave',()=>{if(!press) clear()},on)
  canvas.addEventListener('pointercancel',cancel,on)
  canvas.addEventListener('lostpointercapture',e=>{if(press?.pointer===e.pointerId) cancel()},on)
  window.addEventListener('blur',cancel,on)
  window.addEventListener('resize',cancel,on)
  signal.addEventListener('abort',cancel,{once:true})
  return {cancel, get busy(){return !!press}}
}
