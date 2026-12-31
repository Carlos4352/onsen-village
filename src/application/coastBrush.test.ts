import {describe,expect,it} from 'vitest';
import {aim} from '../app/coastField';
import {maintenanceScene} from '../app/coastMaintenanceScene';
import {supplyScene} from '../app/coastSupplyScene';
import {maintenanceConfig as config,terraceConfig} from '../content/load';
import {patchCount} from '../domain/coastMaintenance';
import {brushReach,washStanding} from '../domain/coastWashFloor';
import {gap,offset,sub} from '../domain/quadGrid';
import {brushContact,BrushDrag} from './coastBrush';
import {approach,CoastSession} from './coastSession';
import type {CareOp} from '../domain/coastMaintenance';
import type {Vec2} from '../domain/types';

const r=config.maintenance;
const care=(session:CoastSession,op:CareOp,patch?:number)=>session.perform({
  tool:'brush',tile:session.view.pools[0].door!.water,care:op,patch
});
function walk(app:CoastSession,path?:Vec2[]){
  if(!path)throw Error('没有路径');
  for(const p of path){
    const start=app.position,steps=Math.ceil(gap(start,p)/.08);
    for(let i=1;i<=steps;i++){
      const at=offset(start,sub(p,start),i/steps);
      expect(app.move(at.x,at.z)).toBe(true);
    }
  }
}
function tick(app:CoastSession,n:number){for(let i=0;i<n;i++)app.step();}
function enter(){
  const app=maintenanceScene();
  expect(care(app,'drain').ok).toBe(true);
  tick(app,10);
  expect(care(app,'enter').ok).toBe(true);
  return app;
}

describe('手动换水 · 三层台地',()=>{
  it('地图 1 在中层砌池，四张真账单挂红牌，排栓不清污，停排和读档守恒',()=>{
    const s=maintenanceScene(),v=s.view;
    expect(v).toMatchObject({paid:4,bucketCapacity:250,bucket:0,wastewater:0});
    expect(v.pools[0]).toMatchObject({baseY:.8,volume:750,dirty:100,busy:false,
      maintenance:{plate:'red',actual:100,reserved:100,next:'drain'}});
    expect(s.save()).toMatchObject({version:4,layout:'slopes'});
    expect(()=>CoastSession.restore(terraceConfig,s.save())).toThrow();
    const before=s.save();
    s.setView('map');
    expect(care(s,'drain').ok).toBe(false);
    expect(s.save()).toEqual(before);
    s.setView('first');
    expect(care(s,'scrub',0).ok).toBe(false);
    expect(care(s,'drain').ok).toBe(true);
    tick(s,9);
    expect(s.view.pools[0]).toMatchObject({volume:75,dirty:100,maintenance:{patches:[]}});
    expect(care(s,'enter').ok).toBe(false);
    expect(care(s,'pause').ok).toBe(true);
    const saved=s.save();
    const a=CoastSession.restore(config,saved);a.setView('first');
    tick(a,12);
    expect(a.view.pools[0].volume).toBe(75);
    expect(care(a,'seal').ok).toBe(false);
    expect(care(a,'drain').ok).toBe(true);
    a.step();
    expect(a.view.wastewater).toBe(750);
    expect(a.view.waterway!.stored).toBeGreaterThan(0);
    expect(a.view.drawn).toBeCloseTo(a.view.reserve+a.view.spill+a.view.wastewater+a.view.waterway!.stored,7);
    expect(a.view.pools[0].maintenance).toMatchObject({remaining:3,actual:100,drainOpen:true});
    expect(care(a,'scrub',0).ok).toBe(false);
    expect(care(a,'seal').ok).toBe(false);
    expect(a.view.receipts).toEqual(v.receipts);
  });

  it('按梯下池，逐片对准、保留已刷层数，检修中不能灌水、改岸或走出池壁',()=>{
    const s=enter(),p=s.inside!,m=p.maintenance!;
    expect(s.view.grid.at(s.position)).toEqual(p.door!.water);
    expect(s.move(0,0)).toBe(false);
    const tile=p.door!.water;
    for(const tool of ['bucket','entry','erase','build'] as const)expect(s.perform({tool,tile}).ok).toBe(false);
    expect(care(s,'seal').ok).toBe(false);
    s.setView('map');
    expect(care(s,'scrub',0).ok).toBe(false);
    s.setView('first');
    for(const patch of m.patches){
      expect(washStanding(m.floor!,patch.stand)).toBe(true);
      expect(brushReach(m.floor!,patch.stand,patch.point,patch.y,p.baseY)).toBeUndefined();
      const y=p.baseY-.5+1.48;
      const {yaw,pitch}=aim(patch.stand,patch.point,y-patch.y);
      const hit=brushContact(p,{...patch.stand,y},yaw,pitch);
      expect(hit?.id).toBe(patch.id);
      expect(hit?.error).toBeUndefined();
    }
    expect(care(s,'scrub',0).ok).toBe(true);
    expect(s.inside?.dirty).toBe(100);
    expect(care(s,'exit').ok).toBe(true);
    expect(s.view.tech).toMatchObject({paid:true,poured:true,reopened:false,cycles:[]});
    expect(care(s,'seal').ok).toBe(false);
    expect(care(s,'enter').ok).toBe(true);
    const a=CoastSession.restore(config,{...s.save(),position:{x:-100,z:-100}});
    expect(a.position).toEqual(m.foot);a.setView('first');
    expect(a.inside?.maintenance?.patches[0].layers).toBe(1);
    expect(care(a,'scrub',0).ok).toBe(true);
    expect(care(a,'scrub',0).ok).toBe(false);
    expect(a.inside?.dirty).toBeCloseTo(200/3);
    for(const patch of m.patches.slice(1)){
      walk(a,a.washApproach(a.inside!.maintenance!.patches[patch.id].stand));
      for(let n=0;n<2;n++)expect(care(a,'scrub',patch.id).ok).toBe(true);
    }
    expect(a.inside?.dirty).toBe(0);
    expect(a.view.tech.cycles).toEqual([{pool:p.id,stage:'washed'}]);
    expect(care(a,'seal').ok).toBe(false);
    walk(a,a.washApproach(a.inside!.maintenance!.foot!));
    expect(care(a,'exit').ok).toBe(true);
    expect(a.view.tech.cycles).toEqual([{pool:p.id,stage:'out'}]);
    expect(care(a,'seal').ok).toBe(true);
    expect(a.view.tech.cycles).toEqual([{pool:p.id,stage:'sealed'}]);
    expect(care(a,'open').ok).toBe(false);
    tick(a,30);
    expect(a.view.pools[0].volume).toBe(0);
    for(let n=1;n<=3;n++){
      walk(a,approach(a.view,a.position,a.view.source!,1.7));
      expect(a.perform({tool:'bucket',tile:a.view.source!}).ok).toBe(true);
      walk(a,approach(a.view,a.position,p.door!.dry,0));
      expect(a.perform({tool:'bucket',tile}).ok).toBe(true);
      expect(a.view.pools[0].volume).toBe(n*250);
      if(n<3)expect(care(a,'open').ok).toBe(false);
      expect(a.view.tech).toMatchObject({reopened:false,cycles:[{pool:p.id,stage:'refilled'}]});
      a.step();
    }
    expect(a.view.paid).toBe(4);
    expect(a.view.pools[0].maintenance?.plate).toBe('closed');
    expect(care(a,'open').ok).toBe(true);
    const reload=CoastSession.restore(config,a.save());
    expect(reload.view.tech).toMatchObject({reopened:true,cycles:[],pipeLock:undefined});
    expect(reload.view.tech).toEqual(a.view.tech);
    expect(reload.view.pools[0].maintenance).toEqual(a.view.pools[0].maintenance);
    expect(reload.view.waterway).toEqual(a.view.waterway);
    expect(reload.view.drawn).toBeCloseTo(750+750+reload.view.reserve+reload.view.spill+reload.view.waterway!.stored,7);
    expect(reload.view.money).toEqual(s.view.money);
    tick(reload,28);
    expect(reload.view.paid).toBe(5);
  });

  it('手动复业后可在池内换双面刷和伸柄刷，读档保留刷程与清洗进度',()=>{
    const s=supplyScene(),pool=()=>s.view.pools[0];
    for(let i=0;i<3;i++){
      tick(s,6);
      walk(s,approach(s.view,s.position,s.view.source!,1.7));
      expect(s.perform({tool:'bucket',tile:s.view.source!}).ok).toBe(true);
      walk(s,approach(s.view,s.position,pool().door!.dry,0));
      expect(s.perform({tool:'bucket',tile:pool().door!.water}).ok).toBe(true);
    }
    expect(care(s,'open').ok).toBe(true);
    for(let i=0;i<250&&(pool().maintenance!.plate!=='red'||pool().busy);i++)s.step();
    expect(care(s,'drain').ok).toBe(true);
    tick(s,10);
    expect(care(s,'enter').ok).toBe(true);
    expect(s.inside?.maintenance).toMatchObject({doubleBrush:false,floor:{reach:1.5}});
    const cash=s.view.money.cashMon;
    const buy=(id:'double'|'long')=>s.perform({tool:'project',order:{kind:'buy',id}});
    for(const id of ['double','long'] as const){
      expect(buy(id).ok).toBe(true);
      expect(buy(id).ok).toBe(false);
    }
    expect(s.view.money.cashMon).toBe(cash-96);
    expect(care(s,'scrub',0).ok).toBe(true);
    expect(care(s,'scrub',0).ok).toBe(false);
    const restored=CoastSession.restore(config,s.save());
    expect(restored.inside?.maintenance).toMatchObject({doubleBrush:true,floor:{reach:2.2}});
    expect(restored.inside?.maintenance?.patches.map(p=>p.layers)).toEqual([0,2,2]);
    expect(restored.view.money).toEqual(s.view.money);
    expect(restored.view.tech).toEqual(s.view.tech);
  });

  it('污片数量以排空时的湿面积和初始污量为准，基础刷每片需要两笔',()=>{
    expect([patchCount(2,0,r),patchCount(1.72,25,r),patchCount(3.66,25,r),
      patchCount(3.66,120,r),patchCount(200,150,r)]).toEqual([0,3,4,5,8]);
    expect(r.strokesPerPatch).toBe(2);
  });

  it('松手前的游戏时间与刷程无关，短按、越界和换片不计，长按不连发',()=>{
    const start={u:0,v:0,id:1},end={...start,u:.12};
    const drag=new BrushDrag(1,start,0,r);
    drag.sample(end);
    expect(drag.finish(349).error).toBeTruthy();
    expect(drag.finish(350)).toEqual({patch:1});
    const still=new BrushDrag(1,start,0,r);
    expect(still.finish(60000).error).toBeTruthy();
    for(const point of [undefined,{...end,id:2},{...end,error:'隔墙'}]){
      const chain=new BrushDrag(1,start,0,r);
      chain.sample(end);chain.sample(point);chain.sample(start);
      expect(chain.finish(1000).error).toBeTruthy();
    }
  });
});
