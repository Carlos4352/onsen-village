import {expect,it} from 'vitest';
import {approach,CoastSession} from '../src/application/coastSession';
import {terraceConfig} from '../src/content/load';
import {proposeRoad,type CoastAction} from '../src/domain/coast';
import {gap,offset,sub} from '../src/domain/quadGrid';
import {passageKey} from '../src/domain/sluice';
import type {Tile} from '../src/domain/types';

function walk(s:CoastSession,tile:Tile){
  const path=approach(s.view,s.position,tile,s.reach);
  if(!path)throw Error('走不到地格 '+tile.i);
  for(const end of path){
    const start=s.position,n=Math.ceil(gap(start,end)/.075);
    for(let i=1;i<=n;i++){
      const p=offset(start,sub(end,start),i/n);
      if(!s.move(p.x,p.z))throw Error('走向地格 '+tile.i+' 时受阻');
    }
  }
}

function act(s:CoastSession,action:CoastAction){
  const result=s.perform(action);
  if(!result.ok)throw Error(action.tool+' '+result.error);
}

function reload(s:CoastSession){
  const saved=JSON.parse(JSON.stringify(s.save()));
  const next=CoastSession.restore(terraceConfig,saved);
  expect(next.save()).toEqual(saved);
  expect(next.view.field).toEqual(s.view.field);
  expect(next.view.waterway).toEqual(s.view.waterway);
  expect(next.view.bridges).toEqual(s.view.bridges);
  expect(next.view.money).toEqual(s.view.money);
  next.setView('first');
  return next;
}

// 只根据出土的线索选择，挖掘和定眼都走与现场铲子相同的判定。
function uncover(s:CoastSession){
  const {grid}=s.view,deep=!!s.view.field!.deep;
  const site=()=>s.view.field!.deep??s.view.field!.shallow;
  const total=site().total;
  for(let i=0;i<total+Number(deep);i++){
    const id=site().frontier[0]??site().hotStone,tile=grid.cells[id].id;
    walk(s,tile);
    act(s,s.dig(tile));
    if(deep&&!i){
      expect(s.view.field!.partial).toBe(id);
      expect(site().rocks).toHaveLength(0);
    }
  }
  expect(site().stage).toBe('choose');
  const caps=site().rocks.filter(r=>r.cap);
  expect(caps).toHaveLength(3);
  const choices=caps.filter(r=>deep?r.crystal&&r.highJet:r.warm&&r.connection==='joined');
  expect(choices).toHaveLength(1);
  const {id}=choices[0],tile=grid.cells[id].id;
  walk(s,tile);
  act(s,s.dig(tile));
  expect(site().marked).toBe(id);
  act(s,{tool:'dig',tile,survey:{type:'confirm',id}});
  expect(site().stage).toBe('opening');
  for(let i=0;i<3;i++)act(s,s.dig(tile));
  expect(site()).toMatchObject({source:id,stage:'flowing',firstTry:true});
  expect(s.view.holes.map(t=>t.i)).toEqual(expect.arrayContaining(site().rocks.map(r=>r.id)));
  return tile;
}

it('前台出发开浅泉，远池提水铺路收首单，带着桥闸和营收读档后再找深泉',()=>{
  let s=new CoastSession({...terraceConfig,surveyMode:true},1);
  s.setView('first');
  const {grid,station,money}=s.view;
  expect(s.view.open).toBe(false);
  expect(s.view.field).toMatchObject({points:0,unlocked:false});
  const source=uncover(s);
  expect(s.view.open).toBe(true);
  expect(s.view.field).toMatchObject({points:1,unlocked:false});
  s=reload(s);

  // 地图 1 的 P143 远离浅泉。先挖后砌，空池还没有迎客路线。
  const bath=grid.cells[143].id;
  expect(gap(grid.center(bath),grid.center(source))).toBeGreaterThan(2*s.reach);
  walk(s,bath);
  for(let i=0;i<2;i++)act(s,s.dig(bath));
  s.setView('map');
  act(s,{tool:'build',tile:bath});
  const pool=()=>s.view.pools[0];
  expect(pool().volume).toBe(0);
  expect(pool().route).toBeUndefined();
  s.setView('first');
  walk(s,source);
  const water=()=>s.view.waterway!.cells.find(c=>c.id===source.i)!;
  expect(s.view.waterway!.stored).toBe(0);
  s.step();
  expect(water().liters).toBe(s.view.field!.shallow.flowLPerTick);
  for(let i=0;i<120&&water().liters<s.view.bucketCapacity;i++)s.step();
  const before=water(),liters=s.view.bucketCapacity;
  expect(before.liters).toBeGreaterThanOrEqual(liters);
  act(s,{tool:'bucket',tile:source});
  expect(before.liters-water().liters).toBeCloseTo(liters);
  s=reload(s);
  expect(s.view.bucket).toBe(liters);
  expect(s.view.bucketTemperatureC).toBe(before.temperatureC);
  walk(s,bath);
  act(s,{tool:'bucket',tile:bath});
  expect(s.view.bucket).toBe(0);
  expect(pool().volume).toBe(liters);
  expect(pool().volume).toBeGreaterThanOrEqual(pool().minimum);
  expect(s.view.paid).toBe(0);
  s.setView('map');
  const route=proposeRoad(s.view,pool());
  expect(route[0]).toEqual(station);
  for(const tile of route.slice(1))act(s,{tool:'road',tile});
  expect(pool().route).toEqual(route);
  for(let i=0;i<180&&!s.view.paid;i++)s.step();
  expect(s.view.paid).toBe(1);
  expect(s.view.money.cashMon).toBeGreaterThan(money.cashMon);

  // 利用开泉后原地留下的浅坑架桥，在相邻坑共边装闸。
  const span=[34,268,266],edge=passageKey(source.i,311);
  act(s,{tool:'bridge',tile:grid.cells[span[0]].id,span});
  act(s,{tool:'gate',tile:source,edge});
  s=reload(s);
  const cash=s.view.money.cashMon;
  expect(s.view.field).toMatchObject({points:1,unlocked:false});
  act(s,{tool:'dig',tile:grid.at(s.position)!,survey:{type:'research'}});
  expect(s.view.field).toMatchObject({points:0,unlocked:true});
  expect(s.view.field!.deep).toBeUndefined();
  for(let i=0;i<350&&!s.signal(0)!.locked;i++){
    const {bearing}=s.signal(0)!;
    if(!s.move(s.position.x+.05*Math.sin(bearing),s.position.z-.05*Math.cos(bearing)))throw Error('寻龙尺引导途中受阻');
  }
  const {locked,id}=s.signal(0)!;
  expect(locked).toBe(true);
  act(s,{tool:'dig',tile:grid.cells[id!].id,survey:{type:'probe',id:id!,position:s.position}});
  const deep=uncover(s);
  s=reload(s);
  expect(s.view.waterway!.sources.map(t=>t.id)).toEqual([source.i,deep.i]);
  expect(s.view.waterway!.edges.find(e=>e.key===edge)?.setting).toBe('half');
  expect(span.map(id=>s.view.bridges!.tiles.find(t=>t.id===id)?.kind)).toEqual(['end','span','end']);
  expect(pool().route).toEqual(route);
  expect(s.view.money.cashMon).toBe(cash);
});
