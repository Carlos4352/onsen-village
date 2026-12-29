import {gap,type QuadGrid} from './quadGrid';
import {key,same,variation,type Footprint} from './tilemap';
import type {Tile,Vec2} from './types';

export interface Wish {
  size:'大池'|'小池';
  location:'幽静'|'繁华'|'临海';
}
export interface PoolProfile {
  seats:number;
  size:Wish['size'];
  locations:Wish['location'][];
}
export interface Receipt extends Omit<PoolProfile,'seats'> {
  id:string;
  number:number;
  poolId:string;
  wish:Wish;
  satisfaction:'一般'|'满意'|'非常满意';
  amount:number;
  tip:number;
  tick:number;
}
type Rules = typeof import('../../data/coast.json')['guests'];

// The serial advances only for guests who actually reached the platform.
// Each block of six contains every size/location pair, independent of the build order.
export function guestWish(seed:number,serial:number):Wish {
  const block=Math.floor((serial-1)/6);
  const deck:Wish[]=[];
  for(const size of ['小池','大池'] as const)
    for(const location of ['幽静','繁华','临海'] as const)deck.push({size,location});
  for(let i=deck.length-1;i>0;i--) {
    const j=variation(seed,'guest/'+block+'/'+i)%(i+1);
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  return deck[(serial-1)%deck.length];
}

export function seatCount(shape:Pick<Footprint,'areaM2'|'cells'|'cuts'>,seatAreaM2:number) {
  // Tolerate roundoff at exact thresholds such as 3.9 / 1.3.
  const n=Math.floor(shape.areaM2/seatAreaM2+1e-10);
  return Math.min(shape.cells.length-(shape.cuts?.length??0),Math.max(1,n));
}

export function tileCenter(grid:QuadGrid,tiles:readonly Tile[]):Vec2 {
  let x=0,z=0;
  for(const t of tiles) {
    const p=grid.center(t);
    x+=p.x;z+=p.z;
  }
  return {x:x/tiles.length,z:z/tiles.length};
}

export function poolProfile(grid:QuadGrid,shape:Footprint,center:Vec2,rules:Rules):PoolProfile {
  const seats=seatCount(shape,rules.seatAreaM2);
  const locations:PoolProfile['locations']=[gap(tileCenter(grid,shape.cells),center)<=rules.centerRadiusM?'繁华':'幽静'];
  if(shape.cells.some(t=>grid.cell(t).sides.includes(undefined)))locations.push('临海');
  return {seats,size:seats>1?'大池':'小池',locations};
}

// A seat is exclusive, but guests can cross that tile while walking to other seats.
// Trace the actual water cells from the landing. Avoid the spring when another seat is free.
export function seatPath(grid:QuadGrid,shape:Footprint,inlet:Tile,source:Tile,taken:ReadonlySet<string>) {
  const water=new Set(shape.cells.map(key)),queue=[inlet];
  // A cut tile's centre lies on the new bank, so neither transit nor seats
  // can use it. The traced footprint guarantees the remaining core connects.
  for(const t of shape.cuts??[])water.delete(key(t));
  if(!water.has(key(inlet)))return [];
  const previous=new Map<string,Tile|null>([[key(inlet),null]]);
  let seat:Tile|undefined;
  for(const t of queue) {
    if(!taken.has(key(t))) {
      seat=t;
      if(!same(t,source))break;
    }
    for(const n of grid.adjacent(t)) {
      if(water.has(key(n))&&!previous.has(key(n))) {
        previous.set(key(n),t);
        queue.push(n);
      }
    }
  }
  const path:Tile[]=[];
  for(let t:Tile|null|undefined=seat;t;t=previous.get(key(t)))path.push(t);
  return path.reverse();
}

export function matchCount(wish:Wish,profile:PoolProfile) {
  return Number(profile.size===wish.size)+Number(profile.locations.includes(wish.location));
}

export function chooseBath<T extends {profile:PoolProfile;steps:readonly Tile[]}>(wish:Wish,choices:readonly T[]) {
  let best:T|undefined,score=-1;
  for(const option of choices) {
    const matches=matchCount(wish,option.profile);
    if(!best||matches>score||(matches===score&&option.steps.length<best.steps.length)){
      best=option;score=matches;
    }
  }
  return best;
}

export function bill(guest:Pick<Receipt,'id'|'number'|'wish'>,poolId:string,profile:PoolProfile,
  tick:number,base:number,tipPerWish:number):Receipt {
  const matches=matchCount(guest.wish,profile),tip=matches*tipPerWish;
  return {id:guest.id,number:guest.number,wish:{...guest.wish},poolId,
    size:profile.size,locations:[...profile.locations],tick,amount:base+tip,tip,
    satisfaction:matches===2?'非常满意':matches===1?'满意':'一般'};
}
