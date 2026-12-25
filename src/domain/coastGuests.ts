import { addGuestUse, type BathState } from './bath';
import type { Landing } from './quadFit';
import type { Tile, Vec2, BalanceConfig } from './types';

export type CoastRules = typeof import('../../data/coast.json');
export interface CoastConfig { coast: CoastRules; balance: BalanceConfig }
export type VisitState = 'waiting'|'walking'|'bathing'|'returning'|'boarding';
export interface Visit {
  id: string;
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
  pool: BathState;
  path: readonly Tile[];
  door: Landing;
  seat?:Tile;
}

/** The train's position is in units of a full approach/departure, from -1 to +1. */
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

// An accepted passenger keeps the exact path and landing they used until the return trip ends.
export class CoastGuests {
  private active:Visit[] = [];
  private cursor = 0;
  paid = 0;
  missed = 0;
  constructor(private readonly config:CoastConfig,private readonly station:Tile) {}
  uses(poolId:string) {return this.active.some(g=>g.poolId===poolId);}
  blocks(t:Tile) {return this.active.some(g=>g.steps.some(p=>p.i===t.i&&p.j===t.j));}
  snapshot() {return this.active.map(g=>({...g,steps:g.steps.slice()}));}

  step(tick:number, open:boolean, find:(id:string)=>BathState, ready:()=>Stop[], pay:(amount:number)=>void) {
    const {coast,balance} = this.config;
    const time=timetable(tick,coast.train);
    if(time.departure) {
      this.active=this.active.filter(g=>{
        if (g.stage==='waiting') this.missed++;
        return g.stage!=='waiting'&&g.stage!=='boarding';
      });
    }
    if(time.arrival && open && this.active.length<balance.guests.maxQueue) {
      this.active.push({id:'moss-'+tick,stage:'waiting',age:0,steps:[this.station],index:0,elapsed:0});
    }
    for (const g of this.active) {
      g.age++;
      switch(g.stage) {
        case 'waiting': {
          if(!open || g.age===1) break;
          const stops=ready().filter(s=>!this.uses(s.pool.id));
          if (!stops.length) break;
          const {pool,path,door,seat}=stops[this.cursor++%stops.length];
          g.entryIndex=path.length;
          g.steps=[...path,door.water];
          if(seat)g.steps.push(seat);
          g.poolId=pool.id; g.landing=door.slot; g.stage='walking';
          break;
        }
        case 'walking':
          if(++g.index===g.steps.length-1) {
            g.stage='bathing';find(g.poolId!).guestIds.push(g.id);
          }
          break;
        case 'bathing': {
          const pool=find(g.poolId!);
          addGuestUse(pool,g.id,1,balance.water.contaminationPerGuestMinute);
          if (++g.elapsed===balance.guests.bathDurationMinutes) {
            pool.guestIds=pool.guestIds.filter(id=>id!==g.id);
            pay(balance.guests.basePriceMon);
            this.paid++;
            if(this.paid%4===0)pool.solidWaste++;
            g.stage='returning';
          }
          break;
        }
        case 'returning':
          if(--g.index===0) {
            g.stage='boarding';g.poolId=undefined;g.landing=undefined;g.entryIndex=undefined;g.steps=[this.station];
          }
          break;
        case 'boarding': break;
      }
    }
  }
}
