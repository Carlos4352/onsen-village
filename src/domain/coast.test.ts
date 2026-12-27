import {expect,it} from 'vitest';
import {coastConfig as config} from '../content/load';
import {Coast,bucketIntent,bucketPreview,constructionPreview,discardError,proposedSeats,roadWork,type CoastAction,type CoastTool,type CoastView} from './coast';
import {key,same} from './tilemap';
import {approach,coastKey,CoastSession} from '../application/coastSession';
import {gap,QuadGrid} from './quadGrid';
import type {Tile} from './types';
import {decorationIds} from './decorations';
const t=(i:number,j:number)=>({i,j});
const grid=new QuadGrid(1,config.coast.grid),station=grid.station;
// Map 1 on the irregular v3 coast. Both expansion cells share an edge with the source.
const source=t(69,0),remote=t(10,0),gate=t(20,3),hot=t(69,1),extra=t(69,2);
const remoteExtension=t(10,1),narrowSide=3;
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
function construct(app:CoastSession,tile:Tile,n:number) {
  for(let i=0;i<n;i++)expect(app.perform({tool:'dig',tile}).ok).toBe(true);
  expect(app.perform({tool:'build',tile}).ok).toBe(true);
}
function expand(s:Coast){cell(s,hot);cell(s,extra);}
function road(s:Coast,skip?:Tile) {
  for(const p of grid.stroke(station,gate).slice(1)) if(!skip||!same(p,skip))doIt(s,'road',p);
}
function ledger(v:CoastView) {
  expect(v.bucket+v.reserve+v.spill+v.pools.reduce((sum,p)=>sum+p.volume,0)).toBeCloseTo(v.drawn,8);
}

it('keeps the v3 map 1 island and platform stable for journal replay',()=>{
  expect(grid.cells).toHaveLength(284);
  expect(grid.cells.reduce((area,q)=>area+q.area,0)).toBeCloseTo(390.81623,4);
  expect(station).toEqual(t(59,0));
  expect(grid.stroke(station,gate)).toHaveLength(13);
  const s=spring();
  expect(s.snapshot().source).toEqual(source);
  expect(s.snapshot().pools[0].candidates.map(e=>e.dry)).toEqual(expect.arrayContaining([gate,t(54,0)]));
});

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
  const s=new Coast(config,1),wrong=hot;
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
it('meters direct flow and well recharge independently without diverting water from the spring pool',()=>{
  const s=spring();cell(s,remote);
  run(s,5);
  let v=s.snapshot();
  expect(v.pools.map(p=>p.volume)).toEqual([60,0]);
  doIt(s,'bucket',source);
  doIt(s,'bucket',remote);
  expect(act(s,'bucket',source).ok).toBe(false);
  run(s,2);v=s.snapshot();ledger(v);
  expect(v.pools.map(p=>p.volume)).toEqual([84,500]);
  run(s,75);v=s.snapshot();ledger(v);
  expect(v.spill).toBeGreaterThan(0);
  expect(v.pools[1].volume).toBe(500);
  doIt(s,'erase',source);expect(s.snapshot().source).toEqual(source);
  expect(act(s,'road',source).ok).toBe(false);
  doIt(s,'build',source);ledger(s.snapshot());
});
it('remote pool takes area-scaled buckets to reach minimum and never receives passive water',()=>{
  const s=spring(false);cell(s,remote);
  for(const p of grid.stroke(station,remoteExtension).slice(1))doIt(s,'road',p);
  const size=s.snapshot().bucketCapacity,count=Math.ceil(grid.cell(remote).area*300/size);
  expect(count).toBe(2);
  expect(s.snapshot().pools[0]).toMatchObject({capacity:860,minimum:517});
  for(let i=0;i<count;i++) {
    run(s,2);expect(s.snapshot().pools[0].status).toBe('water');
    doIt(s,'bucket',source);doIt(s,'bucket',remote);ledger(s.snapshot());
  }
  expect(s.snapshot().pools[0].status).toBe('ready');
  run(s,80);expect(s.snapshot().paid).toBeGreaterThan(0);
  expect(s.snapshot().pools[0].volume).toBe(860);
  expect(s.snapshot().bucket).toBe(size*count-860);
  ledger(s.snapshot());
});

it('retains the remainder when the first source pool is smaller than a bucket',()=>{
  const s=spring();
  doIt(s,'bucket',source);doIt(s,'bucket',source);
  const v=s.snapshot();
  expect(v.pools[0]).toMatchObject({capacity:483,volume:483});
  expect(v).toMatchObject({bucket:17,drawn:500,reserve:0,spill:0});
  expect(act(s,'bucket',source).ok).toBe(false);
  expect(s.snapshot().bucket).toBe(17);
  s.step();expect(s.snapshot().spill).toBe(12);ledger(s.snapshot());
});

it('walks each bucket to a remote bath, preserves water on expansion and replays the last partial pour',()=>{
  const app=new CoastSession(config,1);
  function transfer(tile:Tile) {
    const path=approach(app.view,app.position,tile,app.reach);
    expect(path).toBeDefined();
    for(const p of path!)expect(app.move(p.x,p.z)).toBe(true);
    expect(app.perform({tool:'bucket',tile},true).ok).toBe(true);
    ledger(app.view);
  }
  construct(app,source,4);construct(app,remote,2);
  transfer(source);transfer(remote);
  expect(app.view.pools[1]).toMatchObject({seats:1,volume:500,minimum:517});
  expect(proposedSeats(app.view,remoteExtension)).toBe(2);
  construct(app,remoteExtension,2);
  expect(app.view.pools[1]).toMatchObject({seats:2,volume:500,minimum:1100,capacity:1831});
  for(const volume of [1000,1500,1831]){
    app.step();transfer(source);transfer(remoteExtension);
    expect(app.view.pools[1].volume).toBe(volume);
  }
  expect(app.view.bucket).toBe(169);
  const restored=CoastSession.restore(config,JSON.parse(JSON.stringify(app.save())));
  expect(restored.position).toEqual(app.position);
  expect(restored.view).toEqual(app.view);
});
it('multi-cell expansion joins basins and retains an island, size, liters and trim',()=>{
  const s=spring(false);
  const ring=grid.cells.filter(q=>!same(q.id,source)&&q.indices.some(n=>grid.cell(source).indices.includes(n)));
  const center=grid.center(source);
  const angle=(p:typeof center)=>Math.atan2(p.z-center.z,p.x-center.x);
  ring.sort((a,b)=>angle(a.center)-angle(b.center));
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
  expect(roadWork(s.snapshot())?.remaining).toEqual(grid.stroke(station,gate).slice(1));
  const gap=grid.stroke(station,gate)[3];road(s,gap);run(s,60);
  expect(roadWork(s.snapshot())?.remaining).toEqual([gap]);
  expect(s.snapshot().pools[0].route).toBeUndefined();expect(s.snapshot().missed).toBe(0);
  expect(s.snapshot().paid).toBe(0);expect(s.snapshot().guests[0].stage).toBe('waiting');
  doIt(s,'road',gap);
  expect(roadWork(s.snapshot())).toBeUndefined();
  const pool=s.snapshot().pools[0];
  expect(pool.route!.at(-1)).toEqual(gate);expect(pool.door?.water).toEqual(source);
  expect(pool.route!.slice(1).every((p,i)=>grid.adjacent(pool.route![i]).some(q=>same(q,p)))).toBe(true);
  const other=spring(false);cell(other,grid.adjacent(station)[0]);run(other,35);
  expect(other.snapshot().pools[0].route).toBeUndefined();
});
it('stable arrival, walk, exactly eight dirt ticks, pay once, return by reserved route, then remove road',()=>{
  const s=spring();road(s);run(s,25);
  const path=s.snapshot().pools[0].route!;
  expect(s.snapshot().guests[0].stage).toBe('walking');
  expect(act(s,'erase',path[1]).ok).toBe(false);
  expect(act(s,'erase',source).ok).toBe(false);
  run(s,path.length);
  expect(s.snapshot().guests[0].stage).toBe('bathing');
  expect(s.snapshot().pools[0].dirty).toBe(0);
  run(s,7);expect(s.snapshot().paid).toBe(0);
  s.act({tool:'service'}); // Keep the next party on the platform while the first one walks back.
  run(s,1);expect(s.snapshot().money.cumulativeRevenueMon).toBe(21);
  expect(s.snapshot().receipts).toMatchObject([{number:1,satisfaction:'满意',tip:3,amount:21}]);
  expect(s.snapshot().pools[0]).toMatchObject({occupied:0,bathing:0,busy:true});
  expect(s.snapshot().pools[0].dirty).toBeCloseTo(1.2);
  expect(act(s,'erase',path[1]).ok).toBe(false);
  run(s,path.length);
  doIt(s,'erase',path[1]);doIt(s,'brush',source);run(s,50);
  expect(s.snapshot().pools[0].dirty).toBe(0);expect(s.snapshot().paid).toBe(1);
});
it('pinned landings hold the road at the chosen side until automatic routing is restored',()=>{
  const s=spring();road(s);
  expect(act(s,'entry',source,narrowSide).ok).toBe(true);
  expect(s.snapshot().pools[0].status).toBe('road');
  expect(act(s,'entry',source,narrowSide).ok).toBe(true);
  expect(s.snapshot().pools[0].entry).toBe('steps');
  expect(act(s,'entry',source,narrowSide).ok).toBe(true);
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
  expect(act(s,'entry',source,narrowSide).ok).toBe(true);
  const pinned=s.snapshot().pools[0].door!;
  doIt(s,'dig',pinned.dry);
  const blocked=s.snapshot().pools[0];
  expect(roadWork(s.snapshot())).toMatchObject({clear:pinned.dry,remaining:[]});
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
  const s=spring(),seat=hot;
  cell(s,seat);road(s);run(s,90);
  const guest=s.snapshot().guests.find(g=>g.poolId);
  expect(guest).toBeDefined();
  expect(guest!.steps[guest!.entryIndex!]).toEqual(source);
  expect(guest!.steps.at(-1)).toEqual(seat);
  expect(guest!.landing).toEqual(s.snapshot().pools[0].door?.slot);
});

it('queues by arrival, keeps every waiting guest through departure and resumes after a service pause',()=>{
  const s=spring();
  run(s,5);
  const first=s.snapshot();
  expect(first.waiting).toBe(2);
  expect(first.guests.map(g=>g.number)).toEqual([1,2]);
  run(s,260);
  const full=s.snapshot();
  expect(full.waiting).toBe(full.queueLimit);
  expect(full.guests.map(g=>g.number)).toEqual([1,2,3,4]);
  expect(full.guests.slice(0,2).map(g=>g.wish)).toEqual(first.guests.map(g=>g.wish));
  expect(full.missed).toBe(0);
  s.act({tool:'service'});road(s);run(s,100);
  expect(s.snapshot().paid).toBe(0);
  expect(s.snapshot().waiting).toBe(4);
  s.act({tool:'service'});s.step();
  expect(s.snapshot().guests[0]).toMatchObject({number:1,stage:'walking'});
  expect(s.snapshot().waiting).toBe(3);
  expect(s.snapshot().pools[0]).toMatchObject({seats:1,occupied:1,bathing:0,size:'小池'});
});

it('preview and actual construction use net area, reject busy cells, and count the station exactly once',()=>{
  const s=spring();
  const v=s.snapshot();
  const center=grid.center(source),base=grid.center(station);
  expect(v.center).toEqual({x:(center.x+base.x)/2,z:(center.z+base.z)/2});
  expect(proposedSeats(v,source)).toBeUndefined();
  expect(proposedSeats(v,station)).toBeUndefined();
  expect(proposedSeats(v,t(-1,0))).toBeUndefined();
  expect(proposedSeats(v,remote)).toBe(1);
  expect(proposedSeats(v,hot)).toBe(1);
  cell(s,hot);
  expect(s.snapshot().pools[0]).toMatchObject({seats:1,size:'小池'});
  expect(proposedSeats(s.snapshot(),extra)).toBe(2);
  doIt(s,'dig',extra);expect(proposedSeats(s.snapshot(),extra)).toBe(2);
  doIt(s,'dig',extra);doIt(s,'build',extra);
  expect(s.snapshot().pools[0]).toMatchObject({seats:2,size:'大池'});
  road(s);run(s,80);
  expect(proposedSeats(s.snapshot(),gate)).toBeUndefined();
  expect(proposedSeats(s.snapshot(),t(45,2))).toBeUndefined();
  doIt(s,'dig',t(45,2),2);expect(act(s,'build',t(45,2)).ok).toBe(false);
});

it('quotes the change in seats before digging and defers a paid guest’s shore until they return',()=>{
  const s=spring();
  expect(constructionPreview(s.snapshot(),remote)).toMatchObject({seats:1,previous:0,pool:undefined});
  expect(constructionPreview(s.snapshot(),hot)).toMatchObject({seats:1,previous:1,pool:{busy:false}});
  expect(constructionPreview(s.snapshot(),station)).toBeUndefined();
  cell(s,hot);
  const plan=()=>constructionPreview(s.snapshot(),extra);
  expect(plan()).toMatchObject({seats:2,previous:1,pool:{busy:false}});
  road(s);
  for(let i=0;i<140&&!s.snapshot().pools[0].bathing;i++)s.step();
  expect(s.snapshot().pools[0].bathing).toBe(1);
  s.act({tool:'service'});
  for(let i=0;i<12&&!s.snapshot().paid;i++)s.step();
  expect(s.snapshot().paid).toBe(1);
  expect(plan()).toMatchObject({seats:2,previous:1,pool:{busy:true,occupied:0,bathing:0}});
  expect(proposedSeats(s.snapshot(),extra)).toBeUndefined();
  doIt(s,'dig',extra,2);
  expect(act(s,'build',extra).ok).toBe(false);
  run(s,30);
  expect(plan()?.pool?.busy).toBe(false);
  expect(proposedSeats(s.snapshot(),extra)).toBe(2);
  doIt(s,'build',extra);
  expect(s.snapshot().pools[0].seats).toBe(2);
  expect(s.snapshot().paid).toBe(1);
});

it('reserves distinct seats at staggered dispatch, settles independently and keeps original return routes',()=>{
  const s=spring();
  expand(s);road(s);run(s,77);
  expect(s.snapshot().pools[0]).toMatchObject({seats:2,occupied:1,bathing:0});
  run(s,2);
  expect(s.snapshot().pools[0]).toMatchObject({occupied:2,bathing:0});
  run(s,14);
  const sharing=s.snapshot(),bathers=sharing.guests.filter(g=>g.stage==='bathing');
  expect(sharing.pools[0].bathing).toBe(2);
  expect(bathers).toHaveLength(2);
  expect(new Set(bathers.map(g=>key(g.steps.at(-1)!))).size).toBe(2);
  expect(new Set(bathers.map(g=>g.id)).size).toBe(2);
  for(const guest of bathers){
    expect(guest.steps[guest.entryIndex!]).toEqual(sharing.pools[0].door!.water);
    expect(guest.steps.slice(1).every((tile,i)=>grid.adjacent(guest.steps[i]).some(a=>same(a,tile)))).toBe(true);
    expect(guest.receipt).toBeUndefined();
  }
  expect(act(s,'brush',source).ok).toBe(false);
  run(s,6);
  const paid=s.snapshot();
  expect(paid.paid).toBe(1);
  expect(paid.guests[0].steps).toEqual(bathers[0].steps);
  expect(paid.guests[0]).toMatchObject({stage:'returning',receipt:{amount:18,tip:0,satisfaction:'一般'}});
  expect(paid.guests.find(g=>g.number===3)).toMatchObject({stage:'walking'});
  expect(paid.pools[0]).toMatchObject({occupied:2,bathing:1,busy:true});
  expect(act(s,'erase',gate).ok).toBe(false);
  expect(act(s,'erase',source).ok).toBe(false);
  run(s,2);
  const both=s.snapshot();
  expect(both.receipts).toMatchObject([{number:2,tick:101,amount:21,tip:3,satisfaction:'满意'},{number:1,tick:99,amount:18}]);
  expect(both.money.cumulativeRevenueMon).toBe(39);
  expect(both.pools[0].dirty).toBeCloseTo(2.4);
  doIt(s,'brush',source);
  expect(s.snapshot().pools[0].dirty).toBe(0);
});

it('a fourth payout while the next guest is en route holds them on dry land until brushing',()=>{
  const s=spring();expand(s);road(s);run(s,160);
  const v=s.snapshot(),held=v.guests.find(g=>g.blocked==='dirty')!;
  expect(v.paid).toBe(4);
  expect(held).toMatchObject({number:5,stage:'walking'});
  expect(held.index).toBe(held.entryIndex!-1);
  expect(held.steps[held.index]).toEqual(gate);
  expect(v.pools[0]).toMatchObject({status:'dirty',occupied:1,bathing:0,waste:1});
  expect(v.waiting).toBe(4);
  doIt(s,'brush',source);
  expect(s.snapshot().guests.find(g=>g.id===held.id)?.blocked).toBeUndefined();
  s.step();
  expect(s.snapshot().pools[0].bathing).toBe(1);
  run(s,10);
  expect(s.snapshot().receipts.some(r=>r.id===held.id)).toBe(true);
});

it('locks the guest experience at dispatch even if decorations move the construction center',()=>{
  const s=spring();road(s);run(s,67);
  const before=s.snapshot();
  expect(before.pools[0].locations).toEqual(['幽静']);
  expect(before.guests.find(g=>g.number===3)).toMatchObject({stage:'walking',wish:{size:'小池',location:'繁华'}});
  const center=grid.center(source);
  const nearby=grid.cells.filter(q=>!s.decorationError(q.id))
    .sort((a,b)=>gap(a.center,center)-gap(b.center,center)).slice(0,7);
  for(const q of nearby)doIt(s,'lamp',q.id);
  expect(s.snapshot().pools[0].locations).toEqual(['繁华']);
  run(s,21);
  expect(s.snapshot().receipts[0]).toMatchObject({number:3,locations:['幽静'],amount:21});
  for(const q of nearby)doIt(s,'erase',q.id);
  expect(s.snapshot().center).toEqual(before.center);
});

it('replays every decoration, rejects invalid ids and rotations and keeps v1 and both v2 journals separate',()=>{
  const app=new CoastSession(config,1);
  expect(coastKey).toBe('bor-onsen-coast-v3');
  expect(app.decorationError(remote)).toBeDefined();
  expect(app.perform({tool:'lamp',tile:remote}).ok).toBe(false);
  for(let i=0;i<4;i++)app.perform({tool:'dig',tile:source});
  app.perform({tool:'build',tile:source});
  const door=app.view.pools[0].door!.dry;
  for(const tile of [station,door,source,t(-1,0)]) {
    expect(app.decorationError(tile)).toBeDefined();
    expect(app.perform({tool:'lamp',tile})).toEqual({ok:false,error:app.decorationError(tile)});
  }
  expect(app.decorationError(remote)).toBeUndefined();
  const count=app.save().actions.length;
  for(const decoration of ['unknown','constructor','__proto__',null,42])
    expect(app.perform({tool:'lamp',tile:remote,decoration} as CoastAction).ok).toBe(false);
  for(const turn of [-1,4,1.5,NaN,Infinity,'3',null])
    expect(app.perform({tool:'lamp',tile:remote,turn} as CoastAction).ok).toBe(false);
  expect(app.perform({tool:'road',tile:remote,decoration:'pine'}).ok).toBe(false);
  expect(app.save().actions).toHaveLength(count);
  expect(app.perform({tool:'lamp',tile:remote}).ok).toBe(true);
  expect(app.view.lamps[0]).toEqual({...remote,decoration:'lamp',turn:0});
  expect(proposedSeats(app.view,remote)).toBeUndefined();
  expect(app.perform({tool:'lamp',tile:remote,decoration:'bench'}).ok).toBe(false);
  expect(app.perform({tool:'dig',tile:remote}).ok).toBe(false);
  expect(app.perform({tool:'erase',tile:remote}).ok).toBe(true);
  const targets=grid.cells.map(c=>c.id).filter(tile=>!app.decorationError(tile));
  decorationIds.forEach((decoration,i)=>{
    const tile=targets[i],turn=i%4;
    expect(app.perform({tool:'lamp',tile,decoration,turn}).ok).toBe(true);
    expect(app.view.lamps[i]).toEqual({...tile,decoration,turn});
    expect(app.decorationError(tile)).toBeDefined();
  });
  const save=JSON.parse(JSON.stringify(app.save()));
  expect(save.version).toBe(3);
  expect(CoastSession.restore(config,save).view).toEqual(app.view);
  for(const version of [1,2]){
    const legacy={...save,version};
    const original=JSON.stringify(legacy);
    expect(()=>CoastSession.restore(config,legacy)).toThrow('格式异常');
    expect(JSON.stringify(legacy)).toBe(original);
  }
  save.actions.at(-1).action.turn=10;
  expect(()=>CoastSession.restore(config,save)).toThrow();
});

it('replays a shared bath mid-visit and retains a bounded ledger without losing cumulative receipts',()=>{
  const app=new CoastSession(config,1);
  construct(app,source,4);construct(app,hot,2);construct(app,extra,2);
  grid.stroke(station,gate).slice(1).forEach(tile=>app.perform({tool:'road',tile}));
  run(app,93);
  expect(app.view.pools[0].bathing).toBe(2);
  const restored=CoastSession.restore(config,JSON.parse(JSON.stringify(app.save())));
  expect(restored.view).toEqual(app.view);
  const payments=new Map<string,number>();
  for(let i=0;i<260;i++){
    for(const session of [app,restored]){
      if(session.view.pools[0].status==='dirty'&&!session.view.pools[0].bathing)
        expect(session.perform({tool:'brush',tile:source}).ok).toBe(true);
      session.step();
    }
    for(const r of app.view.receipts)payments.set(r.id,r.amount);
    expect(app.view.pools[0].occupied).toBeLessThanOrEqual(2);
    expect(app.view.waiting).toBeLessThanOrEqual(app.view.queueLimit);
  }
  expect(restored.view).toEqual(app.view);
  expect(app.view.paid).toBeGreaterThan(config.coast.guests.receiptLimit);
  expect(app.view.receipts).toHaveLength(config.coast.guests.receiptLimit);
  expect(app.view.events).toHaveLength(config.coast.guests.eventLimit);
  expect(app.view.arrived-app.view.departed).toBe(app.view.guests.length);
  expect(app.view.paid).toBe(payments.size);
  expect(app.view.money.cumulativeRevenueMon).toBe([...payments.values()].reduce((n,v)=>n+v,0));
});

it('chooses a longer walk for a matching coastal bath and records two independent payments in one tick',()=>{
  const s=spring(),coastal=t(9,1);
  s.act({tool:'service'});cell(s,coastal);road(s);
  for(const tile of grid.stroke(station,t(68,0)).slice(1))doIt(s,'road',tile);
  doIt(s,'bucket',source);doIt(s,'bucket',coastal);run(s,100);
  const [near,far]=s.snapshot().pools;
  expect(far.locations).toEqual(['幽静','临海']);
  expect(far.route!.length).toBeGreaterThan(near.route!.length);
  s.act({tool:'service'});run(s,13);
  expect(s.snapshot().guests).toMatchObject([
    {number:1,wish:{size:'小池',location:'临海'},poolId:far.id},
    {number:2,poolId:near.id},
  ]);
  run(s,20);
  const v=s.snapshot();
  expect(v.paid).toBe(2);
  expect(v.receipts).toMatchObject([{number:2,tick:133,amount:18},{number:1,tick:133,amount:24}]);
  expect(v.money.cumulativeRevenueMon).toBe(42);
  expect(v.events.filter(e=>e.type==='payment')).toMatchObject([
    {tick:133,receipt:{number:2,amount:18}},{tick:133,receipt:{number:1,amount:24}}
  ]);
  expect(v.pools.map(p=>p.occupied)).toEqual([0,0]);
});

it('sizes the outdoor bucket to half the largest buildable tile without changing classic',()=>{
  expect(config.balance.water.bucketCapacityL).toBe(20);
  for(let seed=0;seed<24;seed++){
    const view=new Coast(config,seed).snapshot();
    const cells=view.grid.cells.filter(c=>!same(c.id,view.station));
    const max=Math.max(...cells.map(c=>Math.floor(c.area*500)));
    expect(view.bucketCapacity%10).toBe(0);
    expect(view.bucketCapacity*2).toBeGreaterThanOrEqual(max);
    expect((view.bucketCapacity-10)*2).toBeLessThan(max);
    if(seed===1) {
      expect(max).toBe(996);
      expect(view.bucketCapacity).toBe(500);
    }
  }
});

it('preserves first-fill and overflow timing even when a bucket is taken on discovery',()=>{
  const s=spring();road(s);
  doIt(s,'bucket',source);
  expect(s.snapshot()).toMatchObject({bucket:500,reserve:0,drawn:500,spill:0});
  s.step();
  const first=s.snapshot();
  expect(first).toMatchObject({bucket:500,reserve:500,drawn:1012,rechargePerTick:500});
  expect(first.pools[0].volume).toBe(12);
  run(s,23);expect(s.snapshot().pools[0].status).toBe('water');
  s.step();expect(s.snapshot().pools[0]).toMatchObject({volume:300,minimum:290,status:'ready'});
  run(s,16);const full=s.snapshot();
  expect(full.pools[0]).toMatchObject({volume:483,capacity:483});
  expect(full.spill).toBe(9);
  ledger(full);
});

it('tops up a partial bucket at a bare well, protects ordinary clicks, and accounts for explicit discard',()=>{
  const s=spring(false);
  cell(s,remote);
  doIt(s,'bucket',source);doIt(s,'bucket',remote);
  expect(s.snapshot().pools[0].volume).toBe(500);
  expect(act(s,'bucket',source).ok).toBe(false);
  s.step();doIt(s,'bucket',source);doIt(s,'bucket',remote);
  const residual=s.snapshot();
  expect(residual.pools[0].volume).toBe(860);
  expect(residual.bucket).toBe(140);
  expect(bucketIntent(residual,source)).toBe('fill');
  expect(bucketIntent(residual,remote)).toBe('pour');
  expect(bucketIntent(residual,gate)).toBeUndefined();
  expect(act(s,'bucket',gate).ok).toBe(false);
  expect(s.snapshot().bucket).toBe(140);
  s.step();doIt(s,'bucket',source);
  expect(s.snapshot()).toMatchObject({bucket:500,reserve:140});
  doIt(s,'road',gate);
  doIt(s,'dig',hot);
  doIt(s,'lamp',t(11,0));
  for(const tile of [station,remote,source,gate,hot,t(11,0)]) {
    const reason=discardError(s.snapshot(),tile);
    expect(reason).toBeDefined();
    expect(s.act({tool:'bucket',tile,discard:true})).toEqual({ok:false,error:reason});
  }
  const before=s.snapshot();
  const ground=t(45,2);
  expect(discardError(before,ground)).toBeUndefined();
  expect(s.act({tool:'dig',tile:ground,discard:true}).ok).toBe(false);
  expect(s.act({tool:'bucket',tile:ground,discard:1} as unknown as CoastAction).ok).toBe(false);
  expect(s.act({tool:'bucket',tile:ground,discard:true}).ok).toBe(true);
  const after=s.snapshot();
  expect(after.bucket).toBe(0);expect(after.spill).toBe(before.spill+500);
  expect(s.act({tool:'bucket',tile:ground,discard:true}).ok).toBe(false);
  ledger(after);
});

it('takes from reachable spring-pool edges when the well itself is surrounded, checks distance and replays discard',()=>{
  const app=new CoastSession(config,1);
  construct(app,source,4);
  const center=grid.center(source);
  const cluster=grid.cells.filter(q=>!same(q.id,source)&&gap(center,q.center)<=app.reach)
    .sort((a,b)=>gap(a.center,center)-gap(b.center,center));
  for(const q of cluster)construct(app,q.id,2);
  expect(app.view.pools).toHaveLength(1);
  expect(approach(app.view,app.position,source,app.reach)).toBeUndefined();
  const far={tool:'bucket' as const,tile:source};
  expect(app.reachError(far)).toContain('距离过远');
  expect(app.perform(far,true)).toEqual({ok:false,error:app.reachError(far,true)});
  const edge=app.view.pools[0].candidates[0].water,take={tool:'bucket' as const,tile:edge};
  expect(bucketIntent(app.view,edge)).toBe('fill');
  for(const p of approach(app.view,app.position,edge,app.reach)!)expect(app.move(p.x,p.z)).toBe(true);
  expect(app.reachError(take,true)).toBeUndefined();
  expect(app.perform(take,true).ok).toBe(true);
  expect(app.view).toMatchObject({bucket:500,reserve:0});
  expect(bucketIntent(app.view,edge)).toBe('pour');
  expect(app.perform(take).ok).toBe(true);
  expect(app.view.pools[0].volume).toBe(500);
  app.step();
  expect(app.perform(take).ok).toBe(true);
  const ground=grid.at(app.position)!;
  const discard={tool:'bucket' as const,tile:ground,discard:true};
  expect(app.perform({...discard,tile:remote},true).ok).toBe(false);
  expect(app.perform(discard,true).ok).toBe(true);
  ledger(app.view);
  const log=JSON.parse(JSON.stringify(app.save()));
  expect(CoastSession.restore(config,log).view).toEqual(app.view);
  expect(()=>CoastSession.restore(config,{...log,bucketCapacity:20})).toThrow('木桶容量');
  delete log.bucketCapacity;
  expect(()=>CoastSession.restore(config,log)).toThrow('木桶容量');
});

it('counts actual boardings only, keeps waiting guests, and emits events on transitions instead of every tick',()=>{
  const s=spring();run(s,20);
  let v=s.snapshot();
  expect(v).toMatchObject({arrived:2,departed:0,waiting:2,waitPoolId:'bath-1'});
  expect(v.waitReason).toContain('路还没通');
  expect(v.events).toMatchObject([
    {type:'waiting',tick:5,count:2,poolId:'bath-1'},
    {type:'arrival',tick:5,count:2}
  ]);
  expect(s.snapshot().events).toEqual(v.events);
  road(s);expect(s.snapshot().waitReason).toContain('等待蓄水');
  run(s,45);v=s.snapshot();
  expect(v).toMatchObject({arrived:6,departed:0,paid:1});
  expect(v.waitReason).toContain('席位已满');
  s.step();v=s.snapshot();
  expect(v.events[0]).toEqual({type:'departure',tick:66,count:1});
  expect(v.departed).toBe(1);
  expect(v.arrived-v.departed).toBe(v.guests.length);
  expect(v.guests.some(g=>g.stage==='waiting')).toBe(true);
  s.act({tool:'service'});
  expect(s.snapshot().waitReason).toContain('暂停迎客');
  run(s,60);v=s.snapshot();
  expect(v.arrived).toBe(6);expect(v.departed).toBe(v.paid);
  expect(v.waiting).toBe(v.guests.length);
});

it('only announces newly linked pools and distinguishes blocked doors, narrow banks and disconnected roads',()=>{
  const s=spring();run(s,60);
  expect(s.snapshot().waitReason).toContain('路还没通');
  expect(act(s,'entry',source,narrowSide).ok).toBe(true);
  const door=s.snapshot().pools[0].door!;
  doIt(s,'dig',door.dry);
  expect(s.snapshot().waitReason).toContain('梯口受阻');
  doIt(s,'erase',door.dry);
  for(let i=0;i<2&&s.snapshot().pools[0].manual;i++)expect(act(s,'entry',source,narrowSide).ok).toBe(true);
  expect(s.snapshot().pools[0].manual).toBe(false);
  const route=grid.stroke(station,gate);
  for(const tile of route.slice(1,-1))expect(act(s,'road',tile)).toEqual({ok:true,value:'已铺好一格石路'});
  expect(act(s,'road',gate)).toEqual({ok:true,value:'站台与池岸已连通'});
  cell(s,t(31,0));
  const v=s.snapshot();
  expect(v.pools[1].waitReason).toContain('岸边太窄');
  expect(v.waitReason).toBeUndefined();
  expect(act(s,'road',t(17,1))).toEqual({ok:true,value:'已铺好一格石路'});
});

it('keeps a dirty-entrance warning during a service pause even with nobody left on the platform',()=>{
  const balance={...config.balance,guests:{...config.balance.guests,maxQueue:3}};
  const s=new Coast({...config,balance},1);
  doIt(s,'dig',source,4);doIt(s,'build',source);
  expand(s);road(s);run(s,102);
  s.act({tool:'service'});run(s,8); // Skip the train at 109, leaving guest #5 alone in the queue.
  s.act({tool:'service'});run(s,12);
  s.act({tool:'service'});run(s,35);
  const stalled=s.snapshot();
  expect(stalled).toMatchObject({open:false,waiting:0,arrived:5,paid:4});
  expect(stalled.guests.find(g=>g.blocked)).toMatchObject({number:5,blocked:'dirty'});
  expect(stalled.pools[0]).toMatchObject({occupied:1,bathing:0,busy:true});
  expect(stalled.pools[0].waitReason).toContain('刷洗');
  doIt(s,'brush',source);run(s,30);
  expect(s.snapshot()).toMatchObject({waiting:0,arrived:5,paid:5});
  expect(s.snapshot().pools[0].busy).toBe(false);
  doIt(s,'erase',gate);
});

it('quotes real transfers at the targeted cell, including waiting, a remaining deficit and surplus',()=>{
  const s=spring(false);
  cell(s,remote);
  const quote=(tile:Tile)=>bucketPreview(s.snapshot(),tile);
  expect(quote(remote)).toBeUndefined();
  expect(quote(source)).toEqual({intent:'fill',liters:500});
  doIt(s,'bucket',source);
  expect(quote(remote)).toEqual({intent:'pour',liters:500,left:0,short:17});
  doIt(s,'bucket',remote);
  expect(quote(source)).toEqual({intent:'fill',liters:0});
  expect(act(s,'bucket',source).ok).toBe(false);
  s.step();doIt(s,'bucket',source);
  expect(quote(remote)).toEqual({intent:'pour',liters:360,left:140,short:0});
  doIt(s,'bucket',remote);
  expect(quote(remote)).toEqual({intent:'pour',liters:0,left:140,short:0});
  expect(act(s,'bucket',remote).ok).toBe(false);
  s.step();
  expect(quote(source)).toEqual({intent:'fill',liters:360});
  ledger(s.snapshot());
});

it('retains bath numbers when construction order changes and a v3 save is replayed',()=>{
  const app=new CoastSession(config,1);
  construct(app,source,4);construct(app,remote,2);construct(app,remoteExtension,2);
  const expectNumbers=(v:CoastView)=>expect(v.pools.map(p=>[p.id,p.number])).toEqual([['bath-2',2],['bath-1',1]]);
  construct(app,hot,2);
  expectNumbers(app.view);
  expectNumbers(CoastSession.restore(config,app.save()).view);
});
