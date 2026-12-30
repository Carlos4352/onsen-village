import * as T from 'three/webgpu'
import type { State, Station } from '../../../../src/domain/workshop.ts'
import { courtyard } from '../../../../src/adapters/renderer/workshop/garden.ts'
import { WorkshopTables, disposeParts } from '../../../../src/adapters/renderer/workshop/tables.ts'

export { cameras } from '../../../../src/adapters/renderer/workshop/tables.ts'
export type { Station }
type Hit = {id:string, x:number, y:number} // 画布内的百分比

export async function stage(canvas:HTMLCanvasElement, send:(cmd:string)=>void, point:(pick:Hit|null)=>void) {
  const flags=new URLSearchParams(location.search)
  const low=flags.get('quality')==='low'
  const renderer=new T.WebGPURenderer({
    canvas, antialias:!low, forceWebGL:flags.get('backend')==='webgl2',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,low?1:1.8))
  await renderer.init()
  const backend=(renderer.backend as {isWebGLBackend?:boolean}).isWebGLBackend?'WebGL 2':'WebGPU'
  const scene=new T.Scene()
  scene.background=new T.Color(0xf8eac5)
  scene.fog=new T.Fog(0xffefcc,5.6,11)
  const sun=new T.DirectionalLight(0xffefd8,2.15)
  sun.position.set(-2.5,5,2.3)
  const sky=new T.HemisphereLight(0xfff9e9,0xe4c49f,1.80)
  const side=new T.DirectionalLight(0xe0efff,.45)
  side.position.set(2,1,-4)
  if(!low) {
    renderer.shadowMap.enabled=true
    sun.castShadow=true
    Object.assign(sun.shadow.camera,{near:.15,far:11,left:-2.4,right:2.4,top:2.4,bottom:-2.4})
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.mapSize.set(1024,1024)
    sun.shadow.normalBias=.0035
    sun.shadow.bias=-.00025
    sun.shadow.radius=2
  }
  const terrain=courtyard()
  scene.add(terrain,sky,sun,side)
  let station:Station='garden'
  let tables:WorkshopTables|undefined
  let active=false, animation=0, enterStart=0, enterTime=0
  let press:{id:string,x:number,y:number,pointerId:number}|null=null

  function draw(now:number) {
    cancelAnimationFrame(animation)
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!active||!tables||!w||!h)return
    const dpr=renderer.getPixelRatio()
    if(canvas.width!==Math.floor(w*dpr)||canvas.height!==Math.floor(h*dpr)) renderer.setSize(w,h,false)
    const pullback=enterTime ? Math.max(0,1-Math.max(0,now-enterStart)/enterTime)**3 : 0
    const moving=tables.tick(now)
    renderer.render(scene,tables.camera(station,w/h,pullback))
    if(moving||pullback) animation=requestAnimationFrame(draw)
  }
  function pick(event:PointerEvent):Hit|null {
    if(!active) return null
    const bounds=canvas.getBoundingClientRect()
    const x=(event.clientX-bounds.left)/bounds.width,y=(event.clientY-bounds.top)/bounds.height
    const id=tables?.pick(station,x*2-1,1-y*2)
    return id ? {id,x:x*100,y:y*100} : null
  }
  function show(which:Station, s:State, cmd='') {
    cancel()
    const entering=!active||station!==which
    enterStart=performance.now()
    enterTime=entering&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches ? (active?350:520) : 0
    if(!tables||entering){
      tables?.dispose()
      tables=new WorkshopTables([{id:which,x:0,z:0,yaw:0}],s)
      scene.add(tables.root)
    }else tables.update(which,s,cmd)
    station=which
    active=true
    draw(enterStart)
  }
  const resize=new ResizeObserver(()=>draw(performance.now()))
  resize.observe(canvas)
  const off=new AbortController()
  const on={signal:off.signal}
  function cancel(){ press=null;point(null);canvas.style.cursor='' }
  canvas.addEventListener('pointermove',e=>{
    const hit=pick(e)
    canvas.style.cursor=hit?'pointer':''
    point(hit)
  },on)
  canvas.addEventListener('pointerleave',cancel,on)
  canvas.addEventListener('pointercancel',cancel,on)
  window.addEventListener('blur',cancel,on)
  canvas.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0) return
    const hit=pick(e)
    press=hit?{id:hit.id,x:e.clientX,y:e.clientY,pointerId:e.pointerId}:null
  },on)
  canvas.addEventListener('pointerup',e=>{
    const p=press
    cancel()
    if(!p||e.pointerId!==p.pointerId||Math.hypot(e.clientX-p.x,e.clientY-p.y)>8)return
    if(pick(e)?.id===p.id)send(p.id)
  },on)
  return {
    backend,show,
    leave(){cancelAnimationFrame(animation);active=false;cancel()},
    marker(id:string){
      const v=tables?.marker(station,id)
      return v ? {id,x:(v.x+1)*50,y:(1-v.y)*50} : null
    },
    destroy(){
      cancelAnimationFrame(animation)
      active=false
      off.abort()
      resize.disconnect()
      tables?.dispose()
      disposeParts(terrain)
      sun.shadow.dispose()
      renderer.dispose()
    }
  }
}
