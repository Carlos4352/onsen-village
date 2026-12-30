import {expect,it} from 'vitest';
import {coastConfig,terraceConfig as config} from '../content/load';
import {approach,CoastSession,walkable} from '../application/coastSession';
import {constructionPreview,constructionSite,proposeRoad,type CoastAction} from './coast';
import {baseY,islandElevations,surfaceY,terraceStepM} from './coastElevation';
import {coastGrid} from './dualIsland';
import {same} from './tilemap';
import {standingPoint} from './quadGrid';
import type {Tile} from './types';

const tile=(i:number)=>({i,j:0});
const act=(app:CoastSession,a:CoastAction)=>{
  const result=app.perform(a);
  if(!result.ok)throw Error(a.tool+' · '+result.error);
};
const dig=(app:CoastSession,t:Tile,n:number)=>{
  for(let i=0;i<n;i++)act(app,{tool:'dig',tile:t});
};
const opened=()=>{
  const app=new CoastSession(config,1);
  dig(app,tile(268),4);
  expect(app.view.source).toEqual(tile(268));
  return app;
};

it('按种子重建台地，共边至多一级，探区同高并留有避开车站的出海路',()=>{
  for(const seed of [...Array.from({length:32},(_,i)=>i),0xffffffff]){
    const g=coastGrid(seed,config.coast.grid),h=islandElevations(g);
    expect(h).toHaveLength(g.cells.length);
    expect(h).toEqual(islandElevations(g));
    expect(Math.max(...h)).toBe(1.5);
    expect(Math.min(...h)).toBe(0);
    for(const q of g.cells){
      if(h[q.id.i]%terraceStepM!==0||g.adjacent(q.id).some(t=>Math.abs(h[q.id.i]-h[t.i])>terraceStepM))
        throw Error('未按共边分层 · 地图 '+seed+' 地块 '+q.id.i);
    }
    for(const t of [g.station,...g.adjacent(g.station),...g.survey])expect(h[t.i]).toBe(0);
    const queue=[g.survey[0]],seen=new Set([queue[0].i]);
    for(const t of queue)for(const next of g.adjacent(t)){
      if(h[next.i]||same(next,g.station)||seen.has(next.i))continue;
      seen.add(next.i);queue.push(next);
    }
    expect(g.survey.every(t=>seen.has(t.i))).toBe(true);
    expect(queue.some(t=>g.cell(t).fan!.boundary)).toBe(true);
  }
},30000);

it('台地不计入人工挖深。浅坑能进，深坑避让，回填恢复原高',()=>{
  const app=new CoastSession(config,1),t=tile(123),q=app.view.grid.cell(t);
  expect(app.view.holes).toHaveLength(0);
  expect(app.view.source).toBeUndefined();
  expect(app.save()).toMatchObject({layout:'terraces',actions:[]});
  expect(baseY(app.view,t)).toBe(1.5);
  app.setView('first');
  const p=standingPoint(q);
  expect(app.move(p.x,p.z)).toBe(true);
  for(let n=1;n<=3;n++){
    dig(app,t,1);
    expect(app.view.holes).toMatchObject([{...t,height:-.25*n}]);
    expect(surfaceY(app.view,t)).toBe(1.5-.25*n);
    expect(walkable(app.view)(t)).toBe(n<=2);
    expect(walkable(app.view)(app.view.grid.at(app.position))).toBe(true);
  }
  expect(app.view.source).toBeUndefined();
  act(app,{tool:'erase',tile:t});
  expect(surfaceY(app.view,t)).toBe(1.5);
  expect(app.view.holes).toHaveLength(0);
  expect(CoastSession.restore(config,app.save()).view).toEqual(app.view);
});

it('预览、施工和手动梯位遵守同样的高差边界，拒绝后不改变水量或记录',()=>{
  const app=opened(),hill=tile(123),lower=tile(121),lone=tile(3);
  expect(constructionPreview(app.view,lone)).toBeUndefined();
  expect(constructionSite(app.view,lone)?.warning).toContain('同高');
  dig(app,lone,2);
  expect(app.perform({tool:'build',tile:lone})).toMatchObject({ok:false,error:expect.stringContaining('同高')});
  dig(app,hill,2);
  expect(constructionPreview(app.view,hill)).toBeDefined();
  act(app,{tool:'build',tile:hill});
  const {grid}=app.view,p=app.view.pools[0];
  expect(p.door?.dry).toEqual(tile(209));
  expect(p.candidates.every(d=>baseY(app.view,d.dry)===p.baseY)).toBe(true);
  const side=grid.cell(hill).sides.findIndex(t=>t&&same(t,lower));
  expect(side).toBeGreaterThanOrEqual(0);
  dig(app,lower,2);
  const saved=app.save();
  expect(app.perform({tool:'entry',tile:hill,side})).toMatchObject({ok:false,error:expect.stringContaining('同高')});
  expect(constructionPreview(app.view,lower)).toBeUndefined();
  expect(app.perform({tool:'build',tile:lower})).toMatchObject({ok:false,error:expect.stringContaining('高差')});
  expect(app.save()).toEqual(saved);
  expect(app.view.pools).toEqual([p]);
});

it('高地池按实面积计水，站台取道登顶，灵客来回和入账都可重放',()=>{
  const app=opened(),{grid,source}=app.view,hill=tile(123);
  const go=(target:Tile)=>{
    const path=approach(app.view,app.position,target,app.reach);
    expect(path).toBeDefined();
    for(const {x,z} of path!)expect(app.move(x,z)).toBe(true);
    expect(app.tooFar(target)).toBe(false);
  };
  app.setView('first');
  go(hill);dig(app,hill,2);
  app.setView('map');
  act(app,{tool:'build',tile:hill});
  const pool=app.view.pools[0];
  expect(pool).toMatchObject({volume:0,capacity:Math.floor(grid.cell(hill).area*500),baseY:1.5,surfaceY:1});
  const road=proposeRoad(app.view,pool);
  expect(new Set(road.map(t=>baseY(app.view,t))).size).toBe(7);
  for(const t of road.slice(1))act(app,{tool:'road',tile:t});
  expect(app.view.pools[0].route).toEqual(road);
  app.setView('first');
  for(const t of [source!,hill]){
    go(t);act(app,{tool:'bucket',tile:t});
  }
  const bath=app.view.pools[0];
  expect(bath.status).toBe('ready');
  expect(bath.volume).toBe(app.view.bucketCapacity);
  expect(surfaceY(app.view,hill)).toBeCloseTo(1+bath.volume/1000/grid.cell(hill).area);
  const stages=new Set<string>();
  for(let i=0;i<200&&!app.view.departed;i++){
    app.step();
    const guest=app.view.guests.find(g=>g.number===1);
    if(guest)stages.add(guest.stage);
  }
  expect([...stages]).toEqual(['waiting','walking','bathing','returning','boarding']);
  expect(app.view.paid).toBeGreaterThan(0);
  expect(app.view.departed).toBeGreaterThan(0);
  const {drawn,spill,reserve,bucket,pools}=app.view;
  expect(drawn).toBe(spill+reserve+bucket+pools[0].volume);
  const saved=app.save();
  expect(CoastSession.restore(config,structuredClone(saved)).view).toEqual(app.view);
  expect(()=>CoastSession.restore(config,{...saved,layout:undefined})).toThrow('地块编号');
});

it('固定样地和旧编号布局不把原有坑口叠加到台地上',()=>{
  for(const app of [new CoastSession(config,1,true),new CoastSession(coastConfig,1)]){
    expect(app.view.elevations).toEqual([]);
    expect(baseY(app.view,app.view.station)).toBe(0);
  }
});
