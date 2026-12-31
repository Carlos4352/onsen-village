import {expect,it} from 'vitest';
import {maintenanceScene} from '../app/coastMaintenanceScene';
import {maintenanceConfig,terraceConfig} from '../content/load';
import {offset,sub,unit,gap} from '../domain/quadGrid';
import {approach,CoastSession} from './coastSession';
import type {Vec2} from '../domain/types';
import type {CareOp} from '../domain/coastMaintenance';

function toward(s:CoastSession,point:Vec2,manual=true){
  const from=s.position,steps=Math.ceil(gap(from,point)/.067);
  for(let i=1;i<=steps;i++){
    const next=offset(from,sub(point,from),i/steps);
    if(!s.move(next.x,next.z,manual))return false;
  }
  return true;
}
function act(s:CoastSession,care:CareOp){
  return s.perform({tool:'brush',care,tile:s.view.pools[0].door!.water});
}

it('沿同高岸直接涉水，从另一边走出并原路返回，水位、客单、污量和桶水均不变',()=>{
  const s=maintenanceScene(),p=s.view.pools[0],{grid}=s.view;
  const bank=s.position,center=grid.center(p.door!.water);
  const other=grid.center(grid.cells[240].id);
  for(const point of approach(s.view,s.position,s.view.source!,1.7)!)expect(toward(s,point,false)).toBe(true);
  expect(s.perform({tool:'bucket',tile:s.view.source!}).ok).toBe(true);
  expect(s.view.bucket).toBe(250);
  for(const point of approach(s.view,s.position,p.door!.dry,0)!)expect(toward(s,point,false)).toBe(true);
  const state=()=>[s.view.bucket,s.view.paid,s.view.money,s.view.pools[0].volume,s.view.pools[0].dirty];
  const before=state();
  expect(act(s,'walkIn').ok).toBe(false);
  expect(s.move(center.x,center.z)).toBe(false);
  expect(toward(s,center,false)).toBe(false);
  expect(s.inside).toBeUndefined();
  expect(toward(s,center)).toBe(true);
  expect(s.inside?.id).toBe(p.id);
  expect(s.bathHeight).toBeCloseTo(.30,5);
  expect(p.surfaceY).toBeGreaterThan(s.bathHeight!+.4);
  for(const care of ['open','close','drain','scrub','seal'] as const)expect(act(s,care).ok).toBe(false);
  for(const tool of ['dig','bucket','entry','erase','build'] as const)
    expect(s.perform({tool,tile:p.door!.water}).ok).toBe(false);
  s.setView('map');
  expect(toward(s,other)).toBe(false);
  expect(act(s,'exit').ok).toBe(false);
  s.setView('first');
  expect(toward(s,other)).toBe(true);
  expect(s.inside).toBeUndefined();
  expect(toward(s,center)).toBe(true);
  expect(s.inside?.id).toBe(p.id);
  expect(toward(s,bank)).toBe(true);
  expect(s.inside).toBeUndefined();
  expect(s.save().actions.slice(-4).map(a=>a.action.tool==='brush'&&a.action.care))
    .toEqual(['walkIn','exit','walkIn','exit']);
  expect(state()).toEqual(before);
});

it('营业时店主一直在水里，四位客人的积垢和回款与店主留在岸上时一致',()=>{
  const reference=maintenanceScene(),journal=reference.save();
  const opened=journal.actions.at(-1)!;
  expect(opened.action).toMatchObject({tool:'brush',care:'open'});
  const s=CoastSession.restore(maintenanceConfig,{...journal,tick:opened.tick});
  s.setView('first');
  const bank=s.position,door=s.view.pools[0].door!;
  expect(s.view.paid).toBe(0);
  expect(toward(s,s.view.grid.center(door.water))).toBe(true);
  while(s.view.tick<journal.tick)s.step();
  expect(s.inside?.maintenance).toMatchObject({plate:'red',actual:100,reserved:100});
  expect(s.view.receipts).toEqual(reference.view.receipts);
  expect(s.view.money).toEqual(reference.view.money);
  expect(s.view.paid).toBe(4);
  expect(toward(s,bank)).toBe(true);
  expect(s.view.pools[0].maintenance).toEqual(reference.view.pools[0].maintenance);
});

it('同高岸边新建的药圃也阻挡上岸，回到空岸仍能走出',()=>{
  const s=maintenanceScene(),{grid}=s.view,bank=s.position,water=s.view.pools[0].door!.water;
  const plot=grid.cells[240].id;
  expect(s.perform({tool:'project',order:{kind:'market',action:{kind:'buy',arg:'garden',id:plot.i}}}).ok).toBe(true);
  expect(s.view.buildings).toContainEqual(plot);
  expect(toward(s,grid.center(water))).toBe(true);
  const actions=s.save().actions;
  expect(toward(s,grid.center(plot))).toBe(false);
  expect(s.inside).toBeDefined();
  expect(grid.at(s.position)).toEqual(water);
  expect(s.save().actions).toEqual(actions);
  expect(toward(s,bank)).toBe(true);
  expect(s.inside).toBeUndefined();
});

it('涉水存档可续走，坡道侧和低层断崖不能穿出，回梯口仍可按键离开',()=>{
  const s=maintenanceScene(),{grid}=s.view,p=s.view.pools[0],center=grid.center(p.door!.water);
  expect(toward(s,center)).toBe(true);
  const save=s.save();
  for(const id of [113,178]){
    const session=CoastSession.restore(maintenanceConfig,save);
    session.setView('first');
    expect(session.position).toEqual(center);
    expect(session.inside?.volume).toBe(750);
    expect(toward(session,grid.center(grid.cells[id].id))).toBe(false);
    expect(session.inside?.id).toBe(p.id);
    const path=session.washApproach(session.inside!.maintenance!.foot!);
    expect(path).toBeDefined();
    for(const pos of path!)expect(toward(session,pos,false)).toBe(true);
    expect(act(session,'exit').ok).toBe(true);
    expect(session.inside).toBeUndefined();
  }
});

it('排水中和暂停时不能跨入，排空后走入、刷半片、走出和重载均保留笔数',()=>{
  const s=maintenanceScene(),{grid}=s.view,p=s.view.pools[0],center=grid.center(p.door!.water),bank=s.position;
  expect(act(s,'drain').ok).toBe(true);
  expect(toward(s,center)).toBe(false);
  for(let i=0;i<9;i++)s.step();
  expect(act(s,'pause').ok).toBe(true);
  expect(toward(s,center)).toBe(false);
  expect(act(s,'drain').ok).toBe(true);
  s.step();
  expect(toward(s,p.maintenance!.foot!)).toBe(true);
  expect(s.perform({tool:'brush',tile:p.door!.water,care:'scrub',patch:0}).ok).toBe(true);
  expect(toward(s,bank)).toBe(true);
  const reloaded=CoastSession.restore(maintenanceConfig,s.save());
  reloaded.setView('first');
  expect(reloaded.inside).toBeUndefined();
  expect(reloaded.view.pools[0].maintenance?.patches[0].layers).toBe(1);
  expect(act(reloaded,'seal').ok).toBe(false);
  expect(toward(reloaded,center)).toBe(true);
  expect(reloaded.inside?.maintenance?.patches[0].layers).toBe(1);
});

it('原经营档仍按原先池岸碰撞，空岸不能借转向跳过水池',()=>{
  const s=new CoastSession(terraceConfig,1),{grid}=s.view,tile=grid.cells[268].id;
  for(let i=0;i<4;i++)expect(s.perform({tool:'dig',tile}).ok).toBe(true);
  expect(s.perform({tool:'build',tile}).ok).toBe(true);
  const p=s.view.pools[0],dry=grid.center(p.door!.dry);
  const reloaded=CoastSession.restore(terraceConfig,{...s.save(),position:dry});
  reloaded.setView('first');
  expect(toward(reloaded,grid.center(tile))).toBe(false);
  expect(reloaded.inside).toBeUndefined();
  const dir=unit(sub(grid.center(tile),dry));
  expect(reloaded.move(dry.x+dir.x*.1,dry.z+dir.z*.1)).toBe(true);
});
