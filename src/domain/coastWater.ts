import type {Inlet,WaterView} from './watercourse';
import type {QuadGrid} from './quadGrid';
import {same} from './tilemap';
import {err,ok,type Tile} from './types';
import type {BathState} from './bath';

export function bucketCapacity(grid:QuadGrid,depthM:number,stepL:number) {
  let largest=0;
  for(const q of grid.cells)if(!same(q.id,grid.station))largest=Math.max(largest,Math.floor(q.area*depthM*1000));
  return Math.ceil(largest/(2*stepL))*stepL;
}

export function bucketOperation(amount:number,capacity:number,spring:boolean,pool:boolean) {
  if(amount&&pool)return 'pour' as const;
  if(spring&&amount<capacity)return 'fill' as const;
}

export function discardReason(amount:number,clear:boolean) {
  if(!amount)return '木桶已经空了';
  if(!clear)return '请对准没有铺路或摆设的平地倒空';
}

const accepted=(liters:number,capacity:number,volume:number)=>Math.min(liters,capacity-volume);
const drawable=(amount:number,capacity:number,reserve:number)=>reserve>=capacity-amount?capacity-amount:0;

export interface CoastBath extends BathState {temperatureC?:number}

export function deposit(bath:CoastBath,liters:number,quality:number,temperatureC?:number) {
  const moved=accepted(liters,bath.capacityL,bath.volumeL);
  if(moved>0) {
    if(temperatureC!==undefined)
      bath.temperatureC=((bath.temperatureC??temperatureC)*bath.volumeL+temperatureC*moved)/(bath.volumeL+moved);
    bath.quality=(bath.quality*bath.volumeL+quality*moved)/(bath.volumeL+moved);
    bath.volumeL+=moved;
  }
  return moved;
}

/** Existing journals have a separate rechargeable well. Survey journals
 * meter each vent and draw only from an actual pit or lined source bath. */
export class CoastWater {
  private bucket=0;
  private temperature?:number;
  private bucketQuality=0;
  private reserve=0;
  private drawn=0;
  private spill=0;
  private wastewater=0;
  constructor(private readonly capacity:number,private readonly quality:number) {}
  private recharge() {
    const missing=this.capacity-this.reserve;
    this.reserve+=missing;
    this.drawn+=missing;
  }
  discover(){this.recharge();}
  step(flow:number,local?:BathState,route=false) {
    this.recharge();
    this.drawn+=flow;
    const surplus=flow-(local?deposit(local,flow,this.quality):0);
    if(!route)this.spill+=surplus;
    return surplus;
  }
  /** New surveys feed each lined source bath first. Its own measured
   * surplus enters the channel, without the legacy instant bucket refill. */
  supply(source:Inlet,bath?:CoastBath){
    const {flowLPerTick,temperatureC}=source;
    this.drawn+=flowLPerTick;
    return flowLPerTick-(bath?deposit(bath,flowLPerTick,this.quality,temperatureC):0);
  }
  /** Lining a wet pit retains its standing water without producing a tick. */
  retain(bath:CoastBath,water:{liters:number;temperatureC:number}){
    deposit(bath,water.liters,this.quality,water.temperatureC);
  }
  drain(liters:number){this.wastewater+=liters;}
  get carried(){return this.bucket;}
  get space(){return this.capacity-this.bucket;}
  receive(liters:number,temperatureC:number,quality=this.quality){
    this.temperature=((this.temperature??temperatureC)*this.bucket+temperatureC*liters)/(this.bucket+liters);
    this.bucketQuality=(this.bucketQuality*this.bucket+quality*liters)/(this.bucket+liters);
    this.bucket+=liters;
    return ok('从积水取了 '+displayLiters(liters)+' 升 · '+temperatureC.toFixed(1)+' ℃ · 桶中 '+displayLiters(this.bucket)+' 升');
  }
  takeBath(bath:CoastBath,protectedLiters:number){
    const liters=Math.min(this.space,bath.volumeL-protectedLiters);
    if(liters<=0||bath.temperatureC===undefined)return err(protectedLiters?'请给灵客留足泡汤的水':'泉池还没有可取的水');
    bath.volumeL-=liters;
    return this.receive(liters,bath.temperatureC,bath.quality);
  }
  overflow(liters:number){this.spill+=liters;}
  discard(clear:boolean) {
    const reason=discardReason(this.bucket,clear);
    if(reason)return err(reason);
    const amount=this.bucket;
    this.spill+=amount;this.bucket=0;this.temperature=undefined;
    return ok('已倒空木桶 · 排出 '+displayLiters(amount)+' 升');
  }
  transfer(spring:boolean,pool?:CoastBath) {
    switch(bucketOperation(this.bucket,this.capacity,spring,!!pool)){
      case 'fill': {
        const needed=drawable(this.bucket,this.capacity,this.reserve);
        if(!needed)return err('泉口正在回水，稍等片刻');
        this.reserve-=needed;this.bucket+=needed;this.bucketQuality=this.quality;
        return ok('取水 '+displayLiters(needed)+' 升 · 桶中 '+displayLiters(this.bucket)+' 升');
      }
      case 'pour': {
        const moved=deposit(pool!,this.bucket,this.temperature===undefined?this.quality:this.bucketQuality,this.temperature);
        if(!moved)return err('池水已满，桶里的水留给别处');
        this.bucket-=moved;
        if(!this.bucket)this.temperature=undefined;
        return ok('倒入 '+displayLiters(moved)+' 升 · 池中 '+displayLiters(pool!.volumeL)+' 升');
      }
      default:return err(this.bucket?'木桶已装水，请点砌好的池子倒入':'木桶是空的，先点泉眼或泉池取水');
    }
  }
  snapshot(channel?:WaterView,metered=false) {
    return {bucket:this.bucket,reserve:this.reserve,drawn:this.drawn,spill:this.spill+(channel?.sea??0)+(channel?.seeped??0),wastewater:this.wastewater,
      ...(metered?{bucketTemperatureC:this.bucket?this.temperature:undefined}:{}),
      bucketCapacity:this.capacity,rechargePerTick:metered?(channel?.sources.reduce((n,s)=>n+s.flowLPerTick,0)??0):this.capacity};
  }
}

type Basin={source:boolean;volume?:number;minimum?:number;busy?:boolean;temperatureC?:number;
  maintenance?:{fillError?:string};shape:{cells:readonly Tile[]}};
type Tap={id:number;reserve:number;temperature:number;type?:string};
type BucketView<P extends Basin=Basin>={
  source?:Tile;
  supply?:{active:boolean;wells:readonly Tap[];portion:number;migration?:number;migrationTemperatureC?:number};
  field?:unknown;
  waterway?:WaterView;
  bucket:number;
  bucketCapacity:number;
  pools:readonly P[];
};
export function tapAt<T extends Tap>(wells:readonly T[],tile:Tile,cells?:readonly Tile[]){
  const direct=wells.find(w=>w.id===tile.i);
  if(direct)return direct;
  for(const cell of cells??[]){
    const tap=wells.find(w=>w.id===cell.i);
    if(tap)return tap;
  }
}
export function wellDraw(tap:Tap,limit:number,migration=0,migrationTemperatureC?:number){
  const legacy=tap.type==='mist'?migration:0;
  const liters=Math.min(limit,tap.reserve+legacy),decanted=Math.min(legacy,liters);
  const temperatureC=decanted&&migrationTemperatureC!==undefined?
    (decanted*migrationTemperatureC+(liters-decanted)*tap.temperature)/liters:tap.temperature;
  return {liters,decanted,temperatureC};
}
function operationAt<P extends Basin>(v:BucketView<P>,t:Tile) {
  const pool=v.pools.find(p=>p.shape.cells.some(c=>same(c,t)));
  const active=v.supply?.active;
  const tap=active?tapAt(v.supply!.wells,t,pool?.shape.cells):undefined;
  const well=active?!!tap:!!pool?.source||!!v.source&&same(v.source,t);
  const cell=!active&&!pool&&(!well||v.field)?v.waterway?.cells.find(c=>c.id===t.i):undefined;
  const available=!active&&v.field&&pool?.source?Math.max(0,(pool.volume??0)-(pool.busy?pool.minimum??0:0)):undefined;
  const intent=bucketOperation(v.bucket,v.bucketCapacity,!active&&v.field?!!cell||!!available:well||!!cell,!!pool);
  return {pool,cell,tap,intent,available,reason:intent==='pour'?pool?.maintenance?.fillError:undefined};
}
export function bucketIntent(v:BucketView,t:Tile) {
  const op=operationAt(v,t);
  return op.reason?undefined:op.intent;
}

/** A read-only quote for the exact tile under the crosshair. Reach is checked
 * by the session. A quote of zero means full, or waiting for the well. */
type MeasuredBasin=Basin & {capacity:number;volume:number;minimum:number};
export function bucketPreview(v:BucketView<MeasuredBasin> & {reserve:number},t:Tile) {
  const {pool:p,cell,tap,intent,reason,available}=operationAt(v,t);
  if(reason)return;
  const limit=v.supply?.portion||v.bucketCapacity;
  if(intent==='fill'&&tap){
    const {liters,temperatureC}=wellDraw(tap,Math.min(limit,v.bucketCapacity-v.bucket),v.supply?.migration,v.supply?.migrationTemperatureC);
    return {intent,liters,temperatureC};
  }
  if(intent==='fill'&&available!==undefined)
    return {intent,liters:Math.min(v.bucketCapacity-v.bucket,available),temperatureC:p?.temperatureC};
  if(intent==='fill')return {intent,liters:cell?Math.min(v.bucketCapacity-v.bucket,cell.liters):drawable(v.bucket,v.bucketCapacity,v.reserve),...(cell?{temperatureC:cell.temperatureC}:{})};
  if(intent==='pour'&&p){
    const liters=accepted(Math.min(v.bucket,limit),p.capacity,p.volume);
    return {intent,liters,left:v.bucket-liters,short:Math.max(0,p.minimum-p.volume-liters)};
  }
}

export function displayLiters(liters:number){return liters>0&&liters<.05?'不足 0.1':String(Math.round(liters*10)/10)}
