import {Coast,tools,type CoastAction,type CoastView} from '../domain/coast';
import type {CoastConfig} from '../domain/coastGuests';
import {mid} from '../domain/quadGrid';
import {key,same} from '../domain/tilemap';
import {err,type Tile,type Vec2} from '../domain/types';

export interface CoastSave {
  version:1;
  seed:number;
  tick:number;
  actions:{tick:number;action:CoastAction}[];
  position:Vec2;
}
export const coastKey='bor-onsen-coast-v1';
const distance=(a:Vec2,b:Vec2)=>Math.hypot(a.x-b.x,a.z-b.z);

function walkable(view:CoastView){
  const blocked=new Set([...view.lamps,...view.pools.flatMap(p=>p.shape.cells),
    ...view.holes.filter(p=>p.height<-.5)].map(key));
  return (t?:Tile)=>!!t&&view.grid.contains(t)&&!blocked.has(key(t));
}

// Only the overhead bucket command opts into walking. It may traverse walkable land as well as paths.
export function approach(view:CoastView,from:Vec2,target:Tile,range:number) {
  const {grid}=view, start=grid.at(from),goal=grid.center(target);
  if(!start)return;
  if(distance(from,goal)<=range)return [];
  const allowed=walkable(view), queue=[start];
  const back=new Map<string,Tile|null>([[key(start),null]]);
  for(const t of queue) {
    if(distance(grid.center(t),goal)<=range) {
      const path:Vec2[]=[];
      for(let p:Tile|null=t;p;p=back.get(key(p))!){
        const q=grid.cell(p),prev=back.get(key(p));
        path.push(q.center);
        if(prev){
          const i=q.sides.findIndex(n=>n&&same(n,prev));
          path.push(mid(q.points[i],q.points[(i+1)%4]));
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
        const options=grid.cells.filter(q=>this.allowed(q.id)).map(q=>q.center);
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
  perform(action:CoastAction,field=false) {
    if(action.tool!=='service'&&!this.current.grid.contains(action.tile))return err('请选择岛上的地格');
    if(action.tool!=='service'&&(field||action.tool==='bucket')&&
      distance(this.location,this.current.grid.center(action.tile))>this.reach+1e-6) return err('距离过远，请先走近');
    const result=this.sim.act(action);
    if(result.ok){
      this.history.push({tick:this.sim.tick,action:structuredClone(action)});
      this.refresh();
    }
    return result;
  }
  step(){this.sim.step();this.refresh();}
  save():CoastSave {
    return {version:1,seed:this.view.seed,position:{...this.location},tick:this.sim.tick,actions:this.history.slice()};
  }
  static restore(config:CoastConfig,save:CoastSave) {
    if(save.version!==1||!Number.isSafeInteger(save.tick)||save.tick<0||save.tick>2_000_000||
      !Array.isArray(save.actions)||save.actions.length>100_000)throw Error('海岸存档格式异常');
    const session=new CoastSession(config,save.seed);
    for(const record of save.actions) {
      if(!Number.isSafeInteger(record.tick)||record.tick<session.sim.tick||record.tick>save.tick||
        !record.action||!(record.action.tool==='service'||tools.includes(record.action.tool)))
        throw Error('存档指令顺序或工具无效');
      while(session.sim.tick<record.tick) session.sim.step();
      // Movement was already authorised when the action entered the journal.
      if(!session.sim.act(record.action).ok)throw Error('存档指令无法重放');
      session.history.push(record);
    }
    while(session.sim.tick<save.tick)session.sim.step();
    session.refresh();
    if(!save.position||!session.move(save.position.x,save.position.z))throw Error('存档位置异常');
    return session;
  }
}
