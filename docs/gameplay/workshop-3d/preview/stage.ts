import * as T from 'three/webgpu'
import type { State, Station, WorkshopInput } from '../../../../src/domain/workshop.ts'
import { loadWorkshopKit } from '../../../../src/adapters/renderer/workshop/baked.ts'
import { tablePointer } from '../../../../src/adapters/input/tablePointer.ts'
import { courtyard } from '../../../../src/adapters/renderer/workshop/garden.ts'
import { WorkshopTables, disposeParts } from '../../../../src/adapters/renderer/workshop/tables.ts'

export { cameras } from '../../../../src/adapters/renderer/workshop/tables.ts'
export type { Station }
type Hit = {id:string, x:number, y:number,hint?:string} // 画布内的百分比

export async function stage(canvas:HTMLCanvasElement, send:(cmd:string,input:WorkshopInput)=>void, point:(pick:Hit|null)=>void) {
  const flags=new URLSearchParams(location.search)
  const low=flags.get('quality')==='low'
  const renderer=new T.WebGPURenderer({
    canvas, antialias:!low, forceWebGL:flags.get('backend')==='webgl2',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,low?1:1.8))
  const [kit]=await Promise.all([loadWorkshopKit(),renderer.init()])
  canvas.dataset.workshopParts=kit.ids.join(',')
  canvas.style.touchAction='none'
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
  function show(which:Station, s:State, cmd='') {
    cancel()
    const entering=!active||station!==which
    enterStart=performance.now()
    enterTime=entering&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches ? (active?350:520) : 0
    if(!tables||entering){
      tables?.dispose()
      tables=new WorkshopTables([{id:which,x:0,z:0,yaw:0}],s,kit)
      scene.add(tables.root)
    }else tables.update(which,s,cmd)
    station=which
    active=true
    draw(enterStart)
  }
  const resize=new ResizeObserver(()=>draw(performance.now()))
  resize.observe(canvas)
  const off=new AbortController()
  const {cancel}=tablePointer(canvas,off.signal,{
    scene:()=>active && tables?{tables,station}:undefined,
    send,
    redraw:()=>draw(performance.now()),
    point:(id,v,hint)=>point(id&&v?{id,x:(v.x+1)*50,y:(1-v.y)*50,hint}:null)
  })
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
      kit.dispose()
      disposeParts(terrain)
      sun.shadow.dispose()
      renderer.dispose()
    }
  }
}
