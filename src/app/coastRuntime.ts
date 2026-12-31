import {bridgeDeck} from '../domain/tileBridge';
import {SupplyRenderer} from '../adapters/renderer/coastSupply';
import {StreetRenderer} from '../adapters/renderer/coastStreet';
import {CoastBook} from '../ui/coastBook';
import {PipeDraft} from './pipeDraft';
import {ChannelSketch,WaterTools} from './waterTools';
import {CoastLook} from '../adapters/input/coastLook';
import {loadLens,storeLens} from '../adapters/persistence/coastLens';
import {lookRate} from '../ports/coastLens';
import {CoastCameraPanel} from '../ui/coastCameraPanel';
import {brushContact,BrushDrag,type BrushContact} from '../application/coastBrush';
import {CoastSession,approach,coastKey,dualCoastKey,maintenanceKey,mapRestriction,type CoastSave} from '../application/coastSession';
import {CoastRenderer,type CoastCameraState,type GridOverlay} from '../adapters/renderer/coastRenderer';
import {aimAtGround,mapHome,mapTilt,stepEyeLevel} from '../adapters/renderer/coastCamera';
import {LocalSaveStore} from '../adapters/persistence/save';
import {coastConfig as originalConfig,terraceConfig,maintenanceConfig,validateContent} from '../content/load';
import {tools,bucketIntent,roadNetwork,roadAllowed,roadStroke,roadWork,type CoastAction,type CoastTool} from '../domain/coast';
import {groundY,surfaceY} from '../domain/coastElevation';
import {gap,mid,offset,standingPoint,sub} from '../domain/quadGrid';
import {key,same} from '../domain/tilemap';
import {clamp,type Tile,type Vec2} from '../domain/types';
import {isDecoration,type DecorationId} from '../domain/decorations';
import {aim,startMode,waypoint,poolName,previewTitles,type CoastMode,type GardenMode,type Waypoint} from './coastField';
import {CoastHud} from '../ui/coastHud';
import {CoastSurvey} from './coastSurvey';
import {InnSurveyScenery} from '../adapters/renderer/spring3d';

const randomSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
type Hit=NonNullable<ReturnType<CoastRenderer['pick']>>;

export async function startCoast(root:HTMLElement,scene?:string|null) {
  validateContent();
  const opts=new URLSearchParams(location.search);
  scene??=opts.get('preview');
  const supplyTrial=scene==='supply'||scene==='heights'&&opts.get('bath')==='supply';
  const rehearsal=supplyTrial||scene==='maintenance'||scene==='heights'&&opts.get('bath')==='red';
  if(rehearsal)scene='heights';
  const preview=scene==='camera'||scene==='water'||scene==='first'||scene==='terrain'||scene==='heights'?scene:undefined;
  const terrain=preview==='terrain';
  const heights=preview==='heights',overview=heights&&!rehearsal;
  const poleAware=terrain||heights||(opts.get('grid')!=='legacy'&&(!preview||preview==='first'));
  const coastConfig=heights?maintenanceConfig:!poleAware?originalConfig:
    preview?terraceConfig:{...terraceConfig,surveyMode:true};
  const slot=poleAware?dualCoastKey:coastKey;
  const raw=opts.get('seed'),seed=raw!==null&&/^\d{1,10}$/.test(raw)&&Number(raw)<=0xffffffff?Number(raw):undefined;
  const testSeed=rehearsal?1:seed??1;
  const testSlot=maintenanceKey+(supplyTrial?'-supply-':rehearsal?'-red-':'-free-')+testSeed;
  const keyForIsland=heights?testSlot:seed===undefined?slot:slot+'-'+seed;
  let storageKey=keyForIsland,store=new LocalSaveStore(storageKey);
  let switchTo:'springs'|'previous'|undefined,otherIsland='';
  const beginHeights=async()=>supplyTrial?(await import('./coastSupplyScene')).supplyScene():
    rehearsal?(await import('./coastMaintenanceScene')).maintenanceScene():
    new CoastSession(maintenanceConfig,testSeed);
  let app:CoastSession,failed=false,legacy=false,planOnLoad:number[]|undefined;
  let fieldLook:CoastSave['fieldLook'];
  if(terrain){
    const {terrainScene}=await import('./coastTerrainScene');
    app=terrainScene(coastConfig);
  }else if(heights){
    let saved:CoastSave|null=null;
    try{saved=store.read<CoastSave>();}catch{failed=true;}
    if(saved){
      try{app=CoastSession.restore(maintenanceConfig,saved);planOnLoad=saved.channelPlan;}
      catch{failed=true;app=await beginHeights();}
    }else app=await beginHeights();
  }else if(preview==='first'){
    app=new CoastSession(coastConfig,1);
  }else if(preview==='water'){
    const {waterScene}=await import('./coastWaterScene');
    app=waterScene(coastConfig);
  }else if(preview==='camera'){
    const {cameraScene}=await import('./coastCameraScene');
    app=cameraScene(coastConfig);
  }else try{
    let save=store.read<CoastSave>();
    let startingSeed=seed;
    // Previous single-spring worlds retain their own journal and rules.
    // Only create a second slot when the player chooses the unified campaign.
    if(poleAware&&save&&!save.surveyMode){
      const choice=opts.get('progress'),next=keyForIsland+'-springs';
      const exists=localStorage.getItem(next)!==null;
      if(choice==='springs'||exists&&choice!=='previous'){
        startingSeed=save.seed;
        storageKey=next;store=new LocalSaveStore(next);
        save=store.read<CoastSave>();
        if(save&&!save.surveyMode)throw Error('探泉经营进度格式异常');
        switchTo='previous';otherIsland='回到原岛';
      }else{
        switchTo='springs';otherIsland=exists?'继续探泉经营':'另开探泉经营';
      }
    }
    if(!save&&!poleAware)legacy=[1,2].some(v=>localStorage.getItem('bor-onsen-coast-v'+v+(seed===undefined?'':'-'+seed))!==null);
    app=save?CoastSession.restore(coastConfig,save):new CoastSession(coastConfig,startingSeed??randomSeed());
    planOnLoad=save?.channelPlan;
    fieldLook=save?.fieldLook;
  }catch{
    failed=true;
    app=new CoastSession(coastConfig,seed??randomSeed());
  }
  let grid=app.view.grid;
  const canvas=document.createElement('canvas');
  canvas.className='co-canvas';canvas.tabIndex=0;canvas.setAttribute('aria-label','潮见岛露天温泉');
  const renderer=new CoastRenderer(canvas,grid,coastConfig.coast,app.view);
  const backend=await renderer.init(opts.get('backend')==='webgl2',opts.get('quality')==='low');
  let overlay:GridOverlay=opts.get('dual')==='1'?'dual':opts.get('grid')==='1'?'main':'off';
  renderer.setGridOverlay(overlay);
  const ui=document.createElement('div');ui.className='co-game';ui.dataset.backend=backend;ui.dataset.grid=poleAware?'pole-aware':'legacy';
  const classic=new URLSearchParams(opts);
  classic.set('mode','classic');classic.delete('seed');classic.delete('preview');
  const hud=new CoastHud(ui,backend,'?'+classic.toString(),app.view.seed,preview,rehearsal);
  const canManage=poleAware&&(heights||!preview);
  const fittings=canManage?new SupplyRenderer():undefined;
  const streets=canManage?new StreetRenderer():undefined;
  if(streets)renderer.props.add(streets.root);
  if(fittings)renderer.props.add(fittings.root);
  if(supplyTrial){
    ui.dataset.bath='supply';
    ui.querySelector('.co-brand small')!.textContent='引水与净化　/　独立存档';
  }
  let draft:PipeDraft|undefined,book:CoastBook|undefined;
  let fetchWell:number|undefined;
  let beforePlan:CoastMode='first';
  if(switchTo&&!failed)hud.switchIsland(otherIsland);
  const abort=new AbortController(),{signal}=abort;
  let mode=app.setView(terrain||overview&&!app.inside?'map':preview?'first':startMode(opts));
  let guide:Waypoint|undefined;
  const works=new WaterTools(),sketch=new ChannelSketch();
  sketch.restore(app.view,planOnLoad);
  const survey=app.view.field?new CoastSurvey(app):undefined;
  const evidence=survey?new InnSurveyScenery(renderer,app.view):undefined;
  if(survey&&fieldLook?.rod)survey.equipRod();
  else if(survey&&sketch.next!==undefined&&fieldLook?.channel!==false)survey.followChannel();
  const ground=()=>{
    const t=grid.at(app.position);
    return app.bathHeight??(t&&app.view.bridges&&bridgeDeck(app.view.bridges,t.i))??
      (app.view.elevations.length?surfaceY(app.view,t,app.position):0);
  };
  let eyeFloor=ground();
  const inland=app.view.elevations.length>0;
  const home=()=>mapHome(grid.width,grid.depth,app.position,ground(),inland);
  function focusCell(id:number){
    const cell=grid.cells[id],point=standingPoint(cell);
    return mapHome(grid.width,grid.depth,point,groundY(app.view,cell.id,point),inland);
  }
  // Expansion keeps the original camera origin and dimensions. Extend the
  // drag limits to include the new shore, with the same margin as the island.
  function panBounds(){
    const {width,depth}=grid;
    let left=-width*.6,right=width*.6,top=-depth*.6,bottom=depth*.6;
    for(const {from,to} of app.view.districts)for(let i=from;i<=to;i++){
      const p=focusCell(i);
      left=Math.min(left,p.x-width*.1);right=Math.max(right,p.x+width*.1);
      top=Math.min(top,p.z-depth*.1);bottom=Math.max(bottom,p.z+depth*.1);
    }
    return {left,right,top,bottom};
  }
  let bounds=panBounds();
  const nearStart=()=>app.view.elevations.length>0&&!app.view.source&&gap(app.position,grid.center(grid.station))<app.reach;
  const mapStart=()=>nearStart()?{x:0,z:0}:home();
  let paused=terrain||preview==='camera',speed=1,zoom=overview?1.12:1,pan=overview?{x:0,z:0}:mapStart();
  let lens=loadLens();
  const aimHere=(p:Vec2,y?:number)=>aim(app.position,p,lens.eye+eyeFloor-(y??groundY(app.view,grid.at(p),p)));
  const washStart=app.inside??(rehearsal?app.view.pools[0]:undefined);
  const firstPoint=washStart&&waypoint(app.view,'brush',app.position);
  const pond=preview==='water'?mid(grid.center(app.view.pools[0].door!.water),grid.center(app.view.pools[1].door!.water)):
    preview==='camera'?waypoint(app.view,'bucket',app.position)?.point:undefined;
  // The reception counter and inland path share the starting view. No
  // part of the camera points to a deposit the player has yet to find.
  const arrival=survey&&!app.view.source&&nearStart();
  const inlandPoint={x:grid.width*.5,z:grid.depth*.5};
  const initial=aimHere(firstPoint?.point??pond??(survey?inlandPoint:grid.center(app.view.source??grid.survey[0])),firstPoint?.y);
  let yaw=arrival?1.78:initial.yaw,pitch=arrival?-.19:firstPoint||pond?initial.pitch:Math.max(initial.pitch,-.46);
  if(survey&&fieldLook&&Number.isFinite(fieldLook.yaw)&&Number.isFinite(fieldLook.pitch)){
    yaw=fieldLook.yaw;pitch=clamp(fieldLook.pitch,-1.47,.81);
  }
  let decoration:DecorationId='lamp',turn=0;
  let fieldTool:CoastTool=washStart?'brush':pond?'bucket':'dig';
  let shoreTool:CoastTool|undefined;
  let garden:GardenMode|undefined=mode==='map'?'idle':undefined,from:Tile|undefined;
  let tool:CoastTool=garden?'lamp':fieldTool,focus:Tile|undefined,hover:Hit|undefined;
  let delivery:string|undefined,leavingSpring=false;
  let pending:{points:Vec2[];destination:Waypoint;dx:number;dy:number}|undefined;
  let confirmTile:Tile|undefined,confirmUntil=0;
  let right=false,drag:Tile|undefined,mouse:{x:number;y:number}|undefined;
  let stroke:Tile[]=[],pointer:number|undefined;
  const keys=new Set<string>();
  let previous=performance.now(),seconds=0,partial=0,anim=0,dirty=true,saveWarn=false;
  const pose=():CoastCameraState=>({lens,first:mode==='first',position:app.position,groundY:eyeFloor,yaw,pitch,zoom,pan});
  const rodHeld=()=>!!survey?.rod&&mode==='first'&&tool==='dig'&&!garden;
  const followingChannel=()=>tool==='dig'&&(survey?survey.channel(sketch.next):sketch.next!==undefined);
  const plannedTile=()=>followingChannel()?sketch.next:undefined;
  const placing=()=>garden==='place'||garden==='move';
  let brush:BrushDrag|undefined,contact:BrushContact|undefined;
  const careTool=()=>!!app.view.maintenance&&tool==='brush'&&mode==='first'&&!garden;
  const touch=()=>{
    const pool=app.inside;
    return pool&&careTool()?brushContact(pool,{...app.position,y:eyeFloor+lens.eye},yaw,pitch):undefined;
  };
  const sampleBrush=()=>{
    const next=touch();
    if(next?.id!==contact?.id||next?.error!==contact?.error)dirty=true;
    contact=next;brush?.sample(contact);
  };
  const actionAt=(hit:Hit,alternate=false):CoastAction=>{
    const {tile,side}=hit;
    if(tool==='bridge'||tool==='gate')return works.order(app.view,hit,tool,alternate);
    if(tool==='dig'&&survey)return app.dig(tile);
    if(careTool()){
      const p=app.inside??app.view.pools.find(q=>q.shape.cells.some(t=>same(t,tile)));
      const m=p?.maintenance,care=alternate?m?.alternative:m?.next;
      const spot=care==='scrub'?contact?.id:undefined;
      return {tool:'brush',tile:p?.door?.water??tile,care,...(spot!==undefined?{patch:spot}:{})};
    }
    return from?{tool:'move',tile,from,turn}:tool==='lamp'?{tool,tile,decoration,turn}:{tool,tile,side};
  };
  let blocked=false;
  const pick=()=>{
    if(mode==='map')return mouse&&renderer.pick(mouse.x,mouse.y);
    const hit=renderer.pick(canvas.clientWidth*.5,canvas.clientHeight*.5);
    return survey?survey.resolve(hit,pose(),tool):hit;
  };
  const target=(shift=false)=>{
    renderer.pose(pose());
    sampleBrush();
    const hit=pick();
    if(rodHeld()){
      const order=survey?.order('probe');
      if(order)command(order);
      else hud.message('沿尺尖走近，双杆合拢后再按 F 留下尺印');
      return;
    }
    if(careTool()&&(hit||app.inside)){
      const fallback=app.inside?.door;
      const a=actionAt(hit??{tile:fallback!.water,side:0,point:{...fallback!.slot,y:app.inside!.baseY}},shift);
      if(brush)return;
      if(contact?.error&&'care' in a&&a.care==='scrub'){hud.message(contact.error,true);return;}
      if(shift&&'care' in a&&!a.care){hud.message('这里没有备用操作，请按 F',true);return;}
      command(a);
    }
    else if(hit&&shift&&(tool==='bridge'||tool==='gate'))command(actionAt(hit,true));
    else if(hit&&shift&&tool==='bucket')command({tool:'bucket',tile:hit.tile,discard:true});
    else if(hit)interact(hit);
    else hud.message(mode==='map'?'请指向岛上的地格':'请稍微低头，瞄准岛上的地面',true);
  };
  let roadView:typeof app.view|undefined,roadFocus:Tile|undefined,road:ReturnType<typeof roadWork>;
  const sync=()=>{
    if(tool!=='road'){road=undefined;roadView=undefined;}
    else if(roadView!==app.view||roadFocus!==focus){
      roadView=app.view;roadFocus=focus;road=roadWork(roadView,focus);
    }
    ui.dataset.view=mode;
    sampleBrush();
    const tile=careTool()&&app.inside?app.inside.door?.water:hover?.tile;
    if(leavingSpring&&(tool!=='bucket'||!tile||!app.view.pools.some(p=>p.source&&p.shape.cells.some(t=>same(t,tile)))))
      leavingSpring=false;
    const planned=plannedTile();
    const state=survey?.state(mode==='first'&&tool==='dig'&&!garden,planned!==undefined,tile,rodHeld()?app.signal(yaw):undefined);
    guide=pending?pending.destination:mode==='map'||garden?undefined:tool==='bucket'&&fetchWell!==undefined?
      {point:grid.center(grid.cells[fetchWell].id),label:'选定泉口 · 取水'}:planned!==undefined?
      {point:standingPoint(grid.cells[planned]),label:'沟线 · 余 '+sketch.ids.length+' 格'}:
      state?.active?survey?.guide():waypoint(app.view,tool,app.position,focus,road,{hover:tile,delivery,leavingSpring,spot:contact?.id});
    let reachError:string|undefined;
    if(hover&&!rodHeld()&&(!garden||placing()))reachError=app.reachError(actionAt(hover));
    if(careTool()&&contact?.error)reachError=contact.error;
    if(hover&&garden==='select'&&mode==='first'&&app.tooFar(hover.tile))reachError='距离过远，请先走近';
    blocked=!!reachError;
    const facility=tile&&!pending&&!garden&&tool===fieldTool?app.inspect(tile):undefined;
    const plan=works.hover(app.view,hover,tool,ids=>app.bridgePreview(ids));
    renderer.previewWorks({...plan,marks:mode==='map'?sketch.ids:planned!==undefined?[planned]:[]});
    survey?.status(ui,!!pending,guide);
    hud.update(app.view,{tool,mode,road,reachError,survey:state,sketch:sketch.active,planned:sketch.ids.length,
      workHint:plan?.text??(sketch.active||planned!==undefined?sketch.text:undefined),speed,paused,focus,hover:tile,walking:!!pending,guide,overlay,decoration,turn,garden,stroke,facility,contact});
    hud.guide(guide,app.position,yaw);
    book?.update(app.view,draft);
    dirty=false;
  };
  const save=(manual=false)=>{
    if(preview&&!heights)return false;
    if(failed){
      if(manual)hud.message('旧档读取失败，已保留。换岛重开后才会覆盖。',true);
      return false;
    }
    try{
      store.write({...app.save(),...sketch.save(),...(survey?{fieldLook:{yaw,pitch,rod:rodHeld(),channel:survey.channel(sketch.next)}}:{})});
      if(manual)hud.message('已保存 · 地图编号 '+app.view.seed);
      return true;
    }catch{
      if(!saveWarn||manual)hud.message('浏览器存储不可用，本次进度无法保存',true);
      saveWarn=true;return false;
    }
  };
  const cancel=()=>{
    if(draft?.drawing)draft.cancel();
    sketch.cancel();
    works.cancel();
    brush=undefined;pending=undefined;drag=undefined;confirmTile=undefined;confirmUntil=0;stroke=[];right=false;
    if(pointer!==undefined&&canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer);
    pointer=undefined;dirty=true;
  };
  const changeLens=(next:typeof lens)=>{
    // Raising the eye should not make the player select a different tile.
    if(lens.eye!==next.eye){
      const at=hover?.point??aimAtGround(pose());
      if(at)pitch=aim(app.position,at,next.eye+eyeFloor-(hover?.point.y??0)).pitch;
    }
    lens=next;dirty=true;
    renderer.pose(pose());
  };
  const cameraPanel=new CoastCameraPanel(ui,lens,next=>{
    changeLens(next);return storeLens(lens);
  },!!preview);
  const look=new CoastLook(canvas,signal,state=>{
    cameraPanel.look(state);
    if(state==='free'||state==='ready'){keys.clear();drag=undefined;brush=undefined;}
  },(dx,dy)=>{
    if(mode==='map'||hud.dialog.open||cameraPanel.open||book?.open)return;
    if(pending){
      // A small tremor while pressing E must not silently stop the walk.
      pending.dx+=dx;pending.dy+=dy;
      if(Math.hypot(pending.dx,pending.dy)<4)return;
      dx=pending.dx;dy=pending.dy;cancel();
    }
    const rate=lookRate(lens.look);
    yaw+=dx*rate;pitch=clamp(pitch-dy*rate,-1.47,.81);
    if(brush)sampleBrush();
  });
  const showPanel=(show:boolean)=>{
    cancel();keys.clear();right=false;
    cameraPanel.show(show);
    look.setPanel(show||hud.dialog.open||garden==='catalog');
    if(!show&&mode!=='map'&&!hud.dialog.open)look.enter();
  };
  const updateCameraInput=(enter:boolean)=>{
    cameraPanel.camera(mode);
    look.setField(mode!=='map');
    if(mode==='map'&&cameraPanel.open)showPanel(false);
    if(enter&&mode!=='map')look.enter();
  };
  updateCameraInput(false);
  hud.dialog.addEventListener('close',()=>look.setPanel(cameraPanel.open||hud.dialog.open||garden==='catalog'),{signal});
  function setGarden(next?:GardenMode){
    sketch.leave();
    cancel();keys.delete('KeyF');from=undefined;
    garden=next??(mode==='map'?'idle':undefined);
    tool=garden?'lamp':fieldTool;
    if(next==='catalog')keys.clear();
    if(next&&cameraPanel.open)cameraPanel.show(false);
    look.setPanel(next==='catalog'||cameraPanel.open||hud.dialog.open);
  }
  function use(next:CoastTool){
    if(next!=='bucket')fetchWell=undefined;
    if(survey&&mode==='first'&&next==='dig')survey.resume();
    if(app.inside&&next!=='brush'){hud.message('沿同高的平岸走出温泉，再换工具',true);return;}
    const denied=mode==='map'&&mapRestriction(next,terrain);
    if(denied){setGarden();hud.message(denied,true);return;}
    if(next==='lamp')setGarden(garden==='catalog'?undefined:'catalog');
    else{
      setGarden();garden=undefined;tool=next;
      if(mode==='first'&&['dig','bucket','brush'].includes(next))fieldTool=next;
    }
    if(mode!=='map'){renderer.pose(pose());hover=pick();}
    sync();
  }
  function command(a:CoastAction,quiet=false){
    const before=app.position;
    const underfoot=a.tool==='dig'||a.tool==='erase'?ground():undefined;
    const transfer=a.tool==='bucket'&&!a.discard?bucketIntent(app.view,a.tile):undefined;
    const result=app.perform(a);
    if(result.ok){
      if(grid!==app.view.grid){
        grid=app.view.grid;
        bounds=panBounds();
      }
      survey?.completed(a);
      if(sketch.next!==undefined)sketch.trim(app.view);
      let message=result.value;
      if(a.tool==='lamp'||a.tool==='move'||a.tool==='build')setGarden();
      if('tile' in a){
        if(a.tool!=='road')focus=a.tile;
        if(before!==app.position||underfoot!==undefined&&underfoot!==ground()){
          eyeFloor=ground();
          if(mode==='first'){
            const at=grid.center(a.tile),look=aimHere(at);
            if(gap(app.position,at)>.01)yaw=look.yaw;
            pitch=look.pitch;
          }
        }
        if(a.tool==='brush'&&(a.care==='enter'||a.care==='exit')){
          if(a.care==='exit'&&shoreTool){fieldTool=tool=shoreTool;shoreTool=undefined;}
          const to=waypoint(app.view,'brush',app.position,focus);
          if(to)({yaw,pitch}=aimHere(to.point,to.y));
        }
        if(a.tool==='dig'&&a.survey){
          if(a.survey.type==='reveal'||a.survey.type==='open')renderer.action(a.tile,surfaceY(app.view,a.tile),false);
        }else if(a.tool!=='road')renderer.action(a.tile);
        leavingSpring=transfer==='fill';
        if(leavingSpring)fetchWell=undefined;
        if(transfer==='pour'){
          const pool=app.view.pools.find(p=>p.shape.cells.some(t=>same(t,a.tile)))!;
          if(!pool.source)delivery=pool.id;
          message=poolName(app.view,pool)+' · '+result.value;
        }else if(a.tool==='bucket'&&a.discard)delivery=undefined;
      }
      if(!quiet)hud.message(message);
      if(!stroke.length)save();
    }else if(!quiet)hud.message(result.error,true);
    dirty=true;
    if(mode!=='map'&&!quiet){
      renderer.pose(pose());
      hover=pick();sync();
    }
    return result;
  }
  function interact(hit:Hit,quiet=false) {
    const {tile}=hit;
    const view=app.view;
    const current=view.pools.find(p=>p.shape.cells.some(t=>same(t,tile)));
    if(garden==='catalog')return;
    if(garden==='idle'){
      if(!view.source){hud.message(view.field?'按 M 回地面，在草间找一簇热石':'按 M 回到第一人称，按 1 拿铲到金色区域探泉');return;}
      hud.message(current?mapRestriction('brush')!:view.lamps.some(t=>same(t,tile))?
        '按 9 选择移动 · 使用物品请切到第一人称':'按 7 建造 · 9 移动 · 4 铺路');
      return;
    }
    if(garden==='select'){
      if(mode==='first'&&app.tooFar(tile)){hud.message('距离过远，请先走近',true);return;}
      const item=view.lamps.find(t=>same(t,tile));
      if(!item){hud.message('请选择已放置的庭院装饰',true);return;}
      from=tile;decoration=item.decoration;turn=item.turn;garden='move';dirty=true;
      return;
    }
    // A refused edit must never arm a later demolition once the guest returns.
    if(mode==='first'&&tool==='erase'&&current&&!app.reachError(actionAt(hit))&&
      (!confirmTile||!same(confirmTile,tile)||performance.now()>confirmUntil)){
      confirmTile=tile;confirmUntil=performance.now()+4000;
      hud.message('再点一次拆除此格，超出池容的水将排出',true);
      return;
    }
    confirmTile=undefined;
    command(actionAt(hit),quiet);
  }
  const camera=(next:CoastMode)=>{
    cancel();right=false;mouse=undefined;hover=undefined;keys.clear();
    mode=app.setView(next);
    if(mode==='first'&&sketch.next!==undefined){fieldTool='dig';survey?.followChannel();}
    eyeFloor=ground();
    if(mode==='map'){pan=zoom<=1.12?mapStart():home();look.setField(false);}
    setGarden();
    updateCameraInput(true);
    renderer.pose(pose());hover=pick();sync();
    hud.message(mode==='map'?'俯视 · M 返回第一人称':'第一人称 · 准星操作 · M 俯视');
  };
  const toggleMap=()=>camera(mode==='map'?'first':'map');
  const readSight=()=>{
    // Mouse motion and the key can land in the same frame. Re-sample now.
    renderer.pose(pose());hover=pick();sync();
  };
  const pointAtGuide=()=>{
    brush=undefined;
    if(mode==='map'){zoom=1;pan=home();return;}
    readSight();
    if(rodHeld()){
      const signal=app.signal(yaw);
      if(signal&&!signal.locked){yaw+=signal.bearing;pitch=-.15;readSight();}
      return;
    }
    if(survey?.lookingForStone&&tool==='dig'){
      hud.message('沿草地寻找成簇的赭色热石，靠近后对准按 F');
      return;
    }
    if(guide)({yaw,pitch}=aimHere(guide.point,guide.y));
    else if(!hover)pitch=-.7;
    renderer.pose(pose());
    hover=pick();sync();
  };
  const approachGuide=(exit=false)=>{
    brush=undefined;
    if(mode==='map')return;
    if(pending){cancel();return;}
    readSight();
    if(rodHeld()){
      hud.message(app.signal(yaw)?.locked?'双杆已合拢，按 F 探定':'看尺尖，自己走到双杆合拢的位置');
      return;
    }
    if(survey?.lookingForStone&&tool==='dig'&&!guide){hud.message('先自己走到热石旁，按 F 揭草');return;}
    const dest:Waypoint|undefined=exit&&app.inside?waypoint(app.view,'brush',app.position,focus,undefined,{exit:true}):
      guide??(hover&&{point:grid.center(hover.tile),label:'准星处'});
    if(!dest)return;
    const tile=dest.landing??grid.at(dest.point);
    if(!tile)return;
    const range=dest.landing?0:app.view.maintenance&&tool==='bucket'?1.7:app.reach;
    const points=dest.stand?app.washApproach(dest.stand):approach(app.view,app.position,tile,range)??(
      range>0&&range<app.reach?approach(app.view,app.position,tile,app.reach):undefined);
    if(!points){hud.message('无法靠近，先回填深坑或移走装饰',true);return;}
    if(!points.length){
      ({yaw,pitch}=aimHere(dest.point,dest.y));readSight();
      return;
    }
    keys.clear();
    pending={points,destination:dest,dx:0,dy:0};sync();
  };
  function showBook(tab?:'water'){
    if(!book||hud.dialog.open||draft)return;
    cancel();keys.clear();cameraPanel.show(false);look.setPanel(true);
    book.show(tab);
  }
  function finishPlan(confirm:boolean){
    if(!draft)return;
    if(confirm){
      if(draft.drawing)return;
      const q=draft.quote(app.view);
      if(!q.ok){draft.message=q.error;dirty=true;return;}
        // Commit a replacement at the original on-foot position. A rejected
        // plan cannot take the old fittings away or spend any money.
        if(q.replace)camera('first');
      const res=command({tool:'project',order:{kind:'lay',plan:draft.plan,stamp:q.stamp}});
        if(!res.ok){
          if(q.replace){draft=undefined;cancel();hud.message(res.error);return;}
          draft.message=res.error;dirty=true;return;
        }
    }
    draft=undefined;cancel();
      if(mode!==beforePlan)camera(beforePlan);
    if(confirm)showBook('water');
    else hud.message('已取消，未扣款');
  }
  if(canManage)book=new CoastBook(ui,{
    view:()=>app.view,
    order:order=>{
      if(order.kind==='commission'){
        try{
          if(failed)throw Error('旧档不能重放');
          new LocalSaveStore(storageKey+'-before-waterworks-'+app.view.seed).write({...app.save(),...sketch.save(),...(survey?{fieldLook:{yaw,pitch,rod:rodHeld(),channel:survey.channel(sketch.next)}}:{})});
        }catch{return {ok:false,error:'无法备份旧进度，保留原岛规则。请检查浏览器存储。'};}
      }
      return command({tool:'project',order});
    },
    plan:(source,pool)=>{
      beforePlan=mode;
      if(mode!=='map')camera('map');else setGarden();
      draft=new PipeDraft(app.view,source,pool);
      zoom=1.14;pan={x:0,z:0};dirty=true;
    },
    locate:id=>{
      if(mode!=='map')camera('map');else setGarden();
      pan=focusCell(id);
      zoom=3.1;dirty=true;hud.message('已定位到 '+id+' 格 · M 回到店主身边');
    },
    seek:(id,next)=>{
      if(mode!=='first')camera('first');
      sketch.leave();use(next);fetchWell=next==='bucket'?id:undefined;
      focus=grid.cells[id].id;readSight();pointAtGuide();
    },
    finish:finishPlan,
    closed:()=>{look.setPanel(cameraPanel.open||hud.dialog.open||garden==='catalog'||!!book?.open);dirty=true;},
  },()=>showBook());
  const menu=()=>{
    cancel();keys.clear();right=false;
    if(hud.dialog.open)hud.dialog.close();
    else{
      look.setPanel(true);cameraPanel.show(false);
      hud.dialog.showModal();
    }
  };
  function surveyControl(id:string){
    if(!survey)return;
    if(mode!=='first'){hud.message('按 M 回到地面再探泉',true);return;}
    if(pending){hud.message('等走近后再操作，按 E 可停下');return;}
    if(id==='survey-research'){
      const order=survey.order('research');
      if(!order)return;
      const result=command(order);
      if(result.ok){
        use('dig');survey.equipRod();pitch=-.16;readSight();save();
      }
      return;
    }
    if(id==='survey-rod'){
      const putAway=rodHeld();
      use('dig');
      if(!putAway&&survey.searching){
        survey.equipRod();pitch=-.16;
        hud.message('顺着尺尖走，双杆合拢后按 F');
      }else hud.message(survey.field.deep?'已取铲，按 R 回看尺印和碎石':'已换回铲子');
      readSight();save();
      return;
    }
    if(id==='survey-resume'){
      use('dig');pointAtGuide();save();return;
    }
    if(id==='survey-next'||id==='survey-prev'||id.startsWith('survey-cap-')){
      const tile=id.startsWith('survey-cap-')?Number(id.slice('survey-cap-'.length)):undefined;
      if(survey.select(tile,id==='survey-prev')){
        use('dig');pointAtGuide();
        hud.message('按 E 走近，F 插签，回车确认');
      }
      return;
    }
    if(id==='survey-confirm'||id==='survey-exclude'){
      if(tool!=='dig'||garden||followingChannel())return;
      readSight();
      const order=survey.order(id==='survey-confirm'?'confirm':'exclude',hover?.tile);
      if(order)command(order);
      else hud.message('先走到一块岩盖旁，按 F 插签',true);
    }
  }
  function action(id:string) {
    if(id.startsWith('survey-')){surveyControl(id);return;}
    switch(id){
      case 'sketch':{
        if(survey&&mode==='first'&&tool==='dig'&&survey.site.stage!=='flowing'&&sketch.next!==undefined){
          cancel();
          hud.message(survey.swapGuide()?'跟着小旗挖沟，尺印已保留':'回到探泉，沟线已保留');
          readSight();save();break;
        }
        if(mode!=='map'||!app.view.waterway||!app.view.source)break;
        const next=!sketch.active;
        setGarden();sketch.active=next;
        hud.message(next?'拖出沟线，回地面再开挖':'收起规划笔');
        sync();break;
      }
      case 'move':setGarden('select');break;
      case 'cancel':setGarden();break;
      case 'lens':if(mode!=='map')showPanel(!cameraPanel.open);break;
      case 'map':toggleMap();break;
      case 'wash-scene':{
        if(!heights)return;
        const next=new URL(location.href);next.searchParams.set('preview','heights');
        if(rehearsal)next.searchParams.delete('bath');
        else next.searchParams.set('bath','red');
        save();location.assign(next);break;
      }
      case 'restart-wash':{
        if(!heights||!window.confirm('重新开始会替换当前试玩进度。确定重来？'))return;
        try{
          localStorage.removeItem(testSlot);failed=true;
          location.reload();
        }catch{hud.message('浏览器不允许重开，原档已保留',true);}
        break;
      }
      case 'preview':{
        const next=new URL(location.href);
        if(preview){
          next.searchParams.delete('preview');
          if(heights)next.searchParams.delete('bath');
          if(heights&&document.querySelector('meta[name="onsen-preview"]'))next.searchParams.set('preview','off');
          if(terrain)next.searchParams.delete('site');
        }else next.searchParams.set('preview','camera');
        if(preview||save())location.assign(next);
        else window.open(next,'_blank','noopener');
        break;
      }
      case 'aim':pointAtGuide();break;
      case 'approach':approachGuide();break;
      case 'ledger':cancel();keys.clear();right=false;look.setPanel(true);cameraPanel.show(false);hud.showLedger();break;
      case 'turn':if(placing()||garden==='catalog')turn=(turn+1)%4;break;
      case 'grid':
        if(hud.dialog.open)hud.dialog.close();
        if(mode!=='map')camera('map');
        overlay=overlay==='off'?'dual':overlay==='dual'?'main':'off';
        renderer.setGridOverlay(overlay);
        hud.message(overlay==='off'?'已隐藏网格线':grid.primal?
          (overlay==='dual'?'青线围出 '+grid.cells.length+' 个可编辑对偶格':'原网格 · 挖掘与装饰仍按对偶格选取'):
          (overlay==='dual'?'青线显示 '+app.view.dualTiles.length+' 个对偶格 · 仍在主格建造':'主网格 · '+grid.cells.length+' 个可选地格'));
        break;
      case 'speed':speed=speed===1?3:speed===3?6:1;break;
      case 'pause':paused=!paused;break;
      case 'menu':case 'close':menu();break;
      case 'service':command({tool:'service'});hud.dialog.close();break;
      case 'save':save(true);hud.dialog.close();break;
      case 'switch-island':{
        if(!switchTo||failed||!save(true))return;
        const next=new URL(location.href);
        next.searchParams.set('progress',switchTo);
        next.searchParams.delete('view');
        next.searchParams.delete('dual');
        if(opts.get('grid')==='1')next.searchParams.delete('grid');
        location.assign(next.href);
        break;
      }
      case 'new':{
        if(preview)return;
        if(!window.confirm(switchTo==='springs'?'将新建一座探泉经营岛，保留原岛，替换已有的探泉经营进度。确定换岛？':
          '重开会替换当前海岛进度，保留旧版经营存档。确定换岛？'))return;
        const next=new CoastSession(coastConfig,randomSeed());
        try{
          const primary=new LocalSaveStore(slot);
          const existing=poleAware?primary.read<CoastSave>():null;
          const destination=existing&&!existing.surveyMode?new LocalSaveStore(slot+'-springs'):primary;
          destination.write(next.save());
          abort.abort();cancelAnimationFrame(anim);opts.delete('seed');opts.delete('progress');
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
    if(garden==='catalog'&&isDecoration(target.dataset.decoration)){
      decoration=target.dataset.decoration;setGarden('place');
      if(mode==='first')look.enter();
    }
    if(target.dataset.equip&&mode==='first'&&hud.dialog.open){
      hud.dialog.close();
      if(target.dataset.equip==='move')action('move');
      else use(target.dataset.equip as CoastTool);
      look.enter();
    }
    if(tool)use(tool as CoastTool);
    if(act)action(act);
    target.blur();
  },{signal});
  window.addEventListener('keydown',ev=>{
    if(ev.ctrlKey||ev.metaKey||ev.altKey||hud.dialog.open||book?.open)return;
    const code=ev.code;
    if(ev.repeat)return;
    if(draft){
      if(code==='Escape'||code==='Enter'){ev.preventDefault();finishPlan(code==='Enter');return;}
      if(['KeyW','KeyS','KeyA','KeyD'].includes(code))keys.add(code);
      return;
    }
    if(book&&(code==='KeyB'||code==='KeyP')){ev.preventDefault();showBook(code==='KeyP'?'water':undefined);return;}
    if(code==='KeyC'||(code==='Escape'&&cameraPanel.open)){
      action('lens');
      return;
    }
    if(cameraPanel.open&&code!=='KeyM')return;
    if(code==='Space'&&ev.target instanceof HTMLButtonElement)return;
    if(code==='KeyM'){toggleMap();return;}
    if(survey&&!garden){
      if(code==='KeyY'){ev.preventDefault();surveyControl('survey-research');return;}
      if(code==='KeyQ'&&survey.searching&&tool!=='lamp'){ev.preventDefault();surveyControl('survey-rod');return;}
      if(tool==='dig'&&survey.site.stage==='choose'&&!followingChannel()){
        if(code==='Tab'){ev.preventDefault();surveyControl(ev.shiftKey?'survey-prev':'survey-next');return;}
        if(code==='KeyX'){ev.preventDefault();surveyControl('survey-exclude');return;}
        if(code==='Enter'||code==='NumpadEnter'){ev.preventDefault();surveyControl('survey-confirm');return;}
      }
    }
    if(code==='KeyT'){
      if(mode==='map'){hud.message(mapRestriction('inspect')!,true);return;}
      if(garden||pending||tool!==fieldTool)return;
      readSight();
      const facility=hover&&app.inspect(hover.tile);
      if(!facility){hud.message('请走近并对准泉眼、汤池或装饰',true);return;}
      cancel();keys.clear();look.setPanel(true);hud.showFacility(app.view,facility);
      return;
    }
    if(code==='Escape'){
      // Native dialog cancellation must not consume the key that opens the menu.
      ev.preventDefault();
      if(pending||confirmTile||stroke.length||works.dragging||sketch.drawing)cancel();
      else if(sketch.active){sketch.clear();sync();save();}
      else if(garden?garden!=='idle':mode==='map'||tool!==fieldTool)setGarden();
      else menu();
      return;
    }
    if(garden==='catalog'&&!/^Digit[1-9]$/.test(code)&&code!=='KeyQ')return;
    if(mode==='first'&&!look.looking&&['KeyW','KeyA','KeyS','KeyD','KeyF','KeyR','KeyE'].includes(code))look.enter();
    keys.add(code);
    if(/^Digit[1-8]$/.test(code))use(tools[Number(code.slice(5))-1]);
    if(code==='Digit9')action('move');
    if(code==='KeyQ'&&tool==='lamp')action('turn');
    if(code==='KeyG')action('grid');
    if(code==='KeyN')action('sketch');
    if(app.view.waterway&&code==='KeyJ')use('bridge');
    if(app.view.waterway&&code==='KeyK')use('gate');
    if(code==='KeyR')pointAtGuide();
    if(code==='KeyE')approachGuide(ev.shiftKey);
    if(code==='Space'){ev.preventDefault();action('pause');}
    if(code==='KeyF'&&pending){
      keys.delete(code);
      if(mode!=='map')hud.message('还在走近 · 停下后再按 F 或左键');
      return;
    }
    if(code==='KeyF'&&pointer===undefined){
      target(ev.shiftKey);
    }
    if(['KeyW','KeyS','KeyA','KeyD'].includes(code)&&pending)cancel();
  },{signal});
  window.addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='KeyF'&&mode!=='map')drag=undefined;},{signal});
  window.addEventListener('resize',()=>{renderer.resize();cameraPanel.draw();dirty=true;},{signal});
  window.addEventListener('blur',()=>{right=false;keys.clear();cancel();},{signal});
  canvas.addEventListener('contextmenu',e=>e.preventDefault(),{signal});
  canvas.addEventListener('wheel',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||cameraPanel.open||hud.dialog.open||book?.open||garden==='catalog')return;
    e.preventDefault();
    if(mode==='map')zoom=clamp(zoom*Math.exp(-e.deltaY*.0014),.78,terrain?9:4.5);
    else if(e.deltaY){
      if(pending)cancel();
      pitch=clamp(pitch-e.deltaY*.002,-1.47,.81);
    }
  },{signal,passive:false});
  canvas.addEventListener('pointerdown',e=>{
    if(cameraPanel.open||hud.dialog.open||book?.open||e.altKey||e.metaKey||e.ctrlKey)return;
    if(garden==='catalog'){setGarden();return;}
    if(e.button===2&&mode==='first'&&garden){setGarden();return;}
    if(mode!=='map'){
      if(e.button!==0)return;
      if(!look.looking){look.enter();return;}
      if(pending)hud.message('还在走近 · 停下后再按 F 或左键');
      else if(careTool()&&app.inside?.maintenance?.remaining&&!e.shiftKey){
        sampleBrush();
        if(!contact||contact.error){hud.message(contact?.error??'先对准污迹，可按 R 找下一片',true);return;}
        brush=new BrushDrag(e.pointerId,contact,performance.now(),app.view.maintenance!);
        dirty=true;
      }else target(e.shiftKey);
      return;
    }
    if(pointer!==undefined)return;
    canvas.focus();renderer.pose(pose());
    mouse={x:e.clientX,y:e.clientY};
    if(e.button===2||e.button===1){
      cancel();right=true;pointer=e.pointerId;canvas.setPointerCapture(pointer);return;
    }
    if(e.button!==0||right||pending)return;
    const h=renderer.pick(e.clientX,e.clientY);
    if(!h){hud.message('请选择岛上的地格',true);return;}
    if(draft){
      pointer=e.pointerId;canvas.setPointerCapture(pointer);
      draft.start(app.view,h.tile.i);dirty=true;return;
    }
    if(sketch.active){
      pointer=e.pointerId;canvas.setPointerCapture(pointer);
      sketch.start(h.tile);dirty=true;return;
    }
    if(tool==='bridge'){
      if(!app.view.source){hud.message('先到地面开泉，再规划桥面',true);return;}
      pointer=e.pointerId;canvas.setPointerCapture(pointer);
      works.start(h.tile);dirty=true;return;
    }
    if(tool==='road'){
      if(!app.view.source){hud.message('切到第一人称，先挖出泉眼',true);return;}
      if(!roadAllowed(app.view,h.tile)){hud.message('请从空地、坡道或已有道路起铺',true);return;}
      pointer=e.pointerId;canvas.setPointerCapture(pointer);
      stroke=[h.tile];dirty=true;return;
    }
    interact(h);
  },{signal});
  function extendStroke(tile:Tile){
    const last=stroke.at(-1);
    if(!last||same(last,tile)||!roadAllowed(app.view,tile))return;
    const path=roadStroke(app.view,last,tile);
    if(path.length){stroke.push(...path.slice(1));dirty=true;}
  }
  function panBy(dx:number,dz:number){
    const sign=inland?-1:1;
    pan={x:clamp(pan.x+sign*dx,bounds.left,bounds.right),z:clamp(pan.z+sign*dz,bounds.top,bounds.bottom)};
  }
  canvas.addEventListener('pointermove',e=>{
    if(mode!=='map'||pointer!==undefined&&pointer!==e.pointerId)return;
    const prev=mouse;
    mouse={x:e.clientX,y:e.clientY};
    if(right&&prev){
      const x=e.clientX-prev.x,y=e.clientY-prev.y;
      const scale=renderer.mapHeight/canvas.clientHeight;
      panBy(-x*scale,-y*scale/Math.sin(mapTilt));
      return;
    }
    if(draft?.drawing){
      const dest=renderer.pick(e.clientX,e.clientY);
      if(dest){draft.drag(app.view,dest.tile.i);dirty=true;}
      return;
    }
    if(sketch.drawing){
      const dest=renderer.pick(e.clientX,e.clientY);
      if(dest){sketch.drag(app.view,dest.tile);dirty=true;}
      return;
    }
    if(!stroke.length||tool!=='road')return;
    const dest=renderer.pick(e.clientX,e.clientY);
    if(dest)extendStroke(dest.tile);
  },{signal});
  window.addEventListener('pointerup',e=>{
    if(!brush||e.button!==0||e.pointerId!==brush.pointer)return;
    sampleBrush();
    const end=brush.finish(performance.now());
    brush=undefined;dirty=true;
    if(end.error){hud.message(end.error,true);return;}
    const door=app.inside?.door;
    if(door&&careTool())command({tool:'brush',tile:door.water,care:'scrub',patch:end.patch});
  },{signal});
  canvas.addEventListener('pointerup',e=>{
    if(e.pointerId!==pointer)return;
    if(draft?.drawing&&e.button===0){
      const dest=renderer.pick(e.clientX,e.clientY);
      if(dest){draft.drag(app.view,dest.tile.i);draft.end(app.view);}
      else draft.cancel();
      cancel();return;
    }
    if(mode==='map'&&sketch.drawing&&e.button===0&&!hud.dialog.open){
      const dest=renderer.pick(e.clientX,e.clientY);
      if(dest){
        sketch.drag(app.view,dest.tile);hud.message(sketch.commit(app.view));
        if(sketch.next!==undefined)survey?.followChannel();
        save();
      }
    }
    if(mode==='map'&&tool==='bridge'&&works.dragging&&e.button===0&&!hud.dialog.open){
      const dest=renderer.pick(e.clientX,e.clientY);
      if(dest)command(actionAt(dest));
      else hud.message('已取消铺桥');
    }
    if(mode==='map'&&tool==='road'&&stroke.length&&e.button===0&&!hud.dialog.open){
      const dest=renderer.pick(e.clientX,e.clientY);
      if(dest)extendStroke(dest.tile);
      const built=new Set(roadNetwork(app.view)),before=built.size;
      for(const tile of stroke){
        if(built.has(key(tile)))continue;
        const result=command({tool:'road',tile},true);
        if(result.ok)built.add(key(tile));
      }
      if(built.size!==before)save();
      hud.message(built.size===before?'这里已有道路':'已铺好 '+(built.size-before)+' 格石路');
    }
    cancel();
  },{signal});
  const release=(e:PointerEvent)=>{if(e.pointerId===pointer||e.pointerId===brush?.pointer)cancel();};
  canvas.addEventListener('pointercancel',release,{signal});
  canvas.addEventListener('lostpointercapture',release,{signal});
  canvas.addEventListener('pointerleave',()=>{if(pointer===undefined)mouse=undefined;},{signal});
  function move(dt:number) {
    if(pending){
      let budget=dt*(app.view.bucket?coastConfig.balance.water.bucketCarrySpeedMPerSecond:3.6);
      while(budget>0&&pending.points.length){
        const target=pending.points[0],p=app.position,d=sub(target,p),length=gap(p,target);
        if(!length){pending.points.shift();continue;}
        const step=Math.min(.12,budget,length),next=step===length?target:offset(p,d,step/length);
        if(!app.move(next.x,next.z,false)){
          cancel();hud.message('路被挡住了，请换个位置走近',true);return;
        }
        if(step===length)pending.points.shift();
        budget-=step;
      }
      const at=pending.destination;
      if(!pending.points.length){cancel();keys.delete('KeyF');}
      return at;
    }
    const axis=(plus:string,minus:string)=>Number(keys.has(plus))-Number(keys.has(minus));
    if(survey&&mode==='first'){
      yaw+=axis('ArrowRight','ArrowLeft')*dt*1.9;
      pitch=clamp(pitch+axis('ArrowUp','ArrowDown')*dt*1.4,-1.47,.81);
    }
    const f=axis('KeyW','KeyS'),r=axis('KeyD','KeyA');
    if(!f&&!r)return;
    if(mode==='map'){
      const step=dt*renderer.mapHeight*.55/Math.hypot(f,r);
      panBy(r*step,-f*step/Math.sin(mapTilt));return;
    }
    const dx=Math.cos(yaw)*r+Math.sin(yaw)*f,dz=Math.sin(yaw)*r-Math.cos(yaw)*f;

    const was=app.inside;
    const distance=dt*(was?1.3:app.view.bucket?coastConfig.balance.water.bucketCarrySpeedMPerSecond:3.6)/Math.hypot(f,r);
    const steps=app.view.maintenance?Math.max(4,Math.ceil(distance/.08)):4;
    for(let n=0;n<steps;n++){
      app.move(app.position.x+dx*distance/steps,app.position.z);
      app.move(app.position.x,app.position.z+dz*distance/steps);
      if(app.view.maintenance&&!!was!==!!app.inside){
        const entered=app.inside;
        cancel();garden=undefined;from=undefined;
        if(entered){
          shoreTool=fieldTool;fieldTool=tool='brush';focus=entered.door?.water;
          hud.message(entered.volume?'走进温泉 · WASD 涉水，沿平岸走出':
            entered.maintenance?.remaining?'已走下池底 · R 对准污迹，E 走近':'走入空池 · 沿平岸走出');
        }else{
          fieldTool=tool=shoreTool??'brush';shoreTool=undefined;
          hud.message(was?.maintenance?.remaining?'已上岸 · 保留刷洗进度':'已走上池岸');
        }
        save();dirty=true;
        break;
      }
    }
  }
  function draw(now:number) {
    const dt=clamp((now-previous)*.001,0,.3);previous=now;
    if(!document.hidden&&!hud.dialog.open&&!book?.open){
      const before=app.position,following=move(dt);
      if(mode==='first'&&app.view.elevations.length){
        const target=ground();
        eyeFloor=following&&!pending?target:stepEyeLevel(eyeFloor,target,dt);
      }
      if(following)({yaw,pitch}=aimHere(following.point,following.y));
      if(before!==app.position)dirty=true;
      if(!paused&&!draft){
        seconds+=dt;
        partial+=dt*speed/coastConfig.balance.simulation.realSecondsPerGameMinute;
        while(partial>=1){
          const paid=app.view.paid;
          app.step();partial-=1;dirty=true;
          if(!paid&&app.view.paid&&book)hud.message('首笔浴资到账 · 按 B 打开科技树，启用水务');
          if(app.view.tick%10===0||app.view.paid>paid)save();
        }
      }
    }
    const state=pose();
    renderer.pose(state);
    const hit=pick();
    if(!pending&&mode!=='map'&&hit&&tool==='road'&&keys.has('KeyF')&&!hud.dialog.open&&
       !app.view.roads.some(t=>same(t,hit.tile))&&!app.reachError({tool,tile:hit.tile})&&
       (!drag||!same(drag,hit.tile))){
      drag=hit.tile;
      interact(hit,true);
    }
    if(hit&&hover?!same(hit.tile,hover.tile)||(tool==='entry'||tool==='gate')&&hit.side!==hover.side:!!hit!==!!hover)dirty=true;
    hover=hit;
    if(app.view.maintenance){
      sampleBrush();
      hud.stroke(brush?.progress(now),brush?.active);
      renderer.setBrush(contact?.id,brush?.active);
    }
    if(dirty)sync();
    else hud.guide(guide,app.position,yaw);
    if(survey&&evidence){
      const signal=rodHeld()?app.signal(yaw):undefined;
      evidence.prepare(app.view);
      evidence.frame(now*.001,state.first||!survey.lookingForStone,signal);
      survey.sight(ui,state,hover?.tile,signal);
      hud.signal(signal);
    }
    renderer.previewDecoration(placing()?hover?.tile:undefined,decoration,turn,blocked);
    let highlight=tool==='bridge'||tool==='gate'?undefined:hover?.tile;
    if(preview&&cameraPanel.open)highlight=undefined;
    // Ordinary paving or grass is not a pour target. Show a discard tile only
    // while Shift is held, so it cannot be mistaken for a valid basin.
    if(mode!=='map'&&tool==='bucket'&&highlight&&!bucketIntent(app.view,highlight)&&
       !keys.has('ShiftLeft')&&!keys.has('ShiftRight'))highlight=undefined;
    fittings?.update(app.view,seconds,mode==='map',draft?.path);
    streets?.update(app.view,mode==='map');
    if(state.first&&survey&&tool==='dig'&&survey.canGuide()&&!followingChannel())highlight=undefined;
    renderer.render(app.view,rodHeld()?null:tool,highlight,state,seconds,partial);
    evidence?.idle(now);
    hud.position((p,y)=>renderer.project(p,y),id=>renderer.projectGuest(id),cameraPanel.bounds());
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
  document.title=supplyTrial?'引水与净化 · 海雾汤庭':rehearsal?'清池换水 · 海雾汤庭':preview?previewTitles[preview]+' · 海雾汤庭':'海雾汤庭 · 温泉乡';
  if(supplyTrial&&!app.view.supply?.lines.length)hud.message('已完成清池复业 · 按 P 选泉拉管，按 B 查看科技树');
  if(preview==='camera')showPanel(true);
  if(legacy)hud.message('新岛的格子已变化，已另开进度并保留旧海岛存档。');
  if(switchTo==='springs'&&!failed)hud.message('原岛进度已保留 · 在菜单里选择「'+otherIsland+'」');
  if(failed)hud.message('读档异常，已保留原档。此局暂不覆盖。',true);
  save();draw(performance.now());
  window.addEventListener('pageshow',e=>{
    if(e.persisted){
      changeLens(loadLens());cameraPanel.restore(lens);
    }
  },{signal});
  window.addEventListener('pagehide',e=>{
    save();
    if(!e.persisted){cancelAnimationFrame(anim);abort.abort();fittings?.dispose();streets?.dispose();evidence?.dispose();renderer.dispose();}
  },{signal});
  document.addEventListener('visibilitychange',()=>{
    previous=performance.now();if(document.hidden){cancel();keys.clear();save();}
  },{signal});
}
