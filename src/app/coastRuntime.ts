import {CoastLook} from '../adapters/input/coastLook';
import {loadLens,storeLens} from '../adapters/persistence/coastLens';
import {lookRate} from '../ports/coastLens';
import {CoastCameraPanel} from '../ui/coastCameraPanel';
import {CoastSession,approach,coastKey,dualCoastKey,type CoastSave} from '../application/coastSession';
import {CoastRenderer,type CoastCameraState,type GridOverlay} from '../adapters/renderer/coastRenderer';
import {aimAtGround} from '../adapters/renderer/coastCamera';
import {LocalSaveStore} from '../adapters/persistence/save';
import {coastConfig as originalConfig,validateContent} from '../content/load';
import {tools,bucketIntent,roadWork,type CoastAction,type CoastTool} from '../domain/coast';
import {gap,mid,offset,sub} from '../domain/quadGrid';
import {key,same} from '../domain/tilemap';
import {clamp,type Tile,type Vec2} from '../domain/types';
import {isDecoration,type DecorationId} from '../domain/decorations';
import {aim,startMode,waypoint,poolName,previewTitles,type CoastMode,type Waypoint} from './coastField';
import {CoastHud} from '../ui/coastHud';

const randomSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
type Hit={tile:Tile;side:number};

export async function startCoast(root:HTMLElement) {
  validateContent();
  const opts=new URLSearchParams(location.search);
  const scene=opts.get('preview');
  const preview=scene==='camera'||scene==='water'||scene==='first'||scene==='terrain'?scene:undefined;
  const terrain=preview==='terrain';
  const poleAware=terrain||(opts.get('grid')!=='legacy'&&!preview);
  const coastConfig=poleAware?{...originalConfig,coast:{...originalConfig.coast,grid:{...originalConfig.coast.grid,quality:'pole-aware-v1' as const}}}:originalConfig;
  const slot=poleAware?dualCoastKey:coastKey;
  const raw=opts.get('seed'),seed=raw!==null&&/^\d{1,10}$/.test(raw)&&Number(raw)<=0xffffffff?Number(raw):undefined;
  const store=new LocalSaveStore(seed===undefined?slot:slot+'-'+seed);
  let app:CoastSession,failed=false,legacy=false;
  if(terrain){
    const {terrainScene}=await import('./coastTerrainScene');
    app=terrainScene(coastConfig);
  }else if(preview==='first'){
    app=new CoastSession(coastConfig,1);
  }else if(preview==='water'){
    const {waterScene}=await import('./coastWaterScene');
    app=waterScene(coastConfig);
  }else if(preview==='camera'){
    const {cameraScene}=await import('./coastCameraScene');
    app=cameraScene(coastConfig);
  }else try{
    const save=store.read<CoastSave>();
    if(!save&&!poleAware)legacy=[1,2].some(v=>localStorage.getItem('bor-onsen-coast-v'+v+(seed===undefined?'':'-'+seed))!==null);
    app=save?CoastSession.restore(coastConfig,save):new CoastSession(coastConfig,seed??randomSeed());
  }catch{
    failed=true;
    app=new CoastSession(coastConfig,seed??randomSeed());
  }
  const grid=app.view.grid;
  const canvas=document.createElement('canvas');
  canvas.className='co-canvas';canvas.tabIndex=0;canvas.setAttribute('aria-label','潮见岛露天温泉');
  const renderer=new CoastRenderer(canvas,grid,coastConfig.coast);
  const backend=await renderer.init(opts.get('backend')==='webgl2',opts.get('quality')==='low');
  let overlay:GridOverlay=opts.get('dual')==='1'?'dual':opts.get('grid')==='1'?'main':poleAware&&!terrain&&opts.get('dual')!=='0'?'dual':'off';
  renderer.setGridOverlay(overlay);
  const ui=document.createElement('div');ui.className='co-game';ui.dataset.backend=backend;ui.dataset.grid=poleAware?'pole-aware':'legacy';
  const classic=new URLSearchParams(opts);
  classic.set('mode','classic');classic.delete('seed');classic.delete('preview');
  const hud=new CoastHud(ui,backend,'?'+classic.toString(),app.view.seed,preview);
  const abort=new AbortController(),{signal}=abort;
  let mode:CoastMode=terrain?'map':preview==='first'?'first':startMode(opts);
  if(preview&&!terrain&&mode==='map')mode='first';
  let lastField:CoastMode=mode==='shoulder'?'shoulder':'first';
  let guide:Waypoint|undefined;
  let paused=terrain||preview==='camera',speed=1,zoom=1,pan={x:0,z:0};
  let lens=loadLens();
  const pond=preview==='water'?mid(grid.center(app.view.pools[0].door!.water),grid.center(app.view.pools[1].door!.water)):
    preview==='camera'?waypoint(app.view,'bucket',app.position)?.point:undefined;
  const initial=aim(app.position,pond??grid.center(app.view.source??grid.survey[0]),lens.eye);
  let yaw=initial.yaw,pitch=pond?initial.pitch:Math.max(initial.pitch,-.46);
  let decoration:DecorationId='lamp',turn=0;
  let tool:CoastTool=pond?'bucket':'dig',focus:Tile|undefined,hover:Hit|undefined;
  let delivery:string|undefined,leavingSpring=false;
  let pending:({points:Vec2[]}&({action:CoastAction}|{destination:Waypoint;dx:number;dy:number}))|undefined;
  let confirmTile:Tile|undefined,confirmUntil=0;
  let right=false,drag:Tile|undefined,mouse:{x:number;y:number}|undefined;
  const keys=new Set<string>();
  let previous=performance.now(),seconds=0,partial=0,anim=0,dirty=true,saveWarn=false;
  const pose=():CoastCameraState=>({lens,first:mode==='first',shoulder:mode==='shoulder',position:app.position,yaw,pitch,zoom,pan});
  let decorationError:string|undefined;
  const pick=()=>mode==='map'?mouse&&renderer.pick(mouse.x,mouse.y):
    renderer.pick(canvas.clientWidth*.5,canvas.clientHeight*.5);
  const target=(discard=false)=>{
    renderer.pose(pose());
    const hit=pick();
    if(hit&&discard)command({tool:'bucket',tile:hit.tile,discard:true});
    else if(hit)interact(hit);
    else hud.message('请稍微低头，瞄准岛上的地面',true);
  };
  let roadView:typeof app.view|undefined,roadFocus:Tile|undefined,road:ReturnType<typeof roadWork>;
  const sync=()=>{
    if(tool!=='road'){road=undefined;roadView=undefined;}
    else if(roadView!==app.view||roadFocus!==focus){
      roadView=app.view;roadFocus=focus;road=roadWork(roadView,focus);
    }
    decorationError=tool==='lamp'&&hover ? app.decorationError(hover.tile) : undefined;
    ui.dataset.view=mode;
    const tile=hover?.tile;
    if(leavingSpring&&(tool!=='bucket'||!tile||!app.view.pools.some(p=>p.source&&p.shape.cells.some(t=>same(t,tile)))))
      leavingSpring=false;
    guide=pending&&'destination' in pending?pending.destination:mode==='map'?undefined:
      waypoint(app.view,tool,app.position,focus,road,{hover:hover?.tile,delivery,leavingSpring});
    const reachError=hover&&app.reachError({tool,tile:hover.tile},mode!=='map');
    hud.update(app.view,{tool,mode,road,reachError,speed,paused,focus,hover:hover?.tile,walking:!!pending,guide,overlay,decoration,turn,decorationError});
    hud.guide(guide,app.position,yaw);
    dirty=false;
  };
  const save=(manual=false)=>{
    if(preview)return false;
    if(failed){
      if(manual)hud.message('旧档读取失败，已保留。换岛重开后才会覆盖。',true);
      return false;
    }
    try{
      store.write(app.save());
      if(manual)hud.message('已保存 · 地图编号 '+app.view.seed);
      return true;
    }catch{
      if(!saveWarn||manual)hud.message('浏览器存储不可用，本次进度无法保存',true);
      saveWarn=true;return false;
    }
  };
  const cancel=()=>{pending=undefined;drag=undefined;confirmTile=undefined;dirty=true;};
  const changeLens=(next:typeof lens)=>{
    // Raising the eye should not make the player select a different tile.
    if(lens.eye!==next.eye){
      const at=aimAtGround(pose());
      if(at)pitch=aim(app.position,at,next.eye).pitch;
    }
    lens=next;dirty=true;
    renderer.pose(pose());
  };
  const cameraPanel=new CoastCameraPanel(ui,lens,next=>{
    changeLens(next);return storeLens(lens);
  },!!preview);
  const look=new CoastLook(canvas,signal,state=>{
    cameraPanel.look(state);
    if(state==='free'||state==='ready'){keys.clear();drag=undefined;}
  },(dx,dy)=>{
    if(mode==='map'||hud.dialog.open||cameraPanel.open)return;
    if(pending&&'destination' in pending){
      // A small tremor while pressing E must not silently stop the walk.
      pending.dx+=dx;pending.dy+=dy;
      if(Math.hypot(pending.dx,pending.dy)<4)return;
      dx=pending.dx;dy=pending.dy;cancel();
    }
    const rate=lookRate(lens.look);
    yaw+=dx*rate;pitch=clamp(pitch-dy*rate,-1.47,.81);
  });
  const showPanel=(show:boolean)=>{
    cancel();keys.clear();right=false;
    cameraPanel.show(show);
    look.setPanel(show||hud.dialog.open);
    if(!show&&mode!=='map'&&!hud.dialog.open)look.enter();
  };
  const updateCameraInput=(enter:boolean)=>{
    cameraPanel.camera(mode);
    look.setField(mode!=='map');
    if(mode==='map'&&cameraPanel.open)showPanel(false);
    if(enter&&mode!=='map')look.enter();
  };
  updateCameraInput(false);
  hud.dialog.addEventListener('close',()=>look.setPanel(cameraPanel.open||hud.dialog.open),{signal});
  function use(next:CoastTool){
    cancel();tool=next;
    if(mode!=='map'){renderer.pose(pose());hover=pick();}
    sync();
  }
  function command(a:CoastAction,quiet=false){
    const before=app.position;
    const transfer=a.tool==='bucket'&&!a.discard?bucketIntent(app.view,a.tile):undefined;
    const result=app.perform(a,mode!=='map');
    if(result.ok){
      let message=result.value;
      if(a.tool!=='service'){
        if(a.tool!=='road')focus=a.tile;
        if(mode!=='map'&&before!==app.position)({yaw,pitch}=aim(app.position,grid.center(a.tile),lens.eye));
        if(a.tool!=='road')renderer.action(a.tile);
        leavingSpring=transfer==='fill';
        if(transfer==='pour'){
          const pool=app.view.pools.find(p=>p.shape.cells.some(t=>same(t,a.tile)))!;
          if(!pool.source)delivery=pool.id;
          message=poolName(app.view,pool)+' · '+result.value;
        }else if(a.tool==='bucket'&&a.discard)delivery=undefined;
      }
      if(!quiet)hud.message(message);
      save();
    }else if(!quiet)hud.message(result.error,true);
    dirty=true;
    if(mode!=='map'&&!quiet){
      renderer.pose(pose());
      hover=pick();sync();
    }
  }
  function interact(hit:Hit,quiet=false) {
    const {tile,side}=hit;
    const view=app.view;
    const current=view.pools.find(p=>p.shape.cells.some(t=>same(t,tile)));
    // A refused edit must never arm a later demolition once the guest returns.
    if(tool==='erase'&&current&&!current.busy&&(!confirmTile||!same(confirmTile,tile)||performance.now()>confirmUntil)){
      confirmTile=tile;confirmUntil=performance.now()+4000;
      hud.message('再点一次拆除此格，超出池容的水将排出',true);
      return;
    }
    confirmTile=undefined;
    const action:CoastAction=tool==='lamp'?{tool,tile,decoration,turn}:{tool,tile,side};
    if(tool==='bucket'&&mode==='map'&&bucketIntent(view,tile)){
      const path=approach(view,app.position,tile,app.reach);
      if(!path){hud.message('没有可走到的岸边，先回填深坑或移开装饰',true);return;}
      if(path.length){pending={action,points:path};dirty=true;return;}
    }
    command(action,quiet);
  }
  const camera=(next:CoastMode)=>{
    cancel();right=false;mouse=undefined;hover=undefined;keys.clear();
    mode=next;
    if(mode!=='map')lastField=mode;
    updateCameraInput(true);
    renderer.pose(pose());hover=pick();sync();
    hud.message(mode==='map'?'俯视造园 · M 返回现场':(mode==='first'?'第一人称':'越肩视角')+' · 准星操作 · M 俯视');
  };
  const toggleField=()=>camera(mode==='first'?'shoulder':'first');
  const toggleMap=()=>camera(mode==='map'?lastField:'map');
  const readSight=()=>{
    // Mouse motion and the key can land in the same frame. Re-sample now.
    renderer.pose(pose());hover=pick();sync();
  };
  const pointAtGuide=()=>{
    if(mode==='map'){zoom=1;pan={x:0,z:0};return;}
    readSight();
    if(guide)({yaw,pitch}=aim(app.position,guide.point,lens.eye));
    else if(!hover)pitch=-.7;
    renderer.pose(pose());
    hover=pick();sync();
  };
  const approachGuide=()=>{
    if(mode==='map')return;
    if(pending){cancel();return;}
    readSight();
    const dest=guide??(hover&&{point:grid.center(hover.tile),label:'准星处'});
    if(!dest)return;
    const tile=grid.at(dest.point);
    if(!tile)return;
    const points=approach(app.view,app.position,tile,app.reach);
    if(!points){hud.message('无法靠近，先回填深坑或移走装饰',true);return;}
    if(!points.length){
      ({yaw,pitch}=aim(app.position,dest.point,lens.eye));readSight();
      return;
    }
    keys.clear();
    pending={points,destination:dest,dx:0,dy:0};sync();
  };
  const menu=()=>{
    cancel();keys.clear();right=false;
    if(hud.dialog.open)hud.dialog.close();
    else{
      look.setPanel(true);cameraPanel.show(false);
      hud.dialog.showModal();
    }
  };
  function action(id:string) {
    switch(id){
      case 'camera':toggleField();break;
      case 'lens':if(mode!=='map')showPanel(!cameraPanel.open);break;
      case 'map':toggleMap();break;
      case 'preview':{
        const next=new URL(location.href);
        if(preview){
          next.searchParams.delete('preview');
          if(terrain)next.searchParams.delete('site');
        }else next.searchParams.set('preview','camera');
        if(preview||save())location.assign(next);
        else window.open(next,'_blank','noopener');
        break;
      }
      case 'aim':pointAtGuide();break;
      case 'approach':approachGuide();break;
      case 'ledger':cancel();keys.clear();right=false;look.setPanel(true);cameraPanel.show(false);hud.showLedger();break;
      case 'turn':turn=(turn+1)%4;break;
      case 'grid':
        if(hud.dialog.open)hud.dialog.close();
        if(mode!=='map')camera('map');
        overlay=overlay==='off'?'dual':overlay==='dual'?'main':'off';
        renderer.setGridOverlay(overlay);
        hud.message(overlay==='off'?'已隐藏网格线':grid.primal?
          (overlay==='dual'?'青线围出 '+grid.cells.length+' 个可编辑对偶格':'原网格 · 挖掘与装饰仍按对偶格选取'):
          (overlay==='dual'?'青线显示 '+app.view.dualTiles.length+' 个对偶格 · 仍在主格挖掘':'主网格 · '+grid.cells.length+' 个可选地格'));
        break;
      case 'speed':speed=speed===1?3:speed===3?6:1;break;
      case 'pause':paused=!paused;break;
      case 'menu':case 'close':menu();break;
      case 'service':command({tool:'service'});hud.dialog.close();break;
      case 'save':save(true);hud.dialog.close();break;
      case 'new':{
        if(preview)return;
        if(!window.confirm('重开会替换当前海岛进度，保留旧版经营存档。确定换岛？'))return;
        const next=new CoastSession(coastConfig,randomSeed());
        try{
          new LocalSaveStore(slot).write(next.save());
          abort.abort();cancelAnimationFrame(anim);opts.delete('seed');
          location.assign(location.pathname+(opts.size?'?'+opts.toString():''));
        }catch{hud.dialog.close();hud.message('无法保存新岛，原岛仍在',true);}
        break;
      }
    }
    dirty=true;
  }
  ui.addEventListener('click',ev=>{
    const target=(ev.target as HTMLElement).closest('button');
    if(!target)return;
    const {tool,act}=target.dataset;
    if(isDecoration(target.dataset.decoration)){
      decoration=target.dataset.decoration;use('lamp');
    }
    if(tool)use(tool as CoastTool);
    if(act)action(act);
    target.blur();
  },{signal});
  window.addEventListener('keydown',ev=>{
    if(ev.ctrlKey||ev.metaKey||ev.altKey||hud.dialog.open)return;
    const code=ev.code;
    if(code==='KeyC'||(code==='Escape'&&cameraPanel.open)){
      if(!ev.repeat)action('lens');
      return;
    }
    if(cameraPanel.open&&!['KeyV','KeyM'].includes(code))return;
    if(code==='Space'&&ev.target instanceof HTMLButtonElement)return;
    if(mode!=='map'&&!look.looking&&['KeyW','KeyA','KeyS','KeyD','KeyF','KeyR','KeyE'].includes(code)&&!ev.repeat)look.enter();
    keys.add(code);
    if(ev.repeat)return;
    if(/^Digit[1-8]$/.test(code))use(tools[Number(code.slice(5))-1]);
    if(code==='KeyQ'&&tool==='lamp')action('turn');
    if(code==='KeyV')toggleField();
    if(code==='KeyM')toggleMap();
    if(code==='KeyG')action('grid');
    if(code==='KeyR')pointAtGuide();
    if(code==='KeyE')approachGuide();
    if(code==='Space'){ev.preventDefault();action('pause');}
    if(code==='Escape'){
      // Native dialog cancellation must not consume the key that opens the menu.
      ev.preventDefault();
      if(pending||confirmTile)cancel();else menu();
    }
    if(code==='KeyF'&&pending){
      keys.delete(code);
      if(mode!=='map')hud.message('还在走近 · 停下后再按 F 或左键');
      return;
    }
    if(code==='KeyF'){
      target(tool==='bucket'&&ev.shiftKey);
    }
    if(['KeyW','KeyS','KeyA','KeyD'].includes(code))cancel();
  },{signal});
  window.addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='KeyF'&&mode!=='map')drag=undefined;},{signal});
  window.addEventListener('resize',()=>{renderer.resize();cameraPanel.draw();dirty=true;},{signal});
  window.addEventListener('blur',()=>{right=false;keys.clear();cancel();},{signal});
  canvas.addEventListener('contextmenu',e=>e.preventDefault(),{signal});
  canvas.addEventListener('wheel',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||cameraPanel.open||hud.dialog.open)return;
    e.preventDefault();
    if(mode==='map')zoom=clamp(zoom*Math.exp(-e.deltaY*.0014),.78,terrain?9:4.5);
    else if(e.deltaY){
      if(pending)cancel();
      pitch=clamp(pitch-e.deltaY*.002,-1.47,.81);
    }
  },{signal,passive:false});
  canvas.addEventListener('pointerdown',e=>{
    if(cameraPanel.open||hud.dialog.open||e.altKey||e.metaKey||e.ctrlKey)return;
    if(mode!=='map'){
      if(e.button!==0)return;
      if(!look.looking){look.enter();return;}
      if(pending)hud.message('还在走近 · 停下后再按 F 或左键');
      else target();
      return;
    }
    canvas.focus();canvas.setPointerCapture(e.pointerId);
    mouse={x:e.clientX,y:e.clientY};
    if(e.button===2||e.button===1){right=true;cancel();return;}
    if(e.button!==0||right||pending)return;
    const h=renderer.pick(e.clientX,e.clientY);
    if(!h){hud.message('请选择岛上的地格',true);return;}
    if(tool==='road'){
      drag=h.tile;
      if(app.view.roads.some(t=>same(t,h.tile)))return;
    }
    interact(h);
  },{signal});
  canvas.addEventListener('pointermove',e=>{
    if(mode!=='map')return;
    const prev=mouse;
    mouse={x:e.clientX,y:e.clientY};
    if(right&&prev){
      const x=e.clientX-prev.x,y=e.clientY-prev.y;
      const scale=renderer.mapHeight/canvas.clientHeight;
      pan={x:clamp(pan.x-x*scale,-grid.width*.6,grid.width*.6),z:clamp(pan.z-y*scale/.78,-grid.depth*.6,grid.depth*.6)};
      return;
    }
    if(!drag||tool!=='road')return;
    const dest=renderer.pick(e.clientX,e.clientY);
    if(!dest||same(dest.tile,drag))return;
    const taken=new Set([...app.view.lamps,...app.view.holes,...app.view.pools.flatMap(p=>p.shape.cells)].map(key));
    const path=grid.stroke(drag,dest.tile,t=>!taken.has(key(t)));
    if(!path.length)return;
    const roads=new Set(app.view.roads.map(key));
    for(const p of path.slice(1))if(!roads.has(key(p)))command({tool:'road',tile:p},true);
    drag=dest.tile;
  },{signal});
  const release=()=>{right=false;drag=undefined;};
  canvas.addEventListener('pointerup',release,{signal});
  canvas.addEventListener('pointercancel',release,{signal});
  canvas.addEventListener('pointerleave',()=>{if(!drag&&!right)mouse=undefined;},{signal});
  function move(dt:number) {
    if(pending){
      const guided='destination' in pending;
      let budget=dt*(app.view.bucket?coastConfig.balance.water.bucketCarrySpeedMPerSecond:3.6)*(guided?1:speed);
      while(budget>0&&pending.points.length){
        const target=pending.points[0],p=app.position,d=sub(target,p),length=gap(p,target);
        if(length<.001){pending.points.shift();continue;}
        if(!guided)yaw=Math.atan2(d.x,-d.z);
        const step=Math.min(.12,budget,length),next=offset(p,d,step/length);
        if(!app.move(next.x,next.z)){
          cancel();hud.message('路被挡住了，请换个位置走近',true);return;
        }
        budget-=step;
      }
      if('destination' in pending){
        // Keep eyes on the work, even while the feet detour around an occupied cell.
        ({yaw,pitch}=aim(app.position,pending.destination.point,lens.eye));
        if(!pending.points.length){cancel();keys.delete('KeyF');}
      }else if(!pending.points.length){
        const a=pending.action;cancel();command(a);
      }
      return;
    }
    const axis=(plus:string,minus:string)=>Number(keys.has(plus))-Number(keys.has(minus));
    const f=axis('KeyW','KeyS'),r=axis('KeyD','KeyA');
    if(!f&&!r)return;
    const angle=mode==='map'?0:yaw;
    const dx=Math.cos(angle)*r+Math.sin(angle)*f,dz=Math.sin(angle)*r-Math.cos(angle)*f;

    const distance=dt*(app.view.bucket?coastConfig.balance.water.bucketCarrySpeedMPerSecond:3.6)/Math.hypot(f,r);
    for(let n=0;n<4;n++){
      app.move(app.position.x+dx*distance/4,app.position.z);
      app.move(app.position.x,app.position.z+dz*distance/4);
    }
  }
  function draw(now:number) {
    const dt=clamp((now-previous)*.001,0,.3);previous=now;
    if(!document.hidden&&!hud.dialog.open){
      const before=app.position;move(dt);
      if(before!==app.position)dirty=true;
      if(!paused){
        seconds+=dt;
        partial+=dt*speed/coastConfig.balance.simulation.realSecondsPerGameMinute;
        while(partial>=1){
          const paid=app.view.paid;
          app.step();partial-=1;dirty=true;
          if(app.view.tick%10===0||app.view.paid>paid)save();
        }
      }
    }
    const state=pose();
    renderer.pose(state);
    const hit=pick();
    if(!pending&&mode!=='map'&&hit&&tool==='road'&&keys.has('KeyF')&&!hud.dialog.open&&
       !app.view.roads.some(t=>same(t,hit.tile))&&!app.reachError({tool,tile:hit.tile},true)&&
       (!drag||!same(drag,hit.tile))){
      drag=hit.tile;
      interact(hit,true);
    }
    if(hit&&hover?!same(hit.tile,hover.tile):!!hit!==!!hover)dirty=true;
    hover=hit;
    if(dirty)sync();
    else hud.guide(guide,app.position,yaw);
    renderer.previewDecoration(tool==='lamp'?hover?.tile:undefined,decoration,turn,!!decorationError);
    let highlight=hover?.tile;
    if(preview&&cameraPanel.open)highlight=undefined;
    // Ordinary paving or grass is not a pour target. Show a discard tile only
    // while Shift is held, so it cannot be mistaken for a valid basin.
    if(mode!=='map'&&tool==='bucket'&&highlight&&!bucketIntent(app.view,highlight)&&
       !keys.has('ShiftLeft')&&!keys.has('ShiftRight'))highlight=undefined;
    renderer.render(app.view,tool,highlight,state,seconds,partial);
    hud.position((p,y)=>{
      if(state.shoulder&&(p.x-state.position.x)*Math.sin(yaw)-(p.z-state.position.z)*Math.cos(yaw)<0)return;
      return renderer.project(p,y);
    },id=>renderer.projectGuest(id),cameraPanel.bounds());
    anim=requestAnimationFrame(draw);
  }
  if(terrain){
    const {terrainReview}=await import('../ui/terrainReview');
    terrainReview(ui,app.view,opts.get('site'),p=>{
      cancel();hover=undefined;mouse=undefined;focus=undefined;
      pan={x:p.x-grid.width*.5,z:p.z-grid.depth*.512+.14};zoom=6.4;
    },show=>renderer.setCornerPreview(show));
  }
  root.replaceChildren(canvas,ui);
  renderer.resize();
  document.title=preview?previewTitles[preview]+' · 海雾汤庭':'海雾汤庭 · 温泉乡';
  if(preview==='camera')showPanel(true);
  if(legacy)hud.message('新岛的格子已变化，已另开进度并保留旧海岛存档。');
  if(failed)hud.message('读档异常，已保留原档。此局暂不覆盖。',true);
  save();draw(performance.now());
  window.addEventListener('pageshow',e=>{
    if(e.persisted){
      changeLens(loadLens());cameraPanel.restore(lens);
    }
  },{signal});
  window.addEventListener('pagehide',e=>{
    save();
    if(!e.persisted){cancelAnimationFrame(anim);abort.abort();renderer.dispose();}
  },{signal});
  document.addEventListener('visibilitychange',()=>{previous=performance.now();if(document.hidden)save();},{signal});
}
