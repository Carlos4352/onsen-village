import { Terrain } from './terrain';
import { Economy } from './economy';
import { cleanBath, type BathState } from './bath';
import { minimumWaterL } from './scenario';
import { CoastGuests, timetable, type CoastConfig, type Stop } from './coastGuests';
import type { Result } from '../ports/types';
import { err, ok, type Tile } from './types';
import {key,same,roadRoute,jointKind,variation,type Footprint} from './tilemap';
import {QuadGrid} from './quadGrid';
import {DualGrid,type DualState,type DualTile} from './dualGrid';
import {entrances,fitBanks,type Landing} from './quadFit';

export const tools = ['dig','build','bucket','road','erase','entry','lamp','brush'] as const;
export type CoastTool = typeof tools[number];
export type CoastAction =
  | { tool:CoastTool; tile:Tile; side?:number }
  | { tool:'service' };
type ActionResult = Result<string,string>;
type Route = ReturnType<typeof roadRoute<Landing>>;
interface Pool {
  shape:Footprint;
  bath:BathState;
  type:'ladder'|'steps';
  pinned?:string;
  door?:Landing;
  route:Route;
}
function checkConfig({coast:c,balance:b}:CoastConfig) {
  const {approach,dwell,depart,period}=c.train;
  if (c.schemaVersion!==1 || ![approach,dwell,depart,period,b.guests.bathDurationMinutes]
    .every(n=>Number.isSafeInteger(n)&&n>0) || approach+dwell+depart>period||dwell<2||c.wellReserveL<b.water.bucketCapacityL||
    b.terrain.surfaceHeightM!==0 || b.terrain.tileSizeM!==1 || b.simulation.tickMinutes!==1 ||
    b.water.poolTargetDepthM!==.5 || b.spring.discoveryDepthM<b.terrain.bedrockHeightM ||
    b.spring.discoveryDepthM>=0 || b.terrain.digRateM3PerMinute<=0)
    throw Error('海岸网格、车次或温泉配置无效');
}

/** Pure simulation. All changes, including entry relocation and billing, happen here. */
export class Coast {
  readonly grid:QuadGrid;
  private readonly dual:DualGrid;
  // Guest route revisions also redraw shores, but never change dual occupancy.
  private readonly edits=new Map<string,Tile>();
  private dualTiles:readonly DualTile[]=[];
  private readonly land:Terrain;
  private readonly source:Tile;
  private readonly roads = new Map<string,Tile>();
  private readonly lamps = new Map<string,Tile>();
  private readonly guests:CoastGuests;
  private readonly economy:Economy;
  private pools:Pool[]=[];
  private nextId=1;
  private volume=0;
  private reserve=0;
  private drawn=0;
  private spill=0;
  private discovered?:number;
  private revision=0;
  private open=true;
  private clock=0;
  get tick(){return this.clock;}

  constructor(readonly config:CoastConfig, readonly seed:number) {
    checkConfig(config);
    if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error('地图编号无效');
    const {coast:c,balance:b}=config;
    this.grid=new QuadGrid(seed,c.grid);
    this.dual=new DualGrid(this.grid);
    const area=this.grid.survey.filter(t=>{
      const one=this.grid.trace([t]);
      return one.ok&&entrances(this.grid,one.value).length>0;
    });
    if(!area.length)throw Error('探泉区没有可容纳入口的地格');
    this.source=area[variation(seed,'spring')%area.length];
    this.land=new Terrain({...b.terrain,width:this.grid.stats.parents,depth:4,springTile:this.source,
      springDepthM:b.spring.discoveryDepthM,detectRadiusTiles:0});
    this.guests=new CoastGuests(config,this.grid.station);
    this.economy=new Economy(b.simulation.openingCash,[],b.progression.stages);
    this.roads.set(key(this.grid.station),this.grid.station);
  }
  private at(t:Tile) { return this.pools.find(p=>p.shape.cells.some(a=>same(a,t))); }
  private onSource(p:Pool) {return p.shape.cells.some(t=>same(t,this.source));}
  private connects(p:Pool) {
    const {station}=this.grid;
    // The platform alone cannot serve as a road. Neither islands nor the world edge are exits.
    const all=entrances(this.grid,p.shape);
    if(p.pinned&&!all.some(e=>p.pinned===e.id))p.pinned=undefined;
    const allowed=all.filter(e=>(!p.pinned||e.id===p.pinned)&&!this.lamps.has(key(e.dry))&&
      this.land.heightAt(e.dry)===0);
    const route=roadRoute(station,new Set(this.roads.keys()),allowed,t=>this.grid.adjacent(t));
    p.route=route;
    p.door=route?.door??allowed.find(e=>this.roads.has(key(e.dry)))??allowed[0];
  }
  private changed(tile?:Tile) {
    for(const p of this.pools)if(!this.guests.uses(p.bath.id))this.connects(p);
    this.revision++;
    if(tile)this.edits.set(key(tile),tile);
  }
  private status(p:Pool) {
    const b=this.config.balance;
    if(!p.route)return 'road' as const;
    if(p.bath.volumeL<minimumWaterL(p.bath.areaM2,b))return 'water' as const;
    if(p.bath.quality<b.guests.minimumQuality||p.bath.solidWaste>0)return 'dirty' as const;
    return 'ready' as const;
  }
  private ready() {
    const stops:Stop[]=[];
    for(const pool of this.pools)if(this.status(pool)==='ready'&&pool.route){
      const inlet=pool.route.door.water;
      // Step clear of the spout when there is another connected bathing tile.
      const seat=same(inlet,this.source)?this.grid.adjacent(inlet).find(t=>this.at(t)===pool):undefined;
      stops.push({pool:pool.bath,...pool.route,seat});
    }
    return stops;
  }
  // Normal digging never creates a spring, no matter how many nearby tiles hit bedrock.
  private dig(t:Tile):ActionResult {
    if(this.discovered!==undefined&&same(t,this.source))return err('泉眼已打开，选择砌池或取水');
    const b=this.config.balance;
    const result=this.land.dig(t,b.terrain.digRateM3PerMinute);
    if(!result.ok) return err('挖到基岩了，换一格或回填');
    this.changed(t);
    if(result.value.discoveredSpring) {
      this.discovered=this.clock;
      this.drawn=this.reserve=b.water.bucketCapacityL;
      return ok('泉水喷涌！原地砌池会自动蓄水，也可用木桶取水');
    }
    return ok(this.soilHint(t));
  }
  private soilHint(t:Tile) {
    const b=this.config.balance, h=this.land.heightAt(t)!;
    const remaining=Math.ceil((h-b.spring.discoveryDepthM)/b.terrain.digRateM3PerMinute);
    const hint=same(t,this.source)?'脚下轰鸣，再挖 '+remaining+' 铲':
      this.grid.adjacent(t).some(a=>same(a,this.source))?'土层烫手，试试四邻':'土层凉，换一格试试';
    return '已挖 '+(-h).toFixed(2)+' 米 · '+(this.discovered===undefined?hint:
      h<=-b.water.poolTargetDepthM?'可砌池':'继续挖至 '+b.water.poolTargetDepthM+' 米');
  }
  private reshape(t:Tile,remove?:Pool):ActionResult {
    const b=this.config.balance;
    const joined=remove?[remove]:this.pools.filter(p=>this.grid.adjacent(t).some(n=>p===this.at(n)));
    if(joined.some(p=>this.guests.uses(p.bath.id)))return err('有灵客使用这座池，等它回站再改岸');
    const cells=joined.flatMap(p=>p.shape.cells).filter(x=>!same(x,t));
    if(!remove)cells.push(t);
    const trace=cells.length?this.grid.trace(cells):undefined;
    if(trace&&!trace.ok)return err(trace.error==='PINCH'?'两岸只在一点接触，先补齐相邻一格':'会拆成两座池，请从末端逐格拆');
    const total=(read:(p:BathState)=>number)=>joined.reduce((n,p)=>n+read(p.bath),0);
    const liters=total(p=>p.volumeL);
    const quality=liters?total(p=>p.volumeL*p.quality)/liters:b.spring.quality;
    const first=joined[0];
    this.pools=this.pools.filter(p=>!joined.includes(p));
    if(trace) {
      const shape=trace.value,capacityL=Math.floor(shape.areaM2*b.water.poolTargetDepthM*1000);
      const bath:BathState={id:first?.bath.id??'bath-'+this.nextId++,vertices:shape.outer.vertices,
        islands:shape.islands.map(h=>h.vertices),areaM2:shape.areaM2,capacityL,
        volumeL:Math.min(liters,capacityL),dirtyLoad:total(p=>p.dirtyLoad),
        solidWaste:total(p=>p.solidWaste),quality,lined:true,guestIds:[]};
      this.spill+=liters-bath.volumeL;
      this.pools.push({shape,bath,type:first?.type??'ladder',pinned:first?.pinned,route:undefined});
    } else this.spill+=liters;
    // A constructed basin has a lined half-metre floor. Its spring shaft stays below the lining.
    if(remove&&!same(this.source,t))this.land.restore(t,-b.terrain.bedrockHeightM);
    this.changed(t);
    return ok(remove?'已拆除这一格并恢复地面':cells.some(c=>same(c,this.source))?
      '泉池接通，泉眼将持续注水':'已砌好远池，用木桶从泉眼运水');
  }
  private bucket(t:Tile,p?:Pool):ActionResult {
    const size=this.config.balance.water.bucketCapacityL;
    if(this.discovered===undefined)return err('先在探泉区挖出泉眼');
    if(!this.volume) {
      if(!same(t,this.source))return err('木桶是空的，先点冒汽的泉眼取水');
      if(this.reserve<size)return err('泉口正在回水，稍等片刻');
      this.reserve-=size;this.volume=size;
      return ok('取水 '+size+' 升 · 现在点远处的池子');
    }
    if(!p)return err('木桶已装水，选择砌好的池子倒入');
    const moved=Math.min(this.volume,p.bath.capacityL-p.bath.volumeL);
    if(!moved)return err('池水已满，桶里的水留给别处');
    this.deposit(p.bath,moved);this.volume-=moved;
    return ok('倒入 '+moved+' 升 · 池中 '+p.bath.volumeL+' 升');
  }
  private deposit(bath:BathState,liters:number) {
    if(liters<=0)return;
    bath.quality=(bath.quality*bath.volumeL+this.config.balance.spring.quality*liters)/(bath.volumeL+liters);
    bath.volumeL+=liters;
  }
  private setEntry(p:Pool,t:Tile,side?:number):ActionResult {
    if(this.guests.uses(p.bath.id))return err('入口使用中，等灵客回站再改');
    const candidate=side===undefined?undefined:this.grid.cell(t).sides[side];
    const edge=entrances(this.grid,p.shape).find(e=>candidate&&same(e.water,t)&&same(e.dry,candidate));
    if(!edge)return err('这里放不下完整梯槽，请换一边或向外扩池');
    if(this.lamps.has(key(edge.dry))||this.land.heightAt(edge.dry)!==0)
      return err('先移走灯柱或回填入口前的坑');
    if(p.pinned===edge.id&&p.type==='steps') {p.pinned=undefined;p.type='ladder';}
    else {
      p.type=edge.id===p.door?.id&&p.type==='ladder'?'steps':'ladder';
      p.pinned=edge.id;
    }
    this.changed();
    return ok(!p.pinned?'恢复自动选岸':(p.type==='steps'?'石阶':'木梯')+'已固定，铺路到入口前一格');
  }

  act(action:CoastAction):ActionResult {
    if(action.tool==='service') {
      this.open=!this.open;
      return ok(this.open?'恢复迎客':'暂停接新客，已有灵客会正常回站');
    }
    const {tool,tile}=action;
    if(!tile||!this.grid.contains(tile))return err('请选择岛上的地格');
    const t={i:tile.i,j:tile.j},k=key(t),p=this.at(t);
    if(same(t,this.grid.station))return err('这里是车站，从旁边一格起铺');
    if(tool==='bucket')return this.bucket(t,p);
    if(tool==='erase') {
      if(p)return this.reshape(t,p);
      if(this.guests.blocks(t))return err('灵客还要沿原路回站，稍后再拆');
      if(same(t,this.source)&&this.discovered!==undefined)return err('已打开的泉眼会保留');
      if(!this.lamps.delete(k)&&!this.roads.delete(k)&&
        !this.land.restore(t,-this.config.balance.terrain.bedrockHeightM).ok)return err('这里已经是平地');
      this.changed(t);return ok('已恢复地面');
    }
    if(tool==='brush'){
      if(!p)return err('请点需要清理的池子');
      if(p.bath.guestIds.length)return err('等灵客出浴再清理');
      if(!p.bath.dirtyLoad&&!p.bath.solidWaste)return err('池子很干净');
      cleanBath(p.bath,this.config.coast.cleanPerAction);
      p.bath.quality=Math.min(this.config.balance.spring.quality,p.bath.quality);
      return ok('已清理 · 水质 '+Math.floor(p.bath.quality));
    }
    if(tool==='entry')return p?this.setEntry(p,t,action.side):err('点池子靠外岸的一侧选择入口');
    if(p)return err('已有池子，扩建需先挖旁边的地格');
    if(this.lamps.has(k)||this.roads.has(k))return err('此处已有路或灯，先用拆填工具移除');
    if(tool==='dig')return this.dig(t);
    if(this.discovered===undefined)return err('先找到泉眼，避免盖住泉脉');
    if(tool==='build'){
      if(this.land.heightAt(t)! > -this.config.balance.water.poolTargetDepthM)return err('这里太浅，继续挖到半米');
      return this.reshape(t);
    }
    if(this.land.heightAt(t)!==0)return err('坑上不能放置，先回填');
    if(tool==='road') {
      this.roads.set(k,t);this.changed(t);
      return ok(this.pools.some(q=>q.route)?'站台与池岸已连通':'已铺石路 · 从站台接到池岸');
    }
    if(tool==='lamp'){
      if(this.pools.some(p=>p.door&&same(p.door.dry,t)))return err('入口前要留出通道');
      this.lamps.set(k,t);this.changed();return ok('石灯已安放');
    }
    return err('工具无效');
  }

  step() {
    this.clock++;
    const {balance:b,coast:c}=this.config;
    if(this.discovered!==undefined) {
      const local=this.pools.find(p=>this.onSource(p));
      const flow=b.spring.initialFlowLPerMinute;
      this.drawn+=flow;this.reserve+=flow;
      const excess=Math.max(0,this.reserve-(local?b.water.bucketCapacityL:c.wellReserveL));
      this.reserve-=excess;
      const fill=local?Math.min(excess,local.bath.capacityL-local.bath.volumeL):0;
      if(local)this.deposit(local.bath,fill);
      this.spill+=excess-fill;
    }
    const busy=this.pools.filter(p=>this.guests.uses(p.bath.id));
    this.guests.step(this.clock,this.open,id=>this.pools.find(p=>p.bath.id===id)!.bath,
      ()=>this.ready(),mon=>this.economy.transact(mon,'露天汤浴'));
    for(const p of busy) if(!this.guests.uses(p.bath.id)) { this.connects(p);this.revision++; }
  }

  /** No hidden location is exposed. Each cell contains only the clues actually excavated. */
  snapshot() {
    const {coast:c,balance:b}=this.config;
    if(!this.dualTiles.length||this.edits.size){
      const pools=new Set(this.pools.flatMap(p=>p.shape.cells.map(key)));
      const read=(t:Tile):DualState=>pools.has(key(t))?'pool':
        this.land.heightAt(t)!<0?'dug':this.roads.has(key(t))?'road':'land';
      this.dualTiles=this.dualTiles.length?this.dual.update(this.dualTiles,this.edits.values(),read):this.dual.resolve(read);
      this.edits.clear();
    }
    const source=this.discovered===undefined?undefined:this.source;
    const network=new Set(this.roads.keys());
    const roads=Array.from(this.roads.values(),t=>{
      const linked=new Set(network);
      for(const p of this.pools)if(p.door&&same(p.door.dry,t))linked.add(key(p.door.water));
      const q=this.grid.cell(t);
      const mask=q.sides.reduce((m,s,n)=>m|((s?linked.has(key(s)):
        same(t,this.grid.station)&&q.points[n].z===0&&q.points[(n+1)%4].z===0)?1<<n:0),0);
      return {...t,mask,kind:jointKind(mask)};
    });
    const holes=this.grid.cells.flatMap(({id:t})=>{
      const height=this.land.heightAt(t)!;
      if(!height||this.at(t))return [];
      return [{...t,height,rumbling:!source&&same(t,this.source),hint:source&&same(t,source)?'泉眼 · 可取水或原地砌池':this.soilHint(t)}];
    });
    const pools=this.pools.map(p=>({
      id:p.bath.id,shape:p.shape,volume:p.bath.volumeL,capacity:p.bath.capacityL,
      minimum:Math.ceil(minimumWaterL(p.shape.areaM2,b)),quality:p.bath.quality,waste:p.bath.solidWaste,
      dirty:p.bath.dirtyLoad,source:this.onSource(p),door:p.door,route:p.route?.path,
      entry:p.type,manual:!!p.pinned,status:this.status(p),busy:this.guests.uses(p.bath.id),
      parts:fitBanks(p.shape,p.door,p.type),candidates:entrances(this.grid,p.shape),
    }));
    return {tick:this.clock,seed:this.seed,grid:this.grid,station:this.grid.station,
      revision:this.revision,dualTiles:this.dualTiles,source,discovered:this.discovered,survey:this.grid.survey,holes,
      pools,roads,lamps:Array.from(this.lamps.values()),bucket:this.volume,reserve:this.reserve,
      bucketCapacity:b.water.bucketCapacityL,drawn:this.drawn,spill:this.spill,
      open:this.open,paid:this.guests.paid,missed:this.guests.missed,guests:this.guests.snapshot(),
      train:timetable(this.clock,c.train),money:this.economy.snapshot()};
  }
}

export type CoastView=ReturnType<Coast['snapshot']>;

/** A guidance overlay only. A suggested path never lets a passenger use an unbuilt tile. */
export function proposeRoad(v:CoastView,pool:CoastView['pools'][number]){
  const blocked=new Set([...v.holes,...v.lamps,...v.pools.flatMap(p=>p.shape.cells)].map(key));
  const allowed=(t:Tile)=>!blocked.has(key(t));
  const doors=pool.manual?(pool.door?[pool.door]:[]):pool.candidates;
  const built=new Set(v.roads.map(key));
  const cost=(path:Tile[])=>path.reduce((s,t)=>s+(built.has(key(t))?1:5),0);
  return doors.filter(d=>allowed(d.dry)).map(d=>v.grid.stroke(v.station,d.dry,allowed))
    .filter(p=>p.length).sort((a,b)=>cost(a)-cost(b))[0]??[];
}
