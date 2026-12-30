import {expect,it} from 'vitest';
import {CoastSession,approach,coastKey,dualCoastKey} from '../src/application/coastSession';
import {terrainScene} from '../src/app/coastTerrainScene';
import {coastConfig as legacy} from '../src/content/load';
import {proposeRoad,type CoastAction} from '../src/domain/coast';

const dual={...legacy,coast:{...legacy.coast,grid:{...legacy.coast.grid,quality:'pole-aware-v1' as const}}};
for(const [name,config,other,i] of [['旧格',legacy,dual,69],['对偶格',dual,legacy,268]] as const){
  it(name+'限制现场劳动，俯视保留建造，读档不跨布局',()=>{
    const session=new CoastSession(config,1),tile={i,j:0};
    const tasks:CoastAction[]=[{tool:'dig',tile},{tool:'bucket',tile},
      {tool:'bucket',tile,discard:true},{tool:'brush',tile},{tool:'erase',tile}];
    const blocked=()=>{
      const before=session.save();
      session.setView('map');
      for(const action of tasks)expect(session.perform(action)).toMatchObject({ok:false,error:expect.stringContaining('第一人称')});
      expect(session.save()).toEqual(before);
    };
    blocked();
    session.setView('first');
    for(const action of tasks)expect(session.perform(action)).toMatchObject({ok:false,error:expect.stringContaining('距离过远')});
    const path=approach(session.view,session.position,tile,session.reach)!;
    for(const p of path)expect(session.move(p.x,p.z)).toBe(true);
    expect(session.save().actions).toEqual([]);
    expect(session.perform(tasks[0]).ok).toBe(true);
    expect(session.perform(tasks[4]).ok).toBe(true);
    for(let n=0;n<4;n++)expect(session.perform(tasks[0]).ok).toBe(true);
    expect(session.view.source).toEqual(tile);
    blocked();
    session.setView('first');
    expect(session.perform(tasks[1]).ok).toBe(true);
    expect(session.view.bucket).toBeGreaterThan(0);
    blocked();
    expect(session.perform({tool:'build',tile}).ok).toBe(true);
    blocked();
    session.setView('first');
    expect(session.perform(tasks[1]).ok).toBe(true);
    expect(session.view.pools[0].volume).toBeGreaterThan(0);
    session.setView('map');
    const road=proposeRoad(session.view,session.view.pools[0]);
    expect(road.length).toBeGreaterThan(1);
    for(const t of road.slice(1))expect(session.perform({tool:'road',tile:t}).ok).toBe(true);
    for(let n=0;n<1500&&!session.view.paid;n++)session.step();
    expect(session.view.paid).toBeGreaterThan(0);
    blocked();
    session.setView('first');
    expect(session.perform(tasks[3]).ok).toBe(true);
    const save=session.save();
    expect(CoastSession.restore(config,save).save()).toEqual(save);
    expect(()=>CoastSession.restore(other,save)).toThrow('地块编号不匹配');
    expect(dualCoastKey).not.toBe(coastKey);
  });
}
it('地形验收样地俯视仅额外允许下铲',()=>{
  const session=terrainScene(dual),tile={i:24,j:0};
  session.setView('map');
  expect(session.perform({tool:'dig',tile}).ok).toBe(true);
  for(const tool of ['bucket','erase','brush'] as const)
    expect(session.perform({tool,tile})).toMatchObject({ok:false,error:expect.stringContaining('第一人称')});
});
