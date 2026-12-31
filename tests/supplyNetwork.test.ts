import {describe,it,expect} from 'vitest';
import {Coast} from '../src/domain/coast';
import {bucketPreview} from '../src/domain/coastWater';
import {maintenanceConfig} from '../src/content/load';
import {CoastTech} from '../src/domain/coastTech';
import {CoastSupply,intakePreview,type Receiver,type SupplyOrder} from '../src/domain/coastSupply';
import {pipeError,pipeQuote,tracePipe,type Pipe,type PipeSite} from '../src/domain/supplyRoute';
import {bathEffect,combine,measure,portion,pure} from '../src/domain/supplyMix';

const grid=new Coast(maintenanceConfig,1,true).grid;
const tile=(id:number)=>grid.cells[id].id;
function fixture(){
  const tech=new CoastTech(),network=new CoastSupply(tech,98);
  const targets=new Map<string,Receiver>();
  const site:PipeSite={grid,elevations:[],holes:[],lamps:[],pools:[]};
  const start=268;
  let budget=235;
  const find=(id:string)=>targets.get(id);
  function bath(id:string,index:number) {
    const bath={id,areaM2:2,capacityL:1000,volumeL:0,quality:98,solidWaste:0,dirtyLoad:0,
      vertices:[],islands:[],lined:true,guestIds:[]};
    targets.set(id,{bath,minimum:600});
    site.pools=[...site.pools,{id,shape:{cells:[tile(index)]}}];
    return bath;
  }
  // Actual shared sides on the pole-aware island. Select a seven-parcel route.
  const dist=new Map<number,number>([[start,0]]);
  for(const [i,n] of dist)if(n<6)for(const a of grid.adjacent(tile(i)))
    if(!dist.has(a.i)&&a.i!==grid.station.i)dist.set(a.i,n+1);
  const edges=[...dist].filter(([,n])=>n===6).map(([i])=>i);
  const first=bath('one',edges[0]),second=bath('two',edges[1]);
  function lay(pool:string,source=start){
    const plan={pool,source,path:tracePipe(site,source,pool)};
    const q=pipeQuote(site,network.snapshot(),plan);
    if(!q.ok)throw Error(q.error);
    return {kind:'lay' as const,plan,stamp:q.stamp};
  }
  const order=(o:SupplyOrder)=>network.order(o,site,find,cost=>{
    if(cost>budget)return false;
    budget-=cost;return true;
  },1);
  const activate=(reserve=500,bucket=0)=>network.activate(start,{reserve,bucket},[first,second]);
  const enable=()=>{tech.poured=tech.reopened=true;};
  function connect(){
    activate();enable();budget=1000;
    expect(order(lay('one')).ok).toBe(true);
  }
  return {site,network,find,first,second,tech,order,activate,enable,connect,lay,
    get cash(){return budget;},set cash(money:number){budget=money;}};
}

describe('管路报价与挂点',()=>{
  it('双井换接先关阀，复用回收的管泵，新井只扣实际送量，旧井与新井各自回水',()=>{
    const f=fixture();
    f.connect();
    const net=f.network,source=net.snapshot().lines[0].path[2],pool='one';
    net.attach({id:source,temperatureC:47,flowLPerTick:18});
    expect(f.order({kind:'start',pool,target:'full'}).ok).toBe(true);
    net.step(f.find);
    const reroute=f.lay(pool,source),before=net.snapshot(),cash=f.cash;
    expect(f.order(reroute).ok).toBe(false);
    expect(net.snapshot()).toEqual(before);
    expect(f.order({kind:'stop',pool}).ok).toBe(true);
    expect(f.order(reroute).ok).toBe(true);
    expect(f.cash).toBe(cash);
    expect(net.snapshot()).toMatchObject({inventory:{pumps:0,pipes:2},lines:[{source,running:false}]});
    expect(f.order({kind:'start',pool,target:20}).ok).toBe(true);
    expect(net.hand(net.wells[1]).ok).toBe(true);
    net.step(f.find);
    expect(net.snapshot().lines[0].delivered).toBe(0);
    net.step(f.find);
    expect(net.snapshot().lines[0].delivered).toBe(16);
    net.step(f.find);
    expect(net.snapshot()).toMatchObject({wells:[{reserve:500},{reserve:28}],
      lines:[{running:false,delivered:20,flow:4}],buckets:[{liters:16,temperature:47},{}]});
    expect(net.mix(f.first)).toMatchObject({liters:60,temperature:43,parts:{mist:40,ember:20}});
  });
  it('同池跨两处泉口时瞄准哪眼就预估哪眼，与起始井的顺序无关',()=>{
    const f=fixture();
    f.activate();
    f.network.attach({id:20,temperatureC:47,flowLPerTick:18});
    f.network.step(f.find);
    const v={...f.network.account(),supply:f.network.snapshot(),
      pools:[{source:true,capacity:1000,minimum:600,volume:0,shape:{cells:[tile(268),tile(20)]}}]};
    expect(bucketPreview(v,tile(20))).toMatchObject({liters:16,temperatureC:47});
    expect(bucketPreview(v,tile(268))).toMatchObject({liters:250,temperatureC:41});
  });
  it('首单前的手送有效，但净水不靠开店或刷漏最后一片解锁',()=>{
    const f=fixture();
    f.activate();
    expect(f.tech.snapshot(1).pipeLock).toContain('送');
    f.network.hand(f.network.wells[0]);
    expect(f.tech.poured).toBe(false);
    f.network.hand(undefined,f.find('one'));
    expect(f.tech.snapshot(0)).toMatchObject({paid:false,poured:true});
    expect(f.tech.tools(1).find(t=>t.id==='bucket')?.reason).toBeUndefined();
    for(const op of ['drain','scrub','exit','seal'] as const)f.tech.maintain('one',op,false);
    f.tech.deliver('one');f.tech.maintain('one','open',true);
    expect(f.order({kind:'filter',pool:'one'}).ok).toBe(false);
    for(const op of ['drain','scrub','exit','seal'] as const)f.tech.maintain('one',op,true);
    f.tech.deliver('two');f.tech.maintain('one','open',true);
    expect(f.order(f.lay('one')).ok).toBe(false);
    f.tech.deliver('one');f.tech.maintain('one','open',true);
    expect(f.order({kind:'filter',pool:'one'}).ok).toBe(true);
    expect(f.cash).toBe(67);
  });
  it('七格报价 236，差一文不扣，旧单与重复单均不覆盖，拆下再用不重复买',()=>{
    const f=fixture();f.activate();f.enable();
    const op=f.lay('one');
    expect(op.plan.path).toHaveLength(7);
    const before=f.network.snapshot();
    expect(f.order(op).ok).toBe(false);
    expect(f.cash).toBe(235);expect(f.network.snapshot()).toEqual(before);
    f.cash=236;
    expect(f.order({...op,stamp:'old'}).ok).toBe(false);
    expect(f.cash).toBe(236);
    expect(f.order(op).ok).toBe(true);expect(f.cash).toBe(0);
    expect(f.order(op).ok).toBe(false);
    expect(f.order({kind:'remove',pool:'one'}).ok).toBe(true);
    expect(f.network.snapshot().inventory).toMatchObject({pumps:1,pipes:7});
    expect(f.order(f.lay('two')).ok).toBe(true);
    expect(f.network.snapshot().inventory).toMatchObject({pumps:0,pipes:0});
  });
  it('拒绝越格、环路、穿过商铺和无桥的沟渠，挖断后修复不擅自开阀',()=>{
    const f=fixture();f.connect();
    const p=f.network.snapshot().lines[0],path=p.path;
    for(const route of [[path[0],path.at(-1)!],[path[0],path[1],...path],[-1],[]]){
      expect(pipeError(f.site,{...p,path:route})).toBeTruthy();
    }
    const block=tile(path[3]);
    expect(pipeError({...f.site,buildings:[block]},p)).toBeTruthy();
    expect(f.order({kind:'start',pool:'one',target:'minimum'}).ok).toBe(true);
    f.network.refresh({...f.site,holes:[block]});
    expect(f.network.snapshot().lines[0].broken).toContain('桥');
    f.network.step(f.find);f.network.refresh(f.site);f.network.step(f.find);
    expect(f.network.snapshot().lines[0]).toMatchObject({running:false,broken:undefined});
    expect(f.first.volumeL).toBe(0);
  });
  it('分水阀复用干管和一台泵，不能同一步给两池各送 40 升',()=>{
    const f=fixture();f.connect();
    const net=f.network;
    const extra:Pipe={source:268,pool:'two',path:tracePipe(f.site,268,'two')};
    expect(pipeQuote(f.site,net.snapshot(),extra).ok).toBe(false);
    expect(f.order({kind:'buy',id:'valve'}).ok).toBe(true);
    const old=net.snapshot().lines[0],cost=extra.path.filter(id=>!old.path.includes(id)).length*8;
    const cash=f.cash;
    expect(f.order(f.lay('two')).ok).toBe(true);
    expect(cash-f.cash).toBe(cost);
    const valve=(pool:string)=>f.order({kind:'start',pool,target:'full'});
    expect(valve('one').ok).toBe(true);expect(valve('two').ok).toBe(false);
    expect(f.order({kind:'remove',pool:'one'}).ok).toBe(false);
    net.step(f.find);
    expect(f.first.volumeL+f.second.volumeL).toBe(40);
    f.find('one')!.blocked='已有灵客动身';
    net.step(f.find);expect(f.first.volumeL).toBe(40);
    expect(valve('two').ok).toBe(true);
    net.step(f.find);expect(f.second.volumeL).toBe(40);
    expect(f.order({kind:'remove',pool:'one'}).ok).toBe(true);
    expect(net.snapshot().inventory.pumps).toBe(0);
  });
});

describe('跨容器计量与泉效',()=>{
  it('木桶先取，井空时本步不泵，下一步只送实有的 30 升；检修停送不再扣井储',()=>{
    const f=fixture();f.connect();
    const w=f.network.wells[0];w.reserve=250;
    f.order({kind:'start',pool:'one',target:100});
    expect(f.network.hand(w).ok).toBe(true);
    expect(f.network.step(f.find).get(w.id)).toBe(2);
    expect(f.first.volumeL).toBe(0);
    f.network.step(f.find);expect(f.first.volumeL).toBe(30);
    f.find('one')!.blocked='店主在池中';f.network.step(f.find);
    expect(w.reserve).toBe(60);
    expect(f.network.snapshot().lines[0]).toMatchObject({running:false,reason:'店主在池中'});
  });
  it('旧井和桶的超额入迁移罐，手提优先用罐，不补发初储、不倒扣现金',()=>{
    const f=fixture();f.activate(570,500);f.activate(570,500);
    const s=f.network;
    expect(s.snapshot()).toMatchObject({migration:320,buckets:[{liters:250},{liters:0}],wells:[{reserve:500}]});
    s.hand(undefined,f.find('one'));s.hand(s.wells[0]);
    expect(s.snapshot().migration).toBe(70);
    s.hand(undefined,f.find('one'));s.hand(s.wells[0]);
    expect(s.wells[0].reserve).toBe(320);
    expect(f.first.volumeL+s.carried+s.wells[0].reserve).toBe(1070);
  });
  it('运水车能分装两种泉，按量倒入、排水和回储保留比例',()=>{
    const f=fixture();f.connect();
    const n=f.network;
    n.pickSite(21,'wind');n.uncover(21);
    expect(n.wells[1].reserve).toBe(250);
    for(const id of ['bucket','cart'] as const)expect(f.order({kind:'buy',id}).ok).toBe(true);
    n.hand(n.wells[0]);f.order({kind:'bucket',second:true});n.hand(n.wells[1]);
    expect(n.snapshot().buckets.map(b=>b.liters)).toEqual([500,250]);
    n.hand(undefined,f.find('one'));f.order({kind:'bucket',second:false});n.hand(undefined,f.find('one'));
    expect(n.mix(f.first)).toMatchObject({liters:750,temperature:39,marks:['mist','wind']});
    f.first.volumeL-=75;n.reduce(f.first);
    expect(n.mix(f.first)).toMatchObject({liters:675,temperature:39,parts:{mist:450,wind:225}});
    expect(n.step(f.find).get(21)).toBe(2);
    expect(n.wells[1].reserve).toBe(50);
    f.first.volumeL=0;n.reduce(f.first);expect(n.mix(f.first).temperature).toBeUndefined();
  });
  it('三种送量夹在池容内，拒绝负值，亮纹与热量按升数判定',()=>{
    const f=fixture();f.activate();
    const p={capacity:860,minimum:517,volume:500},w=f.network.wells[0];
    expect(intakePreview(p,w,'minimum').liters).toBe(17);
    expect(intakePreview(p,w,'full').liters).toBe(360);
    expect(intakePreview(p,w,500).liters).toBe(360);
    expect(Number.isNaN(intakePreview(p,w,-1).liters)).toBe(true);
    const mixed=combine(pure(150),pure(100,'ember'));
    expect(portion(mixed,100)).toMatchObject({mist:60,ember:40});
    expect(measure(combine(pure(501),pure(249,'wind'))).marks).toEqual(['mist']);
    const hot=measure(combine(pure(500),pure(250,'ember')));
    expect(hot.temperature).toBe(43);
    expect(bathEffect(hot,true,'ember')).toMatchObject({bonus:6,dirt:30});
    expect(bathEffect(measure(pure(300)),true,'wind').dirt).toBe(20);
    expect(bathEffect(measure(pure(300,'moss')),true,'wind').dirt).toBe(10);
    expect(bathEffect(measure(combine(pure(500),pure(250,'wind'))),true,'wind')).toMatchObject({duration:6,dirt:15});
    expect(bathEffect(measure(pure(300,'ember')),true,'ember').bonus).toBe(0);
  });
});
