import {expect,it} from 'vitest';
import {terraceConfig} from '../content/load';
import maintenance from '../../data/maintenance.json';
import {CoastGuests,type CoastConfig,type Stop} from './coastGuests';
import type {BathState} from './bath';

const tile=(i:number)=>({i,j:0});
const station=tile(0);
function stop(poolId:string,entryIndex=2,extraSteps=0):Stop {
  return {poolId,entryIndex,landing:{x:entryIndex-.5,z:0},
    steps:Array.from({length:entryIndex+extraSteps+1},(_,i)=>tile(i)),
    profile:{seats:2,size:'大池',locations:['幽静']}};
}
function bath(id:string,dirtyLoad=0):BathState {
  return {id,dirtyLoad,guestIds:[],quality:92,solidWaste:0,volumeL:750,capacityL:860,
    vertices:[],islands:[],areaM2:1.72,lined:true};
}
function setup(dirt=0) {
  const config:CoastConfig=structuredClone({...terraceConfig,maintenance});
  const baths:Record<string,BathState>={a:bath('a',dirt),b:bath('b')};
  const guests=new CoastGuests(config,station,1,id=>baths[id]);
  const payments:number[]=[];
  let tick=0;
  const run=(end:number,choices:(tick:number)=>Stop[]=()=>[],open=true)=>{
    while(tick<end)guests.step(++tick,open,()=>choices(tick),fee=>payments.push(fee));
  };
  return {guests,config,baths,payments,run};
}

it('第 4 位动身预计 100，实污半程 87.5，出浴结清一次，返站才解锁',()=>{
  const {guests,baths,run,payments}=setup(75);
  const ready=()=>guests.dirt('a').reserved<maintenance.stopDirt?[stop('a')]:[];
  run(6,ready);
  expect(guests.dirt('a')).toEqual({actual:75,reserved:100});
  expect(guests.taken('a').size).toBe(1);
  run(8,ready);
  expect(guests.snapshot()[0]).toMatchObject({stage:'bathing',elapsed:0});
  run(12,ready);
  expect(baths.a.dirtyLoad).toBe(75);
  expect(guests.dirt('a')).toEqual({actual:87.5,reserved:100});
  expect(guests.waiting).toBe(1);
  run(16,ready);
  expect(baths.a).toMatchObject({dirtyLoad:100,solidWaste:0,guestIds:[]});
  expect(guests.dirt('a')).toEqual({actual:100,reserved:100});
  expect(guests.taken('a').size).toBe(0);
  expect(guests.uses('a')).toBe(true);
  run(18,ready);
  expect(guests.uses('a')).toBe(false);
  run(50,ready);
  expect(payments).toEqual(guests.receipts().map(r=>r.amount));
  expect(guests.paid).toBe(1);
});

it('双池独立计污，低水质不挡已派客，累计第 4 单不向另一口池加污物',()=>{
  const {guests,baths,run}=setup(75);
  baths.b.quality=20;
  run(8,t=>[stop(t===6?'b':'a')]);
  expect(guests.dirt('b')).toEqual({actual:0,reserved:25});
  expect(guests.dirt('a')).toEqual({actual:75,reserved:100});
  run(16);
  expect(guests.dirt('b')).toEqual({actual:25,reserved:25});
  expect(guests.dirt('a')).toEqual({actual:93.75,reserved:100});
  run(18);
  expect(guests.dirt('a')).toEqual({actual:100,reserved:100});
  run(60,t=>t===32||t===42?[stop('b')]:[]);
  expect(guests.paid).toBe(4);
  expect(baths.b).toMatchObject({dirtyLoad:75,solidWaste:0});
  expect(baths.a).toMatchObject({dirtyLoad:100,solidWaste:0});
});

it('在池内走向座位的客人泡完结账，刚从站台派出者退座保号',()=>{
  const {guests,baths,run}=setup();
  run(8,t=>[stop('a',2,t===6?1:0)]);
  expect(guests.taken('a').size).toBe(2);
  expect(guests.dirt('a')).toEqual({actual:0,reserved:50});
  guests.closePool('a');
  guests.closePool('a');
  expect(guests.snapshot()).toMatchObject([
    {number:1,stage:'walking',index:2},{number:2,stage:'waiting',index:0},
  ]);
  expect(baths.a.guestIds).toEqual(['guest-1']);
  expect(guests.dirt('a')).toEqual({actual:0,reserved:25});
  run(13,undefined,false);
  expect(guests.dirt('a')).toEqual({actual:12.5,reserved:25});
  run(20,undefined,false);
  expect(guests.receipts()).toMatchObject([{number:1,tick:17}]);
  expect(guests.uses('a')).toBe(false);
  expect(guests.waiting).toBe(1);
});

it('半途谢客只保护实际返程，候补可超载，优先用原号再派到另一池',()=>{
  const {config,guests,run,payments}=setup();
  config.coast.train={period:6,approach:1,dwell:2,depart:1};
  config.balance.guests.maxQueue=1;
  run(9,t=>t===2?[stop('a',12)]:[]);
  const first=guests.snapshot()[0];
  expect(first).toMatchObject({stage:'walking',index:7});
  guests.closePool('a');
  expect(guests.dirt('a')).toEqual({actual:0,reserved:0});
  expect(guests.taken('a').size).toBe(0);
  expect(guests.blocks(tile(8))).toBe(false);
  expect(guests.blocks(tile(7))).toBe(true);
  run(15);
  expect(guests.snapshot()[0]).toMatchObject({stage:'returning',index:1,receipt:undefined});
  expect(guests.uses('a')).toBe(true);
  run(19);
  expect(guests.uses('a')).toBe(false);
  expect(guests.arrived).toBe(2);
  expect(guests.waiting).toBe(2);
  expect(guests.events().flatMap(e=>e.type==='arrival'?[e.count]:[])).toEqual([1,1]);
  expect(payments).toHaveLength(0);
  run(20,()=>[stop('b')]);
  expect(guests.snapshot()[0]).toMatchObject({id:first.id,wish:first.wish,stage:'walking',poolId:'b'});
  run(32);
  expect(guests.receipts()).toMatchObject([{id:first.id,poolId:'b'}]);
  expect(guests.dirt('b')).toEqual({actual:25,reserved:25});
});

it('同一步先结清再看入水，红牌使仍在岸上的预定退回',()=>{
  const {guests,baths,run}=setup(75);
  // Exercise the entry guard independently of the normal upstream reservation cap.
  run(15,t=>[stop('a',t===6?2:8)]);
  expect(guests.snapshot()[1]).toMatchObject({stage:'walking',index:7});
  run(16);
  expect(guests.snapshot()[1]).toMatchObject({stage:'returning',receipt:undefined});
  expect(guests.dirt('a')).toEqual({actual:100,reserved:100});
  expect(baths.a.guestIds).toEqual([]);
  run(30);
  expect(guests.waiting).toBe(1);
  expect(guests.paid).toBe(1);
});

it('两席同时出浴，已泡的部分不会重复计污，返程各自解锁',()=>{
  const {guests,baths,run,payments}=setup(50);
  run(10,t=>[stop('a',2,t===6?2:0)]);
  expect(baths.a.guestIds).toHaveLength(2);
  run(14);
  expect(guests.dirt('a')).toEqual({actual:75,reserved:100});
  guests.closePool('a');
  run(18);
  expect(guests.receipts()).toMatchObject([{number:2,tick:18},{number:1,tick:18}]);
  expect(guests.dirt('a')).toEqual({actual:100,reserved:100});
  expect(baths.a.guestIds).toHaveLength(0);
  run(20);
  expect(guests.uses('a')).toBe(true);
  run(22);
  expect(guests.uses('a')).toBe(false);
  expect(payments).toHaveLength(2);
});

it('派客锁定泡浴时长和污量，复用相同输入逐步重放',()=>{
  const tryOnce=()=>{
    const {config,guests,run}=setup();
    config.balance.guests.bathDurationMinutes=6;
    run(6,()=>[stop('a')]);
    config.balance.guests.bathDurationMinutes=8;
    config.maintenance!.baseDirt=50;
    run(11);
    expect(guests.dirt('a')).toEqual({actual:9.375,reserved:18.75});
    run(14);
    expect(guests.dirt('a')).toEqual({actual:18.75,reserved:18.75});
    expect(guests.paid).toBe(1);
    return [guests.snapshot(),guests.events(),guests.receipts()];
  };
  expect(tryOnce()).toEqual(tryOnce());
});
