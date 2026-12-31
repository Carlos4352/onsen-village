import {CoastLook} from '../adapters/input/coastLook'
import {aimAtGround,mapTilt,stepEyeLevel} from '../adapters/renderer/coastCamera'
import {CoastRenderer,type CoastCameraState} from '../adapters/renderer/coastRenderer'
import {SpringScenery} from '../adapters/renderer/spring3d'
import {SpringSoil} from '../adapters/renderer/spring3d/soil'
import {slatePrint} from '../adapters/renderer/spring3d/slateRelief'
import {SpringSession} from '../application/springSession'
import {terraceConfig} from '../content/load'
import {gap,standingPoint} from '../domain/quadGrid'
import type {SpringResult} from '../domain/springDiscovery'
import {clamp} from '../domain/types'
import {defaultLens,lookRate} from '../ports/coastLens'
import {springFieldHud} from '../ui/springFieldHud'
import {aim} from './coastField'
import {ChannelSketch,WaterTools,type FieldTool,type WaterHit} from './waterTools'

/** 独立潮见岛试玩，不读写经营存档。E、R 只辅助步行和朝向。 */
export async function startSpring(root:HTMLElement){
  const params=new URLSearchParams(location.search)
  const requested=Number(params.get('seed'))
  const seed=Number.isSafeInteger(requested)&&requested>0&&requested<=0x7fffffff?requested:1
  const game=new SpringSession(terraceConfig,seed)
  const {grid,elevations}=game.view
  const canvas=document.createElement('canvas')
  canvas.tabIndex=0
  canvas.setAttribute('aria-label','潮见岛探泉')
  const renderer=new CoastRenderer(canvas,grid,terraceConfig.coast,game.view)
  const initializing=renderer.init(params.get('backend')==='webgl2',params.get('quality')==='low')
  const scenery=new SpringScenery(grid,elevations,id=>renderer.rim(game.tile(id)),seed)
  const soil=new SpringSoil(grid,seed)
  const backend=await initializing
  renderer.props.add(scenery.root)
  renderer.attachHand(scenery.hand)
  const hud=springFieldHud(backend,slatePrint)
  root.replaceChildren(canvas,hud.root)
  document.title='探泉实地试玩 · 潮见岛'
  renderer.resize()
  const abort=new AbortController(),on={signal:abort.signal}
  const keys=new Set<string>(),lens=defaultLens
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const pan={x:0,z:0}
  const works=new WaterTools(),sketch=new ChannelSketch()
  // Once the rod has left a mark, a pending channel and the exposed bed
  // can both have a valid next shovel. N swaps guidance without doing work.
  let followChannel=false
  const surveyInProgress=()=>!!game.survey.deep&&game.active.stage!=='flowing'
  const planned=()=>tool==='dig'&&(!surveyInProgress()||followChannel)?sketch.next:undefined
  function refreshHud(){
    const choice=game.mode==='first'&&tool==='dig'&&sketch.next!==undefined&&surveyInProgress()
    hud.refresh(game,tool,speed,choice?(followChannel?'channel':'survey'):undefined)
  }
  let tool:FieldTool='dig',speed=1,elapsed=0
  let mouse:{x:number;z:number}|undefined
  let panning:number|undefined
  let eye=game.floor,zoom=1,previous=performance.now(),frame=0,time=0,lower=0
  const flakesY=.03
  let {yaw,pitch}=aim(game.position,game.at(game.active.hotStone),lens.eye+eye-game.height(game.active.hotStone)-flakesY)
  const look=new CoastLook(canvas,abort.signal,()=>{},(dx,dy)=>{
    if(game.moving||hud.open||game.mode!=='first')return
    yaw+=dx*lookRate(lens.look)
    pitch=clamp(pitch-dy*lookRate(lens.look),-1.47,.81)
  })
  look.setField(true)
  const pose=():CoastCameraState=>({first:game.mode==='first',position:game.position,groundY:eye,yaw,pitch,lens,pan,zoom})
  // M、转向和施工可能落在同一帧。用这一刻的相机投射一次，
  // 让地格、共边和准星共用落点，避免沿用上次绘制的视角。
  function hitTest(camera=pose()){
    renderer.pose(camera)
    return camera.first?renderer.pick(canvas.clientWidth/2,canvas.clientHeight/2):
      mouse&&renderer.pick(mouse.x,mouse.z)
  }
  const anchor=(id:number)=>{
    if(game.active.hotStone===id&&!game.survey.deep&&game.active.frontier.includes(id))return flakesY
    return game.active.rocks.some(r=>r.id===id&&r.cap)?.025:0
  }
  function face(id:number){
    const p=planned()===id?standingPoint(grid.cells[id]):game.at(id)
    const angle=aim(game.position,p,lens.eye+eye-game.height(id)-anchor(id))
    yaw=angle.yaw
    pitch=angle.pitch
  }
  function point(){
    if(tool==='rod'){
      const signal=game.signal(yaw)
      if(!signal.locked){yaw+=signal.bearing;pitch=-.13}
    }else if(planned()!==undefined)face(planned()!)
    else if(game.searching&&game.active.source!==undefined)face(game.active.source)
    else if(game.goal!==undefined)face(game.goal)
    else hud.message('先用 1、2、3 选一块盖')
  }

  // 降到坑底的盖与原草皮不在一个平面。按实际高度取交点，避免准星在盖上却铲中前一格。
  function picked(camera:CoastCameraState,deck:number|undefined){
    if(!camera.first||tool==='rod')return
    if(tool!=='dig'||game.active.stage==='flowing'||planned()!==undefined)return deck
    const s=game.active
    let best=.24,hit:number|undefined
    for(const id of [...s.frontier,...s.rocks.map(r=>r.id)]){
      const p=aimAtGround(camera,game.height(id)+anchor(id))
      if(!p)continue
      const d=gap(p,game.at(id))
      if(d<best){hit=id;best=d}
    }
    if(hit!==undefined)return hit
    if(deck!==undefined&&s.rocks.some(r=>r.id===deck)){
      const p=aimAtGround(camera,game.height(deck)+.06)
      const floor=p&&grid.at(p)?.i
      if(floor!==undefined&&s.rocks.some(r=>r.id===floor))return floor
    }
    return deck
  }
  function focus(hover?:number){
    if(planned()!==undefined)return planned()
    if(game.active.stage==='flowing'||tool!=='dig')return hover
    if(game.stage==='dig'&&hover!==undefined&&game.active.frontier.includes(hover))return hover
    if(game.stage==='choose'&&game.goal===undefined&&game.caps.some(r=>r.id===hover))return hover
    return game.goal
  }
  function ground(){
    const bed=game.minerals
    renderer.prepareGround(game.view,game.clearance(),soil.update(game.survey,bed),bed)
  }
  let pending:Generator<void>|undefined
  function refresh(){
    sketch.trim(game.view)
    ground()
    pending=soil.prepare(game.survey)
    scenery.update(game.survey)
    refreshHud()
  }
  function panel(show:boolean){
    panning=undefined
    sketch.leave()
    works.cancel()
    keys.clear()
    game.stop()
    refreshHud()
    hud.panel(show)
    look.setPanel(show)
    if(!show)canvas.focus({preventScroll:true})
  }
  function apply(result:SpringResult){
    if(result.ok)refresh()
    hud.message(result.message,!result.ok||game.active.contradiction!==undefined)
  }
  function build(target:WaterHit|undefined,remove=false){
    if(!target||tool!=='gate'&&tool!=='bridge'){works.cancel();hud.message('请对准岛上的地格',true);return}
    const order=works.order(game.view,target,tool,remove)
    works.cancel()
    const result=game.construct(order)
    if(result.ok)ground()
    refreshHud()
    hud.message(result.message,!result.ok)
  }
  function command(cmd:string,shift=false){
    if(cmd==='tech'){panel(!hud.open);return}
    if(cmd==='clean'&&!hud.open){hud.toggleClean();return}
    if(hud.open){
      if(cmd==='unlock'){
        const result=game.research()
        if(result.ok){panel(false);pitch=-.14;tool='rod'}
        apply(result)
      }else if(cmd==='another'&&hud.confirmNew()){
        const url=new URL(location.href)
        url.searchParams.set('seed',String(seed%0x7fffffff+1))
        location.assign(url.href)
      }
      return
    }
    if(cmd==='sketch'&&game.mode==='first'&&tool==='dig'&&surveyInProgress()&&sketch.next!==undefined){
      game.stop()
      followChannel=!followChannel
      refreshHud()
      hud.message(followChannel?'继续挖沟，尺印保留':'继续探泉，沟线保留')
      return
    }
    if(cmd==='sketch'&&game.opened&&game.mode==='map'){
      works.cancel()
      sketch.active=!sketch.active
      if(sketch.active)followChannel=true
      tool='dig'
      refreshHud()
      hud.message(sketch.active?'按住左键拖出沟线，松开后回地面手挖':'已收起规划笔')
      return
    }
    if(cmd==='map'){
      panning=undefined
      keys.clear()
      sketch.leave()
      works.cancel()
      mouse=undefined
      if(tool==='bucket')tool='dig'
      game.setMode(game.mode==='map'?'first':'map')
      look.setField(game.mode==='first')
      refreshHud()
      hud.message()
      return
    }
    if(game.opened&&cmd==='speed'){
      speed=speed===1?4:speed===4?12:1
      refreshHud()
      return
    }
    if(game.opened&&(cmd==='gate'||cmd==='bridge'||cmd==='bucket'||cmd==='dig')){
      if(cmd==='bucket'&&game.mode==='map'){hud.message('回到地面再用木桶',true);return}
      game.stop()
      sketch.leave()
      works.cancel()
      tool=game.searching&&cmd==='dig'&&tool==='dig'&&game.mode==='first'?'rod':cmd===tool?'dig':cmd
      refreshHud()
      hud.message()
      return
    }
    if(game.mode==='map'){hud.message('按 M 回到地面再动手',true);return}
    if(cmd.startsWith('cap')){
      const rock=game.caps[Number(cmd.slice(3))]
      if(rock&&game.select(rock.id)){
        followChannel=false
        tool='dig'
        refreshHud()
        face(rock.id)
        hud.message(rock.cap+'盖　·　'+(game.reachable(rock.id)?'按 F 插签':'按 E 走近'))
      }
      return
    }
    if(cmd==='aim'){point();return}
    const camera=pose(),hit=hitTest(camera),id=picked(camera,hit?.tile.i)
    if(cmd==='go'){
      const target=focus(id)
      const result=game.approach(target)
      hud.walking(game.moving)
      if(!result.ok)hud.message(result.message,true)
      else if(target!==undefined){hud.message();face(target)}
      return
    }
    if(cmd==='work'&&(tool==='bridge'||tool==='gate')){build(hit,shift);return}
    if(cmd==='work'&&tool==='bucket'){
      if(id===undefined){hud.message('瞄准积水，F 取水',true);return}
      const result=game.bucket(id,shift)
      refreshHud()
      hud.message(result.message,!result.ok)
      if(result.ok)renderer.action(game.tile(id),game.height(id),false)
      return
    }
    if(tool==='rod'){
      if(cmd==='work'){
        const result=game.probe()
        if(result.ok){followChannel=false;tool='dig'}
        apply(result)
      }else if(cmd==='fill')hud.message('按 Q 换铲后再回填')
      return
    }
    const channel=surveyInProgress()&&planned()!==undefined
    if(channel&&(cmd==='confirm'||cmd==='exclude')){
      hud.message('按 N 回到探泉，再看岩盖')
      return
    }
    if(cmd==='confirm'){
      const marked=game.active.marked
      if(marked!==undefined&&marked!==id){hud.message('请先对准已插签的盖，再按回车确认',true);return}
      apply(game.act('confirm',marked))
      return
    }
    if(cmd!=='work'&&cmd!=='exclude'&&cmd!=='fill')return
    const outside=id!==undefined&&!game.active.rocks.some(r=>r.id===id)
    const type=cmd==='fill'||cmd==='exclude'?cmd:channel||outside||game.stage==='dig'||game.stage==='flowing'?'reveal':game.stage==='choose'?'mark':'open'
    const guided=channel&&type==='reveal'&&id===planned()
    const result=game.act(type,id)
    if(result.ok&&id!==undefined&&type!=='exclude'&&type!=='mark')renderer.action(game.tile(id),game.height(id),false)
    apply(result)
    if(guided&&result.ok)hud.message(sketch.next===undefined?'沟线挖完，按 R 继续探泉':sketch.text)
  }

  hud.root.addEventListener('click',event=>{
    const el=event.target instanceof Element?event.target.closest<HTMLElement>('[data-do]'):null
    if(el?.dataset.do){
      command(el.dataset.do)
      if(!hud.open)canvas.focus({preventScroll:true})
    }else if(hud.open&&event.target instanceof Element&&event.target.classList.contains('sf-book'))panel(false)
  },on)
  canvas.addEventListener('contextmenu',e=>{if(game.mode==='map')e.preventDefault()},on)
  canvas.addEventListener('pointermove',e=>{
    if(game.mode==='map'){
      if(panning!==undefined&&panning!==e.pointerId)return
      const prior=mouse
      mouse={x:e.clientX,z:e.clientY}
      if(panning!==undefined&&prior){
        // The map faces inland. The terrain under the cursor follows the drag
        // at every zoom, with foreshortening only along the depth axis.
        const scale=renderer.mapHeight/canvas.clientHeight
        pan.x=clamp(pan.x+(mouse.x-prior.x)*scale,-grid.width*.5,grid.width*.5)
        pan.z=clamp(pan.z+(mouse.z-prior.z)*scale/Math.sin(mapTilt),-grid.depth*.5,grid.depth*.5)
        return
      }
      if(sketch.drawing){
        const h=hitTest()
        if(h)sketch.drag(game.view,h.tile)
      }
    }
  },on)
  canvas.addEventListener('pointerdown',event=>{
    if(panning!==undefined||hud.open||event.altKey||event.metaKey)return
    if(game.mode==='map'&&(event.button===2||event.button===1)){
      if(sketch.drawing||works.dragging)return
      mouse={x:event.clientX,z:event.clientY}
      panning=event.pointerId
      canvas.setPointerCapture(panning)
      return
    }
    if(event.button!==0)return
    if(game.mode==='map'){
      mouse={x:event.clientX,z:event.clientY}
      const h=hitTest()
      if(h&&sketch.active){
        sketch.start(h.tile)
        canvas.setPointerCapture(event.pointerId)
      }else if(h&&tool==='bridge'){
        works.start(h.tile)
        canvas.setPointerCapture(event.pointerId)
      }else if(h&&tool==='gate')build(h)
      else hud.message('俯视可选 J 铺桥、K 装闸 · M 回到地面')
      return
    }
    if(!look.looking)look.enter()
    else command('work',event.shiftKey)
  },on)
  canvas.addEventListener('pointerup',e=>{
    if(panning===e.pointerId){panning=undefined;return}
    if(e.button!==0)return
    mouse={x:e.clientX,z:e.clientY}
    if(sketch.drawing){
      const h=hitTest()
      if(h){sketch.drag(game.view,h.tile);hud.message(sketch.commit(game.view))}
      else sketch.cancel()
      return
    }
    if(!works.dragging)return
    if(game.mode==='map'&&!hud.open)build(hitTest())
    else works.cancel()
  },on)
  canvas.addEventListener('pointercancel',()=>{panning=undefined;works.cancel();sketch.cancel()},on)
  canvas.addEventListener('lostpointercapture',e=>{if(e.pointerId===panning)panning=undefined},on)
  canvas.addEventListener('pointerleave',()=>{if(panning===undefined&&!works.dragging)mouse=undefined},on)
  canvas.addEventListener('wheel',event=>{
    if(hud.open)return
    event.preventDefault()
    if(game.mode==='map')zoom=clamp(zoom*Math.exp(-event.deltaY*.0014),.78,4.5)
    else pitch=clamp(pitch-event.deltaY*.002,-1.47,.81)
  },{...on,passive:false})
  const controls:Record<string,string>={KeyH:'clean',KeyM:'map',KeyT:'tech',KeyE:'go',KeyR:'aim',KeyF:'work',KeyB:'fill',
    KeyN:'sketch',KeyQ:'dig',KeyV:'bucket',KeyK:'gate',KeyJ:'bridge',KeyL:'speed',
    KeyX:'exclude',Enter:'confirm',NumpadEnter:'confirm',Digit1:'cap0',Digit2:'cap1',Digit3:'cap2'}
  window.addEventListener('keydown',event=>{
    if(event.metaKey||event.ctrlKey||event.altKey||event.isComposing)return
    const code=event.code
    if(hud.open){
      if(!event.repeat&&(code==='Escape'||code==='KeyT')){event.preventDefault();panel(false)}
      return
    }
    if((code==='Enter'||code==='Space')&&event.target instanceof HTMLButtonElement)return
    if(code==='Escape'){
      game.stop()
      if(sketch.drawing)sketch.cancel()
      else if(game.mode==='map'&&sketch.active)sketch.clear()
      else if(works.dragging)works.cancel()
      else if(tool!=='dig')command('dig')
      return
    }
    if(controls[code]){
      event.preventDefault()
      if(!event.repeat)command(controls[code],event.shiftKey)
      return
    }
    if(/^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(code)){
      event.preventDefault()
      keys.add(code)
      game.stop()
    }
  },on)
  window.addEventListener('keyup',event=>keys.delete(event.code),on)
  window.addEventListener('blur',()=>{panning=undefined;keys.clear();game.stop();works.cancel();sketch.cancel()},on)
  function move(dt:number){
    if(game.moving){
      const arrived=game.advance(dt*3.6)
      if(arrived){
        eye=game.floor
        if(arrived.arrived)face(arrived.id)
        else hud.message('路被挡住了，换个方向走近',true)
      }
      return
    }
    const axis=(plus:string,minus:string)=>Number(keys.has(plus))-Number(keys.has(minus))
    const f=axis('KeyW','KeyS'),r=axis('KeyD','KeyA')
    if(game.mode==='map'){
      const step=renderer.mapHeight*dt*.6
      pan.x=clamp(pan.x-step*r,-grid.width*.5,grid.width*.5)
      pan.z=clamp(pan.z+step*f,-grid.depth*.5,grid.depth*.5)
      return
    }
    yaw+=axis('ArrowRight','ArrowLeft')*dt*1.9
    pitch=clamp(pitch+axis('ArrowUp','ArrowDown')*dt*1.4,-1.47,.81)
    if(!f&&!r)return
    const distance=dt*3.6/Math.hypot(f,r),steps=Math.max(1,Math.ceil(distance/.1))
    const dx=(Math.cos(yaw)*r+Math.sin(yaw)*f)*distance/steps,dz=(Math.sin(yaw)*r-Math.cos(yaw)*f)*distance/steps
    for(let i=0;i<steps;i++){
      game.move(game.position.x+dx,game.position.z)
      game.move(game.position.x,game.position.z+dz)
    }
  }
  function draw(now:number){
    const dt=clamp((now-previous)*.001,0,.18)
    previous=now
    frame=requestAnimationFrame(draw)
    if(document.hidden||hud.open)return
    time+=dt
    if(game.opened){
      elapsed+=dt*speed
      while(elapsed>=1){game.step();elapsed--}
    }
    move(dt)
    eye=stepEyeLevel(eye,game.floor,dt)
    const camera=pose(),target=hitTest(camera)
    const preview=works.hover(game.view,target,tool,ids=>game.bridgePreview(ids))
    const clean=hud.clean
    renderer.previewWorks(clean?{}:{...preview,marks:game.mode==='map'?sketch.ids:planned()!==undefined?[planned()!]:[]})
    hud.sketch(sketch.active,sketch.ids.length)
    const hover=picked(camera,target?.tile.i),goal=focus(hover),signal=tool==='rod'?game.signal(yaw):undefined
    // 土面、湿痕与碎石要在站姿下读得清。对准时只更新底部提示。
    const rest=tool==='bucket'?0:tool!=='dig'||game.stage==='choose'?.82:game.stage==='dig'?.13:0
    lower=reduced.matches?rest:stepEyeLevel(lower,rest,dt)
    renderer.lowerHand(lower)
    scenery.tick(time,camera.first?signal:undefined,reduced.matches)
    const highlight=!clean&&tool!=='gate'&&(tool==='bucket'||planned()!==undefined||game.active.stage==='flowing'&&tool==='dig')&&camera.first?target?.tile:undefined
    renderer.render(game.view,tool==='rod'?null:tool,highlight,camera,time,0)
    hud.frame(game,hover,goal,signal,look.looking,(id,lift)=>renderer.project(game.at(id),game.height(id)+lift),preview?.text??(tool==='dig'&&(game.mode==='map'||planned()!==undefined)?sketch.text:''))
    // 按帧分摊底土采样。没有余量或玩家先下铲时，正常绘制会补齐缺的块。
    if(pending&&performance.now()-now<10&&pending.next().done)pending=undefined
  }
  window.addEventListener('resize',()=>renderer.resize(),on)
  document.addEventListener('visibilitychange',()=>{previous=performance.now()},on)
  window.addEventListener('pagehide',event=>{
    if(event.persisted)return
    cancelAnimationFrame(frame)
    abort.abort()
    scenery.dispose()
    soil.dispose()
    renderer.dispose()
  },on)
  refresh()
  draw(performance.now())
}
