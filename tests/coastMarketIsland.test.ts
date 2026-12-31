import {it,expect} from 'vitest';
import {maintenanceConfig} from '../src/content/load';
import {CoastSession,approach} from '../src/application/coastSession';
import {supplyScene} from '../src/app/coastSupplyScene';
import {gap,offset,sub} from '../src/domain/quadGrid';
import type {CoastAction} from '../src/domain/coast';
import type {Tile} from '../src/domain/types';
import {marketOrder} from '../src/ui/coastMarket';

it('潮见岛经营 · 首单门槛、共同钱袋、真实客路留货、到账与存档重放',()=>{
  const gate=new CoastSession(maintenanceConfig,1);
  const buyTea:CoastAction={tool:'project',order:{kind:'market',action:{kind:'buy',arg:'tea'}}};
  expect(gate.perform(buyTea).ok).toBe(false);
  const island=supplyScene();
  const act=(action:CoastAction)=>{
    const result=island.perform(action);
    if(!result.ok)throw Error(result.error);
  };
  const walk=(tile:Tile,range:number)=>{
    const path=approach(island.view,island.position,tile,range);
    if(!path)throw Error('通路不应被摊车堵住');
    for(const next of path){
      const start=island.position,n=Math.ceil(gap(start,next)/.08);
      for(let i=1;i<=n;i++){
        const p=offset(start,sub(next,start),i/n);
        expect(island.move(p.x,p.z)).toBe(true);
      }
    }
  };
  const before=island.view.money.cashMon;
  act(buyTea);
  const cart=()=>island.view.market!.carts[0];
  expect(island.view.marketSite!.traffic).toContain(cart().front);
  expect(island.view.buildings.map(t=>t.i)).toContain(cart().id);
  for(const cmd of ['pour0','pour0','pour0','makeTea'])
    act({tool:'project',order:{kind:'market',action:marketOrder('mk-craft:'+cmd+':1')!}});
  expect(island.view.money.cashMon).toBe(before-108-4);
  for(let i=0;i<3;i++){
    const spring=island.view.source!,door=island.view.pools[0].door!;
    walk(spring,1.7);act({tool:'bucket',tile:spring});
    walk(door.dry,0);act({tool:'bucket',tile:door.water});
    island.step();
  }
  act({tool:'brush',tile:island.view.pools[0].door!.water,care:'open'});
  let held=false;
  for(let t=0;t<220&&cart().sold===0;t++){
    const cash=island.view.money.cashMon;
    island.step();
    if(cart().reserved)held=true;
    if(cart().sold){
      const bath=island.view.receipts.filter(r=>r.tick===island.view.tick).reduce((n,r)=>n+r.amount,0);
      expect(island.view.money.cashMon-cash).toBe(8+bath);
    }
  }
  expect(held).toBe(true);
  expect(cart().sold).toBe(1);
  expect(island.view.market!.handTea).toBe(true);
  const restored=CoastSession.restore(maintenanceConfig,JSON.parse(JSON.stringify(island.save())));
  expect(restored.view.market).toEqual(island.view.market);
  expect(restored.view.money).toEqual(island.view.money);
},20000);
