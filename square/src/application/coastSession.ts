import {Coast,tools,type CoastAction,type CoastView} from '../domain/coast';
import type {CoastConfig} from '../domain/coastGuests';
import {mid} from '../domain/quadGrid';
import {key,same} from '../domain/tilemap';
import {err,ok,type Tile,type Vec2} from '../domain/types';
import type {SquareRelief,TerrainOp} from '../domain/squareRelief';

export interface CoastSave {
  version:1;
  layout:'square';
  bucketCapacity:number;
  seed:number;
  tick:number;
  actions:{tick:number;action:CoastAction}[];
  position:Vec2;
}
export const squareKey='bor-onsen-square-v1';
const distance=(a:Vec2,b:Vec2)=>Math.hypot(a.x-b.x,a.z-b.z);

function walkable(view:CoastView){
  const blocked=new Set([...view.lamps,...view.pools.flatMap(p=>p.shape.cells),
    ...view.holes.filter(p=>p.height<-.5)].map(key));
  return (t?:Tile)=>!!t&&view.grid.contains(t)&&!blocked.has(key(t));
}

// A nearby point above a cliff is not within reach. For diagonals require
// one of the two possible intervening rims to be passable, not a shared tip.
function inReach(view:CoastView,from:Vec2,target:Tile,range:number) {
  const {grid,relief}=view,goal=grid.center(target);
  if(distance(from,goal)>range+1e-6)return false;
  if(!relief)return true;
  const start=grid.at(from);
  if(!start)return false;
  if(same(start,target))return true;
  const pass=(n:Tile)=>relief.canStep(start,n,from,grid.center(n));
  if(Math.abs(start.i-target.i)+Math.abs(start.j-target.j)===1)return pass(target);
  return grid.adjacent(start).some(n=>pass(n)&&relief.canCross(n,target));
}

function accessibleFrom(view:CoastView,relief:SquareRelief,from:Vec2,allowed:ReturnType<typeof walkable>){
  const {grid,station}=view,start=grid.at(from);
  if(!start)return false;
  if(same(start,station))return grid.adjacent(station).some(n=>allowed(n)&&relief.canCross(station,n));
  const seen=new Set([key(start)]),queue=[start];
  for(const t of queue){
    if(same(t,station))return true;
    for(const n of grid.adjacent(t)){
      if(seen.has(key(n))||!allowed(n)||relief.get(n).kind==='cut')continue;
      if(!relief.canStep(t,n,t===start?from:grid.center(t),grid.center(n)))continue;
      queue.push(n);seen.add(key(n));
    }
  }
  return false;
}

// E and the overhead bucket share this walk. Only the overhead bucket acts on arrival.
export function approach(view:CoastView,from:Vec2,target:Tile,range:number) {
  const {grid,relief}=view, start=grid.at(from);
  if(!start||!grid.contains(target))return;
  if(inReach(view,from,target,range))return [];
  const allowed=walkable(view), queue=[start];
  const back=new Map<string,Tile|null>([[key(start),null]]);
  for(const t of queue) {
    if(relief?.get(t).kind!=='cut'&&inReach(view,grid.center(t),target,range)) {
      const path:Vec2[]=[];
      for(let p:Tile|null=t;p;p=back.get(key(p))!){
        const q=grid.cell(p),prev=back.get(key(p));
        if(relief?.get(p).kind!=='cut')path.push(q.center);
        if(prev){
          const i=q.sides.findIndex(n=>n&&same(n,prev));
          path.push(mid(q.points[i],q.points[(i+1)%4]));
        }
      }
      return path.reverse();
    }
    for(const n of grid.adjacent(t))if(allowed(n)&&!back.has(key(n))) {
      if(relief&&(relief.get(n).kind==='cut'||!relief.canStep(t,n,t===start?from:grid.center(t),grid.center(n))))continue;
      queue.push(n);back.set(key(n),t);
    }
  }
}

export class CoastSession {
  private sim:Coast;
  private readonly history:CoastSave['actions']=[];
  private allowed:ReturnType<typeof walkable>;
  private current:CoastView;
  private location:Vec2;
  get view(){return this.current;}
  get position(){return this.location;}
  get reach(){return this.sim.config.balance.player.interactionRangeM;}
  constructor(config:CoastConfig,seed:number) {
    this.sim=new Coast(config,seed);
    this.current=this.sim.snapshot();
    this.allowed=walkable(this.current);
    const {grid,station}=this.current;
    this.location=grid.adjacent(station).map(t=>grid.center(t)).sort((a,b)=>a.x-b.x)[0];
  }
  private refresh() {
    const last=this.current;
    this.current=this.sim.snapshot();
    if(this.current.revision!==last.revision) {
      this.allowed=walkable(this.current);
      // Excavating under the player must not trap them or put them in a wall.
      if(!this.allowed(this.current.grid.at(this.location))) {
        const {grid,station}=this.current;
        const prev=this.location,old=grid.at(prev);
        const options=grid.cells.filter(q=>this.allowed(q.id)&&(!this.current.relief||
          (this.current.relief.get(q.id).kind!=='cut'&&old&&this.current.relief.canStep(old,q.id,prev,q.center))))
          .map(q=>q.center);
        this.location=options.sort((a,b)=>distance(a,prev)-distance(b,prev))[0]??grid.center(station);
      }
    }
  }
  move(x:number,z:number) {
    const next={x,z},{grid,relief}=this.current,tile=grid.at(next);
    if(!tile||!this.allowed(tile))return false;
    if(relief){
      const start=grid.at(this.location);
      if(!start||!relief.canStep(start,tile,this.location,next))return false;
    }
    this.location=next;
    return true;
  }
  diagonalPlan(tile:Tile,turn:number,span:number){
    const plan=this.sim.diagonalPlan(tile,turn,span);
    if(!plan.ok)return plan;
    const here=this.current.grid.at(this.location)!;
    if(plan.value.tiles.some(t=>same(here,t)))return err('请先离开要修整的地格');
    if(!accessibleFrom(this.current,plan.value.relief,this.location,this.allowed)&&
      accessibleFrom(this.current,this.current.relief!,this.location,this.allowed))
      return err('请保留一条能走回车站的路');
    return plan;
  }
  terrainError(tile:Tile,op:TerrainOp,turn:number):string|undefined {
    const reason=this.sim.terrainError(tile,op,turn);
    if(reason)return reason;
    const {grid,relief}=this.current;
    const here=grid.at(this.location)!;
    if(same(here,tile))return '请先离开要修整的地格';
    // Trimming a bath changes its outline but leaves the whole site reserved.
    if(this.current.pools.some(p=>p.shape.cells.some(t=>same(t,tile))))return;
    const next=relief!.preview(tile,op,turn)!;
    if(!accessibleFrom(this.current,next,this.location,this.allowed)&&
      accessibleFrom(this.current,relief!,this.location,this.allowed))return '请保留一条能走回车站的路';
  }
  get canUndoTerrain(){return this.history.at(-1)?.action.tool==='terrain';}
  undoTerrain(){
    const last=this.history.at(-1)?.action;
    if(last?.tool!=='terrain')return err('只能撤回最近一次地形修整');
    if(same(this.current.grid.at(this.location)!,last.tile))return err('请先离开要还原的地格');
    if(this.current.pools.some(p=>p.busy&&p.shape.cells.some(t=>same(t,last.tile))))
      return err('有灵客使用这座池，请等它回站再撤回');
    // Replaying the accepted prefix also restores station prompts and routing
    // deterministically if game time passed between sculpting and undo.
    const save=this.save();save.actions.pop();
    const previous=CoastSession.restore(this.sim.config,save);
    if(last.span!==undefined){
      const here=this.current.grid.at(this.location)!;
      const a=this.current.relief!.get(here),b=previous.view.relief!.get(here);
      if(a.kind!==b.kind||a.level!==b.level||a.turn!==b.turn)return err('请先离开要还原的地格');
    }
    if(!accessibleFrom(previous.view,previous.view.relief!,this.location,previous.allowed)&&
      accessibleFrom(this.current,this.current.relief!,this.location,this.allowed))
      return err('撤回会切断归路，请先回到车站附近');
    this.sim=previous.sim;
    this.history.pop();
    this.current=previous.view;
    this.allowed=previous.allowed;
    return ok('已撤回上一步地形修整');
  }
  decorationError(tile:Tile){return this.sim.decorationError(tile);}
  reachError(action:CoastAction,field=false):string|undefined {
    if(!action||typeof action!=='object')return '工具无效';
    if(action.tool==='service')return;
    if(!action.tile||!this.current.grid.contains(action.tile))return '请选择岛上的地格';
    if((field||action.tool==='bucket')&&!inReach(this.current,this.location,action.tile,this.reach))
      return this.current.relief?'距离过远或有高差，请沿坡道走近':'距离过远，请先走近';
    if(action.tool==='terrain'){
      if(action.span===undefined)return this.terrainError(action.tile,action.op,action.turn);
      if(field||action.op!=='cut')return '请在俯视斜切模式连续修边';
      const plan=this.diagonalPlan(action.tile,action.turn,action.span);
      if(!plan.ok)return plan.error;
    }
  }
  perform(action:CoastAction,field=false) {
    const reason=this.reachError(action,field);
    if(reason)return err(reason);
    const result=this.sim.act(action);
    if(result.ok){
      this.history.push({tick:this.sim.tick,action:structuredClone(action)});
      this.refresh();
    }
    return result;
  }
  step(){this.sim.step();this.refresh();}
  save():CoastSave {
    return {version:1,layout:'square',bucketCapacity:this.view.bucketCapacity,seed:this.view.seed,
      position:{...this.location},tick:this.sim.tick,actions:this.history.slice()};
  }
  static restore(config:CoastConfig,save:CoastSave) {
    if(!save||save.version!==1||save.layout!=='square'||!Number.isSafeInteger(save.tick)||save.tick<0||save.tick>2_000_000||
      !Array.isArray(save.actions)||save.actions.length>100_000)throw Error('海岸存档格式异常');
    const session=new CoastSession(config,save.seed);
    if(save.bucketCapacity!==session.view.bucketCapacity)throw Error('木桶容量不匹配，无法重放此档');
    for(const record of save.actions) {
      if(!record||!Number.isSafeInteger(record.tick)||record.tick<session.sim.tick||record.tick>save.tick||
        !record.action||!(record.action.tool==='service'||
          record.action.tool==='terrain'||tools.includes(record.action.tool)))
        throw Error('存档指令顺序或工具无效');
      while(session.sim.tick<record.tick) session.sim.step();
      // Movement was already authorised when the action entered the journal.
      if(!session.sim.act(record.action).ok)throw Error('存档指令无法重放');
      session.history.push(record);
    }
    while(session.sim.tick<save.tick)session.sim.step();
    session.refresh();
    if(!save.position||!Number.isFinite(save.position.x)||!Number.isFinite(save.position.z)||
      !session.allowed(session.view.grid.at(save.position)))throw Error('存档位置异常');
    session.location={...save.position};
    return session;
  }
}
