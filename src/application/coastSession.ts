import {Coast,tools,type CoastAction,type CoastView} from '../domain/coast';
import type {CoastConfig} from '../domain/coastGuests';
import {crossing,standingPoint} from '../domain/quadGrid';
import {key,same} from '../domain/tilemap';
import {err,type Tile,type Vec2} from '../domain/types';

const islandLayout='terraces' as const;
export interface CoastSave {
  version:3;
  layout?:typeof islandLayout;
  bucketCapacity:number;
  seed:number;
  tick:number;
  actions:{tick:number;action:CoastAction}[];
  position:Vec2;
}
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
    case 'build':case 'entry':case 'lamp':case 'move':case 'road':return;
    default:return '俯视只能建造、移动和铺路';
  }
}
const distance=(a:Vec2,b:Vec2)=>Math.hypot(a.x-b.x,a.z-b.z);

export function walkable(view:CoastView,reserved?:ReadonlySet<string>){
  const blocked=new Set([...view.lamps,...view.pools.flatMap(p=>p.shape.cells),
    ...view.holes.filter(p=>p.height<-.5)].map(key));
  return (t?:Tile)=>!!t&&view.grid.contains(t)&&!blocked.has(key(t))&&!reserved?.has(key(t));
}

// Walking never queues an action at the destination.
export function approach(view:CoastView,from:Vec2,target:Tile,range:number,reserved?:ReadonlySet<string>) {
  const {grid}=view, start=grid.at(from),goal=grid.center(target);
  if(!start)return;
  if(distance(from,goal)<=range)return [];
  const allowed=walkable(view,reserved), queue=[start];
  const back=new Map<string,Tile|null>([[key(start),null]]);
  for(const t of queue) {
    if(distance(standingPoint(grid.cell(t)),goal)<=range) {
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
    for(const n of grid.adjacent(t))if(allowed(n)&&!back.has(key(n))) {
      queue.push(n);back.set(key(n),t);
    }
  }
}

export class CoastSession {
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
  get reach(){return this.sim.config.balance.player.interactionRangeM;}
  constructor(config:CoastConfig,seed:number,private readonly terrainReview=false) {
    this.sim=new Coast(config,seed,terrainReview);
    this.current=this.sim.snapshot();
    this.allowed=walkable(this.current);
    const {grid,station}=this.current;
    this.location=grid.adjacent(station).map(t=>standingPoint(grid.cell(t))).sort((a,b)=>a.x-b.x)[0];
  }
  private refresh() {
    const last=this.current;
    this.current=this.sim.snapshot();
    if(this.current.revision!==last.revision) {
      this.allowed=walkable(this.current);
      // Excavating under the player must not trap them or put them in a wall.
      if(!this.allowed(this.current.grid.at(this.location))) {
        const {grid,station}=this.current;
        const options=grid.cells.filter(q=>this.allowed(q.id)).map(standingPoint);
        const prev=this.location;
        this.location=options.sort((a,b)=>distance(a,prev)-distance(b,prev))[0]??grid.center(station);
      }
    }
  }
  move(x:number,z:number) {
    if(this.playerMode==='map')return false;
    const next={x,z};
    if(!this.allowed(this.current.grid.at(next)))return false;
    this.location=next;
    return true;
  }
  decorationError(tile:Tile,from?:Tile){
    const at=this.view.grid.at(this.location);
    if(tile&&at&&same(tile,at))return '请给店主留出站位';
    return this.sim.decorationError(tile,from);
  }
  tooFar(tile:Tile){return distance(this.location,this.current.grid.center(tile))>this.reach+1e-6;}
  inspect(tile:Tile){
    if(this.playerMode!=='first'||!this.view.grid.contains(tile)||this.tooFar(tile))return;
    const pool=this.view.pools.find(p=>p.shape.cells.some(t=>same(t,tile)));
    if(pool)return {kind:'pool',pool} as const;
    if(this.view.source&&same(tile,this.view.source))return {kind:'spring'} as const;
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
    if(this.playerMode==='map'){
      const reason=mapRestriction(action.tool,this.terrainReview);
      if(reason)return reason;
    }
    if(action.tool==='service')return;
    if(!action.tile||!this.current.grid.contains(action.tile))return '请选择岛上的地格';
    if(action.tool==='move'&&(!action.from||!this.view.grid.contains(action.from)))return '请选择要移动的装饰';
    const field=this.playerMode?this.playerMode==='first':checkSetupDistance;
    if((field||action.tool==='bucket')&&
      (this.tooFar(action.tile)||action.tool==='move'&&this.tooFar(action.from)))return '距离过远，请先走近';
    if(this.playerMode){
      if(action.tool==='lamp'||action.tool==='move')return this.decorationError(action.tile,action.tool==='move'?action.from:undefined);
      if(action.tool==='build'){
        const at=this.view.grid.at(this.location);
        if(at&&same(action.tile,at))return '请先离开施工格';
      }
      return this.sim.workError(action);
    }
  }
  perform(input:CoastAction,checkSetupDistance=false) {
    const action=this.forView(input);
    const reason=this.checkAction(action,checkSetupDistance);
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
    return {version:3,...(this.view.grid.primal?{layout:islandLayout}:{}),bucketCapacity:this.view.bucketCapacity,seed:this.view.seed,
      position:{...this.location},tick:this.sim.tick,actions:this.history.slice()};
  }
  static restore(config:CoastConfig,save:CoastSave) {
    if(!save||save.version!==3||!Number.isSafeInteger(save.tick)||save.tick<0||save.tick>2_000_000||
      !Array.isArray(save.actions)||save.actions.length>100_000)throw Error('海岸存档格式异常');
    if(save.layout!==(config.coast.grid.quality==='pole-aware-v1'?islandLayout:undefined))throw Error('海岛存档地块编号不匹配');
    const session=new CoastSession(config,save.seed);
    // v3 is the irregular coast and the new service simulation. Older formats
    // use incompatible tile IDs or transfer rules, even for the same seed.
    if(save.bucketCapacity!==session.view.bucketCapacity)throw Error('木桶容量不匹配，无法重放此档');
    for(const record of save.actions) {
      if(!record||!Number.isSafeInteger(record.tick)||record.tick<session.sim.tick||record.tick>save.tick||
        !record.action||!(record.action.tool==='service'||record.action.tool==='move'||tools.includes(record.action.tool)))
        throw Error('存档指令顺序或工具无效');
      while(session.sim.tick<record.tick) session.sim.step();
      // Movement was already authorised when the action entered the journal.
      if(!session.sim.act(record.action).ok)throw Error('存档指令无法重放');
      session.history.push(record);
    }
    while(session.sim.tick<save.tick)session.sim.step();
    session.refresh();
    if(!save.position||!Number.isFinite(save.position.x)||!Number.isFinite(save.position.z)||!session.move(save.position.x,save.position.z))throw Error('存档位置异常');
    return session;
  }
}
