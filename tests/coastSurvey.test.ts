import {expect,it} from 'vitest';
import {terraceConfig} from '../src/content/load';
import {Coast,bucketPreview,proposeRoad,type CoastAction,type CoastView} from '../src/domain/coast';
import {passageKey} from '../src/domain/sluice';
import type {FieldAction,SpringAction} from '../src/domain/springDiscovery/field';

const config={...terraceConfig,surveyMode:true};

function island(seed=1) {
  const sim=new Coast(config,seed),{grid}=sim;
  const view=()=>sim.snapshot(),tile=(id:number)=>grid.cells[id].id;
  const field=()=>view().field!,active=()=>field().deep??field().shallow;
  function act(action:CoastAction) {
    const result=sim.act(action);
    if(!result.ok)throw Error(action.tool+' '+result.error);
    return result.value;
  }
  const tick=(n=1)=>{for(let i=0;i<n;i++)sim.step();};
  const survey=(op:FieldAction)=>act({tool:'dig',tile:op.type==='research'?grid.station:tile(op.id),survey:op});
  const dig=(type:SpringAction['type'],id:number)=>survey({type,id});
  const research=()=>survey({type:'research'});
  function lock(){
    // Read only the public rod signal. The test does not inspect the hidden bed.
    const spot=grid.cells.find(q=>sim.signal(q.center,0)?.id===q.id.i);
    if(!spot)throw Error('找不到可落脚的尺印');
    return {type:'probe',position:spot.center,id:spot.id.i} as const;
  }
  function uncover(){
    while(active().stage==='dig')dig('reveal',active().frontier[0]);
    const match=active().rocks.filter(r=>r.cap&&(r.warm&&r.connection==='joined'||r.crystal&&r.highJet));
    expect(match).toHaveLength(1);
    return match[0].id;
  }
  function open(){
    const id=uncover();
    for(const op of ['mark','confirm','open','open','open'] as const)dig(op,id);
    return id;
  }
  return {sim,grid,view,tile,field,active,tick,act,survey,dig,research,lock,uncover,open};
}

function balance(v:CoastView){
  const w=v.waterway!;
  expect(v.reserve).toBe(0);
  expect(w.supplied).toBeCloseTo(w.stored+w.taken+w.sea+w.seeped,6);
  expect(v.drawn).toBeCloseTo(v.bucket+v.spill+v.wastewater+w.stored+v.pools.reduce((n,p)=>n+p.volume,0),6);
}

it('从入住前台开始，无旧区框、隔土轰鸣和等泉队列。普通铲不触发泉眼，误挖可回填',()=>{
  const {sim,grid,tick,view,tile,field,act,dig}=island();
  const before=view();
  tick(80);
  expect(view()).toMatchObject({survey:[],source:undefined,arrived:0,waiting:0,open:false,events:[],money:before.money});
  expect(view().waitReason).toBeUndefined();
  expect(field().deep).toBeUndefined();
  const hot=field().shallow.hotStone;
  expect(sim.act({tool:'dig',tile:tile(hot)}).ok).toBe(false);
  const outside=grid.adjacent(tile(hot)).find(t=>!sim.inDeposit(t.i)&&!view().ramps[t.i])!;
  for(let n=0;n<12;n++)act({tool:'dig',tile:outside});
  expect(view().holes).toMatchObject([{i:outside.i,hot:false,rumbling:false,height:-3}]);
  expect(view().source).toBeUndefined();
  act({tool:'erase',tile:outside});
  expect(view().holes).toHaveLength(0);
  expect(sim.act({tool:'dig',tile:outside,survey:{type:'reveal',id:hot}}).ok).toBe(false);
  expect(sim.act({tool:'dig',tile:outside,survey:{type:'research'}}).ok).toBe(false);
  dig('reveal',hot);
  expect(view().holes).toMatchObject([{i:hot,height:-.25,hot:false,rumbling:false}]);
  act({tool:'erase',tile:tile(hot)});
  expect(field().shallow.frontier).toEqual([hot]);
  expect(view().holes).toHaveLength(0);
});

it('错判只留矛盾证据。定眼后必须完成三铲，开盖保留矿坑并在第一分钟后提供实有水量',()=>{
  const {sim,view,tile,act,field,dig,uncover,tick}=island();
  const id=uncover(),wrong=field().shallow.rocks.find(r=>r.cap&&r.id!==id)!.id;
  const revision=view().revision;
  dig('mark',wrong);dig('confirm',wrong);
  expect(field().shallow).toMatchObject({attempts:1,firstTry:false,stage:'choose'});
  expect(field().shallow.contradiction).toBeDefined();
  expect(view().revision).toBeGreaterThan(revision);
  expect(sim.act({tool:'dig',tile:tile(wrong)}).ok).toBe(false);
  dig('mark',id);dig('confirm',id);dig('open',id);dig('open',id);
  expect(view().source).toBeUndefined();
  expect(view().waterway!.sources).toEqual([]);
  expect(dig('open',id)).toContain('暖雾泉');
  expect(field()).toMatchObject({points:1,unlocked:false});
  expect(view().source).toEqual(tile(id));
  expect(view().holes).toHaveLength(field().shallow.total);
  expect(view().holes.find(t=>t.i===id)?.height).toBe(-.5);
  expect(sim.inDeposit(id)).toBe(false);
  expect(sim.act({tool:'erase',tile:tile(id)}).ok).toBe(false);
  expect(sim.act({tool:'bucket',tile:tile(id)}).ok).toBe(false);
  tick();
  expect(bucketPreview(view(),tile(id))).toMatchObject({intent:'fill',liters:32,temperatureC:41});
  act({tool:'bucket',tile:tile(id)});
  expect(view()).toMatchObject({bucket:32,bucketTemperatureC:41,drawn:32,rechargePerTick:32});
  expect(sim.act({tool:'bucket',tile:tile(id)}).ok).toBe(false);
  balance(view());
});

it('研究后未探定时照常施工，尺印避开新路。深泉先穿两层，已探定岩床不被桥或摆设占掉',()=>{
  const {sim,tile,view,field,act,open,research,lock,survey,dig,tick}=island();
  const mist=open();tick();act({tool:'bucket',tile:tile(mist)});
  research();
  expect(field()).toMatchObject({unlocked:true,points:0,deep:undefined,probed:undefined});
  const old=lock();
  expect(sim.inDeposit(old.id)).toBe(false);
  act({tool:'road',tile:tile(old.id)});
  expect(sim.act({tool:'dig',tile:tile(old.id),survey:old}).ok).toBe(false);
  const entry=lock();
  expect(entry.id).not.toBe(old.id);
  survey(entry);
  const at=tile(entry.id);
  expect(sim.inDeposit(entry.id)).toBe(true);
  for(const tool of ['bridge','lamp','road','dig'] as const)expect(sim.act({tool,tile:at}).ok).toBe(false);
  dig('reveal',entry.id);
  expect(field().partial).toBe(entry.id);
  expect(view().holes.find(h=>h.i===entry.id)?.height).toBe(-.25);
  act({tool:'erase',tile:at});
  expect(field().partial).toBeUndefined();
  expect(field().probed).toBe(entry.id);
  dig('reveal',entry.id);dig('reveal',entry.id);
  expect(view().holes.find(h=>h.i===entry.id)?.height).toBe(-.5);
  expect(sim.act({tool:'build',tile:at}).ok).toBe(false);
  const ember=open();
  expect(field().deep!.rocks.some(r=>r.id===old.id)).toBe(false);
  expect(view().roads.some(t=>t.i===old.id)).toBe(true);
  tick();
  expect(view().source).toEqual(tile(mist));
  expect(view().waterway!.sources).toEqual([
    {id:mist,flowLPerTick:32,temperatureC:41},{id:ember,flowLPerTick:18,temperatureC:47},
  ]);
  expect(bucketPreview(view(),tile(ember))).toMatchObject({intent:'fill',liters:18,temperatureC:47});
  act({tool:'bucket',tile:tile(ember)});
  expect(view()).toMatchObject({bucket:50,drawn:82,rechargePerTick:50});
  expect(view().bucketTemperatureC).toBeCloseTo((32*41+18*47)/50);
  balance(view());
});

it('原坑砌池保留积水，两泉分别注入各自汤池，满池仅余量进沟，从源池取水确实降低水位',()=>{
  const {view,tile,act,open,tick,research,survey,lock}=island();
  const mist=open();tick(3);
  act({tool:'build',tile:tile(mist)});
  expect(view().pools[0]).toMatchObject({source:true,temperatureC:41,volume:96});
  research();survey(lock());
  const ember=open();act({tool:'build',tile:tile(ember)});
  tick(4);
  expect(view().pools).toMatchObject([{volume:224,temperatureC:41},{volume:72,temperatureC:47}]);
  expect(bucketPreview(view(),tile(ember))).toMatchObject({intent:'fill',liters:72,temperatureC:47});
  act({tool:'bucket',tile:tile(ember)});
  expect(view().pools[1].volume).toBe(0);
  act({tool:'bucket',tile:tile(mist)});
  expect(view().pools[0].temperatureC).toBeCloseTo((224*41+72*47)/296);
  tick(30);
  expect(view().pools[0].volume).toBe(view().pools[0].capacity);
  expect(view().pools[1].volume).toBe(30*18);
  expect(view().waterway!.supplied).toBe(296+30*32-view().pools[0].capacity+96);
  tick(110);
  expect(view().drawn).toBe(3*32+144*50);
  balance(view());
});

it('经营岛上桥闸与保留的探坑共存，入口不可覆盖热泉，开闸后仍逐分钟守恒',()=>{
  const {sim,grid,view,act,open,tile,tick}=island();
  const source=open();
  const holes=new Set(view().holes.map(t=>t.i));
  const banks=(id:number)=>grid.adjacent(tile(id)).filter(t=>!holes.has(t.i)&&!view().ramps[t.i]);
  const middle=[...holes].find(i=>i!==source&&banks(i).length>=2)!;
  const [a,b]=banks(middle);
  expect(sim.act({tool:'bridge',tile:tile(source)}).ok).toBe(false);
  act({tool:'bridge',tile:a,span:[a.i,middle,b.i]});
  expect(view().bridges?.complete).toBe(true);
  const other=grid.adjacent(tile(source)).find(t=>holes.has(t.i))!;
  const edge=passageKey(source,other.i);
  act({tool:'gate',tile:tile(source),edge});
  tick(40);
  expect(view().waterway!.edges.find(e=>e.key===edge)?.setting).toBe('half');
  act({tool:'gate',tile:other,edge});
  tick(50);
  expect(view().waterway!.edges.find(e=>e.key===edge)?.setting).toBe('open');
  balance(view());
});

it.each([1,7,8,19,27,42,183,274])('岛 %i 当场砌浅泉、铺路接客，保留首池继续开深泉',seed=>{
  const {view,tile,act,open,tick,research,survey,lock}=island(seed);
  const mist=open();
  act({tool:'build',tile:tile(mist)});
  const first=view().pools[0];
  expect(first.door).toBeDefined();
  const road=proposeRoad(view(),first);
  expect(road.length).toBeGreaterThan(1);
  for(const t of road.slice(1))act({tool:'road',tile:t});
  tick(100);
  expect(view().paid).toBeGreaterThan(0);
  research();survey(lock());
  const ember=open();
  act({tool:'build',tile:tile(ember)});
  expect(view().pools).toHaveLength(2);
  expect(view().pools[1].door).toBeDefined();
  expect(view().pools[0].route?.at(-1)).toEqual(road.at(-1));
  balance(view());
});

it('旧经营局继续按四铲开泉和原储水口取水，拒绝在旧档插入鉴泉指令',()=>{
  const old=new Coast(terraceConfig,1),tile=old.grid.cells[268].id;
  expect(old.snapshot().field).toBeUndefined();
  expect(old.act({tool:'dig',tile,survey:{type:'research'}}).ok).toBe(false);
  for(let n=0;n<4;n++)expect(old.act({tool:'dig',tile}).ok).toBe(true);
  expect(old.snapshot()).toMatchObject({source:tile,reserve:old.snapshot().bucketCapacity});
  expect(old.act({tool:'bucket',tile}).ok).toBe(true);
});
