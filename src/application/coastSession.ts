import {Coast,tools,type CoastAction,type CoastView} from '../domain/coast';
import type {CoastConfig} from '../domain/coastGuests';
import {crossing,standingPoint} from '../domain/quadGrid';
import {key,same} from '../domain/tilemap';
import {err,type Tile,type Vec2} from '../domain/types';

export interface CoastSave {
  version:3;
  layout?:'dual-v1';
  bucketCapacity:number;
  seed:number;
  tick:number;
  actions:{tick:number;action:CoastAction}[];
  position:Vec2;
}
export const dualCoastKey='bor-onsen-coast-dual-v1';
export const coastKey='bor-onsen-coast-v3';
const distance=(a:Vec2,b:Vec2)=>Math.hypot(a.x-b.x,a.z-b.z);

export function walkable(view:CoastView,reserved?:ReadonlySet<string>){
  const blocked=new Set([...view.lamps,...view.pools.flatMap(p=>p.shape.cells),
    ...view.holes.filter(p=>p.height<-.5)].map(key));
  return (t?:Tile)=>!!t&&view.grid.contains(t)&&!blocked.has(key(t))&&!reserved?.has(key(t));
}

// E and the overhead bucket share this walk. Only the overhead bucket acts on arrival.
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
  get view(){return this.current;}
  get position(){return this.location;}
  get reach(){return this.sim.config.balance.player.interactionRangeM;}
  constructor(config:CoastConfig,seed:number) {
    this.sim=new Coast(config,seed);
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
    const next={x,z};
    if(!this.allowed(this.current.grid.at(next)))return false;
    this.location=next;
    return true;
  }
  decorationError(tile:Tile){return this.sim.decorationError(tile);}
  reachError(action:CoastAction,field=false):string|undefined {
    if(!action||typeof action!=='object')return '工具无效';
    if(action.tool==='service')return;
    if(!action.tile||!this.current.grid.contains(action.tile))return '请选择岛上的地格';
    if((field||action.tool==='bucket')&&
      distance(this.location,this.current.grid.center(action.tile))>this.reach+1e-6)return '距离过远，请先走近';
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
    return {version:3,...(this.view.grid.primal?{layout:'dual-v1' as const}:{}),bucketCapacity:this.view.bucketCapacity,seed:this.view.seed,
      position:{...this.location},tick:this.sim.tick,actions:this.history.slice()};
  }
  static restore(config:CoastConfig,save:CoastSave) {
    if(!save||save.version!==3||!Number.isSafeInteger(save.tick)||save.tick<0||save.tick>2_000_000||
      !Array.isArray(save.actions)||save.actions.length>100_000)throw Error('海岸存档格式异常');
    if(save.layout!==(config.coast.grid.quality==='pole-aware-v1'?'dual-v1':undefined))throw Error('海岛存档地块编号不匹配');
    const session=new CoastSession(config,save.seed);
    // v3 is the irregular coast and the new service simulation. Older formats
    // use incompatible tile IDs or transfer rules, even for the same seed.
    if(save.bucketCapacity!==session.view.bucketCapacity)throw Error('木桶容量不匹配，无法重放此档');
    for(const record of save.actions) {
      if(!record||!Number.isSafeInteger(record.tick)||record.tick<session.sim.tick||record.tick>save.tick||
        !record.action||!(record.action.tool==='service'||tools.includes(record.action.tool)))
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
