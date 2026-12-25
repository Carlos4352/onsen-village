import {CoastSession,approach,coastKey,type CoastSave} from '../application/coastSession';
import {CoastRenderer,type CoastCameraState} from '../adapters/renderer/coastRenderer';
import {LocalSaveStore} from '../adapters/persistence/save';
import {coastConfig,validateContent} from '../content/load';
import {tools,type CoastAction,type CoastTool} from '../domain/coast';
import {gap,offset,sub} from '../domain/quadGrid';
import {key,same} from '../domain/tilemap';
import {clamp,type Tile,type Vec2} from '../domain/types';
import {CoastHud} from '../ui/coastHud';

const randomSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
type Hit={tile:Tile;side:number};

export async function startCoast(root:HTMLElement) {
  validateContent();
  const opts=new URLSearchParams(location.search);
  const raw=opts.get('seed'),seed=raw!==null&&/^\d{1,10}$/.test(raw)&&Number(raw)<=0xffffffff?Number(raw):undefined;
  const store=new LocalSaveStore(seed===undefined?coastKey:coastKey+'-'+seed);
  let app:CoastSession,failed=false;
  try{
    const save=store.read<CoastSave>();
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
  let dual=opts.get('dual')==='1';
  renderer.setDualOverlay(dual);
  const ui=document.createElement('div');ui.className='co-game';ui.dataset.backend=backend;
  const classic=new URLSearchParams(opts);
  classic.set('mode','classic');classic.delete('seed');
  const hud=new CoastHud(ui,backend,'?'+classic.toString(),app.view.seed);
  const abort=new AbortController(),{signal}=abort;
  let first=false,paused=false,speed=1,zoom=1,pan={x:0,z:0};
  let yaw=Math.PI-.4,pitch=-.5;
  let tool:CoastTool='dig',focus:Tile|undefined,hover:Hit|undefined;
  let pending:{points:Vec2[];action:CoastAction}|undefined;
  let confirmTile:Tile|undefined,confirmUntil=0;
  let right=false,drag:Tile|undefined,mouse:{x:number;y:number}|undefined;
  const keys=new Set<string>();
  let previous=performance.now(),seconds=0,partial=0,anim=0,dirty=true,saveWarn=false;
  const pose=():CoastCameraState=>({first,position:app.position,yaw,pitch,zoom,pan});
  const sync=()=>{
    hud.update(app.view,{tool,first,speed,paused,focus,hover:hover?.tile,walking:!!pending,dual});
    dirty=false;
  };
  const save=(manual=false)=>{
    if(failed){
      if(manual)hud.message('旧档读取失败，已保留。换岛重开后才会覆盖。',true);
      return;
    }
    try{
      store.write(app.save());
      if(manual)hud.message('已保存 · 地图编号 '+app.view.seed);
    }catch{
      if(!saveWarn||manual)hud.message('浏览器存储不可用，本次进度无法保存',true);
      saveWarn=true;
    }
  };
  const cancel=()=>{pending=undefined;drag=undefined;confirmTile=undefined;dirty=true;};
  function use(next:CoastTool){
    cancel();tool=next;sync();
  }
  function command(a:CoastAction,quiet=false){
    const result=app.perform(a,first);
    if(result.ok){
      if(a.tool!=='service'){
        focus=a.tile;
        if(a.tool!=='road')renderer.action(a.tile);
      }
      if(!quiet)hud.message(result.value);
      save();
    }else if(!quiet)hud.message(result.error,true);
    dirty=true;
  }
  function interact(hit:Hit,quiet=false) {
    const {tile,side}=hit;
    const view=app.view;
    const current=view.pools.find(p=>p.shape.cells.some(t=>same(t,tile)));
    if(tool==='erase'&&current&&(!confirmTile||!same(confirmTile,tile)||performance.now()>confirmUntil)){
      confirmTile=tile;confirmUntil=performance.now()+4000;
      hud.message('再点一次拆除此格，超出池容的水将排出',true);
      return;
    }
    confirmTile=undefined;
    const action:CoastAction={tool,tile,side};
    if(tool==='bucket'&&!first&&(view.bucket?current:view.source&&same(view.source,tile))){
      const path=approach(view,app.position,tile,app.reach);
      if(!path){hud.message('没有可走到的岸边，先回填深坑或移开灯柱',true);return;}
      if(path.length){pending={action,points:path};dirty=true;return;}
    }
    command(action,quiet);
  }
  const camera=()=>{
    cancel();right=false;first=!first;mouse=undefined;hover=undefined;
    if(first){
      const target=grid.center(app.view.source??grid.survey[0]),d=sub(target,app.position);
      yaw=Math.atan2(d.x,-d.z);pitch=-.49;
      hud.message('WASD 移动 · 右键拖动转向 · F 操作 · V 返回');
    }else{zoom=1;pan={x:0,z:0};}
    renderer.pose(pose());sync();
  };
  const menu=()=>{
    cancel();keys.clear();right=false;
    if(hud.dialog.open)hud.dialog.close();else hud.dialog.showModal();
  };
  function action(id:string) {
    switch(id){
      case 'camera':camera();break;
      case 'grid':
        if(hud.dialog.open)hud.dialog.close();
        if(first)camera();
        dual=!dual;
        renderer.setDualOverlay(dual);
        hud.message(dual?'青线显示 '+app.view.dualTiles.length+' 个对偶格 · 仍在主格挖掘':'主网格 · '+grid.cells.length+' 个可选地格');
        break;
      case 'speed':speed=speed===1?3:speed===3?6:1;break;
      case 'pause':paused=!paused;break;
      case 'menu':case 'close':menu();break;
      case 'service':command({tool:'service'});hud.dialog.close();break;
      case 'save':save(true);hud.dialog.close();break;
      case 'new':{
        if(!window.confirm('重开会替换当前海岛进度，保留旧版经营存档。确定换岛？'))return;
        const next=new CoastSession(coastConfig,randomSeed());
        try{
          new LocalSaveStore(coastKey).write(next.save());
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
    if(tool)use(tool as CoastTool);
    if(act)action(act);
    target.blur();
  },{signal});
  window.addEventListener('keydown',ev=>{
    if(ev.ctrlKey||ev.metaKey||ev.altKey||hud.dialog.open)return;
    const code=ev.code;
    if(code==='Space'&&ev.target instanceof HTMLButtonElement)return;
    keys.add(code);
    if(ev.repeat)return;
    if(/^Digit[1-8]$/.test(code))use(tools[Number(code.slice(5))-1]);
    if(code==='KeyV')camera();
    if(code==='KeyG'&&!first)action('grid');
    if(code==='KeyR'){zoom=1;pan={x:0,z:0};}
    if(code==='Space'){ev.preventDefault();action('pause');}
    if(code==='Escape'){if(pending||confirmTile)cancel();else menu();}
    if(code==='KeyF'&&hover&&!pending)interact(hover);
    if(['KeyW','KeyS','KeyA','KeyD'].includes(code))cancel();
  },{signal});
  window.addEventListener('keyup',e=>keys.delete(e.code),{signal});
  window.addEventListener('resize',()=>{renderer.resize();dirty=true;},{signal});
  window.addEventListener('blur',()=>{right=false;keys.clear();drag=undefined;},{signal});
  canvas.addEventListener('contextmenu',e=>e.preventDefault(),{signal});
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();
    if(!first)zoom=clamp(zoom*Math.exp(-e.deltaY*.0014),.78,2.6);
  },{signal,passive:false});
  canvas.addEventListener('pointerdown',e=>{
    canvas.focus();canvas.setPointerCapture(e.pointerId);
    mouse={x:e.clientX,y:e.clientY};
    if(e.button===2||e.button===1){right=true;cancel();return;}
    if(e.button!==0||right||pending)return;
    const h=renderer.pick(e.clientX,e.clientY);
    if(!h){hud.message('请选择岛上的地格',true);return;}
    if(tool==='road'&&!first){
      drag=h.tile;
      if(app.view.roads.some(t=>same(t,h.tile)))return;
    }
    interact(h);
  },{signal});
  canvas.addEventListener('pointermove',e=>{
    const prev=mouse;
    mouse={x:e.clientX,y:e.clientY};
    if(right&&prev){
      const x=e.clientX-prev.x,y=e.clientY-prev.y;
      if(first){yaw+=x*.005;pitch=clamp(pitch-y*.0045,-1.47,.81);}
      else{
        const scale=16/(zoom*canvas.clientHeight);
        pan={x:clamp(pan.x-x*scale,-grid.width*.6,grid.width*.6),z:clamp(pan.z-y*scale/.78,-grid.depth*.6,grid.depth*.6)};
      }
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
      let budget=dt*(app.view.bucket?coastConfig.balance.water.bucketCarrySpeedMPerSecond:3.6)*speed;
      while(budget>0&&pending.points.length){
        const target=pending.points[0],p=app.position,d=sub(target,p),length=gap(p,target);
        if(length<.001){pending.points.shift();continue;}
        yaw=Math.atan2(d.x,-d.z);
        const step=Math.min(.12,budget,length),next=offset(p,d,step/length);
        if(!app.move(next.x,next.z)){
          cancel();hud.message('路被挡住了，请换个位置走近',true);return;
        }
        budget-=step;
      }
      if(!pending.points.length){const a=pending.action;cancel();command(a);}
      return;
    }
    const axis=(plus:string,minus:string)=>Number(keys.has(plus))-Number(keys.has(minus));
    const f=axis('KeyW','KeyS'),r=axis('KeyD','KeyA');
    if(!f&&!r)return;
    const angle=first?yaw:0;
    const dx=Math.cos(angle)*r+Math.sin(angle)*f,dz=Math.sin(angle)*r-Math.cos(angle)*f;
    if(!first)yaw=Math.atan2(dx,-dz);
    const distance=dt*(app.view.bucket?coastConfig.balance.water.bucketCarrySpeedMPerSecond:3.6)/Math.hypot(f,r);
    for(let n=0;n<4;n++){
      app.move(app.position.x+dx*distance/4,app.position.z);
      app.move(app.position.x,app.position.z+dz*distance/4);
    }
  }
  function draw(now:number) {
    const dt=clamp((now-previous)*.001,0,.3);previous=now;
    if(!document.hidden&&!hud.dialog.open){
      move(dt);
      if(!paused){
        seconds+=dt;
        partial+=dt*speed/coastConfig.balance.simulation.realSecondsPerGameMinute;
        while(partial>=1){
          const paid=app.view.paid;
          app.step();partial-=1;dirty=true;
          if(app.view.paid>paid)hud.message('灵客出浴 · 收到 '+coastConfig.balance.guests.basePriceMon+' 文');
          if(app.view.tick%10===0||app.view.paid>paid)save();
        }
      }
    }
    const state=pose();
    renderer.pose(state);
    const point=first?{x:canvas.clientWidth*.5,y:canvas.clientHeight*.5}:mouse;
    const hit=point?renderer.pick(point.x,point.y):undefined;
    if(hit&&hover?!same(hit.tile,hover.tile):!!hit!==!!hover)dirty=true;
    hover=hit;
    if(dirty)sync();
    hud.position((p,y)=>renderer.project(p,y));
    renderer.render(app.view,tool,hover?.tile,state,seconds,partial);
    anim=requestAnimationFrame(draw);
  }
  root.replaceChildren(canvas,ui);
  renderer.resize();
  document.title='海雾汤庭 · 温泉乡';
  if(failed)hud.message('读档异常，已保留原档。此局暂不覆盖。',true);
  save();draw(performance.now());
  window.addEventListener('pagehide',e=>{
    save();
    if(!e.persisted){cancelAnimationFrame(anim);abort.abort();renderer.dispose();}
  },{signal});
  document.addEventListener('visibilitychange',()=>{previous=performance.now();if(document.hidden)save();},{signal});
}
