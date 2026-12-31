import {it,expect} from 'vitest';
import {maintenanceConfig} from '../src/content/load';
import {CoastSession,approach} from '../src/application/coastSession';
import {supplyScene} from '../src/app/coastSupplyScene';
import {gap,offset,sub} from '../src/domain/quadGrid';
import type {CoastAction} from '../src/domain/coast';
import type {MarketOrder} from '../src/domain/coastMarket';
import type {Tile} from '../src/domain/types';
import {marketOrder} from '../src/ui/coastMarket';

function refill(island:CoastSession,act:(action:CoastAction)=>void){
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
  for(let i=0;i<3;i++){
    const spring=island.view.source!,door=island.view.pools[0].door!;
    walk(spring,1.7);act({tool:'bucket',tile:spring});
    walk(door.dry,0);act({tool:'bucket',tile:door.water});
    island.step();
  }
}

it('潮见岛经营 · 首单门槛、共同钱袋、真实客路留货、到账与存档重放',()=>{
  const gate=new CoastSession(maintenanceConfig,1);
  const buyTea:CoastAction={tool:'project',order:{kind:'market',action:{kind:'buy',arg:'tea'}}};
  expect(gate.perform(buyTea).ok).toBe(false);
  const island=supplyScene();
  const act=(action:CoastAction)=>{
    const result=island.perform(action);
    if(!result.ok)throw Error(result.error);
  };
  const before=island.view.money.cashMon;
  act(buyTea);
  const cart=()=>island.view.market!.carts[0];
  expect(island.view.marketSite!.traffic).toContain(cart().front);
  expect(island.view.buildings.map(t=>t.i)).toContain(cart().id);
  const front=island.view.grid.cells[cart().front!].id;
  const neighbor=island.view.grid.adjacent(front).find(t=>island.view.marketSite!.roads.includes(t.i))!;
  island.setView('map');
  expect(island.perform({tool:'bridge',tile:front}).ok).toBe(false);
  expect(island.perform({tool:'bridge',tile:neighbor,span:[neighbor.i,front.i]}).ok).toBe(false);
  expect(island.view.bridges!.ids).toEqual([]);
  island.setView('first');
  for(const cmd of ['pour0','pour0','pour0','makeTea'])
    act({tool:'project',order:{kind:'market',action:marketOrder('mk-craft:'+cmd+':1')!}});
  expect(island.view.money.cashMon).toBe(before-108-4);
  refill(island,act);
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
  const guest=island.view.market!.trails.find(t=>t.snack==='tea')!.guest;
  const stage=()=>island.view.guests.find(g=>g.number===guest)?.stage;
  for(let i=0;i<25&&stage()==='returning';i++)island.step();
  expect(stage()).toBe('boarding');
  expect(cart().busy).toBe(false);
  act({tool:'project',order:{kind:'market',action:{kind:'pack',arg:'1'}}});
  expect(cart()).toMatchObject({stock:1,sold:1,reserved:0});
  island.setView('map');
  act({tool:'bridge',tile:front});
  const restored=CoastSession.restore(maintenanceConfig,JSON.parse(JSON.stringify(island.save())));
  expect(restored.view.market).toEqual(island.view.market);
  expect(restored.view.money).toEqual(island.view.money);
},20000);

it('连廊来信 · 停招只长药，谢客退份，预约客只付一次浴资和药费，借柜不消费',()=>{
  let s=supplyScene();
  const act=(action:CoastAction)=>{
    const r=s.perform(action);
    if(!r.ok)throw Error(r.error);
  };
  const market=(action:MarketOrder)=>act({tool:'project',order:{kind:'market',action}});
  const care=(care:'open'|'close'|'seal')=>act({tool:'brush',tile:s.view.pools[0].door!.water,care});
  const mail=()=>s.view.mail!;
  const goods=()=>s.view.market!;
  const cart=()=>goods().carts[0];
  const until=(ready:()=>boolean)=>{
    for(let t=0;t<300&&!ready();t++)s.step();
    expect(ready(),mail().note).toBe(true);
  };
  const reload=()=>{
    const restored=CoastSession.restore(maintenanceConfig,JSON.parse(JSON.stringify(s.save())));
    expect(restored.view.market).toEqual(goods());
    expect(restored.view.mail).toEqual(mail());
    expect(restored.view.money).toEqual(s.view.money);
    restored.setView('first');
    s=restored;
  };
  const cash=s.view.money.cashMon,pool=s.view.pools[0].id;
  const tiles=s.view.street!.routes[0].missing;
  expect(tiles).toHaveLength(3);
  act({tool:'project',order:{kind:'street',action:{kind:'roof',tiles}}});
  expect(s.view.street!.routes[0].saved).toBe(1);
  for(const arg of ['tea','herbs','garden'])market({kind:'buy',arg});
  for(const arg of ['pour0','pour0','pour0','makeTea'])market({kind:'craft',arg,id:1});
  for(const arg of ['add1','grind','add0','smell','makeHerb'])market({kind:'craft',arg});
  expect(s.view.money.cashMon).toBe(cash-36-108-120-72-4);
  act({tool:'service'});
  const calendar=mail(),trains=goods().trains;
  refill(s,act);
  until(()=>goods().trains===trains+3);
  expect(goods().beds.map(b=>b.age)).toEqual([3,3]);
  expect(mail()).toEqual(calendar);
  market({kind:'hang',arg:pool,id:1});
  act({tool:'service'});
  until(()=>mail().inbox.includes('mail'));
  const wishes=goods().orders;
  for(const chapter of ['mail','breeze','tea'] as const){
    until(()=>mail().inbox.includes(chapter));
    if(chapter==='breeze'){
      act({tool:'project',order:{kind:'mail',action:{kind:'invite',chapter}}});
      until(()=>mail().ticket?.stage==='waiting');
      const canceled=mail().ticket!.id;
      expect(goods().bags[0].held).toBe(true);
      act({tool:'project',order:{kind:'mail',action:{kind:'cancel'}}});
      expect(goods().bags[0].held).toBe(false);
      expect(s.view.guests.find(g=>g.number===canceled)?.stage).toBe('boarding');
      until(()=>!s.view.guests.some(g=>g.number===canceled));
      expect(s.view.receipts.some(r=>r.number===canceled)).toBe(false);
    }
    const day=mail().day;
    act({tool:'project',order:{kind:'mail',action:{kind:'invite',chapter}}});
    until(()=>mail().ticket?.stage==='waiting');
    expect(mail()).toMatchObject({day:day+1,train:3});
    const ticket=mail().ticket!.id,before=s.view.money.cashMon;
    const visitor=()=>s.view.guests.find(g=>g.number===ticket)!;
    care('open');
    until(()=>visitor()?.stage==='walking'&&visitor().index>1);
    if(chapter==='breeze'){
      expect(goods().bags[0]).toMatchObject({left:2,locked:1,held:false,used:0});
      care('close');
      until(()=>visitor()?.stage==='waiting');
      expect(goods().bags[0]).toMatchObject({left:2,locked:0,held:true,used:0});
      expect(s.view.money.cashMon).toBe(before);
      care('seal');care('open');
      until(()=>visitor()?.stage==='walking');
      reload();
    }
    until(()=>visitor()?.stage==='bathing');
    care('close');
    if(chapter==='tea')expect(cart()).toMatchObject({busy:true,reserved:0,stock:2});
    until(()=>!mail().ticket);
    care('seal');
    const receipt=s.view.receipts.filter(r=>r.number===ticket);
    expect(receipt).toHaveLength(1);
    const fee=chapter==='breeze'?6:0;
    expect(receipt[0].medicineFee??0).toBe(fee);
    expect(s.view.money.cashMon-before).toBe(18+receipt[0].tip+fee);
    expect(mail().gifts.filter(g=>g.chapter===chapter)).toHaveLength(1);
    expect(goods().orders).toEqual(wishes);
    expect(cart()).toMatchObject({sold:0,busy:false,reserved:0,stock:2});
  }
  expect(goods().bags[0]).toMatchObject({used:1,locked:0,held:false,left:2});
  expect(goods().herbSales).toBe(1);
  expect(goods().streetSales).toBe(0);
  reload();
},20000);
