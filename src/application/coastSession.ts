import {bridgeCrossing} from '../domain/islandWorks';
import {bridgeFooting} from '../domain/tileBridgeShape';
import {bridgeDeck} from '../domain/tileBridge';
import {Coast,tools,type CoastAction,type CoastView} from '../domain/coast';
import {baseY,canCross,groundY,rampAt} from '../domain/coastElevation';
import type {CoastConfig} from '../domain/coastGuests';
import {intersects} from '../domain/geometry';
import {bathFootHeight,brushReach,washPath,washStanding,washWalk} from '../domain/coastWashFloor';
import {basinPath,inBasin,levelBank,shortStep} from '../domain/coastWading';
import {crossing,standingPoint} from '../domain/quadGrid';
import {key,same} from '../domain/tilemap';
import {err,type Tile,type Vec2} from '../domain/types';

const islandLayout='slopes' as const;
const reviewLayout='terrain-review' as const;
const layoutFor=(dual:boolean,review:boolean)=>review?reviewLayout:dual?islandLayout:undefined;
export interface CoastSave {
  version:3|4;
  layout?:typeof islandLayout|typeof reviewLayout;
  /** 缺省值对应原有的单泉进度，读档时按当时的玩法重放。 */
  surveyMode?:true;
  bucketCapacity:number;
  seed:number;
  tick:number;
  actions:{tick:number;action:CoastAction}[];
  /** Optional map annotation. It never executes or participates in replay. */
  channelPlan?:number[];
  fieldLook?:{yaw:number;pitch:number;rod:boolean;channel:boolean};
  position:Vec2;
}
export const maintenanceKey='bor-onsen-coast-heights-maintenance-v4';
export const dualCoastKey='bor-onsen-coast-'+islandLayout;
export const coastKey='bor-onsen-coast-v3';
export type CoastMode='first'|'map';
export function mapRestriction(tool:CoastAction['tool']|'inspect',terrainReview=false){
  if(terrainReview&&tool==='dig')return;
  switch(tool){
    case 'dig':return '切到第一人称，走近后挖掘';
    case 'bucket':return '切到第一人称，走近后使用木桶';
    case 'erase':return '按 M 切到第一人称，走近后拆除或回填';
    case 'brush':return '切到第一人称，走近后清理';
    case 'inspect':return '切到第一人称，走近后查看';
    case 'service':return '切到第一人称后调整迎客状态';
    case 'project':case 'gate':case 'bridge':case 'build':case 'entry':case 'lamp':case 'move':case 'road':return;
    default:return '俯视只能建造、移动和铺路';
  }
}
const distance=(a:Vec2,b:Vec2)=>Math.hypot(a.x-b.x,a.z-b.z);
const lowestStep=-.5;

export function walkable(view:CoastView,reserved?:ReadonlySet<string>){
  const blocked=new Set([...view.lamps,...view.buildings,...view.pools.flatMap(p=>p.shape.cells),
    ...view.holes.filter(p=>p.height<lowestStep&&(!view.bridges||bridgeDeck(view.bridges,p.i)===undefined)),
    ...(view.bridges?.tiles.filter(p=>!p.walkable).map(p=>view.grid.cells[p.id].id)??[])].map(key));
  return (t?:Tile)=>!!t&&view.grid.contains(t)&&!blocked.has(key(t))&&!reserved?.has(key(t));
}

// Use the same stop condition for E and F. A nearby patch on top of a
// cliff cannot be worked from below. A ramp has a low and a high mouth.
function inReach(v:CoastView,from:Vec2,at:Tile,target:Tile,range:number){
  const goal=range===0?standingPoint(v.grid.cell(target)):v.grid.center(target);
  const horizontal=distance(from,goal);
  if(horizontal>range)return false;
  if(!v.elevations.length||same(at,target))return true;
  if(Math.hypot(horizontal,groundY(v,at,from)-baseY(v,target))>range)return false;
  // Follow only shared edges pierced by the tool's line. Two patches at
  // the same height may still be separated by a strip of higher ground.
  const queue=[at],seen=new Set([at.i]);
  for(const tile of queue){
    const {sides,points}=v.grid.cell(tile);
    for(let i=0;i<sides.length;i++){
      const t=sides[i];
      if(!t||seen.has(t.i)||!canCross(v,tile,t)||!intersects(from,goal,points[i],points[(i+1)%points.length]))continue;
      if(same(t,target))return true;
      if(!rampAt(v,t)){seen.add(t.i);queue.push(t);}
    }
  }
  return false;
}

// Walking never queues an action at the destination.
export function approach(view:CoastView,from:Vec2,target:Tile,range:number,reserved?:ReadonlySet<string>) {
  const {grid}=view, start=grid.at(from);
  if(!start)return;
  if(inReach(view,from,start,target,range))return [];
  const allowed=walkable(view,reserved), queue=[start];
  const back=new Map<string,Tile|null>([[key(start),null]]);
  for(const t of queue) {
    if(inReach(view,standingPoint(grid.cell(t)),t,target,range)) {
      const path:Vec2[]=[];
      for(let p:Tile|null=t;p;p=back.get(key(p))!){
        const q=grid.cell(p),prev=back.get(key(p));
        path.push(standingPoint(q));
        if(prev){
          const i=q.sides.findIndex(n=>n&&same(n,prev));
          path.push(crossing(q,i));
        }
      }
      return path.reverse();
    }
    for(const n of grid.adjacent(t))if(!back.has(key(n))&&allowed(n)&&canCross(view,t,n)&&bridgeCrossing(view.bridges,t,n)) {
      queue.push(n);back.set(key(n),t);
    }
  }
}

export class CoastSession {
  private readonly version:3|4;
  private readonly sim:Coast;
  private readonly history:CoastSave['actions']=[];
  private allowed:ReturnType<typeof walkable>;
  private current:CoastView;
  private location:Vec2;
  private playerMode?:CoastMode;
  // Bind after restoring the journal or composing a scene. Once live, even
  // legacy callers cannot opt out of the current camera's permissions.
  setView(mode:CoastMode){this.playerMode=mode;return mode;}
  get view(){return this.current;}
  get position(){return this.location;}
  bridgePreview(ids:readonly number[]){return this.sim.works?.preview(ids,this.location);}
  /** 按落铲位置和当前岩层选择操作，未探明的深泉不会接管普通施工。 */
  dig(tile:Tile):CoastAction {
    const field=this.current.field;
    if(!field||!this.sim.inDeposit(tile.i))return {tool:'dig',tile};
    const site=field.deep??field.shallow;
    const type=site.stage==='choose'?'mark':site.stage==='opening'?'open':'reveal';
    return {tool:'dig',tile,survey:{type,id:tile.i}};
  }
  signal(yaw:number){return this.sim.signal(this.location,yaw);}
  /** Site lookup and physical work always use the live player's position. */
  private fieldPositionError(action:CoastAction) {
    if(!('survey' in action)||!action.survey)return;
    if(action.tool!=='dig'||!this.current.field)return '这片海岛没有待探的泉脉';
    const op=action.survey;
    if(op.type==='research')return;
    if(op.id!==action.tile.i)return '请对准要操作的地格';
    if(op.type==='probe'&&(!op.position||op.position.x!==this.location.x||op.position.z!==this.location.z))
      return '请带寻龙尺走到泉脉附近';
  }
  get inside(){return this.view.pools.find(p=>p.maintenance?.inside);}
  get bathHeight(){
    const p=this.inside,f=p?.maintenance?.floor;
    return p&&f?bathFootHeight(f,this.location,p.baseY):undefined;
  }
  washApproach(stand:Vec2){
    const a=this.sim.occupiedBath;
    if(!a)return;
    const path=washStanding(a.floor,this.location)?washPath(a,this.location,stand):undefined;
    return path??basinPath(this.view,a.floor.shape,this.location,stand);
  }
  get reach(){return this.sim.config.balance.player.interactionRangeM;}
  constructor(config:CoastConfig,seed:number,private readonly terrainReview=false) {
    this.version=config.maintenance?4:3;
    this.sim=new Coast(config,seed,terrainReview);
    this.current=this.sim.snapshot();
    this.allowed=walkable(this.current);
    const {grid,station}=this.current;
    this.location=grid.adjacent(station).map(t=>standingPoint(grid.cell(t))).sort((a,b)=>a.x-b.x)[0];
  }
  private exits(tile:Tile){
    return this.view.grid.adjacent(tile).filter(t=>this.allowed(t)&&canCross(this.view,tile,t)&&bridgeCrossing(this.view.bridges,tile,t));
  }
  private refresh() {
    const last=this.current;
    this.current=this.sim.snapshot();
    const inside=this.sim.occupiedBath;
    if(inside){
      if(!last.pools.some(p=>p.maintenance?.inside))this.location=inside.foot;
      return;
    }
    const exit=last.pools.find(p=>p.maintenance?.inside)?.door;
    if(exit)this.location=standingPoint(this.current.grid.cell(exit.dry));
    if(this.current.revision!==last.revision||exit) {
      this.allowed=walkable(this.current);
      // Excavating under the player must not trap them or put them in a wall.
      const at=this.current.grid.at(this.location);
      if(at&&this.allowed(at)&&!bridgeFooting(this.view.grid,this.view.bridges,at,this.location)){
        this.location=standingPoint(this.view.grid.cell(at));
      }
      if(!this.allowed(at)) {
        const {grid,station}=this.current;
        const options=at&&this.current.elevations.length?this.exits(at).map(t=>standingPoint(grid.cell(t))):
          grid.cells.filter(q=>this.allowed(q.id)).map(standingPoint);
        const prev=this.location;
        this.location=options.sort((a,b)=>distance(a,prev)-distance(b,prev))[0]??grid.center(station);
      }
    }
  }
  move(x:number,z:number,manual=true) {
    if(this.playerMode==='map')return false;
    const next={x,z},{grid}=this.view,tile=grid.at(next);
    if(!tile||!bridgeFooting(grid,this.view.bridges,tile,next))return false;
    const inside=this.sim.occupiedBath;
    if(this.view.maintenance&&(inside||!this.allowed(tile))){
      const at=grid.at(this.location);
      if(!at)return false;
      const stride=shortStep(this.view,this.location,next,at,tile);
      if(inside&&inBasin(inside.floor.shape,tile)){
        if(!stride&&!washWalk(inside.floor,this.location,next))return false;
        this.location=next;
        return true;
      }
      // Only WASD can cross a bank. Guided travel stays on its own side.
      if(!manual||this.playerMode!=='first'||!stride)return false;
      const wet=inside?at:tile,bank=inside?tile:at;
      if(!levelBank(this.view,bank,wet))return false;
      const pool=this.view.pools.find(p=>inBasin(p.shape,wet));
      if(!pool?.maintenance||!pool.door)return false;
      const result=this.record({tool:'brush',tile:pool.door.water,care:inside?'exit':'walkIn'});
      if(!result.ok)return false;
      this.location=next;
      return true;
    }
    if(!this.allowed(tile))return false;
    if(this.view.elevations.length){
      const at=grid.at(this.location);
      if(!at)return false;
      if(!same(at,tile)&&(!grid.cell(at).sides.includes(tile)||!canCross(this.view,at,tile)||
        !bridgeCrossing(this.view.bridges,at,tile)))return false;
    }
    this.location=next;
    return true;
  }
  decorationError(tile:Tile,from?:Tile){
    const at=this.view.grid.at(this.location);
    if(tile&&at&&same(tile,at))return '请给店主留出站位';
    return this.sim.decorationError(tile,from);
  }
  tooFar(tile:Tile){
    const at=this.view.grid.at(this.location);
    return !at||!inReach(this.view,this.location,at,tile,this.reach+1e-6);
  }
  inspect(tile:Tile){
    if(this.playerMode!=='first'||!this.view.grid.contains(tile)||this.tooFar(tile))return;
    const pool=this.view.pools.find(p=>p.shape.cells.some(t=>same(t,tile)));
    if(pool)return {kind:'pool',pool} as const;
    if(this.view.source&&same(tile,this.view.source)||this.view.field?.deep?.stage==='flowing'&&
      tile.i===this.view.field.deep.source||this.view.supply?.wells.some(w=>w.id===tile.i))return {kind:'spring',tile} as const;
    const item=this.view.lamps.find(t=>same(t,tile));
    if(item)return {kind:'item',item} as const;
  }
  // Record the intended placement so replay never cycles a stair into a
  // ladder or unpins it just because the camera is absent from the journal.
  private forView(action:CoastAction):CoastAction {
    return this.playerMode==='map'&&action?.tool==='entry'?
      {...action,positionOnly:true}:action;
  }
  reachError(action:CoastAction,checkSetupDistance=false):string|undefined {
    return this.checkAction(this.forView(action),checkSetupDistance);
  }
  private checkAction(action:CoastAction,checkSetupDistance:boolean):string|undefined {
    if(!action||typeof action!=='object')return '工具无效';
    if(action.tool==='project'){
      const order=action.order;
      if(!order||this.terrainReview)return '此处不能升级经营设施';
      const replace=order.kind==='lay'&&this.view.supply?.lines.some(l=>l.pool===order.plan?.pool);
      if(order.kind==='remove'||order.kind==='unfilter'||replace){
        if(this.playerMode!=='first')return mapRestriction('erase');
        const id=order.kind==='lay'?order.plan.pool:order.pool;
        const p=this.view.pools.find(b=>b.id===id);
        if(!p?.shape.cells.some(t=>!this.tooFar(t)))return '先走近这口池，再收回设备';
      }
      return;
    }
    if(this.playerMode==='map'){
      if('remove' in action)return mapRestriction('erase');
      const reason=mapRestriction(action.tool,this.terrainReview);
      if(reason)return reason;
    }
    if(action.tool==='service')return;
    if(!action.tile||!this.current.grid.contains(action.tile))return '请选择岛上的地格';
    const invalid=this.fieldPositionError(action);
    if(invalid)return invalid;
    if(action.tool==='dig'&&action.survey?.type==='research')return this.sim.workError(action);
    if(action.tool==='move'&&(!action.from||!this.view.grid.contains(action.from)))return '请选择要移动的装饰';
    if(this.view.maintenance&&action.tool==='brush'){
      if(this.playerMode!=='first')return mapRestriction('brush');
      if(action.care==='walkIn')return '请从同高的平岸走进汤池';
      const p=this.view.pools.find(p=>p.shape.cells.some(t=>same(t,action.tile)));
      const m=p?.maintenance,door=p?.door;
      if(!p||!m||!door)return '请对准有检修梯的汤池';
      const reason=this.sim.workError(action);
      if(reason)return reason;
      if(m.inside){
        if(!m.floor||!m.foot||!washStanding(m.floor,this.location))return '站在池沿，按 E 走到池底';
        if(action.care==='exit')return distance(this.location,m.foot)<=.66&&washWalk(m.floor,this.location,m.foot)?
          undefined:'离梯口太远，按 E 回到梯旁';
        const patch=m.patches.find(s=>s.id===action.patch);
        if(!patch)return '请对准一片污迹';
        return brushReach(m.floor,this.location,patch.point,patch.y,p.baseY);
      }
      const at=this.view.grid.at(this.location);
      if(!at||!same(at,door.dry)||distance(this.location,door.slot)>this.reach)
        return '先到本池梯前的干岸，按 E 走近';
      return;
    }
    if(this.sim.occupiedBath)return '请先沿平岸走出温泉';
    const field=this.playerMode?this.playerMode==='first':checkSetupDistance;
    if(field&&action.tool==='bridge'&&action.span?.some(id=>id!==action.tile.i))return '按 M 俯视拖动，可一次铺多格桥';
    if(field||action.tool==='bucket'){
      const far=this.tooFar(action.tile)?action.tile:action.tool==='move'&&this.tooFar(action.from)?action.from:undefined;
      if(far)return distance(this.location,this.view.grid.center(far))>this.reach?
        '距离过远，请先走近':'前方有高差，请沿坡道走近';
    }
    if(this.playerMode){
      if(action.tool==='bridge'&&!action.remove&&(!action.span||Array.isArray(action.span))){
        const span=action.span??[action.tile.i];
        if(span.length<=this.view.grid.cells.length){
          const plan=this.bridgePreview(span);
          if(plan&&!plan.ok)return plan.message;
        }
      }
      if(action.tool==='bridge'&&action.remove||action.tool==='dig'){
        const unsafe=this.sim.works?.unsafeEdit(action.tile.i,this.view.grid.at(this.location),action.tool==='dig');
        if(unsafe)return unsafe;
      }
      if(action.tool==='lamp'||action.tool==='move')return this.decorationError(action.tile,action.tool==='move'?action.from:undefined);
      if(action.tool==='build'){
        const at=this.view.grid.at(this.location);
        if(at&&same(action.tile,at))return '请先离开施工格';
      }
      if(action.tool==='dig'&&this.view.elevations.length){
        const at=this.view.grid.at(this.location);
        const depth=this.view.holes.find(h=>same(h,action.tile))?.height??0;
        if(at&&same(action.tile,at)&&depth-this.sim.config.balance.terrain.digRateM3PerMinute<lowestStep&&
          !this.exits(at).length)return '没有能退到的落脚处，请先离开挖掘格';
      }
      return this.sim.workError(action);
    }
  }
  perform(input:CoastAction,checkSetupDistance=false) {
    const action=this.forView(input);
    const reason=this.checkAction(action,checkSetupDistance);
    if(reason)return err(reason);
    return this.record(action);
  }
  private record(action:CoastAction) {
    const result=this.sim.act(action);
    if(result.ok){
      this.history.push({tick:this.sim.tick,action:structuredClone(action)});
      this.refresh();
    }
    return result;
  }
  step(){this.sim.step();this.refresh();}
  save():CoastSave {
    const layout=layoutFor(!!this.view.grid.primal,this.terrainReview);
    return {version:this.version,...(layout?{layout}:{}),bucketCapacity:this.view.bucketCapacity,seed:this.view.seed,
      ...(this.view.field?{surveyMode:true as const}:{}),position:{...this.location},tick:this.sim.tick,actions:this.history.slice()};
  }
  static restore(config:CoastConfig,save:CoastSave,terrainReview=false) {
    if(!save||save.version!==(config.maintenance?4:3)||!Number.isSafeInteger(save.tick)||save.tick<0||save.tick>2_000_000||
      !Array.isArray(save.actions)||save.actions.length>100_000)throw Error('海岸存档格式异常');
    const layout=layoutFor(config.coast.grid.quality==='pole-aware-v1',terrainReview);
    if(save.layout!==layout)throw Error('海岛存档地块编号不匹配');
    if(save.surveyMode!==undefined&&(save.surveyMode!==true||layout!==islandLayout||config.maintenance))
      throw Error('探泉进度与海岛布局不匹配');
    // Save format, not the current new-game default, determines the spring rules.
    const session=new CoastSession({...config,surveyMode:!!save.surveyMode},save.seed,terrainReview);
    // v3 is the irregular coast and the new service simulation. Older formats
    // use incompatible tile IDs or transfer rules, even for the same seed.
    for(const record of save.actions) {
      if(!record||!Number.isSafeInteger(record.tick)||record.tick<session.sim.tick||record.tick>save.tick||
        !record.action||!(record.action.tool==='service'||record.action.tool==='move'||record.action.tool==='project'||tools.includes(record.action.tool)))
        throw Error('存档指令顺序或工具无效');
      while(session.sim.tick<record.tick) session.sim.step();
      // Movement was already authorised when the action entered the journal.
      if(!session.sim.act(record.action).ok)throw Error('存档指令无法重放');
      session.history.push(record);
    }
    while(session.sim.tick<save.tick)session.sim.step();
    session.refresh();
    if(save.bucketCapacity!==session.view.bucketCapacity)throw Error('木桶容量不匹配，无法重放此档');
    // An interrupted stroke was never an action. A stale position in a
    // dry bath falls back to its foot, keeping every completed layer.
    const inside=session.sim.occupiedBath;
    if(inside){
      if(save.position&&Number.isFinite(save.position.x)&&Number.isFinite(save.position.z)&&
        inBasin(inside.floor.shape,session.view.grid.at(save.position))&&
        (washPath(inside,save.position,inside.foot)||basinPath(session.view,inside.floor.shape,save.position,inside.foot)))
        session.location={...save.position};
      else session.location=inside.foot;
      return session;
    }
    // Restore a verified standing point, not a movement from the station.
    if(!save.position||!Number.isFinite(save.position.x)||!Number.isFinite(save.position.z)||
      !session.allowed(session.view.grid.at(save.position))||
      !bridgeFooting(session.view.grid,session.view.bridges,session.view.grid.at(save.position)!,save.position))
      throw Error('存档位置异常');
    session.location={...save.position};
    return session;
  }
}
