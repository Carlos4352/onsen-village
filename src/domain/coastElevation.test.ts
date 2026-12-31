import {expect,it} from 'vitest';
import {coastConfig,terraceConfig as config} from '../content/load';
import {approach,CoastSession,walkable} from '../application/coastSession';
import {constructionPreview,constructionSite,proposeRoad,roadAllowed,roadStroke,roadWork,type CoastAction} from './coast';
import {baseY,canCross,groundY,islandRelief,rampAt,surfaceY,terraceStepM} from './coastElevation';
import {coastGrid} from './dualIsland';
import {same} from './tilemap';
import {crossing,standingPoint} from './quadGrid';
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

it('按种子重建三层台地，从站台走坡道能到全岛，探区有避开车站的平坦出海路',()=>{
  for(const seed of [...Array.from({length:32},(_,i)=>i),0xffffffff]){
    const g=coastGrid(seed,config.coast.grid),relief=islandRelief(g);
    const {elevations:h,ramps}=relief;
    expect(h).toHaveLength(g.cells.length);
    expect(relief).toEqual(islandRelief(g));
    expect(new Set(h.filter((_,i)=>!ramps[i]))).toEqual(new Set([0,.8,1.6]));
    const used=new Set<number>();
    for(const r of ramps)if(r){
      const q=g.cell(r.tile);
      expect(q.fan?.boundary).toBe(false);
      expect(baseY(relief,r.high)-baseY(relief,r.low)).toBeCloseTo(.8);
      expect(groundY(relief,r.tile,q.center)).toBeCloseTo(r.bottom+.4);
      for(const i of q.indices){
        if(used.has(i))throw Error('两坡共顶点 · 地图 '+seed+' 顶点 '+i);
        used.add(i);
      }
      q.sides.forEach((t,i)=>{
        const open=t===r.low||t===r.high;
        expect(canCross(relief,r.tile,t!)).toBe(open);
        expect(canCross(relief,t!,r.tile)).toBe(open);
        // Both halves of a mouth must meet the plain along their whole length.
        if(open)for(const p of [q.points[i],q.points[(i+1)%q.points.length]]){
          expect(groundY(relief,r.tile,p)).toBeCloseTo(baseY(relief,t),8);
        }
      });
    }
    const reachable=new Set([g.station]);
    for(const t of reachable)for(const n of g.adjacent(t))if(canCross(relief,t,n))reachable.add(n);
    expect(reachable.size,'地图 '+seed).toBe(g.cells.length);
    for(const q of g.cells){
      if(h[q.id.i]%terraceStepM!==0||g.adjacent(q.id).some(t=>Math.abs(h[q.id.i]-h[t.i])>terraceStepM))
        throw Error('未按共边分层 · 地图 '+seed+' 地块 '+q.id.i);
    }
    for(const t of [g.station,...g.adjacent(g.station),...g.survey])expect(h[t.i]).toBe(0);
    const queue=[g.survey[0]],seen=new Set([queue[0].i]);
    for(const t of queue)for(const next of g.adjacent(t)){
      if(h[next.i]||ramps[next.i]||same(next,g.station)||seen.has(next.i))continue;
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
  expect(app.save()).toMatchObject({layout:'slopes',actions:[]});
  expect(baseY(app.view,t)).toBe(1.6);
  app.setView('first');
  const path=approach(app.view,app.position,q.id,0)!;
  for(const p of path)expect(app.move(p.x,p.z)).toBe(true);
  for(let n=1;n<=3;n++){
    dig(app,t,1);
    expect(app.view.holes).toMatchObject([{...t,height:-.25*n}]);
    expect(surfaceY(app.view,t)).toBe(1.6-.25*n);
    expect(walkable(app.view)(t)).toBe(n<=2);
    expect(walkable(app.view)(app.view.grid.at(app.position))).toBe(true);
  }
  expect(app.view.source).toBeUndefined();
  act(app,{tool:'erase',tile:t});
  expect(surfaceY(app.view,t)).toBe(1.6);
  expect(app.view.holes).toHaveLength(0);
  expect(CoastSession.restore(config,app.save()).view).toEqual(app.view);
});

it('走过每条坡的两端，坡侧与断崖挡住移动和伸手操作',()=>{
  const app=opened(),v=app.view,{grid}=v;
  const stand=(t:Tile)=>standingPoint(grid.cell(t));
  for(const r of v.ramps){
    if(!r)continue;
    const s=CoastSession.restore(config,{...app.save(),position:stand(r.low)});
    s.setView('first');
    const walk=({x,z}:ReturnType<typeof stand>)=>s.move(x,z);
    const q=grid.cell(r.tile);
    const mouth=(t:Tile)=>crossing(q,q.sides.indexOf(t));
    expect(walk(stand(r.high))).toBe(false);
    expect(s.tooFar(r.high)).toBe(true);
    expect(s.tooFar(r.tile)).toBe(false);
    expect(walk(mouth(r.low))).toBe(true);
    expect(walk(q.center)).toBe(true);
    expect(s.tooFar(r.low)||s.tooFar(r.high)).toBe(false);
    expect(groundY(v,r.tile,s.position)).toBeCloseTo(r.bottom+.4);
    for(const t of grid.adjacent(r.tile).filter(t=>t!==r.low&&t!==r.high)){
      expect(walk(stand(t))).toBe(false);
      expect(s.tooFar(t)).toBe(true);
    }
    expect(walk(mouth(r.high))).toBe(true);
    expect(walk(stand(r.high))).toBe(true);
    expect(s.tooFar(r.tile)).toBe(false);
    expect(walk(q.center)&&walk(stand(r.low))).toBe(true);
  }
  const t=tile(121),from=tile(124);
  const s=CoastSession.restore(config,{...app.save(),position:stand(from)});
  s.setView('first');
  const p=stand(t);
  expect(Math.hypot(p.x-s.position.x,p.z-s.position.z)).toBeLessThan(s.reach);
  expect(s.move(p.x,p.z)).toBe(false);
  expect(s.reachError({tool:'dig',tile:t})).toContain('沿坡道');
  expect(s.perform({tool:'dig',tile:t}).ok).toBe(false);
  const path=approach(s.view,s.position,t,s.reach)!;
  expect(path.some(p=>rampAt(s.view,s.view.grid.at(p)))).toBe(true);
  for(const p of path)expect(s.move(p.x,p.z)).toBe(true);
  expect(s.view.holes.some(h=>same(t,h))).toBe(false);
  dig(s,t,1);
});

it('从出生点出发，按现场小步依次踏过两级坡口，能再走回海边站台',()=>{
  for(const seed of [0,1,7,17,42,0xffffffff]){
    const app=new CoastSession(config,seed),{grid,ramps,station}=app.view;
    app.setView('first');
    const targets=ramps.flatMap(r=>r?[r.low,r.tile,r.high]:[]);
    for(const t of [grid.survey[0],...targets,station]){
      const path=approach(app.view,app.position,t,0)!;
      for(const point of path){
        const from=app.position,dx=point.x-from.x,dz=point.z-from.z;
        const n=Math.ceil(Math.hypot(dx,dz)/.12);
        for(let i=1;i<=n;i++){
          if(!app.move(from.x+dx*i/n,from.z+dz*i/n))throw Error('走近被阻挡 · 地图 '+seed+' 目标 '+t.i);
        }
      }
      expect(grid.at(app.position)).toEqual(t);
      expect(app.tooFar(t)).toBe(false);
    }
  }
},15000);

it('坡道保留给步行和石路，坡侧即使铺满石路也没有接头',()=>{
  const app=opened(),{grid}=app.view;
  const ramp=app.view.ramps.find(r=>r&&r.bottom===0)!,t=ramp.tile;
  const saved=app.save();
  expect(constructionSite(app.view,t)?.warning).toContain('坡道');
  for(const tool of ['dig','build','lamp'] as const)
    expect(app.perform({tool,tile:t})).toMatchObject({ok:false,error:expect.stringContaining('坡道')});
  expect(app.save()).toEqual(saved);
  expect(roadStroke(app.view,ramp.low,ramp.high)).toEqual([ramp.low,t,ramp.high]);
  for(const tile of [t,...grid.adjacent(t)])act(app,{tool:'road',tile});
  const mask=(tile:Tile)=>app.view.roads.find(r=>same(r,tile))!.mask;
  grid.cell(t).sides.forEach((peer,i)=>{
    const linked=peer===ramp.low||peer===ramp.high;
    expect(!!(mask(t)&1<<i)).toBe(linked);
    expect(!!(mask(peer!)&1<<grid.cell(peer!).sides.indexOf(t))).toBe(linked);
  });
});

it('高地最后一格平地要留给梯前落脚',()=>{
  const app=opened(),{grid}=app.view;
  const plateau=new Set([grid.cell(tile(75)).id]);
  for(const t of plateau)for(const n of grid.adjacent(t))if(baseY(app.view,n)===1.6)plateau.add(n);
  while(plateau.size>1){
    const t=[...plateau].find(t=>constructionPreview(app.view,t))!;
    dig(app,t,2);act(app,{tool:'build',tile:t});
    plateau.delete(t);
  }
  const [last]=plateau;
  expect(constructionPreview(app.view,last)).toBeUndefined();
  expect(constructionSite(app.view,last)?.warning).toContain('同高');
  dig(app,last,2);
  expect(app.perform({tool:'build',tile:last})).toMatchObject({ok:false,error:expect.stringContaining('同高')});
});

it('预览、施工和手动梯位遵守同样的高差边界，拒绝后不改变水量或记录',()=>{
  const app=opened(),hill=tile(121),lower=tile(124);
  dig(app,hill,2);
  expect(constructionPreview(app.view,hill)).toBeDefined();
  act(app,{tool:'build',tile:hill});
  const {grid}=app.view,p=app.view.pools[0];
  expect(p.door?.dry).toEqual(tile(122));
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

it('占用坡口时优先绕道，唯一落点被池挡住才提示拆池且店主仍能走近拆掉',()=>{
  const app=opened(),{grid}=app.view;
  const bypass=tile(122),landing=tile(75),nearby=tile(218);
  dig(app,bypass,2);act(app,{tool:'build',tile:bypass});
  const detour=roadWork(app.view)!;
  expect(detour.blockedByPool).toBeFalsy();
  expect(detour.remaining.some(t=>rampAt(app.view,t)?.bottom===.8)).toBe(true);
  act(app,{tool:'erase',tile:bypass});
  dig(app,landing,2);act(app,{tool:'build',tile:landing});
  const side=grid.cell(landing).sides.findIndex(t=>rampAt(app.view,t));
  expect(app.perform({tool:'entry',tile:landing,side})).toMatchObject({ok:false,error:expect.stringContaining('坡道')});
  expect(roadWork(app.view)).toMatchObject({remaining:[],clear:landing,blockedByPool:true});
  app.setView('first');
  const path=approach(app.view,app.position,landing,app.reach)!;
  for(const p of path)expect(app.move(p.x,p.z)).toBe(true);
  act(app,{tool:'erase',tile:landing});
  expect(app.view.pools).toEqual([]);
  dig(app,nearby,2);
  app.setView('map');
  act(app,{tool:'lamp',tile:landing});
  act(app,{tool:'build',tile:nearby});
  const obstructed=roadWork(app.view)!;
  expect(obstructed.clear).toEqual(landing);
  expect(obstructed.blockedByPool).toBeFalsy();
});

it('高地池按实面积计水，站台取道登顶，灵客来回和入账都可重放',()=>{
  const app=new CoastSession(config,1),{grid}=app.view,hill=tile(123),source=tile(268);
  const go=(target:Tile)=>{
    const path=approach(app.view,app.position,target,app.reach);
    expect(path).toBeDefined();
    for(const {x,z} of path!)expect(app.move(x,z)).toBe(true);
    expect(app.tooFar(target)).toBe(false);
  };
  app.setView('first');
  go(source);dig(app,source,4);
  expect(app.view.source).toEqual(source);
  go(hill);dig(app,hill,2);
  app.setView('map');
  act(app,{tool:'build',tile:hill});
  const pool=app.view.pools[0];
  expect(pool).toMatchObject({volume:0,capacity:Math.floor(grid.cell(hill).area*500),baseY:1.6,surfaceY:1.1});
  const road=proposeRoad(app.view,pool);
  expect(roadAllowed(app.view,hill)).toBe(false);
  expect(roadStroke(app.view,grid.station,pool.door!.dry)).toEqual(road);
  expect(road.filter(t=>rampAt(app.view,t)).map(t=>rampAt(app.view,t)!.bottom)).toEqual([0,.8]);
  expect(road.every((t,i)=>!i||canCross(app.view,road[i-1],t))).toBe(true);
  expect(new Set(road.map(t=>baseY(app.view,t))).size).toBe(5);
  for(const t of road.slice(1))act(app,{tool:'road',tile:t});
  expect(app.view.pools[0].route).toEqual(road);
  app.setView('first');
  for(const t of [source,hill]){
    go(t);act(app,{tool:'bucket',tile:t});
  }
  const bath=app.view.pools[0];
  expect(bath.status).toBe('ready');
  expect(bath.volume).toBe(app.view.bucketCapacity);
  expect(surfaceY(app.view,hill)).toBeCloseTo(1.1+bath.volume/1000/grid.cell(hill).area);
  const stages=new Set<string>();
  for(let i=0;i<200&&!app.view.departed;i++){
    app.step();
    const guest=app.view.guests.find(g=>g.number===1);
    if(guest)stages.add(guest.stage);
  }
  expect([...stages]).toEqual(['waiting','walking','bathing','returning','boarding']);
  expect(app.view.paid).toBeGreaterThan(0);
  expect(app.view.departed).toBeGreaterThan(0);
  const {drawn,spill,reserve,bucket,pools,waterway}=app.view;
  expect(waterway!.stored).toBeGreaterThan(0);
  expect(drawn).toBeCloseTo(spill+reserve+bucket+pools[0].volume+waterway!.stored,7);
  const saved=app.save();
  expect(CoastSession.restore(config,structuredClone(saved)).view).toEqual(app.view);
  expect(()=>CoastSession.restore(config,{...saved,layout:undefined})).toThrow('地块编号');
  expect(()=>CoastSession.restore(config,saved,true)).toThrow('地块编号');
});

it('固定样地和旧编号布局不把原有坑口叠加到台地上',()=>{
  for(const app of [new CoastSession(config,1,true),new CoastSession(coastConfig,1)]){
    expect(app.view.elevations).toEqual([]);
    expect(baseY(app.view,app.view.station)).toBe(0);
  }
});
