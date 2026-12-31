import type {BathState} from './bath';
import type {Inlet} from './watercourse';
import type {CoastBath} from './coastWater';

// Before commissioning only the 41 and 47 degree field springs feed the channels.
function fieldBlend(liters:number,temperature=waters.mist.temperature as number){
  const hot=liters*Math.min(1,Math.max(0,(temperature-waters.mist.temperature)/(waters.ember.temperature-waters.mist.temperature)));
  return combine(pure(liters-hot),pure(hot,'ember'));
}
import type {Charge,CoastTech,ToolId} from './coastTech';
import {deposit,displayLiters} from './coastWater';
import {combine,measure,portion,pure,waters,waterKinds,type Blend,type Mixture,type WaterKind} from './supplyMix';
import {materials,pipeError,pipeQuote,supplyPrices,type Pipe,type PipeSite,type Supplies} from './supplyRoute';
import {err,ok} from './types';

export const pumpRate=40;
export const wellCapacity=500;
export type FillTarget='minimum'|'full'|number;
export type SupplyOrder=
  | {kind:'commission';outcrop?:number}
  | {kind:'buy';id:ToolId}
  | {kind:'lay';plan:Pipe;stamp:string}
  | {kind:'remove'|'stop'|'filter'|'unfilter';pool:string}
  | {kind:'start';pool:string;target:FillTarget}
  | {kind:'bucket';second:boolean}
  | {kind:'portion';liters:number}
  | {kind:'source';type:WaterKind;id:number}
  | {kind:'train';count:2|3};

export interface Well {
  id:number;type:WaterKind;name:string;temperature:number;rate:number;reserve:number;
}
interface Line extends Pipe {
  running:boolean;flow:number;target:number;delivered:number;reason:string;broken?:string;
}
export interface Receiver {
  bath:BathState;
  minimum:number;
  blocked?:string;
}
type Find=(id:string)=>Receiver|undefined;
type PumpView={capacity:number;minimum:number;volume:number;mix?:Mixture};
export function intakePreview(pool:PumpView,well:Well,target:FillTarget) {
  const {capacity,volume,minimum}=pool;
  const goal=target==='minimum'?minimum:target==='full'?capacity:
    !Number.isSafeInteger(target)||target<=0?NaN:Math.min(capacity,volume+target);
  const liters=Math.max(0,goal-volume);
  const blend=combine(pool.mix?.parts??pure(volume),pure(liters,well.type));
  return {goal,liters,mix:measure(blend)};
}

/** The network holds source stocks and the makeup of each container. BathState
 * remains the only authority on bath volume. Pipe flow is a withdrawal, never
 * a second source. Accepted hand actions already ran before step(). */
export class CoastSupply {
  readonly wells:Well[]=[];
  private inventory:Supplies={pumps:0,pipes:0,filters:0};
  private lines:Line[]=[];
  private readonly filters=new Set<string>();
  private readonly blends=new Map<string,Blend>();
  private readonly buckets=[pure(),pure()];
  private current=0;
  private migration=0;
  private scoop=0;
  private produced=0;
  private discarded=0;
  private candidate?:{id:number;type:WaterKind};
  private train:2|3=2;
  constructor(private readonly tech:CoastTech, private readonly quality:number){}
  get active(){return this.wells.length!==0;}
  get capacity(){return this.tech.has('bucket')?500:250;}
  get carried(){return measure(this.buckets[this.current]).liters;}
  get perTrain(){return this.tech.has('station')?this.train:2;}
  schedule(count:2|3){
    if(!this.tech.has('station')||![2,3].includes(count))return err('请先扩建站台，每班可选二或三位');
    this.train=count;
    return ok('下一班起每车最多来 '+this.train+' 位灵客');
  }
  get pending(){return this.candidate;}
  hasFilter(pool:string){return this.filters.has(pool);}
  pumping(pool:string){return this.lines.some(l=>l.pool===pool&&l.running);}
  wellAt(cell:number){return this.wells.find(w=>w.id===cell);}
  hasMount(id:string){return this.hasFilter(id)||this.lines.some(l=>l.pool===id);}
  mix(pool:BathState){return measure(this.blends.get(pool.id)??pure(pool.volumeL));}
  activate(source:number,water:{reserve:number;bucket:number;bucketTemperatureC?:number},baths:readonly CoastBath[],inlets?:readonly Inlet[]){
    if(this.active)return;
    const carried=Math.min(this.capacity,water.bucket),reserve=Math.min(wellCapacity,water.reserve);
    this.migration=water.bucket-carried+water.reserve-reserve;
    this.buckets[0]=fieldBlend(carried,water.bucketTemperatureC);
    for(const bath of baths)this.blends.set(bath.id,fieldBlend(bath.volumeL,bath.temperatureC));
    if(inlets?.length){
      for(const inlet of inlets)this.attach(inlet);
      return;
    }
    this.wells.push({id:source,type:'mist',...waters.mist,reserve});
  }
  attach(inlet:Inlet){
    if(this.wellAt(inlet.id))return;
    const type=inlet.temperatureC===waters.ember.temperature?'ember':'mist';
    this.wells.push({id:inlet.id,type,name:waters[type].name,rate:inlet.flowLPerTick,temperature:inlet.temperatureC,reserve:0});
  }
  retain(bath:BathState,water:{liters:number;temperatureC:number}){
    this.accept(bath,fieldBlend(water.liters,water.temperatureC),water.liters);
  }
  pickSite(id:number,type:WaterKind) {
    if(!waterKinds.includes(type)||this.wells.some(w=>w.type===type))return err('该泉已开或泉型无效');
    this.candidate={id,type};
    return ok('已记录'+waters[type].name+'泉脉 · 1 拿铲，R 定向、E 走近，亲手掀盖');
  }
  uncover(id:number){
    const c=this.candidate;
    if(!c||c.id!==id)return;
    this.candidate=undefined;
    this.wells.push({id,type:c.type,...waters[c.type],reserve:250});
    this.produced+=250;
    return waters[c.type].name;
  }
  /** Reshaping a live pond is only allowed for expansion. */
  remove(id:string){this.blends.delete(id);this.tech.remove(id);}
  reduce(b:BathState){this.blends.set(b.id,portion(this.mix(b).parts,b.volumeL));}
  private accept(b:BathState,inflow:Blend,amount:number){
    const old=this.mix(b).parts;
    const moved=deposit(b,amount,this.quality);
    if(moved>0)this.blends.set(b.id,combine(old,portion(inflow,moved)));
    return moved;
  }
  discard(){
    if(!this.carried)return err('木桶已经空了');
    this.discarded+=this.carried;
    this.buckets[this.current]=pure();
    return ok('已倒空当前木桶');
  }
  hand(well:Well|undefined,receiver?:Receiver){
    const amount=this.carried,stock=this.buckets[this.current];
    if(amount&&receiver){
      if(receiver.blocked)return err(receiver.blocked);
      const b=receiver.bath,moved=this.accept(b,stock,Math.min(amount,this.scoop||amount));
      if(!moved)return err('池水已满，余水留在桶里');
      this.buckets[this.current]=portion(stock,Math.max(0,amount-moved));
      this.tech.deliver(b.id);
      return ok('倒入 '+displayLiters(moved)+' 升 · 池中 '+displayLiters(b.volumeL)+' 升 · '+this.mix(b).temperature!.toFixed(1)+' ℃');
    }
    if(!well)return err('请从已开泉眼取水，溪水和池水不能装桶');
    const legacy=well.type==='mist'?this.migration:0;
    const liters=Math.min(this.capacity-amount,well.reserve+legacy,this.scoop||this.capacity);
    if(liters<=0)return err(amount>=this.capacity?'木桶已满，先倒入汤池':'井储不足，等下一步回水');
    const decanted=Math.min(legacy,liters);
    this.migration-=decanted;
    well.reserve-=liters-decanted;
    this.buckets[this.current]=combine(stock,pure(liters,well.type));
    return ok(well.name+'取水 '+displayLiters(liters)+' 升 · 桶中 '+displayLiters(this.carried)+' 升');
  }
  private halt(line:Line,reason:string){
    line.running=false;line.reason=reason;line.flow=0;
  }
  refresh(site:PipeSite){
    for(const line of this.lines){
      line.broken=pipeError(site,line);
      if(line.broken)this.halt(line,line.broken);
    }
  }
  protect(find:Find){
    for(const line of this.lines)if(line.running){
      const receiver=find(line.pool);
      const why=!receiver?'目标池已改变':receiver.blocked??(receiver.bath.volumeL>=line.target?'已达量':undefined);
      if(why)this.halt(line,why);
    }
  }
  private valve(line:Line,receiver:Receiver,target:FillTarget){
    if(line.broken)return err(line.broken);
    if(receiver.blocked)return err(receiver.blocked);
    if(this.lines.some(l=>l.source===line.source&&l.running))return err('同一台泵一次只送一池，请先关阀');
    const well=this.wellAt(line.source);
    if(!well)return err('泉眼已停流');
    const {bath:b,minimum}=receiver;
    const {goal,liters}=intakePreview({capacity:b.capacityL,volume:b.volumeL,minimum,mix:this.mix(b)},well,target);
    if(!Number.isFinite(goal)||liters<=0)return err('已达目标，或请输入正整数升数');
    Object.assign(line,{target:goal,running:true,flow:0,delivered:0,reason:'等待下一步泵送'});
    return ok('已开阀 · 本次送 '+displayLiters(liters)+' 升，达量即停');
  }
  order(order:SupplyOrder,site:PipeSite,find:Find,charge:Charge,paid:number) {
    if(!this.active||!paid)return err('先完成首单并启用水务');
    if(order.kind==='buy')return this.tech.buy(order.id,paid,charge);
    if(order.kind==='bucket'){
      if(!this.tech.has('cart')||typeof order.second!=='boolean')return err('先准备运水车');
      this.current=Number(order.second);
      return ok('已换到第 '+(this.current+1)+' 桶');
    }
    if(order.kind==='portion'){
      if(!Number.isSafeInteger(order.liters)||order.liters<0||order.liters>this.capacity)return err('份量需在木桶容量以内');
      this.scoop=order.liters;
      return ok(this.scoop?'每次最多取倒 '+this.scoop+' 升':'恢复整桶取倒');
    }
    if(order.kind==='train')return this.schedule(order.count);
    if(order.kind==='lay'){
      const lock=this.tech.snapshot(paid).pipeLock;
      if(lock)return err(lock);
      const {plan}=order;
      if(!plan||!Number.isSafeInteger(plan.source)||typeof plan.pool!=='string')return err('未选择进水线路');
      const old=this.lines.find(l=>l.pool===plan.pool);
      if(old?.running)return err('改接前请先关阀');
      const quote=pipeQuote(site,{lines:this.lines,wells:this.wells,inventory:this.inventory,valve:this.tech.has('valve')},plan);
      if(!quote.ok)return err(quote.error);
      if(quote.stamp!==order.stamp)return err('报价已变化，请重新确认');
      if(!charge(quote.cost,'铺设管道'))return err('余额不足 '+quote.cost+' 文，保留原管线和库存');
      this.inventory=quote.after;
      const line:Line={source:plan.source,pool:plan.pool,path:plan.path.slice(),running:false,
        flow:0,delivered:0,target:0,reason:'阀门已关'};
      this.lines=this.lines.filter(l=>l!==old).concat(line);
      this.tech.piped=true;
      return ok('接通 '+quote.length+' 格 · 花费 '+quote.cost+' 文，请选择送水量再开阀');
    }
    if(!('pool' in order))return err('没有这项水务操作');
    const {pool}=order,receiver=find(pool);
    if(!receiver)return err('请选已有的汤池');
    const line=this.lines.find(l=>l.pool===pool);
    if(order.kind==='filter'){
      if(!this.tech.reopened)return err('亲手清池复业后才能安装净水器');
      if(this.hasFilter(pool))return err('每池只接一台净水器');
      const price=this.inventory.filters?0:supplyPrices.filter;
      if(!charge(price,'净水器'))return err('余额不足，未安装净水器');
      if(!price)this.inventory.filters--;
      this.filters.add(pool);
      return ok('净水器已接好 · 新客基础积垢减少两成，旧污仍须刷洗');
    }
    if(order.kind==='unfilter'){
      if(!this.hasFilter(pool))return err('本池没有净水器');
      if(line?.running)return err('改接前先关阀');
      this.filters.delete(pool);this.inventory.filters++;
      return ok('净水器已收回，旧客积垢按动身时计算');
    }
    if(!line)return err('先给这口池接一条进水管');
    switch(order.kind){
      case 'start':return this.valve(line,receiver,order.target);
      case 'stop':
        if(!line.running)return err('泵已停');
        this.halt(line,'手动关阀');return ok('已关阀，池内水量保留');
      case 'remove':{
        if(line.running)return err('请先关阀');
        const before=materials(this.lines);
        this.lines=this.lines.filter(l=>l!==line);
        const after=materials(this.lines);
        this.inventory.pumps+=before.pumps-after.pumps;
        this.inventory.pipes+=before.pipes-after.pipes;
        return ok('已回收管件，重铺时优先使用库存');
      }
      default:return err('水务操作无效');
    }
  }
  step(find:Find){
    this.protect(find);
    const spill=new Map<number,number>();
    for(const line of this.lines){
      line.flow=0;
      if(!line.running)continue;
      const well=this.wellAt(line.source),r=find(line.pool);
      if(!well||!r){this.halt(line,'供水中断');continue;}
      const b=r.bath;
      const amount=Math.min(pumpRate,well.reserve,line.target-b.volumeL,b.capacityL-b.volumeL);
      if(amount>0){
        const moved=this.accept(b,pure(amount,well.type),amount);
        well.reserve-=moved;line.flow=moved;line.delivered+=moved;
        if(waterKinds.filter(kind=>this.mix(b).parts[kind]>1e-8).length>1)this.tech.mixed=true;
      }
      line.reason=amount?'泵送中':'等待井储';
      if(b.volumeL>=line.target-1e-8||b.volumeL>=b.capacityL){line.running=false;line.reason='已达量';}
    }
    for(const w of this.wells){
      const refill=Math.max(0,Math.min(wellCapacity-w.reserve,w.rate-2));
      w.reserve+=refill;
      this.produced+=w.rate;
      spill.set(w.id,w.rate-refill);
    }
    return spill;
  }
  account(){
    return {bucket:this.carried,bucketTemperatureC:measure(this.buckets[this.current]).temperature,bucketCapacity:this.capacity,reserve:this.wells.reduce((n,w)=>n+w.reserve,0),
      rechargePerTick:this.wells[0].rate-2,extra:this.produced,discarded:this.discarded};
  }
  snapshot(){
    return {active:this.active,migration:this.migration,lines:this.lines.map(l=>({...l,path:l.path.slice()})),filters:[...this.filters],
      inventory:{...this.inventory},wells:this.wells.map(w=>({...w})),valve:this.tech.has('valve'),
      candidate:this.candidate&&{...this.candidate},current:this.current,buckets:this.buckets.map(measure),portion:this.scoop,
      train:this.perTrain};
  }
}
