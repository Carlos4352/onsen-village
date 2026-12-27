import {expect,it} from 'vitest';
import {coastConfig as config} from '../content/load';
import {Coast} from './coast';
import {bill,chooseBath,guestWish,poolProfile,seatCount,seatPath,type PoolProfile,type Wish} from './coastHospitality';
import {QuadGrid} from './quadGrid';
import {key} from './tilemap';
import type {Tile} from './types';

const rules=config.coast.guests,grid=new QuadGrid(1,config.coast.grid);
const t=(i:number,j:number)=>({i,j});
function shape(...cells:Tile[]){
  const result=grid.trace(cells);
  if(!result.ok)throw Error(result.error);
  return result.value;
}

it('deals reproducible complete six-wish blocks per seed',()=>{
  const deck=(seed:number,start:number)=>Array.from({length:6},(_,i)=>guestWish(seed,start+i));
  const expected=['大池幽静','大池繁华','大池临海','小池幽静','小池繁华','小池临海'].sort();
  for(const seed of [0,1,17,0xffffffff])for(const start of [1,7,13,61]) {
    const wishes=deck(seed,start);
    expect(wishes).toEqual(deck(seed,start));
    expect(wishes.map(w=>w.size+w.location).sort()).toEqual(expected);
  }
  expect(deck(1,1)).not.toEqual(deck(17,1));
});

it('caps seats by whole area and available tiles at exact and fractional thresholds',()=>{
  const count=(areaM2:number,n=4)=>seatCount({areaM2,cells:grid.cells.slice(0,n).map(c=>c.id)},rules.seatAreaM2);
  expect(count(.5)).toBe(1);
  expect(count(1.42)).toBe(1);
  expect(count(2.59999)).toBe(1);
  expect(count(2.6)).toBe(2);
  expect(count(2.65)).toBe(2);
  expect(count(3.9)).toBe(3);
  expect(count(4)).toBe(3);
  expect(count(20,2)).toBe(2);
  expect(count(20,1)).toBe(1);
});

it('classifies pool centers inclusively and requires a full edge on the sea',()=>{
  const inland=t(69,0),p=grid.center(inland);
  expect(poolProfile(grid,shape(inland),{x:p.x-4,z:p.z},rules).locations).toEqual(['繁华']);
  expect(poolProfile(grid,shape(inland),{x:p.x-4.001,z:p.z},rules).locations).toEqual(['幽静']);
  const edge=t(4,1),neighbor=t(4,2);
  expect(poolProfile(grid,shape(edge),grid.center(edge),rules).locations).toEqual(['繁华','临海']);
  expect(poolProfile(grid,shape(neighbor,edge),grid.center(inland),rules).locations).toEqual(['幽静','临海']);
  const vertices=new Set(grid.cells.flatMap(c=>c.sides.flatMap((side,i)=>side?[]:[c.indices[i],c.indices[(i+1)%4]])));
  const corner=grid.cells.find(c=>!c.sides.includes(undefined)&&c.indices.some(v=>vertices.has(v)))!;
  expect(poolProfile(grid,shape(corner.id),corner.center,rules).locations).toEqual(['繁华']);
});

it('traces a continuous water path to a free seat, falling back to the spout only as a last resort',()=>{
  const a=t(69,0),b=t(69,1),c=t(45,2),pool=shape(a,b,c);
  expect(seatPath(grid,pool,a,a,new Set())).toEqual([a,b]);
  expect(seatPath(grid,pool,a,a,new Set([key(b)]))).toEqual([a,b,c]);
  expect(seatPath(grid,pool,a,a,new Set([key(b),key(c)]))).toEqual([a]);
  expect(seatPath(grid,pool,a,a,new Set([key(a),key(b),key(c)]))).toEqual([]);
});

it('ranks eligible pools by matches then walk length and never refuses an available bath',()=>{
  const wish:Wish={size:'大池',location:'幽静'};
  const choice=(size:Wish['size'],location:Wish['location'],length:number)=>({
    profile:{size,locations:[location],seats:size==='大池'?2:1} as PoolProfile,
    steps:Array.from({length},(_,i)=>t(i,0)),
  });
  const short=choice('小池','繁华',2),long=choice('大池','幽静',9),best=choice('大池','幽静',7);
  expect(chooseBath(wish,[])).toBeUndefined();
  expect(chooseBath(wish,[short])).toBe(short);
  expect(chooseBath(wish,[short,long])).toBe(long);
  expect(chooseBath(wish,[long,short,best])).toBe(best);
  const guest={id:'guest-77',number:77,wish};
  for(const [c,tip,amount] of [[short,0,18],[choice('小池','幽静',2),3,21],[best,6,24]] as const) {
    expect(bill(guest,'bath-2',c.profile,100,18,rules.tipPerWishMon)).toMatchObject({tip,amount});
  }
});

it('rejects invalid service configuration before the first visit',()=>{
  for(const overrides of [{seatAreaM2:0},{centerRadiusM:NaN},{dispatchGap:0},
    {perTrain:-1},{tipPerWishMon:1.2},{receiptLimit:Infinity}]) {
    const coast={...config.coast,guests:{...rules,...overrides}};
    expect(()=>new Coast({...config,coast},1)).toThrow('配置无效');
  }
});
