import {tablePointer} from '../adapters/input/tablePointer'
import {loadWorkshopKit} from '../adapters/renderer/workshop/baked'
import {CoastLook} from '../adapters/input/coastLook'
import {CoastRenderer} from '../adapters/renderer/coastRenderer'
import {WorkshopTables} from '../adapters/renderer/workshop/tables'
import type {Place} from '../application/workshopFloor'
import {WorkshopSession} from '../application/workshopSession'
import {coastConfig} from '../content/load'
import {clamp} from '../domain/types'
import type {Station, WorkshopInput} from '../domain/workshop'
import {orderGuide} from '../domain/workshopOrders'
import {defaultLens, lookRate} from '../ports/coastLens'
import {workshopHud} from '../ui/workshopHud'
import {workshopScene, trialPlaces} from './workshopScene'
import {aim} from './coastField'

/** 地图 1 的独立手作试玩。复用池畔现场、来客和列车，不打开存档。 */
export async function startWorkshop(root:HTMLElement) {
  const opts=new URLSearchParams(location.search)
  const island=workshopScene()
  const game=new WorkshopSession(island,trialPlaces)
  const canvas=document.createElement('canvas')
  canvas.tabIndex=0
  canvas.setAttribute('aria-label','池畔手作')
  const renderer=new CoastRenderer(canvas,island.view.grid,coastConfig.coast)
  const [backend,kit]=await Promise.all([
    renderer.init(opts.get('backend')==='webgl2',opts.get('quality')==='low'),loadWorkshopKit()
  ])
  const tables=new WorkshopTables(game.places,game.state,kit)
  canvas.style.touchAction='none'
  canvas.dataset.workshopParts=kit.ids.join(',')
  let parts=0
  tables.root.traverse(o=>{if(o.userData.workshopShared) parts++})
  canvas.dataset.baked=String(parts)
  renderer.props.add(tables.root)
  const hud=workshopHud(game.places.map(p=>p.id),backend)
  document.title='池畔手作 · 潮见岛'
  root.replaceChildren(canvas,hud.root)
  renderer.resize()
  const abort=new AbortController(), on={signal:abort.signal}
  const keys=new Set<string>()
  const lens=defaultLens
  let yaw=Math.PI+.072, pitch=-.172, shoulder=opts.get('view')==='shoulder'
  let previous=performance.now(), partial=0, time=0, animation=0, opened=0
  let note='', until=0
  let repaint=true
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const look=new CoastLook(canvas,on.signal,()=>{},(x,y)=>{
    if(game.destination || game.active) return
    yaw+=x*lookRate(lens.look)
    pitch=clamp(pitch-y*lookRate(lens.look),-1.45,.81)
  })
  look.setField(true)
  const show=(message='')=>hud.show(game.state,game.orders,game.active,message,game.product)
  const say=(text:string)=>{note=text;until=performance.now()+2100}
  const pointer=tablePointer(canvas,on.signal,{
    scene:()=>game.active && !game.product && hud.resume.hidden?{tables,station:game.active}:undefined,
    send:use,
    point:hud.tip,
    redraw:()=>{repaint=true}
  })
  const clear=pointer.cancel
  const {tech}=hud
  function toggleBook(){
    clear();keys.clear()
    if(tech.dialog.open){
      tech.dialog.close()
      look.setField(!game.active)
    }else{
      game.stop()
      look.setField(false)
      tech.show(game.state,game.orders)
      tech.dialog.showModal()
    }
    repaint=true;previous=performance.now()
  }
  function manage(data:DOMStringMap){
    if(data.close!==undefined) return toggleBook()
    let note=''
    if(data.buy && game.buy(data.buy)){
      note=game.state.message
      // 置办时刷新对应陈列。成品展示仍等「再做一份」后才切到下一份草稿。
      if(data.buy==='bed3'||data.buy==='bed4') tables.update('garden',game.state)
      if(game.active && !game.product && game.active!=='garden') tables.update(game.active,game.state)
    }
    if(data.clip && game.clip(data.clip)) note=game.state.message
    if(data.sample!==undefined && game.menu('sample',data.sample)) note=data.sample?'下桌试卖已选好。':'已保留本次试卖机会。'
    if(data.feature!==undefined && game.menu('feature',data.feature)) note=data.feature?'已换好推荐，下桌生效。':'推荐已摘下。'
    show()
    tech.show(game.state,game.orders,note,data.tab)
    repaint=true
  }
  tech.dialog.addEventListener('cancel',e=>{e.preventDefault();toggleBook()},on)
  show()
  function point(place:Place) {
    const height=place.id==='garden'?.34:.96
    const facing=aim(island.position,place,lens.eye-height)
    yaw=facing.yaw;pitch=facing.pitch
  }
  function enter(){
    const id=game.enter(yaw)
    if(!id){say(game.destination?'还在走，停下后再按 F':'先走到工位正面，面向它再按 F');return}
    clear();keys.clear();look.setField(false)
    tables.update(id,game.state)
    repaint=true;opened=performance.now()
    show()
    drawTable(opened)
  }
  function leave(){
    clear();keys.clear();game.leave()
    show()
    hud.resume.hidden=true;until=0;previous=performance.now()
    look.setField(true)
    canvas.focus({preventScroll:true})
  }
  function go(id:Station){
    if(game.active) leave()
    keys.clear();until=0
    // 已在工位前连续按数字键和 F，不要为了原地走一步而吞掉 F。
    if(game.floor.facing(yaw)===id){game.stop();return}
    if(!game.approach(id)) say('找不到通往这里的路，换个位置试试')
  }
  function use(cmd:string,input:WorkshopInput='click'){
    const before=game.state
    if(!game.active || !game.perform(yaw,cmd,input)) return
    clear();repaint=true
    // 结算已经清空配方。先把满杯、烤串和扎紧的药包留给玩家看。
    if(!game.product) tables.update(game.active,game.state,cmd)
    else if(game.product.kind==='herbs') tables.update('herbs',before,'seal')
    show(game.state.message)
  }
  function step(count:number){
    const before=game.state
    for(let i=0;i<count;i++) game.step()
    if(before!==game.state){
      tables.update('garden',game.state,'nextTrain')
      show()
    }
  }

  // 同一张画布。近景只换相机，台面上原来的物件接受点选。
  function drawTable(now:number){
    const rect=hud.frame.getBoundingClientRect()
    if(!rect.width || !rect.height || !game.active) return
    const travel=reduced.matches?0:clamp(1-(now-opened)/330,0,1)**3
    const camera=tables.camera(game.active,rect.width/rect.height,travel)
    camera.setViewOffset(rect.width,rect.height,-rect.x,-rect.y,canvas.clientWidth,canvas.clientHeight)
    return camera
  }
  function serve(ids:number[]){
    const paid=game.serve(ids)
    if(!paid) return
    const text=`已交给客人，收了 ${paid} 文。`
    if(!game.active) say(text)
    show(text)
  }
  // 点单直接指路，只有已经做好的那一份才能划单收钱。
  function ticket(id:number){
    const t=game.orders.tickets.find(t=>t.id===id)
    if(!t || t.status==='served') return
    if(t.status==='ready') return serve([id])
    game.select(id)
    const {goal}=orderGuide(game.orders,game.state)
    if(game.active===goal && game.product) {
      game.another();repaint=true
      tables.update(game.active,game.state)
    }
    show()
    if(goal!=='done' && goal!==game.active) go(goal)
  }
  function guide(){
    const {goal,ready}=orderGuide(game.orders,game.state)
    if(ready.length) return serve(ready.map(t=>t.id))
    if(goal!=='done' && goal!==game.active) go(goal)
  }
  function showTip(cmd?:string){
    hud.tip(cmd,cmd && game.active ? tables.marker(game.active,cmd):undefined)
  }
  hud.root.addEventListener('click',e=>{
    const button=(e.target as HTMLElement).closest('button')
    if(!button || button.disabled) return
    const data=button.dataset
    if(tech.dialog.open) return manage(data)
    if(!hud.resume.hidden){hud.resume.hidden=true;return}
    if(data.tech!==undefined) return toggleBook()
    clear()
    if(data.ticket) ticket(Number(data.ticket))
    else if(data.serve!==undefined) serve(data.serve.split(',').map(Number))
    else if(data.next!==undefined && game.nextTable()){
      if(game.active) leave()
      else show()
      say(`第 ${game.orders.round} 桌点好菜了。点上方的单子可以带路。`)
    }
    else if(data.act) use(data.act)
    else if(data.more!==undefined && game.active){
      game.another();repaint=true
      tables.update(game.active,game.state)
      show()
    }
    else if(data.leave!==undefined) leave()
    else if(data.enter!==undefined) enter()
    else if(data.walk) go(data.walk as Station)
    else if(data.wait!==undefined){
      if(game.active) leave()
      partial=0;step(island.view.train.toArrival)
      say('列车到站了，去药圃看看吧')
    }else if(data.replay!==undefined) location.reload()
  },on)
  hud.root.addEventListener('pointerover',e=>{
    const target=(e.target as Element).closest<HTMLElement>('[data-act],[data-part]')
    showTip(target?.dataset.act ?? target?.dataset.part)
  },on)
  hud.root.addEventListener('pointerout',()=>hud.tip(),on)
  canvas.addEventListener('pointerdown',e=>{
    if(game.active || !e.isPrimary || e.button!==0 || e.altKey || e.metaKey || e.ctrlKey) return
    if(!look.looking) look.enter()
    else enter()
  },on)
  window.addEventListener('blur',()=>{clear();keys.clear();game.stop();hud.resume.hidden=!game.active},on)
  window.addEventListener('keydown',e=>{
    if(e.altKey || e.metaKey || e.ctrlKey || e.repeat) return
    const code=e.code
    if(code==='KeyT' && hud.resume.hidden && !pointer.busy){toggleBook();return}
    if(tech.dialog.open) return
    if(code==='Escape'){
      if(game.active) leave()
      else game.stop()
      return
    }
    if(!hud.resume.hidden || pointer.busy) return
    if(code==='KeyE'){guide();return}
    if(game.active) return
    if(/^Key[WASD]$/.test(code)){keys.add(code);game.stop();until=0}
    if(code==='KeyF') enter()
    if(code==='KeyV') shoulder=!shoulder
    if(/^Digit[1-4]$/.test(code)) go(game.places[Number(code.at(-1))-1].id)
  },on)
  window.addEventListener('keyup',e=>keys.delete(e.code),on)

  function move(dt:number){
    const dest=game.destination
    if(dest){game.advance(dt*3.6);point(dest);until=0;return}
    const axis=(a:string,b:string)=>Number(keys.has('Key'+a))-Number(keys.has('Key'+b))
    const f=axis('W','S'),r=axis('D','A')
    if(!f && !r) return
    const k=dt*3.6/Math.hypot(f,r)
    const dx=Math.sin(yaw)*f+Math.cos(yaw)*r, dz=Math.sin(yaw)*r-Math.cos(yaw)*f
    game.floor.move(island.position.x+dx*k,island.position.z)
    game.floor.move(island.position.x,island.position.z+dz*k)
  }
  function draw(now:number){
    const dt=clamp((now-previous)*.001,0,.25)
    previous=now
    if(!document.hidden && !game.active && !tech.dialog.open){
      move(dt)
      time+=dt
      partial+=dt/coastConfig.balance.simulation.realSecondsPerGameMinute
      if(partial>=1){step(Math.floor(partial));partial%=1}
    }
    animation=requestAnimationFrame(draw)
    const moving=tables.tick(now)
    if(game.active && !moving && !repaint && now-opened>360) return
    repaint=moving || now-opened<=330
    const pose={lens,first:!shoulder,shoulder,position:island.position,yaw,pitch,zoom:1,pan:{x:0,z:0}}
    renderer.pose(pose)
    renderer.render(island.view,null,undefined,pose,time,partial,game.active?drawTable(now):undefined)
    if(!game.active){
      hud.field(game.floor.facing(yaw),game.destination?.id,island.view.train.toArrival,now<until?note:'')
      game.places.forEach((p,i)=>hud.label(i,renderer.project(p,p.id==='garden'?1.05:1.55)))
    }
  }
  window.addEventListener('resize',()=>{renderer.resize();repaint=true},on)
  document.addEventListener('visibilitychange',()=>{previous=performance.now();repaint=true},on)
  window.addEventListener('pagehide',e=>{
    if(e.persisted) return
    cancelAnimationFrame(animation)
    abort.abort();tables.dispose();kit.dispose();renderer.dispose()
  },on)
  draw(performance.now())
}
