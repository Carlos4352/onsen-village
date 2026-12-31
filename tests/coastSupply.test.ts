import {describe,expect,it} from 'vitest';
import {supplyScene} from '../src/app/coastSupplyScene';
import {CoastSession} from '../src/application/coastSession';
import {maintenanceConfig,terraceConfig} from '../src/content/load';
import {proposeRoad} from '../src/domain/coast';
import {maintenanceScene} from '../src/app/coastMaintenanceScene';
import type {SupplyOrder} from '../src/domain/coastSupply';
import {tracePipe,pipeQuote,commissionSite} from '../src/domain/supplyRoute';

function project(s:CoastSession,order:SupplyOrder){
  const r=s.perform({tool:'project',order});
  if(!r.ok)throw Error(r.error);
  return r.value;
}
function quote(app:CoastSession){
  const v=app.view,src=v.source!.i,pool=v.pools[0].id;
  const path=tracePipe(v,src,pool);
  const plan={source:src,pool,path};
  const q=pipeQuote(v,v.supply!,plan);
  if(!q.ok)throw Error(q.error);
  return {plan,...q};
}
function checkBalance(app:CoastSession){
  const v=app.view;
  const inventory=v.supply!.buckets.reduce((n,b)=>n+b.liters,0);
  expect(v.drawn).toBeCloseTo(v.reserve+inventory+v.supply!.migration+v.spill+v.wastewater+v.waterway!.stored+
    v.pools.reduce((n,p)=>n+p.volume,0),5);
}
describe('潮见岛水务',()=>{
  it('动身后才装或拆净水器，对已派客和旧污无效，下一位按新状态计污，读档不改预约',()=>{
    const s=supplyScene(),{plan,stamp}=quote(s),pool=plan.pool;
    const bath=()=>s.view.pools[0];
    const until=(test:()=>boolean)=>{
      for(let i=0;i<180&&!test();i++)s.step();
      expect(test()).toBe(true);
    };
    project(s,{kind:'lay',plan,stamp});
    project(s,{kind:'start',pool,target:'minimum'});
    until(()=>!s.view.supply!.lines[0].running);
    expect(s.perform({tool:'brush',tile:bath().door!.water,care:'open'}).ok).toBe(true);
    const reserved=()=>bath().maintenance!.reserved;
    until(()=>reserved()===25);
    const before=s.view.money.cashMon;
    project(s,{kind:'filter',pool});
    expect(s.view.money.cashMon).toBe(before-168);
    expect(reserved()).toBe(25);
    expect(s.perform({tool:'project',order:{kind:'filter',pool}}).ok).toBe(false);
    until(()=>reserved()===45);
    const dirt=bath().dirty;
    project(s,{kind:'unfilter',pool});
    expect(reserved()).toBe(45);
    expect(bath().dirty).toBe(dirt);
    expect(s.view.supply?.inventory.filters).toBe(1);
    const restored=CoastSession.restore(maintenanceConfig,JSON.parse(JSON.stringify(s.save())));
    until(()=>reserved()===70);
    until(()=>bath().dirty===70);
    while(restored.view.tick<s.view.tick)restored.step();
    expect(restored.view.pools[0].maintenance).toEqual(bath().maintenance);
    expect(restored.view.pools[0].dirty).toBe(70);
    expect(restored.view.receipts).toEqual(s.view.receipts);
    const balance=s.view.money.cashMon;
    project(s,{kind:'filter',pool});
    expect(s.view.supply?.inventory.filters).toBe(0);
    expect(s.view.money.cashMon).toBe(balance);
    expect(bath().dirty).toBe(70);
    checkBalance(s);
  });
  it('真实开店与刷洗解锁设备 · 13 步送 500 升，末步只扣 20，余量守恒，中途读档一致',()=>{
    const s=supplyScene();
    const {plan,stamp,cost}=quote(s);
    expect(cost).toBe(260);
    const pool=plan.pool;
    expect(s.view.tech).toMatchObject({poured:true,reopened:true});
    expect(s.view.reserve).toBe(500);
    const before=s.view.money.cashMon;
    project(s,{kind:'lay',plan,stamp});
    project(s,{kind:'filter',pool});
    expect(s.view.money.cashMon).toBe(before-cost-168);
    project(s,{kind:'start',pool,target:500});
    checkBalance(s);
    for(let i=0;i<7;i++){s.step();checkBalance(s);}
    const restored=CoastSession.restore(maintenanceConfig,s.save());
    for(let i=0;i<6;i++){s.step();restored.step();checkBalance(s);}
    expect(s.view.supply).toEqual(restored.view.supply);
    expect(s.view.reserve).toBe(390);
    expect(s.view.supply!.lines[0]).toMatchObject({running:false,flow:20,delivered:500});
    expect(s.view.pools[0]).toMatchObject({volume:500,mix:{temperature:41},maintenance:{stage:'filling'}});
    s.step();
    expect(s.view.supply!.lines[0].flow).toBe(0);
    expect(s.view.pools[0].volume).toBe(500);
  });
  it('三版原岛的泉眼池保留实际水量，原件可回读，拒绝把暖雾迁到错误的格子',()=>{
    const s=new CoastSession(terraceConfig,1);
    const tile=s.view.grid.cells[268].id;
    for(let i=0;i<4;i++)expect(s.perform({tool:'dig',tile}).ok).toBe(true);
    expect(s.perform({tool:'build',tile}).ok).toBe(true);
    for(const t of proposeRoad(s.view,s.view.pools[0]).slice(1))expect(s.perform({tool:'road',tile:t}).ok).toBe(true);
    for(let i=0;i<300&&!s.view.paid;i++)s.step();
    expect(s.view.paid).toBe(1);
    const before=s.view,copy=s.save(),outcrop=commissionSite(before);
    expect(outcrop).toBeDefined();expect(outcrop).not.toBe(tile.i);
    expect(s.perform({tool:'project',order:{kind:'commission',outcrop:tile.i}}).ok).toBe(false);
    expect(s.view.maintenance).toBeUndefined();expect(s.save()).toEqual(copy);
    project(s,{kind:'commission',outcrop});
    expect(s.view.source?.i).toBe(outcrop);
    expect(s.view.bucketCapacity).toBe(250);
    expect(s.view.pools[0]).toMatchObject({id:before.pools[0].id,source:false,volume:before.pools[0].volume,dirty:25});
    expect(s.view.money).toEqual(before.money);
    checkBalance(s);
    for(let i=0;i<60;i++){s.step();checkBalance(s);}
    expect(s.save().version).toBe(3);
    const again=CoastSession.restore(terraceConfig,JSON.parse(JSON.stringify(s.save())));
    expect(again.view.supply).toEqual(s.view.supply);
    expect(again.view.money).toEqual(s.view.money);
    expect(CoastSession.restore(terraceConfig,copy).view.pools[0].source).toBe(true);
  });
  it('已有红牌池保留逐桶里程碑，不能以净水器绕过下池复业',()=>{
    const s=maintenanceScene(),pool=s.view.pools[0].id;
    project(s,{kind:'commission'});
    expect(s.view.tech).toMatchObject({paid:true,poured:true,reopened:false});
    const money=s.view.money.cashMon;
    for(const order of [{kind:'filter',pool},{kind:'buy',id:'double'},{kind:'buy',id:'long'}] as const)
      expect(s.perform({tool:'project',order}).ok).toBe(false);
    expect(s.view.money.cashMon).toBe(money);
    project(s,{kind:'buy',id:'bucket'});
    expect(s.view.bucketCapacity).toBe(500);
    const restored=CoastSession.restore(maintenanceConfig,s.save());
    expect(restored.view.pools[0].maintenance?.plate).toBe('red');
    expect(restored.view.money.cashMon).toBe(money-90);
    expect(restored.view.bucketCapacity).toBe(500);
  });
  it('开阀中直接走入浴池暂停供水，出池不自动重启；只能在现场取下装置',()=>{
    const s=supplyScene(),q=quote(s),pool=q.plan.pool;
    project(s,{kind:'lay',plan:q.plan,stamp:q.stamp});
    project(s,{kind:'filter',pool});
    project(s,{kind:'start',pool,target:'full'});
    s.step();
    const v=s.view,door=v.pools[0].door!;
    const dest=v.grid.center(door.water);
    const start=s.position;
    for(let i=1;i<=35&&!s.inside;i++)
      s.move(start.x+(dest.x-start.x)*i/35,start.z+(dest.z-start.z)*i/35);
    expect(s.inside).toBeTruthy();
    expect(s.view.supply?.lines[0].running).toBe(false);
    s.step();expect(s.view.pools[0].volume).toBe(40);
    for(let i=1;i<=35&&s.inside;i++){
      const here=s.position;
      s.move(here.x+(start.x-here.x)/(36-i),here.z+(start.z-here.z)/(36-i));
    }
    expect(s.inside).toBeUndefined();
    s.step();expect(s.view.pools[0].volume).toBe(40);
    s.setView('map');
    expect(s.perform({tool:'project',order:{kind:'remove',pool}}).ok).toBe(false);
    expect(s.perform({tool:'project',order:{kind:'unfilter',pool}}).ok).toBe(false);
    s.setView('first');
    project(s,{kind:'remove',pool});project(s,{kind:'unfilter',pool});
    expect(s.view.supply!.inventory).toEqual({pumps:1,pipes:10,filters:1});
  });
});
