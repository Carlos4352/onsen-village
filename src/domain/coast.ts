import {districts,landOffer,landPrice,grading,type DistrictRecord,type LandOrder} from './coastLand';
import {IslandWorks,bridgeCrossing,type WorkOrder} from './islandWorks';
import {CoastSupply,type SupplyOrder,type Receiver} from './coastSupply';
import {commissionSite,springSite} from './supplyRoute';
import {cashier,CoastTech} from './coastTech';
import {CoastVillage,type VillageOrder} from './coastVillage';
import {comfortable,waters} from './supplyMix';
import { Terrain } from './terrain';
import {CoastSurvey,type FieldAction,type RodSignal} from './coastSurvey';
import {BathCare,type CareOp,type BathConditions} from './coastMaintenance';
import {planBathAccess,type BathAccess} from './coastWashFloor';
import {CoastWater,bucketCapacity,discardReason,tapAt,type CoastBath} from './coastWater';
import {poolProfile,seatCount,seatPath,tileCenter} from './coastHospitality';
import {decorations,isDecoration,type DecorationId} from './decorations';
import { Economy } from './economy';
import { cleanBath, type BathState } from './bath';
import { minimumWaterL } from './scenario';
import { CoastGuests, needsCleaning, timetable, type CoastConfig, type Stop } from './coastGuests';
import type { Result } from '../ports/types';
import { err, ok, type Tile,type Vec2 } from './types';
import {key,same,roadRoute,jointKind,variation,type Footprint} from './tilemap';
import {sideStarts,type IslandGrid} from './quadGrid';
import {coastGrid} from './dualIsland';
import {baseY,canCross,islandRelief,rampAt,type Ramp} from './coastElevation';
import {DualGrid,type DualState,type DualTile} from './dualGrid';
import {entrances,fitBanks,type Landing} from './quadFit';
export const tools = ['dig','build','bucket','road','erase','entry','lamp','brush','bridge','gate'] as const;
export {bucketIntent,bucketPreview} from './coastWater';
export type CoastTool = typeof tools[number];
type ToolAction={tool:CoastTool;tile:Tile;survey?:FieldAction;side?:number;edge?:string;span?:readonly number[];remove?:true;decoration?:DecorationId;turn?:number;discard?:boolean;positionOnly?:true;care?:CareOp;patch?:number};
export type CoastOrder=SupplyOrder|VillageOrder|LandOrder;
export type CoastAction =
  | {tool:'project';order:CoastOrder}
  | { tool:'move'; from:Tile; tile:Tile; turn:number }
  | ToolAction
  | { tool:'service' };
type PlacedDecoration=Tile & {decoration:DecorationId;turn:number};
type ActionResult = Result<string,string>;
type Route = ReturnType<typeof roadRoute<Landing>>;
interface Pool {
  number:number;
  shape:Footprint;
  bath:CoastBath;
  care?:BathCare;
  access?:BathAccess;
  rejectedDoors?:Set<string>;
  type:'ladder'|'steps';
  pinned?:string;
  door?:Landing;
  route:Route;
}
function checkConfig({coast:c,balance:b,maintenance,careUpgrade}:CoastConfig) {
  for(const m of [maintenance,careUpgrade])if(m&&(!Object.values(m).every(v=>Number.isFinite(v)&&v>0)||
    ![m.bucketL,m.drainLPerTick,m.minPatches,m.maxPatches,m.strokesPerPatch].every(Number.isSafeInteger)||
    m.minPatches<3||m.maxPatches<m.minPatches||m.warnDirt>=m.stopDirt||m.minTemperatureC>m.maxTemperatureC))
    throw Error('清池参数无效');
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

function adjoining<P extends {shape:Footprint}>(grid:IslandGrid,pools:readonly P[],tile:Tile) {
  const neighbors=new Set(grid.adjacent(tile).map(key));
  return pools.filter(p=>p.shape.cells.some(t=>neighbors.has(key(t))));
}

// A bath has one rim and a single level water surface. Use the same
// footprint check for previews and commits, including multi-pool joins.
const slopeWork='坡道可顺坡铺路，请在平地挖掘或砌池';
function terraceError(site:Pick<Coast,'grid'|'elevations'|'ramps'>,shape:Footprint) {
  if(!site.elevations.length)return;
  if(shape.cells.some(t=>rampAt(site,t)))return slopeWork;
  const y=baseY(site,shape.cells[0]),{grid}=site;
  if(shape.cells.some(t=>baseY(site,t)!==y))return '池面有高差，请沿同一层台地扩池';
  if(!shape.outer.edges.some(e=>grid.contains(e.dry)&&!same(e.dry,grid.station)&&!rampAt(site,e.dry)&&baseY(site,e.dry)===y))
    return '梯口需要同高的落脚处，请在池岸留一格平地';
}

/** Pure simulation. All changes, including entry relocation and billing, happen here. */
export class Coast {
  grid:IslandGrid;
  elevations:readonly number[];
  ramps:readonly (Ramp|undefined)[];
  private dual:DualGrid;
  private junctions?:DualGrid;
  // Guest route revisions also redraw shores, but never change dual occupancy.
  private readonly edits=new Map<string,Tile>();
  private dualTiles:readonly DualTile[]=[];
  private groundTiles:readonly DualTile[]=[];
  private readonly land:Terrain;
  private source?:Tile;
  private readonly survey?:CoastSurvey;
  private readonly roads = new Map<string,Tile>();
  private readonly lamps = new Map<string,PlacedDecoration>();
  private readonly guests:CoastGuests;
  private readonly accessCache=new WeakMap<Footprint,Map<string,BathAccess|undefined>>();
  private proposal?:{signature:string;shape:Footprint};
  private readonly economy:Economy;
  private pools:Pool[]=[];
  private nextId=1;
  private readonly water:CoastWater;
  private readonly tech=new CoastTech();
  private readonly supply:CoastSupply;
  private readonly village?:CoastVillage;
  works?:IslandWorks;
  private readonly districts:DistrictRecord[]=[];
  private discovered?:number;
  private revision=0;
  private open=true;
  private clock=0;
  get tick(){return this.clock;}

  constructor(readonly config:CoastConfig, readonly seed:number,flatFixture=false) {
    // An older session can adopt hands-on maintenance without changing any other island.
    this.config=config={...config};
    this.supply=new CoastSupply(this.tech,config.balance.spring.quality);
    checkConfig(config);
    if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error('地图编号无效');
    const {coast:c,balance:b}=config;
    this.grid=coastGrid(seed,c.grid);
    const relief=flatFixture?{elevations:[],ramps:[]}:islandRelief(this.grid);
    this.elevations=relief.elevations;
    this.ramps=relief.ramps;
    if(this.grid.primal)this.works=new IslandWorks(this.grid,this.elevations,this.ramps);
    this.water=new CoastWater(config.maintenance?.bucketL??bucketCapacity(this.grid,b.water.poolTargetDepthM,c.bucketStepL),b.spring.quality);
    this.dual=new DualGrid(this.grid);
    if(this.grid.primal)this.junctions=new DualGrid(this.grid,'junctions');
    if(config.surveyMode){
      if(!this.works||flatFixture||b.terrain.bedrockHeightM>-.5)throw Error('实地探泉需要潮见岛台地和半米土层');
    }else{
      const area=this.grid.survey.filter(t=>{
        const one=this.grid.trace([t]);
        return one.ok&&this.landings(one.value).length>0;
      });
      if(!area.length)throw Error('探泉区没有可容纳入口的地格');
      this.source=area[variation(seed,'spring')%area.length];
    }
    const storage=this.grid.primal?{width:this.grid.cells.length,depth:1}:{width:this.grid.stats.parents,depth:4};
    this.land=new Terrain({...b.terrain,...storage,springTile:this.source,
      springDepthM:b.spring.discoveryDepthM,detectRadiusTiles:0});
    if(this.works)this.village=new CoastVillage(this);
    this.guests=new CoastGuests(config,this.grid.station,seed,id=>this.pools.find(p=>p.bath.id===id)!.bath,this.village);
    this.economy=new Economy(b.simulation.openingCash,[],b.progression.stages);
    this.roads.set(key(this.grid.station),this.grid.station);
    if(config.surveyMode){
      const tile=(id:number)=>this.grid.cells[id].id;
      this.survey=new CoastSurvey(this.grid,this.land,{
        blocked:id=>this.roads.has(key(tile(id)))||this.occupied(tile(id))||!!this.at(tile(id))||
          this.works!.bridges.ids.includes(id)||this.pools.some(p=>p.door?.dry.i===id),
        excavated:id=>this.land.heightAt(tile(id))!<0,
        canHost:(id,bed)=>{
          const one=this.grid.trace([tile(id)]);
          return one.ok&&this.landings(one.value).some(e=>!bed.includes(e.dry.i)&&!this.at(e.dry)&&
            this.land.heightAt(e.dry)===0&&!this.occupied(e.dry)&&
            (!this.config.maintenance||!!this.plan(one.value,e)));
        },
        canWalk:id=>!this.occupied(tile(id))&&!this.at(tile(id))&&
          (this.works!.bridges.tiles.find(t=>t.id===id)?.walkable??(this.land.heightAt(tile(id))!>=-.5)),
        canCross:(a,b)=>canCross(this,tile(a),tile(b))&&bridgeCrossing(this.works!.bridges,tile(a),tile(b)),
      });
      this.updateBeds();
    }
  }
  inDeposit(id:number){return this.survey?.inDeposit(id)??false;}
  signal(position:Vec2,yaw:number):RodSignal|undefined {
    return this.survey?.signal(position,yaw);
  }
  private isSource(t:Tile){
    if(this.supply.active)return !!this.supply.wellAt(t.i);
    return this.survey?this.survey.sources.some(s=>s.id===t.i):!!this.source&&same(t,this.source);
  }
  private at(t:Tile) { return this.pools.find(p=>p.shape.cells.some(a=>same(a,t))); }
  private onSource(p:Pool) {return p.shape.cells.some(t=>this.isSource(t));}
  private landings(shape:Footprint) {
    return entrances(this.grid,shape).filter(e=>!rampAt(this,e.dry)&&baseY(this,e.water)===baseY(this,e.dry));
  }
  private plan(shape:Footprint,door:Landing){
    const r=this.config.maintenance;
    if(!r)return;
    let cache=this.accessCache.get(shape);
    if(!cache){cache=new Map();this.accessCache.set(shape,cache);}
    if(!cache.has(door.id))cache.set(door.id,planBathAccess(shape,door,r));
    return cache.get(door.id);
  }
  private candidates(p:Pool){
    const raw=this.landings(p.shape);
    // If a route reached a dry tile but the ladder had no usable foot, do
    // not suggest this same dead end again on the next paving preview.
    return p.rejectedDoors?raw.filter(d=>!p.rejectedDoors!.has(d.id)):raw;
  }
  private conditions(p:Pool):BathConditions {
    return {...this.guests.dirt(p.bath.id),busy:this.guests.uses(p.bath.id),route:!!p.route,
      doubleBrush:this.tech.has('double'),longBrush:this.tech.has('long'),
      temperature:this.supply.active?this.supply.mix(p.bath).temperature:undefined,
      inbound:this.supply.active&&this.guests.taken(p.bath.id).size>0,
      pumping:this.supply.pumping(p.bath.id),
      access:p.access,minimum:Math.ceil(minimumWaterL(p.shape.areaM2,this.config.balance))};
  }
  private receiver=(id:string):Receiver|undefined=>{
    const p=this.pools.find(pool=>pool.bath.id===id);
    if(!p)return;
    return {bath:p.bath,minimum:Math.ceil(minimumWaterL(p.bath.areaM2,this.config.balance)),
      blocked:p.care?.fillError??(this.guests.taken(id).size?'有灵客已动身或在浴，不能补水':undefined)};
  };
  private sites(){
    return (this.village?.placed??[]).map(id=>this.grid.cells[id].id);
  }
  private occupied(t:Tile){return this.lamps.has(key(t))||this.village?.occupied(t.i);}
  private routes(){
    return this.pools.flatMap(p=>p.route?[{pool:p.bath.id,number:p.number,path:p.route.path.map(t=>t.i)}]:[]);
  }
  private refreshSites(){
    if(!this.village)return;
    const taken=[...this.lamps.values(),...this.sites(),...this.pools.flatMap(p=>p.shape.cells),
      ...this.pools.flatMap(p=>p.door?[p.door.dry]:[])].map(t=>t.i);
    for(const {id} of this.grid.cells)if(this.land.heightAt(id)!<0||this.inDeposit(id.i))taken.push(id.i);
    const sources=this.supply.active?this.supply.wells.map(w=>w.id):this.survey?this.survey.sources.map(s=>s.id):this.discovered===undefined?[]:[this.source!.i];
    if(this.supply.pending)sources.push(this.supply.pending.id);
    this.village.refresh([...this.roads.values()],this.works!.bridges.ids,taken,sources,this.routes());
  }
  private businessSite(){
    return this.village?.site(this.routes(),this.pools.map(p=>({
      id:p.bath.id,number:p.number,canHang:p.bath.volumeL>0&&!this.guests.uses(p.bath.id)&&
        !p.care?.working&&!p.care?.inside&&!p.care?.red(p.bath.dirtyLoad),
    })),this.tech.has('station'),i=>this.guests.blocks(this.grid.cells[i].id));
  }
  private develop(order:LandOrder):ActionResult {
    const v=this.snapshot();
    if(v.field?.deep&&v.field.deep.stage!=='flowing')return err('请先完成进行中的深泉勘探');
    let message:string;
    let bridge:readonly number[]|undefined;
    if(order.kind==='land'){
      const offer=landOffer(v,order.district);
      if(!offer||offer.plot.bridge[0]!==order.head)return err('桥头或岸线已改变，请重新查看地块');
      const {plot,grid,elevations,ramps}=offer;
      if(!cashier(this.economy)(landPrice,'购地 · '+districts[plot.kind]))return err('购地还需备足 '+landPrice+' 文');
      this.grid=grid;this.elevations=elevations;this.ramps=ramps;
      this.districts.push(plot);
      this.land.extend(grid.cells.length);
      for(const id of plot.channel)this.land.dig(grid.cells[id].id,1);
      this.dual=new DualGrid(grid);this.junctions=new DualGrid(grid,'junctions');
      this.dualTiles=[];this.groundTiles=[];this.proposal=undefined;
      this.village!.regrid(grid);
      bridge=plot.bridge;
      message= districts[plot.kind]+'已接入 · 从 '+order.head+' 格过桥，铺路接回站台';
    }else{
      if(!this.tech.has('grade'))return err('请先启用批量整坡');
      const plan=grading(v);
      if(!plan.length||!Array.isArray(order.tiles)||plan.length!==order.tiles.length||
        plan.some((r,i)=>r.tile.i!==order.tiles[i]))return err('可用坡口已变化，请重新查看');
      const ramps=this.ramps.slice();
      for(const r of plan)ramps[r.tile.i]=r;
      this.ramps=ramps;this.elevations=this.elevations.slice();
      message='已接通 '+plan.length+' 处高低台地，可以沿坡铺路';
    }
    this.works=new IslandWorks(this.grid,this.elevations,this.ramps,this.works);
    this.updateBeds();
    if(bridge)this.works.act({tool:'bridge',tile:this.grid.cells[bridge[0]].id,span:bridge});
    this.changed();
    return ok(message);
  }
  private project(order:CoastOrder):ActionResult {
    if(!this.works||!order||typeof order!=='object')return err('此处无法办理水务');
    if(!this.guests.paid||this.discovered===undefined)return err('收到第一笔浴资后开放科技手册');
    if(order.kind==='land'||order.kind==='grade')return this.develop(order);
    if(order.kind==='street'||order.kind==='market'||order.kind==='mail'){
      if(!order.action||typeof order.action!=='object'||typeof order.action.kind!=='string')return err('经营指令无效');
      const result=this.village!.order(order,this.businessSite()!,cashier(this.economy),this.supply.wells.map(w=>w.type));
      if(result.ok){
        if(order.kind==='mail')this.guests.syncTicket();
        else{this.updateBeds();this.changed();}
      }
      return result;
    }
    if(order.kind==='buy'&&(order.id==='station'||order.id==='wide'||order.id==='grade')){
      const result=this.tech.buy(order.id,this.guests.paid,cashier(this.economy));
      if(result.ok&&order.id==='station'){this.guests.train={limit:6,count:this.supply.perTrain};this.revision++;}
      return result;
    }
    if(order.kind==='train'){
      const result=this.supply.schedule(order.count);
      if(result.ok)this.guests.train={limit:6,count:this.supply.perTrain};
      return result;
    }
    if(order.kind==='commission'){
      if(this.supply.active)return err('水务已启用');
      const outcrop=commissionSite(this.snapshot());
      if(outcrop===undefined)return err('旧泉口被池底覆盖，请先在池外留一块可达的空地');
      if(order.outcrop!==undefined&&order.outcrop!==outcrop)return err('出露位置已改变，请重新查看');
      if(!this.survey&&this.source?.i!==outcrop&&order.outcrop===undefined)return err('先在手册确认暖雾泉的新出露位置');
      if(!this.config.maintenance){
        const maintenanceRules=this.config.careUpgrade;
        if(!maintenanceRules)return err('当前布局不支持水务');
        this.config.maintenance=maintenanceRules;
        // Keep the original geometry and ledger. If the old pond has no safe
        // access, leave the old rules untouched until the owner fixes its entrance.
        const fits=this.pools.every(p=>this.landings(p.shape).some(d=>this.land.heightAt(d.dry)===0&&
          !this.occupied(d.dry)&&this.plan(p.shape,d)));
        if(!fits){this.config.maintenance=undefined;return err('旧池缺少检修梯位，请先留足平岸或扩池');}
        for(const p of this.pools){
          p.care=new BathCare(maintenanceRules);
          this.guests.migrate(p.bath.id);
          p.bath.dirtyLoad=p.bath.solidWaste||p.bath.quality<45?Math.max(p.bath.dirtyLoad,maintenanceRules.stopDirt):
            Math.min(maintenanceRules.stopDirt-1,Math.ceil(p.bath.dirtyLoad*maintenanceRules.baseDirt/1.2-1e-9));
          p.bath.solidWaste=0;
          if(p.bath.dirtyLoad>=maintenanceRules.stopDirt)p.care.stop();
          else if(this.status(p)==='closed'&&p.route)p.care.stage='serving';
          if(p.door&&!this.plan(p.shape,p.door))p.pinned=undefined;
          this.connects(p);
        }
      }
      if(!this.survey&&this.source?.i!==outcrop){
        this.source=this.grid.cells[outcrop].id;
        for(let i=0;i<3;i++)this.land.dig(this.source,this.config.balance.terrain.digRateM3PerMinute);
        this.edits.set(key(this.source),this.source);
      }
      this.supply.activate(outcrop,this.water.snapshot(undefined,!!this.survey),this.pools.map(p=>p.bath),this.survey?.sources);
      this.updateBeds();this.refreshSites();this.revision++;
      return ok('已启用水务 · 井储由木桶和泵共用，各池单独清洗、翻牌');
    }
    if(!this.supply.active)return err('请先启用水务');
    if(order.kind==='source'){
      if(this.survey&&this.survey.view.deep?.stage!=='flowing')return err('按 Y 研究寻龙尺，先开出赤晶深泉');
      if(!Object.hasOwn(waters,order.type))return err('泉型无效');
      const id=springSite(this.snapshot(),order.type,this.pools.flatMap(p=>p.door?[p.door.dry]:[]));
      if(id===undefined||id!==order.id)return err('泉脉露头已变化，请重新查看');
      const r=this.supply.pickSite(id,order.type);
      if(r.ok)this.refreshSites();
      return r;
    }
    const result=this.supply.order(order,this.snapshot(),this.receiver,cashier(this.economy),this.guests.paid);
    if(result.ok&&this.tech.has('station'))this.guests.train={limit:6,count:this.supply.perTrain};
    return result;
  }
  get occupiedBath(){return this.pools.find(p=>p.care?.inside)?.access;}
  private connects(p:Pool) {
    const {station}=this.grid;
    // The platform alone cannot serve as a road. Neither islands nor the world edge are exits.
    const all=this.candidates(p);
    if(p.pinned&&!all.some(e=>p.pinned===e.id))p.pinned=undefined;
    const fixed=p.care?.working||p.care?.inside?p.door?.id:p.pinned;
    const allowed=all.filter(e=>(!fixed||e.id===fixed)&&!this.inDeposit(e.dry.i)&&
      !this.occupied(e.dry)&&this.land.heightAt(e.dry)===0);
    const roads=new Set(this.roads.keys());
    for(const t of this.works?.bridges.tiles??[])if(t.walkable)roads.add(key(this.grid.cells[t.id].id));
    // Only the selected entrance needs a walk graph. Discard inaccessible
    // candidates in route order without flooding the basin for every edge.
    for(;;){
      const route=roadRoute(station,roads,allowed,t=>this.grid.adjacent(t).filter(next=>canCross(this,t,next)&&bridgeCrossing(this.works?.bridges,t,next)));
      const door=route?.door??allowed.find(e=>roads.has(key(e.dry)))??allowed[0];
      const access=p.care&&door?this.plan(p.shape,door):undefined;
      if(!p.care||!door||access){
        p.route=route;p.door=door;p.access=access;
        return;
      }
      (p.rejectedDoors??=new Set()).add(door.id);
      allowed.splice(allowed.indexOf(door),1);
    }
  }
  private updateBeds(){
    if(!this.works)return;
    const spring=this.config.balance.spring,holes:{i:number;height:number}[]=[];
    const blocked=[...this.lamps.values(),...this.sites(),...this.pools.flatMap(p=>p.shape.cells)].map(t=>t.i);
    for(const t of this.roads.values())if(this.village?.blocks(t.i))blocked.push(t.i);
    for(const {id} of this.grid.cells){
      const height=this.land.heightAt(id)!;
      if(height<0&&!this.at(id))holes.push({i:id.i,height});
    }
    const sources=this.supply.active?this.supply.wells.map(w=>({id:w.id,flowLPerTick:w.rate,temperatureC:w.temperature,kind:w.type})):
      this.survey?.sources??(this.discovered===undefined?[]:[
      {id:this.source!.i,flowLPerTick:spring.initialFlowLPerMinute,temperatureC:spring.temperatureC}
    ]);
    const inlets=sources.map(s=>{
      const lining=this.at(this.grid.cells[s.id].id)?.shape.cells.map(t=>t.i);
      return lining?{...s,lining}:s;
    });
    this.works.terrain(holes,inlets,blocked,[...this.roads.values()].map(t=>t.i),id=>this.inDeposit(id));
  }
  private changed(tile?:Tile) {
    if(tile)this.updateBeds();
    for(const p of this.pools)if(!this.guests.uses(p.bath.id))this.connects(p);
    this.survey?.refreshSite();
    this.revision++;
    if(tile)this.edits.set(key(tile),tile);
    this.refreshSites();
    if(this.supply.active)this.supply.refresh(this.snapshot());
  }
  private status(p:Pool) {
    const b=this.config.balance;
    if(p.care){
      const {actual,reserved}=this.guests.dirt(p.bath.id);
      if(p.care.red(actual)||p.care.working)return 'dirty' as const;
      if(p.care.stage==='closed')return 'closed' as const;
      if(p.care.serving&&p.care.red(reserved))return 'reserved' as const;
    }
    if(!p.route)return 'road' as const;
    if(p.bath.volumeL<minimumWaterL(p.bath.areaM2,b))return 'water' as const;
    if(this.supply.active&&!comfortable(this.supply.mix(p.bath).temperature))return 'closed' as const;
    if(p.care)return p.care.serving?'ready' as const:'closed' as const;
    if(needsCleaning(p.bath,b.guests.minimumQuality))return 'dirty' as const;
    return 'ready' as const;
  }
  private center(region=this.grid.station) {
    // The station is the permanent first road. Do not count it twice.
    const district=(t:Tile)=>this.districts.find(d=>t.i>=d.from&&t.i<=d.to);
    const tiles=[...this.roads.values(),...this.lamps.values(),...this.sites(),...this.pools.flatMap(p=>p.shape.cells)];
    return tileCenter(this.grid,this.districts.length?tiles.filter(t=>district(t)===district(region)):tiles);
  }
  private ready() {
    const stops:Stop[]=[],center=this.center();
    for(const pool of this.pools)if(this.status(pool)==='ready'&&pool.route){
      const profile=poolProfile(this.grid,pool.shape,this.districts.length?this.center(pool.shape.cells[0]):center,this.config.coast.guests);
      const taken=this.guests.taken(pool.bath.id);
      if(taken.size>=profile.seats)continue;
      const {door,path}=pool.route;
      const source=pool.shape.cells.find(t=>this.isSource(t))??this.grid.station;
      const water=seatPath(this.grid,pool.shape,door.water,source,taken);
      if(water.length)stops.push({poolId:pool.bath.id,profile,landing:door.slot,
        water:this.supply.active?{mix:this.supply.mix(pool.bath),filtered:this.supply.hasFilter(pool.bath.id)}:undefined,
        steps:[...path,...water],entryIndex:path.length});
    }
    return stops;
  }
  private surveyAct(t:Tile,action:FieldAction):ActionResult {
    if(!this.survey)return err('这座岛没有实地探泉任务');
    const result=this.survey.act(t,action);
    if(!result.ok)return result;
    if(result.value.opened){
      this.discovered??=this.clock;
      if(this.supply.active)this.supply.attach(this.survey.sources.find(w=>w.id===t.i)!);
    }
    if(result.value.terrain)this.changed(t);
    else this.revision++;
    return ok(result.value.message);
  }
  // Normal digging never creates a spring, no matter how many nearby tiles hit bedrock.
  private dig(t:Tile):ActionResult {
    const b=this.config.balance;
    const wide=this.tech.has('wide')&&!this.land.heightAt(t)&&this.supply.pending?.id!==t.i;
    const result=this.land.dig(t,b.terrain.digRateM3PerMinute);
    if(!result.ok) return err('挖到基岩了，换一格或回填');
    if(wide)this.land.dig(t,b.terrain.digRateM3PerMinute);
    const newSpring=result.value.heightM<=-.75?this.supply.uncover(t.i):undefined;
    if(result.value.discoveredSpring)this.discovered=this.clock;
    this.changed(t);
    if(newSpring)return ok(newSpring+'泉已开 · 可提水或铺管混泉');
    if(result.value.discoveredSpring) {
      this.water.discover();
      if(this.works)return ok('泉水喷涌！5 回填多余坑，1 自己挖沟通海 · 3 取水');
      return ok(this.config.maintenance?'泉水喷涌！按 2 砌池，再用 3 逐桶提水':'泉水喷涌！原地砌池会自动蓄水，也可用木桶取水');
    }
    return ok(this.soilHint(t));
  }
  private hotSoil(t:Tile) {
    return !this.survey&&this.discovered===undefined&&this.grid.adjacent(t).some(a=>this.isSource(a));
  }
  private soilHint(t:Tile) {
    if(this.supply.pending?.id===t.i)return waters[this.supply.pending.type].name+'泉脉 · 还需 '+Math.ceil((.75+this.land.heightAt(t)!)/.25)+' 铲';
    const well=this.supply.wellAt(t.i);
    if(well)return well.name+'泉 · 可提水或铺管';
    const b=this.config.balance, h=this.land.heightAt(t)!;
    if(this.survey){
      const depth='已挖 '+(-h).toFixed(2)+' 米';
      if(this.inDeposit(t.i))return depth+' · 沿白碎石继续清土';
      if(this.discovered===undefined)return depth+' · 5 回填，去草地上找热石';
      return depth+(h<=-b.water.poolTargetDepthM?' · 可砌池或继续开沟':' · 沿沟继续挖，半米深可砌池');
    }
    const remaining=Math.ceil((h-b.spring.discoveryDepthM)/b.terrain.digRateM3PerMinute);
    const outside=this.works&&!this.grid.survey.some(s=>same(s,t));
    const hint=outside?'碎石少，已到探泉区外 · 5 回填':this.isSource(t)?'脚下轰鸣，再挖 '+remaining+' 铲':
      this.hotSoil(t)?'土层烫手，试试邻格':'土层凉，换一格试试';
    return '已挖 '+(-h).toFixed(2)+' 米 · '+(this.discovered===undefined?hint:
      h<=-b.water.poolTargetDepthM?'深度已够，按 2 查看池岸':'继续挖至 '+b.water.poolTargetDepthM+' 米');
  }
  private traceProposal(cells:Tile[]){
    if(!this.config.maintenance)return this.grid.trace(cells);
    // Preview and confirmation share geometry only. Live permissions, traffic,
    // terrain and occupied dry tiles are still evaluated on every attempt.
    const signature=cells.map(key).join('|');
    if(this.proposal?.signature===signature)return ok(this.proposal.shape);
    const trace=this.grid.trace(cells);
    if(trace.ok)this.proposal={signature,shape:trace.value};
    return trace;
  }
  private shapePlan(t:Tile,remove?:Pool):Result<{joined:Pool[];cells:Tile[];shape?:Footprint},string> {
    const joined=remove?[remove]:adjoining(this.grid,this.pools,t);
    if((remove||joined.length>1)&&joined.some(p=>this.supply.hasMount(p.bath.id)))
      return err('拆并前先关阀，收回管线和净水器');
    if(joined.some(p=>this.guests.uses(p.bath.id)))return err('有灵客使用这座池，等它回站再改岸');
    for(const p of joined)if(p.care){
      if(p.care.working||p.care.red(p.bath.dirtyLoad))return err('检修结束、关栓后再改岸');
      if((remove||joined.length>1)&&(p.bath.volumeL||p.bath.dirtyLoad||p.care.serving))
        return err('拆池或合并前，先逐池谢客、排空、刷净、上岸并关栓');
    }
    const cells=joined.flatMap(p=>p.shape.cells).filter(x=>!same(x,t));
    if(!remove)cells.push(t);
    const trace=cells.length?this.traceProposal(cells):undefined;
    if(trace&&!trace.ok)return err(trace.error==='PINCH'?'两岸只在一点接触，先补齐相邻一格':'会拆成两座池，请从末端逐格拆');
    const reason=!remove&&trace?.ok?terraceError(this,trace.value):undefined;
    if(reason)return err(reason);
    if(this.config.maintenance&&trace?.ok){
      const shape=trace.value;
      if(!this.landings(shape).some(e=>this.land.heightAt(e.dry)===0&&!this.occupied(e.dry)&&this.plan(shape,e)))
        return err('请留出同高的干岸和能下梯刷洗的池底，改选邻格');
    }
    return ok({joined,cells,shape:trace?.value});
  }
  private reshape(t:Tile,remove?:Pool):ActionResult {
    const b=this.config.balance;
    const plan=this.shapePlan(t,remove);
    if(!plan.ok)return plan;
    const {joined,cells,shape}=plan.value;
    const total=(read:(p:BathState)=>number)=>joined.reduce((n,p)=>n+read(p.bath),0);
    const liters=total(p=>p.volumeL);
    const quality=liters?total(p=>p.volumeL*p.quality)/liters:b.spring.quality;
    const first=joined[0];
    for(const p of joined){
      if(remove||joined.length>1)this.village?.market.detach(p.bath.id);
      if(p!==first||!shape)this.supply.remove(p.bath.id);
    }
    this.pools=this.pools.filter(p=>!joined.includes(p));
    if(shape) {
      const capacityL=Math.floor(shape.areaM2*b.water.poolTargetDepthM*1000);
      // Keep the visible number together with the id across expansion and replay.
      const number=first?.number??this.nextId++;
      const bath:CoastBath={id:'bath-'+number,vertices:shape.outer.vertices,
        islands:shape.islands.map(h=>h.vertices),areaM2:shape.areaM2,capacityL,
        volumeL:Math.min(liters,capacityL),dirtyLoad:total(p=>p.dirtyLoad),
        solidWaste:total(p=>p.solidWaste),quality,lined:true,guestIds:[]};
      if(this.survey&&liters>0)
        bath.temperatureC=joined.reduce((sum,p)=>sum+p.bath.volumeL*(p.bath.temperatureC??0),0)/liters;
      this.water.overflow(liters-bath.volumeL);
      if(this.survey&&!remove){
        const standing=this.works!.water.take(t.i,capacityL-bath.volumeL);
        if(standing){
          if(this.supply.active)this.supply.retain(bath,standing);
          else this.water.retain(bath,standing);
        }
      }
      // Keep the same dirt account on an extension. A new rim needs a fresh
      // opening check, so shallow water cannot silently admit another guest.
      const care=this.config.maintenance?new BathCare(this.config.maintenance):undefined;
      const previous=first?.pinned;
      const pinned=care&&previous&&!this.landings(shape).some(e=>e.id===previous&&this.plan(shape,e))?undefined:previous;
      this.pools.push({number,shape,bath,care,type:first?.type??'ladder',pinned,route:undefined});
    } else this.water.overflow(liters);
    // A constructed basin has a lined half-metre floor. Its spring shaft stays below the lining.
    if(remove&&!this.isSource(t))this.land.restore(t,-b.terrain.bedrockHeightM);
    this.changed(t);
    return ok(remove?'已拆除这一格并恢复地面':this.config.maintenance?
      '汤池已砌好 · 按 3 提水，接通梯前路后用 8 翻牌':cells.some(c=>this.isSource(c))?
      '泉池接通，泉眼将持续注水':'已砌好远池，用木桶从泉眼运水');
  }
  private bucket(t:Tile,p:Pool|undefined,discard:boolean):ActionResult {
    if(this.supply.active){
      if(discard){
        const clear=!p&&this.land.heightAt(t)===0&&!this.occupied(t)&&!this.roads.has(key(t));
        const why=discardReason(this.supply.carried,clear);
        return why?err(why):this.supply.discard();
      }
      const well=tapAt(this.supply.wells,t,p?.shape.cells);
      return this.supply.hand(well,p&&this.receiver(p.bath.id));
    }
    if(discard) {
      const clear=!p&&this.land.heightAt(t)===0&&!this.occupied(t)&&!this.roads.has(key(t));
      return this.water.discard(clear);
    }
    if(this.discovered===undefined)return err('先在探泉区挖出泉眼');
    if(this.water.carried&&p?.care?.fillError)return err(p.care.fillError);
    if(this.survey&&p&&this.onSource(p)&&!this.water.carried)
      return this.water.takeBath(p.bath,this.guests.uses(p.bath.id)?this.conditions(p).minimum:0);
    if(!p&&(!this.isSource(t)||this.survey)&&this.works&&this.water.space>0){
      const scoop=this.works.water.take(t.i,this.water.space);
      if(scoop)return this.water.receive(scoop.liters,scoop.temperatureC);
    }
    if(this.survey&&!p)return err(this.water.space?'这里还没有水，请对准有积水的地方':'木桶已满，请到汤池倒水');
    const before=p?.bath.volumeL??0;
    const result=this.water.transfer(!this.survey&&(this.isSource(t)||!!p&&this.onSource(p)),p?.bath);
    if(result.ok&&p&&p.bath.volumeL>before)this.tech.deliver(p.bath.id);
    return result;
  }
  private entryPlan(p:Pool,t:Tile,side?:number,positionOnly=false):Result<Landing,string> {
    if(this.guests.uses(p.bath.id))return err('入口使用中，等灵客回站再改');
    if(p.care?.working)return err('检修时不能移动或更换梯子');
    const candidate=side===undefined?undefined:this.grid.cell(t).sides[side];
    if(rampAt(this,candidate))return err('坡道不能当梯口，请选同高的平地');
    if(candidate&&this.inDeposit(candidate.i))return err('这片岩层还在探泉，请换一侧放梯');
    if(candidate&&baseY(this,t)!==baseY(this,candidate))return err('梯口两侧要同高，请改选同层的岸边');
    const edge=this.landings(p.shape).find(e=>candidate&&same(e.water,t)&&same(e.dry,candidate));
    if(!edge)return err('这里放不下完整梯槽，请换一边或向外扩池');
    if(p.care&&!this.plan(p.shape,edge))return err('这道梯子够不到全部污迹，请换一侧');
    if(positionOnly&&p.pinned===edge.id)return err('入口已固定在这里，选另一侧移动 · M 回现场调整样式');
    if(this.occupied(edge.dry)||this.land.heightAt(edge.dry)!==0)
      return err('请移走装饰，或在第一人称下回填入口前的坑');
    return ok(edge);
  }
  private setEntry(p:Pool,t:Tile,side?:number,positionOnly=false):ActionResult {
    const plan=this.entryPlan(p,t,side,positionOnly);
    if(!plan.ok)return plan;
    const edge=plan.value;
    if(positionOnly)p.pinned=edge.id;
    else if(p.pinned===edge.id&&p.type==='steps') {p.pinned=undefined;p.type='ladder';}
    else {
      p.type=edge.id===p.door?.id&&p.type==='ladder'?'steps':'ladder';
      p.pinned=edge.id;
    }
    this.changed();
    return ok(!p.pinned?'恢复自动选岸':(p.type==='steps'?'石阶':'木梯')+'已固定，铺路到入口前一格');
  }

  decorationError(t:Tile,from?:Tile):string|undefined {
    if(!t||!this.grid.contains(t))return '请选择岛上的地格';
    if(t.i===this.supply.pending?.id)return '已标记的泉脉请留作开泉';
    if(this.village?.occupied(t.i))return '这里已有摊位、药圃或歇脚亭';
    if(from&&(!this.grid.contains(from)||!this.lamps.has(key(from))))return '原处没有可移动的装饰';
    if(same(t,this.grid.station))return '这里是车站，请留出通道';
    if(rampAt(this,t))return '坡道要留给行人和石路，请把装饰放在平地';
    if(this.discovered===undefined)return '先找到泉眼，避免盖住泉脉';
    if(this.at(t))return '池里不能放置装饰';
    if(this.inDeposit(t.i))return '这片岩层还在探泉，请换一格放置';
    if(this.works?.bridges.ids.includes(t.i))return '木桥上需要留出通道';
    if((this.lamps.has(key(t))&&(!from||!same(from,t)))||this.roads.has(key(t)))return '此处已有路或装饰，请换一格或在第一人称下拆除';
    if(this.land.heightAt(t)!==0)return '坑上不能放置，请在第一人称下回填';
    if(this.pools.some(p=>p.door&&same(p.door.dry,t)))return '入口前要留出通道';
  }

  // The crosshair and the actual tool share target checks. The bucket has
  // its own measured quote, and furniture uses decorationError.
  workError(action:ToolAction):string|undefined {
    const error=this.targetError(action);
    if(error)return error;
    const {tool,tile}=action;
    const pool=this.at(tile);
    const plan=tool==='build'?this.shapePlan(tile):
      tool==='erase'&&pool?this.shapePlan(tile,pool):
      tool==='entry'&&pool?this.entryPlan(pool,tile,action.side,action.positionOnly):undefined;
    return plan&&!plan.ok?plan.error:undefined;
  }
  private targetError(action:ToolAction):string|undefined {
    const {tool,tile:t}=action;
    if(this.occupiedBath&&tool!=='brush')return '检修中，先从梯子上岸';
    if('survey' in action){
      if(tool!=='dig'||!action.survey||!this.survey)return '探泉指令无效';
      return this.survey.check(t,action.survey);
    }
    if(tool==='bucket'){
      const p=this.at(t);
      if(!p||action.discard)return;
      if(this.supply.active)return this.supply.carried?this.receiver(p.bath.id)?.blocked:undefined;
      return this.water.carried?p.care?.fillError:undefined;
    }
    if(tool==='lamp')return;
    if(tool==='erase'&&this.village?.street.rest===t.i)return;
    if(this.village?.occupied(t.i)||tool==='erase'&&this.village?.blocks(t.i))return '请先在手册中移开药圃或收回摊车';
    if(tool==='bridge'||tool==='gate'){
      if(!this.works)return '切到潮见岛高差地形后再施工';
      if(this.discovered===undefined)return '先挖出泉眼，再规划桥和水闸';
      if(tool==='bridge'&&action.remove&&this.works.lostDecks(t.i).some(b=>this.guests.blocks(this.grid.cells[b.id].id)))
        return '灵客还要经过木桥，请等它回站';
      const check=this.works.act(action as WorkOrder,true);
      return check.ok?undefined:check.error;
    }
    if(this.works?.bridges.ids.includes(t.i)){
      if(tool==='build')return '请先拆除这里的木桥';
      if(tool==='dig'&&(this.guests.blocks(t)||this.works.lostDecks(t.i,true).some(b=>this.guests.blocks(this.grid.cells[b.id].id))))
        return '灵客正在过桥，稍后再挖';
    }
    const p=this.at(t),k=key(t);
    if(!p&&this.supply.wellAt(t.i))return '保留泉口，请在旁边挖池或铺管';
    if(this.supply.pending?.id===t.i&&tool!=='dig'&&tool!=='erase')return '此处已标记泉脉，先开泉或换一处';
    if(same(t,this.grid.station))return '这里是车站，从旁边一格起铺';
    if((tool==='dig'||tool==='build')&&rampAt(this,t))return slopeWork;
    if(tool==='erase'){
      if(p)return;
      if(this.guests.blocks(t))return '灵客还要沿原路回站，稍后再拆';
      if(this.isSource(t)&&this.discovered!==undefined)return '已打开的泉眼会保留';
      if(!this.lamps.has(k)&&!this.roads.has(k)&&this.land.heightAt(t)===0)return '这里已经是平地';
      return;
    }
    if(tool==='brush'){
      if(!p)return '请点需要清理的池子';
      if(p.care){
        if(this.occupiedBath&&!p.care.inside)return '请先从本池上岸';
        return p.care.check(action.care,p.bath,this.conditions(p),action.patch);
      }
      if(p.bath.guestIds.length)return '等灵客出浴再清理';
      if(!p.bath.dirtyLoad&&!p.bath.solidWaste)return '池子很干净';
      return;
    }
    if(tool==='entry')return p?undefined:'点池子靠外岸的一侧选择入口';
    if(p)return '已有池子，扩建需先挖旁边的地格';
    if(this.lamps.has(k)||this.roads.has(k))return '此处已有路或装饰，请换一格或在第一人称下拆除';
    if(tool==='dig'){
      if(this.pools.some(pool=>pool.care&&pool.door&&same(pool.door.dry,t)))return '请给检修梯留出干岸，先移开梯子';
      if(this.discovered!==undefined&&this.isSource(t))return '泉眼已打开，选择砌池或取水';
      const terrain=this.config.balance.terrain;
      if(this.land.heightAt(t)!-terrain.digRateM3PerMinute<terrain.bedrockHeightM-1e-9)return '挖到基岩了，换一格或回填';
      return;
    }
    if(this.discovered===undefined)return '先找到泉眼，避免盖住泉脉';
    if(this.inDeposit(t.i))return '先探明这里的岩层，再继续施工';
    if(tool==='build'){
      if(this.land.heightAt(t)! > -this.config.balance.water.poolTargetDepthM)return '这里太浅，继续挖到半米';
      return;
    }
    if(this.land.heightAt(t)!==0)return '坑上不能放置，请在第一人称下回填';
  }

  act(action:CoastAction):ActionResult {
    const result=this.apply(action);
    if(result.ok){this.supply.protect(this.receiver);this.reportWaiting();}
    return result;
  }

  private apply(action:CoastAction):ActionResult {
    if(!action||typeof action!=='object')return err('工具无效');
    if(action.tool==='project'){
      if(this.occupiedBath&&!(action.order?.kind==='buy'&&['double','long'].includes(action.order.id)))
        return err('请先从池中上岸');
      return this.project(action.order);
    }
    if('survey' in action&&(action.tool!=='dig'||!action.survey||!this.survey))return err('探泉指令无效');
    if(('care' in action||'patch' in action)&&(action.tool!=='brush'||!this.config.maintenance))
      return err('检修指令无效');
    if(this.occupiedBath&&action.tool!=='brush'&&action.tool!=='service')return err('检修中，先从梯子上岸');
    if(('span' in action||'remove' in action||'edge' in action)&&action.tool!=='bridge'&&action.tool!=='gate')
      return err('桥闸指令无效');
    if('discard' in action&&(action.tool!=='bucket'||typeof action.discard!=='boolean'))return err('倒空木桶指令无效');
    if('positionOnly' in action&&(action.tool!=='entry'||action.positionOnly!==true))return err('梯位指令无效');
    if(action.tool!=='lamp'&&('decoration' in action||action.tool!=='move'&&'turn' in action))return err('请使用装饰工具');
    if(action.tool==='service') {
      if(this.survey&&this.discovered===undefined)return err('先找到热石并开出暖雾泉，再迎客');
      this.open=!this.open;
      return ok(this.open?'恢复迎客':'暂停接新客，站台灵客会继续等候');
    }
    const {tool,tile}=action;
    if(!tile||!this.grid.contains(tile))return err('请选择岛上的地格');
    const t={i:tile.i,j:tile.j},k=key(t),p=this.at(t);
    if(tool==='move'){
      const {from,turn}=action;
      if(!from||!Number.isInteger(turn)||turn<0||turn>3)return err('搬移位置或朝向无效');
      const reason=this.decorationError(t,from);
      if(reason)return err(reason);
      // Keep the original occupied until both ends are valid. Recompute routes once.
      const {decoration}=this.lamps.get(key(from))!;
      this.lamps.delete(key(from));
      this.lamps.set(k,{...t,decoration,turn});
      this.changed(t);
      return ok(decorations[decoration][0]+'已移动');
    }
    if(tool==='lamp'){
      const {decoration='lamp',turn=0}=action;
      if(!isDecoration(decoration)||!Number.isInteger(turn)||turn<0||turn>3)return err('装饰种类或朝向无效');
      const reason=this.decorationError(t);
      if(reason)return err(reason);
      this.lamps.set(k,{...t,decoration,turn});this.changed(t);
      return ok(decorations[decoration][0]+'已安放');
    }
    if(tool==='bucket')return this.bucket(t,p,action.discard===true);
    const reason=this.targetError(action);
    if(reason)return err(reason);
    if(action.survey)return this.surveyAct(t,action.survey);
    if(this.inDeposit(t.i)){
      if(tool==='dig')return err('请沿探泉线索逐层揭土');
      if(tool==='erase')return this.surveyAct(t,{type:'fill',id:t.i});
    }
    if(tool==='bridge'||tool==='gate'){
      const result=this.works!.act(action as WorkOrder);
      if(result.ok)this.changed();
      return result;
    }
    if(tool==='erase') {
      if(p)return this.reshape(t,p);
      if(this.village?.street.rest===t.i){this.village.street.remove(t.i);this.changed(t);return ok('已收回歇脚亭');}
      if(!this.lamps.delete(k)&&!this.roads.delete(k)&&
        !this.land.restore(t,-this.config.balance.terrain.bedrockHeightM).ok)return err('这里已经是平地');
      this.village?.street.remove(t.i);
      const gated=this.works?.water.snapshot().edges.some(e=>e.setting&&(e.a===t.i||e.b===t.i));
      this.changed(t);return ok(gated?'已恢复地面，相连的闸已拆除':'已恢复地面');
    }
    if(tool==='brush'&&p){
      if(p.care){
        const result=p.care.act(action.care,p.bath,this.conditions(p),action.patch);
        if(result.ok&&action.care)this.tech.maintain(p.bath.id,action.care,!p.care.unwashed);
        if(result.ok&&action.care==='close')this.guests.closePool(p.bath.id);
        if(result.ok&&action.care==='drain')this.village?.market.detach(p.bath.id);
        return result;
      }
      cleanBath(p.bath,this.config.coast.cleanPerAction);
      p.bath.quality=Math.min(this.config.balance.spring.quality,p.bath.quality);
      return ok('已清理 · 水质 '+Math.floor(p.bath.quality));
    }
    if(tool==='entry'&&p)return this.setEntry(p,t,action.side,action.positionOnly);
    if(tool==='dig')return this.dig(t);
    if(tool==='build')return this.reshape(t);
    if(tool==='road') {
      const isolated=this.pools.filter(pool=>!pool.route);
      this.roads.set(k,t);this.changed(t);
      return ok(isolated.some(pool=>pool.route)?'站台与池岸已连通':'已铺好一格石路');
    }
    return err('工具无效');
  }

  private obstacle(p:Pool) {
    const status=this.status(p);
    if(p.care){
      if(status==='dirty')return {rank:1,reason:p.care.inside?(p.bath.volumeL?'店主在池中，上岸后可排水':
        p.care.unwashed?'店主正在池内刷洗':'已刷净，等待店主上岸'):p.care.stage==='draining'?'正在排水':
        p.care.stage==='paused'?'排水已暂停，按 8 到梯口续排':
        p.care.stage==='dry'?(p.care.unwashed?'已排空，按 8 下池刷洗':'池底已净，按 8 到梯口关栓'):
        this.guests.uses(p.bath.id)?'本池谢客，等灵客回站':'本池待检修，按 8 排水刷洗'};
      if(status==='closed')return {rank:2,reason:p.care.stage==='closed'?'本池已谢客':
        this.supply.active&&!comfortable(this.supply.mix(p.bath).temperature)?'水温不合适，按 P 调温至 38–43 ℃':'按 8 到梯口翻牌接客'};
      if(status==='reserved')return {rank:5,reason:'预计积垢已到上限，等本批灵客出浴'};
      if(status==='water')return {rank:2,reason:this.supply.pumping(p.bath.id)?'管道补水中，按 P 查看进度':
        this.supply.active&&this.tech.reopened?'水位不足，按 P 引水或按 3 提水':'水位不足，按 3 逐桶补水'};
    }
    if(status==='dirty')return {rank:1,reason:p.bath.guestIds.length?'等池内灵客出浴后刷洗':'池水脏了，刷洗后再迎客'};
    if(status==='water')return {rank:2,reason:this.onSource(p)?'泉池水位不足，等待蓄水':'远池水位不足，提桶补水'};
    if(status==='road') {
      if(p.door)return {rank:3,reason:'路还没通，从站台铺到梯口'};
      return {rank:4,reason:this.landings(p.shape).length?'梯口受阻，清空入口前的地格':'岸边太窄，请沿同层扩池留出梯口'};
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
    if(this.survey&&this.discovered===undefined)return;
    if(this.discovered!==undefined) {
      if(this.supply.active){
        this.works!.water.step(this.supply.step(this.receiver));
      }else if(this.survey){
        const excess=new Map<number,number>();
        for(const inlet of this.survey.sources){
          const local=this.at(this.grid.cells[inlet.id].id);
          excess.set(inlet.id,this.water.supply(inlet,local?.care&&!local.care.inletOpen?undefined:local?.bath));
        }
        this.works!.water.step(excess);
      }else{
        const local=this.pools.find(p=>this.onSource(p));
        const flow=this.config.maintenance&&!this.works?0:this.config.balance.spring.initialFlowLPerMinute;
        const surplus=this.water.step(flow,this.config.maintenance?undefined:local?.bath,!!this.works);
        this.works?.water.step(surplus);
      }
      for(const p of this.pools)if(p.care?.stage==='draining'){
        this.water.drain(p.care.step(p.bath,p.access,baseY(this,p.shape.cells[0])));
        if(this.supply.active)this.supply.reduce(p.bath);
      }
    }
    const busy=this.pools.filter(p=>this.guests.uses(p.bath.id));
    if(this.village&&this.guests.paid)this.village.market.step(this.open,this.village.traffic(this.routes()),cashier(this.economy));
    this.guests.step(this.clock,this.open,()=>this.ready(),mon=>this.economy.transact(mon,'露天汤浴'));
    this.supply.protect(this.receiver);
    for(const p of busy)if(p.care?.serving&&p.care.red(this.guests.dirt(p.bath.id).actual)){
      p.care.stop();this.guests.closePool(p.bath.id);
    }
    for(const p of busy) if(!this.guests.uses(p.bath.id)) { this.connects(p);this.refreshSites();this.revision++; }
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
      this.groundTiles=!this.junctions?this.dualTiles:this.groundTiles.length?
        this.junctions.update(this.groundTiles,this.edits.values(),read):this.junctions.resolve(read);
      this.edits.clear();
    }
    const source=this.discovered===undefined?undefined:this.survey?this.grid.cells[this.survey.sources[0].id].id:this.source;
    const waterway=this.works?.water.snapshot(),bridges=this.works?.bridges;
    const network=new Set(this.roads.keys());
    for(const b of bridges?.tiles??[])if(b.kind==='end')network.add(key(this.grid.cells[b.id].id));
    const roads=Array.from(this.roads.values(),t=>{
      const linked=new Set(network);
      for(const p of this.pools)if(p.door&&same(p.door.dry,t))linked.add(key(p.door.water));
      const q=this.grid.cell(t);
      const mask=q.sides.reduce((m,s,n)=>m|((s?linked.has(key(s))&&canCross(this,t,s):
        same(t,this.grid.station)&&q.points[n].z===0&&q.points[(n+1)%q.points.length].z===0)?1<<n:0),0);
      const ports=sideStarts(q),active=ports.filter(i=>mask&1<<i);
      const kind=ports.length===4?jointKind(ports.reduce((m,i,n)=>m|(mask&1<<i?1<<n:0),0)):
        (['single','end','bend','tee','cross'] as const)[Math.min(active.length,4)];
      return {...t,mask,kind};
    });
    const holes=this.grid.cells.flatMap(({id:t})=>{
      const height=this.land.heightAt(t)!;
      if(!height||this.at(t))return [];
      return [{...t,height,hot:this.hotSoil(t),rumbling:!this.survey&&!source&&this.isSource(t),
        hint:source&&this.isSource(t)?'泉眼 · 可取水或原地砌池':this.soilHint(t)}];
    });
    const center=this.center();
    const pools=this.pools.map(p=>({
      ...poolProfile(this.grid,p.shape,this.districts.length?this.center(p.shape.cells[0]):center,c.guests),waitReason:this.obstacle(p)?.reason,
      occupied:this.guests.taken(p.bath.id).size,bathing:p.bath.guestIds.length,
      id:p.bath.id,number:p.number,shape:p.shape,volume:p.bath.volumeL,capacity:p.bath.capacityL,
      ...(this.supply.active?{temperatureC:this.supply.mix(p.bath).temperature}:this.survey?{temperatureC:p.bath.volumeL?p.bath.temperatureC:undefined}:{}),
      baseY:baseY(this,p.shape.cells[0]),
      surfaceY:baseY(this,p.shape.cells[0])+p.bath.volumeL/(1000*p.shape.areaM2)-b.water.poolTargetDepthM,
      minimum:Math.ceil(minimumWaterL(p.shape.areaM2,b)),quality:p.bath.quality,waste:p.bath.solidWaste,
      maintenance:p.care?.view(p.bath,this.conditions(p)),
      mix:this.supply.active?this.supply.mix(p.bath):undefined,
      dirty:p.bath.dirtyLoad,source:this.onSource(p),door:p.door,route:p.route?.path,
      entry:p.type,manual:!!p.pinned,pinned:p.pinned,status:this.status(p),busy:this.guests.uses(p.bath.id),
      parts:fitBanks(p.shape,p.door,p.type),candidates:this.candidates(p),
    }));
    const water=this.water.snapshot(waterway,!!this.survey);
    if(this.supply.active){
      const {extra,discarded,...supply}=this.supply.account();
      Object.assign(water,supply);water.drawn+=extra;water.spill+=discarded;
    }
    const marketSite=this.businessSite();
    return {tick:this.clock,seed:this.seed,maintenance:this.config.maintenance,grid:this.grid,station:this.grid.station,elevations:this.elevations,ramps:this.ramps,
      supply:this.works?this.supply.snapshot():undefined,tech:this.tech.snapshot(this.guests.paid),
      districts:this.districts.slice(),buildings:this.sites(),marketSite,market:this.village?.market.snapshot(),street:this.village?.street.snapshot(marketSite!),mail:this.village?.letters.snapshot(),
      revision:this.revision,dualTiles:this.dualTiles,groundTiles:this.groundTiles,source,discovered:this.discovered,survey:this.survey?[]:this.grid.survey,holes,
      ...(this.survey?{field:this.survey.view}:{}),
      center,seatAreaM2:c.guests.seatAreaM2,centerRadiusM:c.guests.centerRadiusM,
      pools,roads,lamps:Array.from(this.lamps.values(),t=>({...t})),bridges,waterway,...water,
      arrived:this.guests.arrived,departed:this.guests.departed,events:this.guests.events(),
      waitReason:this.guests.waitReason,waitPoolId:this.guests.waitPoolId,
      open:this.open&&(!this.survey||this.discovered!==undefined),paid:this.guests.paid,missed:0,guests:this.guests.snapshot(),
      waiting:this.guests.waiting,queueLimit:this.guests.train?.limit??b.guests.maxQueue,receipts:this.guests.receipts(),
      train:timetable(this.clock,c.train),money:this.economy.snapshot()};
  }
}

export type CoastView=ReturnType<Coast['snapshot']>;

export function discardError(v:CoastView,t:Tile):string|undefined {
  if(!t||!v.grid.contains(t))return '请选择岛上的地格';
  const clear=!v.buildings.some(c=>same(c,t))&&!v.lamps.some(c=>same(c,t))&&!v.roads.some(c=>same(c,t))&&!v.holes.some(c=>same(c,t))&&
    !v.pools.some(p=>p.shape.cells.some(c=>same(c,t)));
  return discardReason(v.bucket,clear);
}

// Preview the same merge and net area as construction. Depth is intentionally
// ignored so the player can compare sites before the first shovel stroke.
// Show the first protected shore even when a new tile joins several pools.
export function constructionSite(v:CoastView,t:Tile) {
  if(!v.source||!t||!v.grid.contains(t)||v.roads.some(r=>same(r,t))||v.lamps.some(l=>same(l,t))||v.buildings.some(l=>same(l,t))||
    v.pools.some(p=>p.shape.cells.some(c=>same(c,t))))return;
  const merged=adjoining(v.grid,v.pools,t);
  const trace=v.grid.trace([...merged.flatMap(p=>p.shape.cells),t]);
  if(!trace.ok)return;
  const warning=terraceError(v,trace.value);
  if(warning)return {warning};
  const pool=merged.find(p=>p.busy)??merged.at(0);
  return {plan:{seats:seatCount(trace.value,v.seatAreaM2),previous:merged.reduce((n,p)=>n+p.seats,0),pool}};
}

export function constructionPreview(v:CoastView,t:Tile) {
  return constructionSite(v,t)?.plan;
}

export function proposedSeats(v:CoastView,t:Tile):number|undefined {
  const plan=constructionPreview(v,t);
  return plan?.pool?.busy?undefined:plan?.seats;
}

export function roadNetwork(v:CoastView){
  return [...v.roads.map(key),...(v.bridges?.tiles.filter(b=>b.walkable).map(b=>key(v.grid.cells[b.id].id))??[])];
}
const roadObstacles=(v:CoastView)=>[...v.holes.filter(h=>!v.bridges?.tiles.some(t=>t.id===h.i&&t.walkable)),...v.lamps,...v.buildings,...v.pools.flatMap(p=>p.shape.cells)];

/** A stroke may start or finish on an existing road, including the station. */
export function roadAllowed(v:CoastView,t:Tile){
  return v.grid.contains(t)&&!roadObstacles(v).some(other=>same(t,other));
}

function traceRoad(v:CoastView,start:Tile,end:Tile,blocked:ReadonlySet<string>){
  if(blocked.has(key(start))||blocked.has(key(end)))return [];
  return v.grid.stroke(start,end,(t,from)=>!blocked.has(key(t))&&canCross(v,from,t)&&bridgeCrossing(v.bridges,from,t));
}
export function roadStroke(v:CoastView,start:Tile,end:Tile){
  return traceRoad(v,start,end,new Set(roadObstacles(v).map(key)));
}

/** A guidance overlay only. A suggested path never lets a passenger use an unbuilt tile. */
export function proposeRoad(v:CoastView,pool:CoastView['pools'][number]){
  const doors=pool.manual?(pool.door?[pool.door]:[]):pool.candidates;
  const blocked=new Set(roadObstacles(v).map(key));
  const built=new Set(roadNetwork(v));
  const cost=(path:Tile[])=>path.reduce((s,t)=>s+(built.has(key(t))?1:5),0);
  return doors.map(d=>traceRoad(v,v.station,d.dry,blocked))
    .filter(p=>p.length).sort((a,b)=>cost(a)-cost(b))[0]??[];
}

/** The road markers, field compass and pool card must all describe the same job.
 * A blocked plan can suggest a removable obstacle, never a fictitious route. */
export function roadWork(v:CoastView,focus?:Tile) {
  const missing=v.pools.filter(p=>!p.route);
  const pool=missing.find(p=>p.shape.cells.some(t=>focus&&same(t,focus)))??missing[0];
  if(!pool)return;
  const roads=new Set(roadNetwork(v));
  const remaining=proposeRoad(v,pool).filter(t=>!roads.has(key(t)));
  if(remaining.length||!pool.candidates.length)return {pool,remaining};
  const fixed=new Set(v.pools.flatMap(p=>p.shape.cells).map(key));
  if(v.source)fixed.add(key(v.source));
  const obstructions=new Set([...v.holes,...v.lamps].map(key));
  const doors=pool.candidates.filter(d=>!pool.pinned||pool.pinned===d.id);
  const blockers=(avoid:ReadonlySet<string>)=>doors.map(d=>traceRoad(v,v.station,d.dry,avoid))
    .filter(path=>path.length)
    .map(path=>path.filter(t=>obstructions.has(key(t))||fixed.has(key(t))))
    .sort((a,b)=>a.length-b.length)[0];
  const plan=blockers(fixed);
  if(plan||!v.ramps.length)return {pool,remaining,clear:plan?.[0]};
  // A pool can occupy the only landing. Only suggest reclaiming a pool
  // tile once every detour (including removable holes/props) has failed.
  const clear=blockers(new Set(v.source?[key(v.source)]:[]))?.[0];
  return {pool,remaining,clear,blockedByPool:!!clear&&fixed.has(key(clear))};
}
