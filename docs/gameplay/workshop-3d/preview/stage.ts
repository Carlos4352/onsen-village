import * as T from 'three/webgpu'
import type { State } from './model.ts'
import { counter, herbs, teaFlavors } from './props.ts'
import { tea } from './tea.ts'
import { dango } from './dango.ts'
import { garden, courtyard } from './garden.ts'

export type Station = 'garden'|'tea'|'dango'|'herbs'
export const cameras = {
  garden: { angle:55, width:3.18, height:1.92, look:.23 },
  dango: { angle:35, width:1.98, height:1.24, look:.12 },
  tea: { angle:45, width:1.98, height:1.24, look:.09 },
  herbs: { angle:50, width:1.98, height:1.24, look:.10 },
} as const
const builders = {garden, tea, dango, herbs}
type Hit = {id:string, x:number, y:number} // 画布内的百分比
type Motion = (t:number,cmd:string,old:State)=>void
const tableHeight = .82
const reduced = ()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches

function dispose(o:T.Object3D) {
  const materials=new Set<T.Material>()
  const shapes=new Set<T.BufferGeometry>()
  o.removeFromParent()
  o.traverse(node=>{
    if(node instanceof T.Mesh) {
      if(node instanceof T.InstancedMesh)node.dispose()
      shapes.add(node.geometry)
      const m=node.material
      if(Array.isArray(m)) m.forEach(a=>materials.add(a))
      else materials.add(m)
    }
  })
  for(const m of materials) m.dispose()
  for(const s of shapes) s.dispose()
}

export async function stage(canvas:HTMLCanvasElement, send:(cmd:string)=>void, point:(pick:Hit|null)=>void) {
  const flags=new URLSearchParams(location.search)
  const low=flags.get('quality')==='low'
  const renderer=new T.WebGPURenderer({
    canvas, antialias:!low, forceWebGL:flags.get('backend')==='webgl2',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,low?1:1.8))
  await renderer.init()
  const backend=(renderer.backend as {isWebGLBackend?:boolean}).isWebGLBackend?'WebGL 2':'WebGPU'
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(33,1,.04,26)
  camera.name='__CAM'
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
  const terrain=courtyard(), table=new T.Group()
  scene.add(terrain,table,sky,sun,side)
  const ray=new T.Raycaster(),target=new T.Vector3()
  let station:Station='garden'
  let items=new T.Group(), current:State,active=false, animation=0
  let focus: Hit[]=[]
  let press:{id:string,x:number,y:number,pointerId:number}|null=null
  let settle:(()=>void)|undefined

  function fit(pullback=0) {
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(w<=0||h<=0) return
    const config=cameras[station]
    const aspect=w/h
    if(camera.aspect!==aspect||canvas.width!==Math.floor(w*renderer.getPixelRatio())||canvas.height!==Math.floor(h*renderer.getPixelRatio()))
      renderer.setSize(w,h,false)
    const distance=(1+pullback*.50)*Math.max(config.width/aspect,config.height)/(2*Math.tan(camera.fov*Math.PI/360))
    target.set(0,table.position.y+config.look,0)
    camera.aspect=aspect
    const rad=(config.angle-pullback*14)*Math.PI/180
    camera.position.set(0,target.y+distance*Math.sin(rad),distance*Math.cos(rad))
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  function paint() {
    if(!active||!canvas.clientWidth) return
    renderer.render(scene,camera)
  }
  function refreshFocus() {
    focus=[]
    items.traverse(node=>{
      const {action,focus:local}=node.userData
      if(!action||!local) return
      const v=new T.Vector3(...local as [number,number,number])
      v.y+=table.position.y
      v.project(camera)
      focus.push({id:action,x:(v.x+1)*50,y:(1-v.y)*50})
    })
  }
  function pick(event:PointerEvent) {
    if(!active) return null
    const bounds=canvas.getBoundingClientRect()
    const x=(event.clientX-bounds.left)/bounds.width,y=(event.clientY-bounds.top)/bounds.height
    ray.setFromCamera(new T.Vector2(x*2-1,1-y*2),camera)
    // 仅当前台面的模型参加点选。先取最近的实体，避免穿过壶身点到背面。
    for(const hit of ray.intersectObject(items,true)){
      let id='', hidden=false
      for(let node:T.Object3D|null=hit.object;node;node=node.parent){
        if(!node.visible||node.userData.passThrough){ hidden=true;break }
        id ||= node.userData.action
      }
      if(hidden) continue
      if(id) return {id,x:x*100,y:y*100}
      return null
    }
    return null
  }
  function run(duration:number, frame:(t:number)=>void){
    const start=performance.now()
    settle=()=>{frame(1);refreshFocus();settle=undefined}
    if(!duration||reduced()){settle();paint();return}
    const tick=(now:number)=>{
      if(!active) return
      const t=Math.max(0,Math.min(1,(now-start)/duration))
      if(t<1){frame(t); animation=requestAnimationFrame(tick)}
      else settle?.()
      paint()
    }
    tick(start)
  }
  function finish(){
    cancelAnimationFrame(animation)
    settle?.()
  }
  function show(which:Station, s:State, cmd='') {
    const wasActive=active
    const entering=station!==which||!active
    finish()
    station=which
    active=true
    point(null)
    canvas.style.cursor=''
    press=null
    const grid=station==='garden'
    if(entering){
      while(table.children.length)dispose(table.children[0])
      table.position.y=grid?0:tableHeight
      if(!grid)table.add(counter(station))
    } else dispose(items)
    const old=current??s
    current=s
    items=builders[station](s)
    if(station==='tea'){
      items.children.slice().forEach(child=>{child.position.y+=.024})
      items.add(teaFlavors(s))
    }
    table.add(items)
    fit()
    if(entering) run(wasActive?350:520,t=>fit((1-t)**3))
    else {
      const motion=items.userData.animate as Motion|undefined
      const pour=cmd.startsWith('cup')&&s.tea.length>old.tea.length
      const span=pour?(s.tea.length-old.tea.length===1?660:1580):cmd==='smell'?1280:cmd==='makeHerb'?1440:660
      const move=motion&&(pour||/^(sauce.|flip|back|fire|smell|bowl.|makeHerb|harvest|seed[01]|keep[01]|nextTrain)$/.test(cmd))
      run(move?span:0,t=>motion?.(t,cmd,old))
    }
  }
  const resize=new ResizeObserver(()=>{
    if(active&&canvas.clientWidth){fit();refreshFocus();paint()}
  })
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
    leave(){finish();active=false;cancel()},
    marker(id:string){return focus.find(h=>h.id===id)??null},
    destroy(){finish();active=false;off.abort();resize.disconnect();dispose(scene);sun.shadow.dispose();renderer.dispose()}
  }
}
