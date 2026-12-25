import {expect,it} from 'vitest';
import {coastConfig as config} from '../content/load';
import {Coast,type CoastTool,type CoastView} from './coast';
import {key,same} from './tilemap';
import {approach,CoastSession} from '../application/coastSession';
import {gap,QuadGrid} from './quadGrid';
import type {Tile} from './types';
const t=(i:number,j:number)=>({i,j});
const grid=new QuadGrid(1,config.coast.grid),station=grid.station;
const source=t(10,2),remote=t(0,1),gate=t(10,3);
const run=(s:{step():void},n:number)=>{for(let i=0;i<n;i++)s.step();};
const act=(s:Coast,tool:CoastTool,tile:Tile,side?:number)=>s.act({tool,tile,side});
function doIt(s:Coast,tool:CoastTool,tile:Tile,n=1){
  for(let k=0;k<n;k++)expect(act(s,tool,tile).ok,tool+' @'+key(tile)).toBe(true);
}
function spring(local=true) {
  const s=new Coast(config,1);
  doIt(s,'dig',source,4);
  if(local)doIt(s,'build',source);
  return s;
}
function cell(s:Coast,loc:Tile){doIt(s,'dig',loc,2);doIt(s,'build',loc);}
function road(s:Coast,skip?:Tile) {
  for(const p of grid.stroke(station,gate).slice(1)) if(!skip||!same(p,skip))doIt(s,'road',p);
}
function ledger(v:CoastView) {
  expect(v.bucket+v.reserve+v.spill+v.pools.reduce((sum,p)=>sum+p.volume,0)).toBeCloseTo(v.drawn,8);
}

it('seeds the exact source inside the visible survey and exposes no spring in a new view',()=>{
  const found=new Set<string>();
  for(let seed=0;seed<32;seed++){
    const s=new Coast(config,seed);
    const v=s.snapshot();
    expect(v.source).toBeUndefined();expect(v.drawn).toBe(0);expect(v.holes).toHaveLength(0);
    for(const a of v.survey){
      doIt(s,'dig',a,3);
      const before=s.snapshot().source;
      doIt(s,'dig',a);
      if(!before&&s.snapshot().source)found.add(key(a));
    }
    expect(v.survey).toContainEqual(s.snapshot().source);
  }
  expect(found.size).toBeGreaterThan(6);
});
it('a nearby deep hole never counts, clues appear after digging, wrong holes can be restored',()=>{
  const s=new Coast(config,1),wrong=t(8,1);
  doIt(s,'dig',wrong,12);
  expect(act(s,'dig',wrong).ok).toBe(false);
  expect(s.snapshot().source).toBeUndefined();
  expect(s.snapshot().holes[0].hint).toContain('烫手');
  expect(act(s,'build',wrong).ok).toBe(false);
  doIt(s,'erase',wrong);
  expect(s.snapshot().holes).toEqual([]);
  doIt(s,'dig',source,3);
  expect(s.snapshot().holes[0].hint).toContain('再挖 1 铲');
  doIt(s,'dig',source);
  expect(s.snapshot().source).toEqual(source);
  expect(act(s,'erase',source).ok).toBe(false);
  expect(act(s,'dig',station).ok).toBe(false);
  expect(act(s,'dig',t(-1,2)).ok).toBe(false);
});
it('same spring feeds a lined pool and a carried bucket once, without any free flow',()=>{
  const s=spring();cell(s,remote);
  run(s,5);
  let v=s.snapshot();
  expect(v.pools.map(p=>p.volume)).toEqual([60,0]);
  doIt(s,'bucket',source);
  doIt(s,'bucket',remote);
  expect(act(s,'bucket',source).ok).toBe(false);
  run(s,2);v=s.snapshot();ledger(v);
  expect(v.pools.map(p=>p.volume)).toEqual([64,20]);
  run(s,75);v=s.snapshot();ledger(v);
  expect(v.spill).toBeGreaterThan(0);
  expect(v.pools[1].volume).toBe(20);
  doIt(s,'erase',source);expect(s.snapshot().source).toEqual(source);
  expect(act(s,'road',source).ok).toBe(false);
  doIt(s,'build',source);ledger(s.snapshot());
});
it('remote pool takes area-scaled buckets to reach minimum and never receives passive water',()=>{
  const s=spring(false);cell(s,remote);
  for(const p of grid.stroke(station,t(1,3)).slice(1))doIt(s,'road',p);
  const count=Math.ceil(grid.cell(remote).area*300/20);
  for(let i=0;i<count;i++) {
    run(s,2);expect(s.snapshot().pools[0].status).toBe('water');
    doIt(s,'bucket',source);doIt(s,'bucket',remote);ledger(s.snapshot());
  }
  expect(s.snapshot().pools[0].status).toBe('ready');
  run(s,80);expect(s.snapshot().paid).toBeGreaterThan(0);
  expect(s.snapshot().pools[0].volume).toBe(20*count);
});
it('multi-cell expansion joins basins and retains an island, size, liters and trim',()=>{
  const s=spring(false);
  const ring=grid.cells.filter(q=>!same(q.id,source)&&q.indices.some(n=>grid.cell(source).indices.includes(n)));
  ring.sort((a,b)=>Number(same(a.id,t(21,1)))-Number(same(b.id,t(21,1))));
  for(const q of ring)cell(s,q.id);
  doIt(s,'bucket',source);doIt(s,'bucket',ring[0].id);
  const p=s.snapshot().pools[0];
  expect(p.shape.islands).toHaveLength(1);expect(p.capacity).toBe(Math.floor(ring.reduce((n,q)=>n+q.area,0)*500));
  expect(p.parts.reduce((n,r)=>n+(r.corner?gap(r.a.at,r.corner.at)+gap(r.corner.at,r.b.at):gap(r.a.at,r.b.at)),0)).toBeCloseTo(p.shape.perimeterM);
  doIt(s,'lamp',remote);
  expect(act(s,'road',remote).ok).toBe(false);
  expect(act(s,'erase',t(8,0)).ok).toBe(false);
  ledger(s.snapshot());
});
it('no road, a diagonal gap and a bare platform cannot serve a bath; road reaches the dry edge',()=>{
  const s=spring();
  const gap=grid.stroke(station,gate)[3];road(s,gap);run(s,60);
  expect(s.snapshot().pools[0].route).toBeUndefined();expect(s.snapshot().missed).toBeGreaterThan(0);
  expect(s.snapshot().paid).toBe(0);expect(s.snapshot().guests[0].stage).toBe('waiting');
  doIt(s,'road',gap);
  const pool=s.snapshot().pools[0];
  expect(pool.route!.at(-1)).toEqual(gate);expect(pool.door?.water).toEqual(source);
  expect(pool.route!.slice(1).every((p,i)=>grid.adjacent(pool.route![i]).some(q=>same(q,p)))).toBe(true);
  const other=spring(false);cell(other,t(3,0));run(other,35);
  expect(other.snapshot().pools[0].route).toBeUndefined();
});
it('stable arrival, walk, exactly eight dirt ticks, pay once, return by reserved route, then remove road',()=>{
  const s=spring();road(s);run(s,36);
  const path=s.snapshot().pools[0].route!;
  expect(s.snapshot().guests[0].stage).toBe('walking');
  expect(act(s,'erase',path[1]).ok).toBe(false);
  expect(act(s,'erase',source).ok).toBe(false);
  run(s,path.length);
  expect(s.snapshot().guests[0].stage).toBe('bathing');
  expect(s.snapshot().pools[0].dirty).toBe(0);
  run(s,7);expect(s.snapshot().paid).toBe(0);
  run(s,1);expect(s.snapshot().money.cumulativeRevenueMon).toBe(18);
  expect(s.snapshot().pools[0].dirty).toBeCloseTo(1.2);
  expect(act(s,'erase',path[1]).ok).toBe(false);
  s.act({tool:'service'});run(s,path.length);
  doIt(s,'erase',path[1]);doIt(s,'brush',source);run(s,50);
  expect(s.snapshot().pools[0].dirty).toBe(0);expect(s.snapshot().paid).toBe(1);
});
it('pinned landings hold the road at the chosen side until automatic routing is restored',()=>{
  const s=spring();road(s);
  expect(act(s,'entry',source,0).ok).toBe(true);
  expect(s.snapshot().pools[0].status).toBe('road');
  expect(act(s,'entry',source,0).ok).toBe(true);
  expect(s.snapshot().pools[0].entry).toBe('steps');
  expect(act(s,'entry',source,0).ok).toBe(true);
  expect(s.snapshot().pools[0].route!.at(-1)).toEqual(gate);
});
it('checks real reach before accepting a bucket, then replays saved seed, route, visitors and position',()=>{
  const session=new CoastSession(config,1);
  const dig={tool:'dig' as const,tile:source};
  expect(session.perform(dig,true).ok).toBe(false);
  for(let i=0;i<4;i++)session.perform(dig);
  session.perform({tool:'build',tile:source});
  const take={tool:'bucket' as const,tile:source};
  expect(session.perform(take).ok).toBe(false);
  for(const p of approach(session.view,session.position,source,session.reach)!)expect(session.move(p.x,p.z)).toBe(true);
  expect(session.perform(take).ok).toBe(true);
  for(const tile of grid.stroke(station,gate).slice(1))session.perform({tool:'road',tile});
  run(session,61);
  const json=JSON.parse(JSON.stringify(session.save()));
  const restored=CoastSession.restore(config,json);
  expect(restored.view).toEqual(session.view);expect(restored.position).toEqual(session.position);
  run(session,150);run(restored,150);expect(restored.view).toEqual(session.view);
  expect(()=>CoastSession.restore(config,{...json,tick:-1})).toThrow();
  json.actions[0].action.tile=station;
  expect(()=>CoastSession.restore(config,json)).toThrow();
});

it('a pinned door disappears over an excavated landing and returns only on restored ground',()=>{
  const s=spring();
  expect(act(s,'entry',source,0).ok).toBe(true);
  const pinned=s.snapshot().pools[0].door!;
  doIt(s,'dig',pinned.dry);
  const blocked=s.snapshot().pools[0];
  expect(blocked.manual).toBe(true);expect(blocked.door).toBeUndefined();
  expect(blocked.parts.some(p=>p.part==='steps'||p.part==='ladder')).toBe(false);
  doIt(s,'erase',pinned.dry);
  expect(s.snapshot().pools[0].door?.id).toEqual(pinned.id);
  expect(act(s,'lamp',pinned.dry).ok).toBe(false);
});
it('the fourth completed visit stops new arrivals until solid waste is brushed away',()=>{
  const s=spring();road(s);run(s,230);
  expect(s.snapshot().paid).toBe(4);
  expect(s.snapshot().pools[0].status).toBe('dirty');
  doIt(s,'brush',source);run(s,60);
  expect(s.snapshot().paid).toBeGreaterThan(4);
});

it('uses the real landing then a connected pool cell outside the spout for a larger bath',()=>{
  const s=spring(),seat=t(8,1);
  cell(s,seat);road(s);run(s,90);
  const guest=s.snapshot().guests.find(g=>g.poolId);
  expect(guest).toBeDefined();
  expect(guest!.steps[guest!.entryIndex!]).toEqual(source);
  expect(guest!.steps.at(-1)).toEqual(seat);
  expect(guest!.landing).toEqual(s.snapshot().pools[0].door?.slot);
});
