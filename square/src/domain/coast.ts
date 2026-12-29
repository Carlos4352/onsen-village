import { Terrain } from './terrain';
import {squareColumns,squareRows} from './squareIsland';
import {SquareRelief,type TerrainOp} from './squareRelief';
import {CoastWater,bucketCapacity,discardReason,minimumWaterL} from './coastWater';
export {bucketIntent,bucketPreview} from './coastWater';
import {poolProfile,seatCount,seatPath,tileCenter} from './coastHospitality';
import {decorations,isDecoration,type DecorationId} from './decorations';
import { Economy } from './economy';
import { cleanBath, type BathState } from './bath';
import { CoastGuests, needsCleaning, timetable, type CoastConfig, type Stop } from './coastGuests';
import type { Result } from '../ports/types';
import { err, ok, type Tile } from './types';
import {key,same,roadRoute,jointKind,variation,type Footprint,type PoolCut} from './tilemap';
import {QuadGrid,wetCorner} from './quadGrid';
import {DualGrid,type DualState,type DualTile} from './dualGrid';
import {entrances,fitBanks,type Landing} from './quadFit';

export const tools = ['dig','build','bucket','road','erase','entry','lamp','brush'] as const;
export type CoastTool = typeof tools[number];
export type CoastAction =
  | { tool:CoastTool; tile:Tile; side?:number; decoration?:DecorationId; turn?:number; discard?:boolean }
  | { tool:'terrain';tile:Tile;op:TerrainOp;turn:number;span?:number }
  | { tool:'service' };
type PlacedDecoration=Tile & {decoration:DecorationId;turn:number};
type ActionResult = Result<string,string>;
type Route = ReturnType<typeof roadRoute<Landing>>;
const noCuts:readonly PoolCut[]=Object.freeze([]);
type TerrainPlan={relief:SquareRelief}|{pool:Pool;shape:Footprint};
interface Pool {
  number:number;
  shape:Footprint;
  bath:BathState;
  type:'ladder'|'steps';
  pinned?:string;
  door?:Landing;
  route:Route;
}
function checkConfig({coast:c,balance:b}:CoastConfig) {
  const {approach,dwell,depart,period}=c.train;
  const g=c.guests;
  if (c.schemaVersion!==1 || !g || ![approach,dwell,depart,period,b.guests.bathDurationMinutes,b.guests.maxQueue,
    b.guests.basePriceMon,g.dispatchGap,g.perTrain,g.receiptLimit,g.eventLimit,c.bucketStepL]
    .every(n=>Number.isSafeInteger(n)&&n>0) || approach+dwell+depart>period||dwell<2||
    b.terrain.surfaceHeightM!==0 || b.terrain.tileSizeM!==1 || b.simulation.tickMinutes!==1 ||
    ![g.seatAreaM2,g.centerRadiusM,c.cleanPerAction].every(n=>Number.isFinite(n)&&n>0)||
    !Number.isFinite(b.spring.initialFlowLPerMinute)||b.spring.initialFlowLPerMinute<0||
    !Number.isSafeInteger(g.tipPerWishMon)||g.tipPerWishMon<0||
    b.water.poolTargetDepthM!==.5 || b.spring.discoveryDepthM<b.terrain.bedrockHeightM ||
    b.spring.discoveryDepthM>=0 || b.terrain.digRateM3PerMinute<=0)
    throw Error('海岸网格、车次或温泉配置无效');
}

function adjoining<P extends {shape:Footprint}>(grid:QuadGrid,pools:readonly P[],tile:Tile,relief?:SquareRelief) {
  const neighbors=new Set(grid.adjacent(tile).filter(n=>!relief||relief.canCross(tile,n)).map(key));
  return pools.filter(p=>p.shape.cells.some(t=>neighbors.has(key(t))));
}

/** Pure simulation. All changes, including entry relocation and billing, happen here. */
export class Coast {
  readonly grid:QuadGrid;
  private relief?:SquareRelief;
  private readonly dual:DualGrid;
  // Guest route revisions also redraw shores, but never change dual occupancy.
  private readonly edits=new Map<string,Tile>();
  private dualTiles:readonly DualTile[]=[];
  private readonly land:Terrain;
  private readonly source:Tile;
  private readonly roads = new Map<string,Tile>();
  private readonly lamps = new Map<string,PlacedDecoration>();
  private readonly guests:CoastGuests;
  private readonly economy:Economy;
  private pools:Pool[]=[];
  private nextId=1;
  private readonly water:CoastWater;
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
    this.relief=new SquareRelief(this.grid);
    this.water=new CoastWater(bucketCapacity(this.grid,b.water.poolTargetDepthM,c.bucketStepL),b.spring.quality);
    this.dual=new DualGrid(this.grid);
    const area=this.grid.survey.filter(t=>{
      const one=this.grid.trace([t]);
      return one.ok&&entrances(this.grid,one.value).length>0;
    });
    if(!area.length)throw Error('探泉区没有可容纳入口的地格');
    this.source=area[variation(seed,'spring')%area.length];
    this.land=new Terrain({...b.terrain,width:squareColumns,
      depth:squareRows,springTile:this.source,
      springDepthM:b.spring.discoveryDepthM,detectRadiusTiles:0});
    this.guests=new CoastGuests(config,this.grid.station,seed,id=>this.pools.find(p=>p.bath.id===id)!.bath);
    this.economy=new Economy(b.simulation.openingCash,[],b.progression.stages);
    this.roads.set(key(this.grid.station),this.grid.station);
  }
  private at(t:Tile) { return this.pools.find(p=>p.shape.cells.some(a=>same(a,t))); }
  private onSource(p:Pool) {return p.shape.cells.some(t=>same(t,this.source));}
  private landings(shape:Footprint) {
    return entrances(this.grid,shape).filter(e=>!this.relief||
      (this.relief.get(e.dry).kind==='flat'&&this.relief.canCross(e.water,e.dry)));
  }
  private openLanding(e:Landing) {
    return !this.lamps.has(key(e.dry))&&this.land.heightAt(e.dry)===0;
  }
  private connects(p:Pool) {
    const {station}=this.grid;
    // The platform alone cannot serve as a road. Neither islands nor the world edge are exits.
    const all=this.landings(p.shape);
    if(p.pinned&&!all.some(e=>p.pinned===e.id))p.pinned=undefined;
    const allowed=all.filter(e=>(!p.pinned||e.id===p.pinned)&&this.openLanding(e));
    const route=roadRoute(station,new Set(this.roads.keys()),allowed,
      t=>this.grid.adjacent(t).filter(n=>!this.relief||this.relief.canCross(t,n)));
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
    if(needsCleaning(p.bath,b.guests.minimumQuality))return 'dirty' as const;
    return 'ready' as const;
  }
  private center() {
    // The station is the permanent first road. Do not count it twice.
    return tileCenter(this.grid,[...this.roads.values(),...this.lamps.values(),...this.pools.flatMap(p=>p.shape.cells)]);
  }
  private ready() {
    const stops:Stop[]=[],center=this.center();
    for(const pool of this.pools)if(this.status(pool)==='ready'&&pool.route){
      const profile=poolProfile(this.grid,pool.shape,center,this.config.coast.guests);
      const taken=this.guests.taken(pool.bath.id);
      if(taken.size>=profile.seats)continue;
      const {door,path}=pool.route;
      const water=seatPath(this.grid,pool.shape,door.water,this.source,taken);
      if(water.length)stops.push({poolId:pool.bath.id,profile,landing:door.slot,
        steps:[...path,...water],entryIndex:path.length});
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
      this.water.discover();
      return ok('泉水喷涌！原地砌池会自动蓄水，也可用木桶取水');
    }
    return ok(this.soilHint(t));
  }
  private hotSoil(t:Tile) {
    return this.discovered===undefined&&this.grid.adjacent(t).some(a=>same(a,this.source));
  }
  private soilHint(t:Tile) {
    const b=this.config.balance, h=this.land.heightAt(t)!;
    const remaining=Math.ceil((h-b.spring.discoveryDepthM)/b.terrain.digRateM3PerMinute);
    const hint=same(t,this.source)?'脚下轰鸣，再挖 '+remaining+' 铲':
      this.hotSoil(t)?'土层烫手，试试四邻':'土层凉，换一格试试';
    return '已挖 '+(-h).toFixed(2)+' 米 · '+(this.discovered===undefined?hint:
      h<=-b.water.poolTargetDepthM?'可砌池':'继续挖至 '+b.water.poolTargetDepthM+' 米');
  }
  private reshape(t:Tile,remove?:Pool):ActionResult {
    const b=this.config.balance;
    const joined=remove?[remove]:adjoining(this.grid,this.pools,t,this.relief);
    if(joined.some(p=>this.guests.uses(p.bath.id)))return err('有灵客使用这座池，等它回站再改岸');
    if(joined.some(p=>p.shape.cuts?.length))return err('请先用整平恢复这座池的全部斜角，再扩建或拆池');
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
      // Keep the visible number together with the id across expansion and replay.
      const number=first?.number??this.nextId++;
      const bath:BathState={id:'bath-'+number,vertices:shape.outer.vertices,
        islands:shape.islands.map(h=>h.vertices),areaM2:shape.areaM2,capacityL,
        volumeL:Math.min(liters,capacityL),dirtyLoad:total(p=>p.dirtyLoad),
        solidWaste:total(p=>p.solidWaste),quality,lined:true,guestIds:[]};
      this.water.overflow(liters-bath.volumeL);
      this.pools.push({number,shape,bath,type:first?.type??'ladder',pinned:first?.pinned,route:undefined});
    } else this.water.overflow(liters);
    // A constructed basin has a lined half-metre floor. Its spring shaft stays below the lining.
    if(remove&&!same(this.source,t))this.land.restore(t,-b.terrain.bedrockHeightM);
    this.changed(t);
    return ok(remove?'已拆除这一格并恢复地面':cells.some(c=>same(c,this.source))?
      '泉池接通，泉眼将持续注水':'已砌好远池，用木桶从泉眼运水');
  }
  private bucket(t:Tile,p:Pool|undefined,discard:boolean):ActionResult {
    if(discard) {
      const clear=(!this.relief||this.relief.get(t).kind==='flat')&&!p&&this.land.heightAt(t)===0&&!this.lamps.has(key(t))&&!this.roads.has(key(t));
      return this.water.discard(clear);
    }
    if(this.discovered===undefined)return err('先在探泉区挖出泉眼');
    return this.water.transfer(same(t,this.source)||!!p&&this.onSource(p),p?.bath);
  }
  private setEntry(p:Pool,t:Tile,side?:number):ActionResult {
    if(this.guests.uses(p.bath.id))return err('入口使用中，等灵客回站再改');
    if(p.shape.cuts?.some(c=>same(c,t)))return err('斜岸放不下梯口，请选完整池格');
    const candidate=side===undefined?undefined:this.grid.cell(t).sides[side];
    const edge=this.landings(p.shape).find(e=>candidate&&same(e.water,t)&&same(e.dry,candidate));
    if(!edge)return err(this.relief?'梯口要接同层平地，请换一边或整地':'这里放不下完整梯槽，请换一边或向外扩池');
    if(this.lamps.has(key(edge.dry))||this.land.heightAt(edge.dry)!==0)
      return err('先移走装饰或回填入口前的坑');
    if(p.pinned===edge.id&&p.type==='steps') {p.pinned=undefined;p.type='ladder';}
    else {
      p.type=edge.id===p.door?.id&&p.type==='ladder'?'steps':'ladder';
      p.pinned=edge.id;
    }
    this.changed();
    return ok(!p.pinned?'恢复自动选岸':(p.type==='steps'?'石阶':'木梯')+'已固定，铺路到入口前一格');
  }

  private cornerPlan(pool:Pool,t:Tile,op:TerrainOp,turn:number):Result<TerrainPlan,string> {
    if(op!=='cut'&&op!=='level')return err('池里只可修斜角或整平，升降前请先拆池');
    if(this.guests.uses(pool.bath.id))return err('有灵客使用这座池，等它回站再改岸');
    const current=pool.shape.cuts??noCuts,existing=current.some(c=>same(c,t));
    if(op==='level'&&!existing)return err('这里已是完整池格，请点要恢复的斜角');
    if(op==='cut'){
      if(existing)return err('这里已有斜角，可用整平恢复');
      const correct=wetCorner(this.grid.cell(t),new Set(pool.shape.cells.map(key)));
      if(correct<0)return err('请选两条外岸相交的凸角，例如 2×2 方池的一角');
      if(correct!==turn)return err('请再转 '+((correct-turn+4)%4)+' 次，让三角水面朝池内');
      if(pool.pinned&&pool.shape.outer.edges.some(e=>e.id===pool.pinned&&same(e.water,t)))
        return err('请先把固定梯口移到另一格，再修斜角');
      if(this.grid.adjacent(t).some(n=>current.some(c=>same(c,n))))
        return err('相邻斜角之间要留一格完整池面，请先整平旁边的斜角');
    }
    const cuts=op==='cut'?[...current,{i:t.i,j:t.j,turn}]:current.filter(c=>!same(c,t));
    const next=this.grid.trace(pool.shape.cells,cuts);
    if(!next.ok)return err(next.error==='DISCONNECTED'?
      '斜切会断开池内通路，请补齐池格或整平其他斜角':'只可修整池外凸角，请避开内岛和狭窄处');
    const doors=this.landings(next.value);
    if(pool.pinned&&!doors.some(e=>e.id===pool.pinned))return err('请先把固定梯口移到其他完整池格');
    if(pool.door&&!doors.some(e=>this.openLanding(e)))return err('请先在其他池格旁留出同层平地，给梯口让位');
    return ok({pool,shape:next.value});
  }

  private terrainGuard(t:Tile) {
    if(same(t,this.grid.station))return '这里是车站，请留出通道';
    if(this.discovered===undefined&&this.grid.survey.some(n=>same(t,n)))return '先找到泉眼，再修整探泉区';
    if(this.discovered!==undefined&&same(t,this.source))return '请保留完整泉眼，改选其他地格';
    if(this.at(t))return;
    if(this.land.heightAt(t)!==0)return '请先回填挖坑';
    if(this.roads.has(key(t))||this.lamps.has(key(t)))return '请先拆除石路或装饰';
    if(this.pools.some(p=>p.door&&same(p.door.dry,t)))return '请先把梯口换到另一侧';
  }

  /** One gesture is one atomic command, including the connecting shoulders. */
  diagonalPlan(t:Tile,turn:number,span:number) {
    if(!this.relief)return err('请在方格岛上修整台地');
    if(!t||!this.grid.contains(t))return err('请选择岛上的地格');
    const plan=this.relief.diagonal(t,turn,span);
    if(!plan.ok)return plan;
    for(const tile of plan.value.tiles){
      const reason=this.terrainGuard(tile);
      if(reason)return err(reason);
      if(this.at(tile))return err('请避开汤池，点单个池角可修整斜岸');
    }
    return plan;
  }

  private terrainPlan(t:Tile,op:TerrainOp,turn:number):Result<TerrainPlan,string> {
    if(!this.relief)return err('请在方格岛上修整台地');
    if(!t||!this.grid.contains(t))return err('请选择岛上的地格');
    if(!Number.isInteger(turn)||turn<0||turn>3)return err('请选择有效的修整方向');
    const reason=this.terrainGuard(t);
    if(reason)return err(reason);
    const pool=this.at(t);
    if(pool)return this.cornerPlan(pool,t,op,turn);
    const relief=this.relief.preview(t,op,turn);
    if(relief)return ok({relief});
    if(op==='level')return err('这里已经是平地');
    if(op==='lower')return err('已经到达最低层');
    if(op==='raise')return err('已经到达最高层');
    if(op==='ramp'&&this.relief.get(t).level===3)return err('请从低一层的地格修坡道');
    return err('请选择不同的方向');
  }

  terrainError(t:Tile,op:TerrainOp,turn:number):string|undefined {
    const plan=this.terrainPlan(t,op,turn);
    if(!plan.ok)return plan.error;
  }

  private trimPool(p:Pool,shape:Footprint,t:Tile,restore:boolean):ActionResult {
    const {bath,door}=p;
    const capacityL=Math.floor(shape.areaM2*this.config.balance.water.poolTargetDepthM*1000);
    const volumeL=Math.min(bath.volumeL,capacityL);
    this.water.overflow(bath.volumeL-volumeL);
    p.shape=shape;
    p.bath={...bath,vertices:shape.outer.vertices,islands:shape.islands.map(h=>h.vertices),
      areaM2:shape.areaM2,capacityL,volumeL};
    this.changed(t);
    const moved=door&&door.id!==p.door?.id;
    return ok((restore?'已恢复完整池角':'池角已沿对角线修整')+
      (moved?(p.route?' · 梯口已移位':' · 梯口已移位，请补铺石路'):''));
  }

  decorationError(t:Tile):string|undefined {
    if(!t||!this.grid.contains(t))return '请选择岛上的地格';
    if(same(t,this.grid.station))return '这里是车站，请留出通道';
    if(this.discovered===undefined)return '先找到泉眼，避免盖住泉脉';
    if(this.at(t))return '池里不能放置装饰';
    if(this.relief&&this.relief.get(t).kind!=='flat')return '请在平整的地格上摆放装饰';
    if(this.lamps.has(key(t))||this.roads.has(key(t)))return '此处已有路或装饰，先用拆填工具移除';
    if(this.land.heightAt(t)!==0)return '坑上不能放置，先回填';
    if(this.pools.some(p=>p.door&&same(p.door.dry,t)))return '入口前要留出通道';
  }

  act(action:CoastAction):ActionResult {
    const result=this.apply(action);
    if(result.ok)this.reportWaiting();
    return result;
  }

  private apply(action:CoastAction):ActionResult {
    if(!action||typeof action!=='object')return err('工具无效');
    if('discard' in action&&(action.tool!=='bucket'||typeof action.discard!=='boolean'))return err('倒空木桶指令无效');
    if(action.tool==='terrain'){
      const {tile,op,turn,span}=action;
      if(span!==undefined){
        if(op!=='cut')return err('连续修边仅适用于斜切');
        const chain=this.diagonalPlan(tile,turn,span);
        if(!chain.ok)return chain;
        this.relief=chain.value.relief;
        this.changed();
        return ok('已修好 '+(Math.abs(span)+1)+' 格斜边 · Z 整笔撤回');
      }
      const plan=this.terrainPlan(tile,op,turn);
      if(!plan.ok)return plan;
      if('pool' in plan.value)return this.trimPool(plan.value.pool,plan.value.shape,tile,op==='level');
      this.relief=plan.value.relief;
      this.changed();
      return ok(({raise:'已升高一层',lower:'已降低一层',ramp:'已修好坡道',cut:'已沿对角修边',level:'已整平地格'})[op]);
    }
    if(action.tool!=='lamp'&&('decoration' in action||'turn' in action))return err('请使用装饰工具');
    if(action.tool==='service') {
      this.open=!this.open;
      return ok(this.open?'恢复迎客':'暂停接新客，站台灵客会继续等候');
    }
    const {tool,tile}=action;
    if(!tile||!this.grid.contains(tile))return err('请选择岛上的地格');
    const t={i:tile.i,j:tile.j},k=key(t),p=this.at(t);
    if(tool==='lamp'){
      const {decoration='lamp',turn=0}=action;
      if(!isDecoration(decoration)||!Number.isInteger(turn)||turn<0||turn>3)return err('装饰种类或朝向无效');
      const reason=this.decorationError(t);
      if(reason)return err(reason);
      this.lamps.set(k,{...t,decoration,turn});this.changed(t);
      return ok(decorations[decoration][0]+'已安放');
    }
    if(tool==='bucket')return this.bucket(t,p,action.discard===true);
    if(same(t,this.grid.station))return err('这里是车站，从旁边一格起铺');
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
    if(this.lamps.has(k)||this.roads.has(k))return err('此处已有路或装饰，先用拆填工具移除');
    if(this.relief){
      const {kind}=this.relief.get(t);
      if(kind==='cut')return err('斜边不能施工，请先整平或选择旁边的平地');
      if(kind==='ramp'&&tool!=='road')return err('坡道只能铺路，请在平地开挖');
    }
    if(tool==='dig')return this.dig(t);
    if(this.discovered===undefined)return err('先找到泉眼，避免盖住泉脉');
    if(tool==='build'){
      if(this.land.heightAt(t)! > -this.config.balance.water.poolTargetDepthM)return err('这里太浅，继续挖到半米');
      return this.reshape(t);
    }
    if(this.land.heightAt(t)!==0)return err('坑上不能放置，先回填');
    if(tool==='road') {
      const isolated=this.pools.filter(pool=>!pool.route);
      this.roads.set(k,t);this.changed(t);
      return ok(isolated.some(pool=>pool.route)?'站台与池岸已连通':'已铺好一格石路');
    }
    return err('工具无效');
  }

  private obstacle(p:Pool) {
    const status=this.status(p);
    if(status==='dirty')return {rank:1,reason:p.bath.guestIds.length?'等池内灵客出浴后刷洗':'池水脏了，刷洗后再迎客'};
    if(status==='water')return {rank:2,reason:this.onSource(p)?'泉池水位不足，等待蓄水':'远池水位不足，提桶补水'};
    if(status==='road') {
      if(p.door)return {rank:3,reason:'路还没通，从站台铺到梯口'};
      return {rank:4,reason:this.landings(p.shape).length?'梯口受阻，清空入口前的地格':
        this.relief?'梯口需要同层平地，请先整地或扩池':'岸边太窄，扩池留出梯口'};
    }
    if(this.guests.taken(p.bath.id).size>=seatCount(p.shape,this.config.coast.guests.seatAreaM2))
      return {rank:5,reason:'席位已满，等灵客出浴让座'};
  }

  // No global obstacle is reported if any pool can actually seat the next visitor.
  private reportWaiting() {
    const guests=this.guests;
    if(!guests.waiting)return guests.reportWaiting(this.clock);
    if(!this.open)return guests.reportWaiting(this.clock,'已暂停迎客，可在菜单恢复');
    if(this.discovered===undefined)return guests.reportWaiting(this.clock,'先在探泉区挖出泉眼');
    if(!this.pools.length)return guests.reportWaiting(this.clock,'还没有汤池，在泉眼上砌池');
    let best:{rank:number;reason:string;poolId:string}|undefined;
    for(const p of this.pools) {
      const obstacle=this.obstacle(p);
      if(!obstacle)return guests.reportWaiting(this.clock);
      if(!best||obstacle.rank<best.rank)best={...obstacle,poolId:p.bath.id};
    }
    guests.reportWaiting(this.clock,best?.reason,best?.poolId);
  }

  step() {
    this.clock++;
    if(this.discovered!==undefined) {
      const local=this.pools.find(p=>this.onSource(p));
      this.water.step(this.config.balance.spring.initialFlowLPerMinute,local?.bath);
    }
    const busy=this.pools.filter(p=>this.guests.uses(p.bath.id));
    this.guests.step(this.clock,this.open,()=>this.ready(),mon=>this.economy.transact(mon,'露天汤浴'));
    for(const p of busy) if(!this.guests.uses(p.bath.id)) { this.connects(p);this.revision++; }
    this.reportWaiting();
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
      const mask=q.sides.reduce((m,s,n)=>m|((s?linked.has(key(s))&&(!this.relief||this.relief.canCross(t,s)):
        same(t,this.grid.station)&&q.points[n].z===0&&q.points[(n+1)%4].z===0)?1<<n:0),0);
      return {...t,mask,kind:jointKind(mask)};
    });
    const holes=this.grid.cells.flatMap(({id:t})=>{
      const height=this.land.heightAt(t)!;
      if(!height||this.at(t))return [];
      return [{...t,height,hot:this.hotSoil(t),rumbling:!source&&same(t,this.source),hint:source&&same(t,source)?'泉眼 · 可取水或原地砌池':this.soilHint(t)}];
    });
    const center=this.center();
    const pools=this.pools.map(p=>({
      ...poolProfile(this.grid,p.shape,center,c.guests),waitReason:this.obstacle(p)?.reason,
      occupied:this.guests.taken(p.bath.id).size,bathing:p.bath.guestIds.length,
      id:p.bath.id,number:p.number,shape:p.shape,cuts:p.shape.cuts??noCuts,volume:p.bath.volumeL,capacity:p.bath.capacityL,
      surfaceY:p.bath.volumeL/(1000*p.shape.areaM2)-b.water.poolTargetDepthM,
      minimum:Math.ceil(minimumWaterL(p.shape.areaM2,b)),quality:p.bath.quality,waste:p.bath.solidWaste,
      dirty:p.bath.dirtyLoad,source:this.onSource(p),door:p.door,route:p.route?.path,
      entry:p.type,manual:!!p.pinned,pinned:p.pinned,status:this.status(p),busy:this.guests.uses(p.bath.id),
      parts:fitBanks(p.shape,p.door,p.type),candidates:this.landings(p.shape),
    }));
    return {tick:this.clock,seed:this.seed,grid:this.grid,station:this.grid.station,relief:this.relief,
      revision:this.revision,dualTiles:this.dualTiles,source,discovered:this.discovered,survey:this.grid.survey,holes,
      center,seatAreaM2:c.guests.seatAreaM2,centerRadiusM:c.guests.centerRadiusM,
      pools,roads,lamps:Array.from(this.lamps.values(),t=>({...t})),...this.water.snapshot(),
      arrived:this.guests.arrived,departed:this.guests.departed,events:this.guests.events(),
      waitReason:this.guests.waitReason,waitPoolId:this.guests.waitPoolId,
      open:this.open,paid:this.guests.paid,missed:0,guests:this.guests.snapshot(),
      waiting:this.guests.waiting,queueLimit:b.guests.maxQueue,receipts:this.guests.receipts(),
      train:timetable(this.clock,c.train),money:this.economy.snapshot()};
  }
}

export type CoastView=ReturnType<Coast['snapshot']>;

export function discardError(v:CoastView,t:Tile):string|undefined {
  if(!t||!v.grid.contains(t))return '请选择岛上的地格';
  const clear=(!v.relief||v.relief.get(t).kind==='flat')&&!v.lamps.some(c=>same(c,t))&&!v.roads.some(c=>same(c,t))&&!v.holes.some(c=>same(c,t))&&
    !v.pools.some(p=>p.shape.cells.some(c=>same(c,t)));
  return discardReason(v.bucket,clear);
}

// Preview the same merge and net area as construction. Depth is intentionally
// ignored so the player can compare sites before the first shovel stroke.
// Show the first protected shore even when a new tile joins several pools.
export function constructionPreview(v:CoastView,t:Tile) {
  if(!v.source||!t||!v.grid.contains(t)||v.roads.some(r=>same(r,t))||v.lamps.some(l=>same(l,t))||
    v.pools.some(p=>p.shape.cells.some(c=>same(c,t))))return;
  if(v.relief&&v.relief.get(t).kind!=='flat')return;
  const merged=adjoining(v.grid,v.pools,t,v.relief);
  if(merged.some(p=>p.cuts.length))return;
  const trace=v.grid.trace([...merged.flatMap(p=>p.shape.cells),t]);
  if(!trace.ok)return;
  const pool=merged.find(p=>p.busy)??merged.at(0);
  return {seats:seatCount(trace.value,v.seatAreaM2),previous:merged.reduce((n,p)=>n+p.seats,0),pool};
}

export function proposedSeats(v:CoastView,t:Tile):number|undefined {
  const plan=constructionPreview(v,t);
  return plan?.pool?.busy?undefined:plan?.seats;
}

/** Rules shared by the paving brush, station route hints and repair plans. */
export function roadStroke(v:CoastView,start:Tile,end:Tile,allowed?:(t:Tile)=>boolean){
  const blocked=allowed?undefined:new Set([...v.holes,...v.lamps,...v.pools.flatMap(p=>p.shape.cells)].map(key));
  // An adjacent brush stroke against a cliff must not pave a long detour.
  // Station guidance supplies its own predicate and can seek a distant pass.
  if(v.relief&&!allowed&&(blocked!.has(key(start))||
    (Math.abs(start.i-end.i)+Math.abs(start.j-end.j)===1&&!v.relief.canCross(start,end))))return [];
  return v.grid.stroke(start,end,allowed??(t=>!blocked!.has(key(t))),
    (a,b)=>!v.relief||v.relief.canCross(a,b));
}

/** A guidance overlay only. A suggested path never lets a passenger use an unbuilt tile. */
export function proposeRoad(v:CoastView,pool:CoastView['pools'][number]){
  const blocked=new Set([...v.holes,...v.lamps,...v.pools.flatMap(p=>p.shape.cells)].map(key));
  const allowed=(t:Tile)=>!blocked.has(key(t));
  const doors=pool.manual?(pool.door?[pool.door]:[]):pool.candidates;
  const built=new Set(v.roads.map(key));
  const cost=(path:Tile[])=>path.reduce((s,t)=>s+(built.has(key(t))?1:5),0);
  return doors.filter(d=>allowed(d.dry)).map(d=>roadStroke(v,v.station,d.dry,allowed))
    .filter(p=>p.length).sort((a,b)=>cost(a)-cost(b))[0]??[];
}

/** The road markers, field compass and pool card must all describe the same job.
 * A blocked plan can suggest a removable obstacle, never a fictitious route. */
export function roadWork(v:CoastView,focus?:Tile) {
  const missing=v.pools.filter(p=>!p.route);
  const pool=missing.find(p=>p.shape.cells.some(t=>focus&&same(t,focus)))??missing[0];
  if(!pool)return;
  const roads=new Set(v.roads.map(key));
  const remaining=proposeRoad(v,pool).filter(t=>!roads.has(key(t)));
  if(remaining.length||!pool.candidates.length)return {pool,remaining};
  const fixed=new Set(v.pools.flatMap(p=>p.shape.cells).map(key));
  if(v.source)fixed.add(key(v.source));
  const obstructions=new Set([...v.holes,...v.lamps].map(key));
  const plans=pool.candidates.filter(d=>!pool.pinned||pool.pinned===d.id)
    .map(d=>roadStroke(v,v.station,d.dry,t=>!fixed.has(key(t))))
    .filter(path=>path.length)
    .map(path=>path.filter(t=>obstructions.has(key(t))))
    .sort((a,b)=>a.length-b.length);
  return {pool,remaining,clear:plans[0]?.[0]};
}
