import {expect,it} from 'vitest';
import {supplyScene} from '../src/app/coastSupplyScene';
import {approach,CoastSession} from '../src/application/coastSession';
import {maintenanceConfig} from '../src/content/load';
import {roadStroke,type CoastOrder} from '../src/domain/coast';
import {grading,landOffer,landPrice} from '../src/domain/coastLand';
import {gap,offset,sub} from '../src/domain/quadGrid';
import {pipeQuote,tracePipe} from '../src/domain/supplyRoute';
import type {Tile} from '../src/domain/types';

function walk(s:CoastSession,tile:Tile){
  s.setView('first');
  const path=approach(s.view,s.position,tile,0);
  if(!path)throw Error('没有通往 '+tile.i+' 格的步行路径');
  for(const next of path){
    const start=s.position,n=Math.ceil(gap(start,next)/.08);
    for(let i=1;i<=n;i++){
      const p=offset(start,sub(next,start),i/n);
      if(!s.move(p.x,p.z))throw Error('在 '+s.view.grid.at(p)?.i+' 格受阻');
    }
  }
  expect(s.view.grid.at(s.position)).toEqual(tile);
}

it('经营中整坡、先后接两岸、铺路过桥和异地读档，连续泵送不丢水',()=>{
  const original=supplyScene();
  const offer=landOffer(original.view,'maple')!;
  const buy={kind:'land',district:'maple',head:offer.plot.bridge[0]} as const;
  const save=original.save();
  expect(original.view.money.cashMon).toBeLessThan(landPrice);
  expect(original.perform({tool:'project',order:buy}).ok).toBe(false);
  expect(original.save()).toEqual(save);

  // Keep the actual service and maintenance journal, funding two expansions.
  const config=structuredClone(maintenanceConfig);
  config.balance.simulation.openingCash+=2*landPrice+500;
  let s=CoastSession.restore(config,save);
  const project=(order:CoastOrder)=>s.perform({tool:'project',order});
  const line={kind:'street',action:{kind:'line',line:'wind'}} as const;
  const cash=s.view.money.cashMon,arrived=s.view.arrived;
  expect(project({kind:'train',count:3}).ok).toBe(false);
  expect(project(line).ok).toBe(false);
  expect(project({kind:'buy',id:'station'}).ok).toBe(true);
  expect(project({kind:'buy',id:'station'}).ok).toBe(false);
  expect(project({kind:'train',count:3}).ok).toBe(true);
  expect(project(line).ok).toBe(true);
  expect(s.view.money.cashMon).toBe(cash-360);
  expect(s.view.queueLimit).toBe(6);
  expect(s.view.waiting).toBe(4);
  expect(s.view.supply!.train).toBe(3);
  const source=s.view.source!.i,pool=s.view.pools[0].id;
  const plan={source,pool,path:tracePipe(s.view,source,pool)};
  const quote=pipeQuote(s.view,s.view.supply!,plan);
  if(!quote.ok)throw Error(quote.error);
  expect(project({kind:'lay',plan,stamp:quote.stamp}).ok).toBe(true);
  expect(project({kind:'start',pool,target:500}).ok).toBe(true);
  for(let i=0;i<7;i++)s.step();
  expect(s.view.pools[0].volume).toBe(280);
  expect(s.view.waiting).toBe(6);
  expect(s.view.arrived-arrived).toBe(2);
  expect(s.view.guests.find(g=>g.number===arrived+1)?.affinity).toBe('wind');
  expect(project({kind:'buy',id:'grade'}).ok).toBe(false);
  expect(project({kind:'buy',id:'wide'}).ok).toBe(true);
  expect(project({kind:'buy',id:'grade'}).ok).toBe(true);
  expect(project({kind:'market',action:{kind:'buy',arg:'garden'}}).ok).toBe(true);
  const before=s.view,grade=grading(before);
  expect(grade.length).toBeGreaterThan(0);
  const tiles=grade.map(r=>r.tile.i);
  expect(project({kind:'grade',tiles:[before.station.i,...tiles.slice(1)]}).ok).toBe(false);
  expect(project({kind:'grade',tiles}).ok).toBe(true);
  expect(project({kind:'grade',tiles}).ok).toBe(false);
  for(const district of ['maple','vale'] as const){
    s.setView('map');
    const v=s.view,{plot}=landOffer(v,district)!;
    const order={kind:'land',district,head:plot.bridge[0]} as const;
    expect(project({...order,head:-1}).ok).toBe(false);
    expect(project(order).ok).toBe(true);
    expect(project(order).ok).toBe(false);
    expect(s.view.money.cashMon).toBe(v.money.cashMon-landPrice);
    expect(s.view.roads).toEqual(v.roads);
    expect(s.view.center).toEqual(v.center);
    expect(s.view.bridges!.complete).toBe(true);
    expect(s.view.supply).toEqual(before.supply);
    expect(s.view.waterway!.stored).toBeCloseTo(before.waterway!.stored,6);
    expect(s.view.pools[0].volume).toBe(before.pools[0].volume);
    expect(s.view.market!.beds).toEqual(before.market!.beds);
    const end=s.view.grid.cells[plot.to].id;
    const road=roadStroke(s.view,v.station,end);
    expect(road.map(t=>t.i)).toEqual(expect.arrayContaining([...plot.bridge]));
    for(const tile of road){
      if(s.view.roads.some(r=>r.i===tile.i)||s.view.bridges!.ids.includes(tile.i))continue;
      expect(s.perform({tool:'road',tile}).ok).toBe(true);
    }
    walk(s,end);
    const copy=CoastSession.restore(config,JSON.parse(JSON.stringify(s.save())));
    expect(copy.position).toEqual(s.position);
    expect(copy.view.districts).toEqual(s.view.districts);
    expect(copy.view.elevations).toEqual(s.view.elevations);
    expect(copy.view.ramps).toEqual(s.view.ramps);
    expect(copy.view.bridges).toEqual(s.view.bridges);
    expect(copy.view.roads).toEqual(s.view.roads);
    expect(copy.view.money).toEqual(s.view.money);
    expect(copy.view.waterway).toEqual(s.view.waterway);
    expect(copy.view.supply).toEqual(s.view.supply);
    s=copy;
    walk(s,s.view.station);
  }
  for(let i=0;i<6;i++)s.step();
  expect(s.view.pools[0].volume).toBe(500);
  expect(s.view.supply!.lines[0]).toMatchObject({path:plan.path,running:false,delivered:500,flow:20});
},20000);
