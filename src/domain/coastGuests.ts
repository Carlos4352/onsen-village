import { addGuestUse, type BathState } from './bath';
import {bill,chooseBath,guestWish,type PoolProfile,type Receipt,type Wish} from './coastHospitality';
import {key,same} from './tilemap';
import type { Tile, Vec2, BalanceConfig } from './types';

export type {Receipt,Wish} from './coastHospitality';
export type CoastRules = Omit<typeof import('../../data/coast.json'),'grid'> & {grid:import('./quadGrid').QuadRules};
export interface CoastConfig { coast: CoastRules; balance: BalanceConfig }
export type VisitState = 'waiting'|'walking'|'bathing'|'returning'|'boarding';
export type CoastEvent =
  | {tick:number;type:'arrival'|'departure';count:number}
  | {tick:number;type:'payment';receipt:Receipt}
  | {tick:number;type:'waiting';count:number;reason:string;poolId?:string};
export interface Visit {
  id: string;
  number:number;
  wish:Wish;
  receipt?:Receipt;
  blocked?:'dirty';
  stage: VisitState;
  age: number;
  poolId?: string;
  steps: Tile[];
  index: number;
  elapsed: number;
  landing?: Vec2;
  entryIndex?:number;
}
export interface Stop {
  poolId:string;
  steps:Tile[];
  entryIndex:number;
  landing:Vec2;
  profile:PoolProfile;
}

// The train's position is in units of a full approach/departure, from -1 to +1.
export function timetable(tick:number, train:CoastRules['train']) {
  const {period,approach,dwell,depart} = train;
  const t = tick%period;
  const phase = t < approach ? 'arriving' : t < approach+dwell ? 'stopped' :
    t < approach+dwell+depart ? 'departing' : 'away';
  return {phase, arrival:t===approach, departure:t===approach+dwell,
    toArrival: t<approach ? approach-t : period+approach-t,
    toDeparture: t<approach+dwell ? approach+dwell-t : period+approach+dwell-t,
    offset: t<approach ? (t/approach)-1 : Math.min(1,Math.max(0,(t-approach-dwell)/depart))};
}

export function needsCleaning(pool:BathState,minimumQuality:number) {
  return pool.quality<minimumQuality||pool.solidWaste>0;
}

function copyReceipt(r:Receipt):Receipt {
  return {...r,wish:{...r.wish},locations:[...r.locations]};
}

// The profile is locked at dispatch, not when the guest pays. A return trip
// still reserves the road and the pool shape, but no longer occupies a seat.
export class CoastGuests {
  private active:Visit[]=[];
  private readonly reservations=new Map<string,PoolProfile>();
  private readonly payments:Receipt[]=[];
  private readonly history:CoastEvent[]=[];
  private lastWait?:Extract<CoastEvent,{type:'waiting'}>;
  arrived=0;
  departed=0;
  private nextDispatch=0;
  paid=0;
  constructor(private readonly config:CoastConfig,private readonly station:Tile,private readonly seed:number,
    private readonly findBath:(id:string)=>BathState) {}
  get waiting(){return this.active.filter(g=>g.stage==='waiting').length;}
  uses(poolId:string) {return this.active.some(g=>g.poolId===poolId);}
  blocks(t:Tile) {return this.active.some(g=>g.steps.some(p=>same(p,t)));}
  taken(poolId:string) {
    const seats=new Set<string>();
    for(const g of this.active)if(g.poolId===poolId&&this.reservations.has(g.id))seats.add(key(g.steps.at(-1)!));
    return seats;
  }
  private heldAtEntrance(g:Visit) {
    return g.stage==='walking'&&g.index+1===g.entryIndex&&
      needsCleaning(this.findBath(g.poolId!),this.config.balance.guests.minimumQuality);
  }
  snapshot():Visit[] {
    return this.active.map(g=>({...g,wish:{...g.wish},steps:g.steps.slice(),
      blocked:this.heldAtEntrance(g)?'dirty':undefined,
      receipt:g.receipt&&copyReceipt(g.receipt)}));
  }
  receipts(){return this.payments.map(copyReceipt);}

  events():CoastEvent[] {
    return this.history.map(e=>e.type==='payment'?{...e,receipt:copyReceipt(e.receipt)}:{...e});
  }
  private report(event:CoastEvent) {
    this.history.unshift(event);
    if(this.history.length>this.config.coast.guests.eventLimit)this.history.pop();
  }
  get waitReason(){return this.lastWait?.reason;}
  get waitPoolId(){return this.lastWait?.poolId;}
  reportWaiting(tick:number,reason?:string,poolId?:string) {
    const count=this.waiting;
    if(!count||!reason){this.lastWait=undefined;return;}
    const last=this.lastWait;
    if(last&&last.count===count&&last.reason===reason&&last.poolId===poolId)return;
    this.lastWait={tick,type:'waiting',count,reason,poolId};
    this.report(this.lastWait);
  }

  private arrive(tick:number,open:boolean) {
    const {coast,balance}=this.config;
    const time=timetable(tick,coast.train);
    if(time.departure) {
      const previous=this.active.length;
      this.active=this.active.filter(g=>g.stage!=='boarding');
      const count=previous-this.active.length;
      this.departed+=count;
      if(count)this.report({tick,type:'departure',count});
    }
    if(!time.arrival||!open)return;
    const count=Math.min(coast.guests.perTrain,balance.guests.maxQueue-this.waiting);
    if(count)this.report({tick,type:'arrival',count});
    for(let i=0;i<count;i++) {
      const number=++this.arrived;
      this.active.push({id:'guest-'+number,number,wish:guestWish(this.seed,number),
        stage:'waiting',age:0,steps:[this.station],index:0,elapsed:0});
    }
  }

  private dispatch(tick:number,ready:()=>Stop[]) {
    if(tick<this.nextDispatch)return;
    const g=this.active.find(g=>g.stage==='waiting'&&g.age>1);
    if(!g)return;
    const stop=chooseBath(g.wish,ready());
    if(!stop)return;
    this.reservations.set(g.id,stop.profile);
    g.poolId=stop.poolId;g.steps=stop.steps;g.entryIndex=stop.entryIndex;
    g.landing=stop.landing;g.stage='walking';
    this.nextDispatch=tick+this.config.coast.guests.dispatchGap;
  }

  private bathe(g:Visit,pool:BathState,tick:number,pay:(amount:number)=>void) {
    const {coast,balance}=this.config;
    addGuestUse(pool,g.id,1,balance.water.contaminationPerGuestMinute);
    if(++g.elapsed<balance.guests.bathDurationMinutes)return;
    const receipt=bill(g,pool.id,this.reservations.get(g.id)!,tick,
      balance.guests.basePriceMon,coast.guests.tipPerWishMon);
    pay(receipt.amount);
    this.payments.unshift(receipt);
    this.report({tick,type:'payment',receipt});
    if(this.payments.length>coast.guests.receiptLimit)this.payments.pop();
    this.reservations.delete(g.id);
    pool.guestIds=pool.guestIds.filter(id=>id!==g.id);
    if(++this.paid%4===0)pool.solidWaste++;
    g.receipt=receipt;g.stage='returning';
  }

  step(tick:number,open:boolean,ready:()=>Stop[],pay:(amount:number)=>void) {
    this.arrive(tick,open);
    // Finish all baths first. Whether a stair is safe must not depend on visit order.
    for(const g of this.active) {
      g.age++;
      if(g.stage==='bathing')this.bathe(g,this.findBath(g.poolId!),tick,pay);
    }
    for(const g of this.active) {
      if(g.stage==='walking') {
        if(this.heldAtEntrance(g))continue;
        g.index++;
        if(g.index===g.entryIndex)this.findBath(g.poolId!).guestIds.push(g.id);
        if(g.index===g.steps.length-1)g.stage='bathing';
      }else if(g.stage==='returning'&&g.receipt!.tick!==tick) {
        if(--g.index===0) {
          g.stage='boarding';g.poolId=undefined;g.landing=undefined;g.entryIndex=undefined;g.steps=[this.station];
        }
      }
    }
    if(open)this.dispatch(tick,ready);
  }
}
