import {describe,expect,it} from 'vitest';
import {maintenanceConfig} from '../src/content/load';
import {coastGrid} from '../src/domain/dualIsland';
import {CoastMarket,type MarketOrder,type MarketSite} from '../src/domain/coastMarket';
import {marketOrder,marketPage} from '../src/ui/coastMarket';

const terrain=coastGrid(17,maintenanceConfig.coast.grid);
const neighbours=(id:number)=>terrain.adjacent(terrain.cells[id].id).map(t=>terrain.cells.indexOf(terrain.cell(t)));
const road=terrain.cells.findIndex((_,id)=>neighbours(id).length>=5);
const free=terrain.cells.map((_,id)=>id).filter(n=>n!==road);
const site:MarketSite={free,roads:[road],traffic:[road],pools:[{id:'bath-1',number:1,canHang:true},{id:'bath-2',number:2,canHang:true}]};

function shop(cash=4000){
  const market=new CoastMarket(terrain,17);
  const money={cash,fees:[] as number[]};
  const charge=(fee:number)=>{
    if(fee>money.cash)return false;
    money.fees.push(fee);money.cash-=fee;return true;
  };
  const order=(o:MarketOrder,s=site)=>market.act(o,s,charge);
  function go(kind:string,arg='',id?:number,front?:number){
    const r=order({kind,arg,id,front});
    if(!r.ok)throw Error(kind+' '+arg+' · '+r.error);
  }
  function craft(no:number|undefined,...actions:string[]){for(const arg of actions)go('craft',arg,no);}
  const snap=()=>market.snapshot();
  const wait=(n:number)=>{for(let i=0;i<n;i++)market.arrival();};
  const welcome=(n=1)=>{for(let i=n;i<n+6;i++)market.welcome(i);return snap().orders;};
  function click(key:string,tab:'herbs'|'garden'|'street'){
    const html=marketPage(tab,snap(),site,money.cash,true);
    const node=html.split('<button').find(n=>n.startsWith(' type="button" data-book="'+key+'"'));
    if(!node||node.split('>')[0].includes('disabled'))throw Error('找不到可用按钮 '+key);
    const o=marketOrder(key);
    if(!o)throw Error(key);
    const r=order(o);
    if(!r.ok)throw Error(key+' · '+r.error);
  }
  return {market,go,order,craft,snap,money,wait,welcome,charge,click};
}

describe('主岛手册与用地',()=>{
  it('使用中文按钮完成置办、手工、挂包、分茶和双面烤串，手册与试卖分账',()=>{
    const {snap,money,click}=shop();
    for(const tab of ['herbs','garden','street'] as const){
      const before=marketPage(tab,snap(),site,9999,false);
      expect(before).toContain('首单后开放');
      expect(before).not.toMatch(/<button[^>]*class="wu-primary" (?!disabled)/);
    }
    const herbs=(...keys:string[])=>keys.forEach(k=>click('mk-'+k,'herbs'));
    const street=(...keys:string[])=>keys.forEach(k=>click('mk-'+k,'street'));
    herbs('buy:herbs','craft:add1','craft:grind','craft:add0','craft:smell','craft:makeHerb','hang:bath-1:1');
    click('mk-buy:garden','garden');
    street('buy:tea','craft:pour0:1','craft:pour0:1','craft:pour0:1','craft:makeTea:1',
        'buy:dango','craft:fire:2','craft:flip:2','craft:fire:2','craft:brush0:2','craft:makeDango:2');
    expect(snap().carts.map(c=>c.stock)).toEqual([2,1]);
    expect(snap().bags[0]).toMatchObject({name:'晚风汤',hand:true,pool:'bath-1',left:3});
    expect(money.cash).toBe(4000-120-72-108-144-4-4);
    expect(marketOrder('mk-move:1::37')).toEqual({kind:'move',arg:'1',front:37});
    expect(marketOrder('mk-hang:%xx:2')).toBeUndefined();
    for(const tab of ['herbs','garden','street'] as const){
      const state=snap(),html=marketPage(tab,state,site,money.cash,true);
      const targets=tab==='garden'?state.beds:tab==='street'?state.carts:[];
      const locations:string[]=[];
      for(const [,key] of html.matchAll(/data-book="([^"]+)"/g)){
        // CoastBook handles camera commands without adding a market order to the save.
        if(key.startsWith('locate-')){
          expect(marketOrder(key),key).toBeUndefined();
          locations.push(key);
        }else expect(marketOrder(key),key).toBeDefined();
      }
      expect(locations).toEqual(targets.map(t=>'locate-'+t.id));
    }
  });
  it('共边且同高才可开摊，车格和柜前都有保护，收车后解锁，挪车不丢库存',()=>{
    const {go,market,snap,money,order}=shop();
    const id=neighbours(road)[0],other=neighbours(road)[1];
    const faces=new Map([[id,[] as number[]],[other,[road]]]);
    const noSale={...site,fronts:faces};
    expect(order({kind:'buy',arg:'tea',id},noSale).ok).toBe(false);
    expect(order({kind:'buy',arg:'dango'}).ok).toBe(false);
    expect(order({kind:'buy',arg:'garden'},{...site,free:[id]}).ok).toBe(false);
    expect(money.fees).toHaveLength(0);
    expect(order({kind:'buy',arg:'tea'},noSale).ok).toBe(true);
    expect(snap().places).toEqual([{id:other,kind:'tea',front:road}]);
    expect(market.blocks(road)&&market.blocks(other)).toBe(true);
    go('tray','',1,0);go('pack','1');
    expect(market.blocks(road)||market.blocks(other)).toBe(false);
    go('move','1',id);
    expect(snap().carts[0]).toMatchObject({stock:6,id,front:road});
    expect(money.fees).toEqual([108,12]);
  });
  it('真实到站生长，同熟先记种再代收。移畦按共边判定，保留铃月柚可迎祖孙',()=>{
    const {market,go,snap,wait,order}=shop();
    const [a,b]=free;
    const away=free.find(i=>i!==a&&!neighbours(a).includes(i))!;
    expect(order({kind:'buy',arg:'garden'},{...site,free:[a,away]}).ok).toBe(true);
    expect(neighbours(a)).not.toContain(away);
    go('keep','',0);wait(6);
    expect(snap().discovered).toEqual([]);
    const dest=neighbours(a).find(i=>i!==road)??b;
    go('shift','',1,dest);
    expect(snap().discovered).toEqual([3]);
    go('breed','',3);go('next','',0,3);go('harvest');
    expect(snap().stock).toEqual([0,3,0]);
    expect(snap().beds[0]).toMatchObject({next:3,age:3});
    go('keep','',0);go('harvest');go('keep','',0);
    go('buy','bed3');go('buy','bed4');go('buy','auto');
    wait(3);
    expect(snap().stock).toEqual([6,6,3]);
    expect(market.story()).toMatchObject({bred:true,ripe:true});
    expect(snap().beds.filter(b=>b.age===3)).toHaveLength(1);
    go('keep','',0);go('harvest');
    expect(market.story().ripe).toBe(false);
    expect(snap().stock[0]).toBe(9);
  });
  it('分货守恒，两类开张后可自动配送，关门当份只回篮一次',()=>{
    const {go,snap,wait,order}=shop();
    go('buy','garden');wait(3);go('harvest');go('buy','shelf');
    go('buy','herbs');
    expect(order({kind:'buy',arg:'delivery'}).ok).toBe(false);
    go('buy','tea');go('buy','delivery');
    go('route','split',0);go('route','tea',1);
    go('pack','1');wait(3);go('harvest');
    expect(snap().stock).toEqual([5,6,0]);
    expect(snap().shares.herbs).toEqual([2,1,0]);
    go('move','1');expect(snap().shares.tea).toEqual([0,0,0]);
    go('sort');go('back','tea',1);
    expect(snap().stock).toEqual([3,5,0]);
    expect(snap().shares.tea).toEqual([1,0,0]);
    go('next','',0,2);go('buy','rotation');go('rotate','',0);
    wait(3);go('harvest');
    expect(snap().beds[0]).toMatchObject({crop:2,next:0});
    wait(3);go('harvest');
    expect(snap().beds[0]).toMatchObject({crop:0,next:2});
  });
});

describe('主岛药汤与剧情预约',()=>{
  it('成品无手作图鉴，留份随包退柜。普通与预约分别在动身锁份，谢客退回原栏',()=>{
    const {market,go,snap,welcome,order}=shop();
    go('buy','sample');go('hang','bath-1',1);market.hold('晚风汤');
    expect(snap().bags[0]).toMatchObject({left:2,held:true,locked:0});
    const picks=welcome().filter(o=>o.aroma==='晚风汤');
    expect(picks).toHaveLength(2);
    for(const {guest} of picks){
      expect(market.prefer(guest,'bath-1')).toBe(1);
      market.reserve(guest,'bath-1');market.reserve(guest,'bath-1');
    }
    expect(order({kind:'take',arg:'bath-1'}).ok).toBe(false);
    market.cancel(picks[0].guest);
    expect(snap().bags[0]).toMatchObject({left:1,held:true,locked:1});
    expect(market.checkout(picks[1].guest,'bath-1',true,[])).toEqual({fee:6,name:'晚风汤'});
    expect(market.checkout(picks[1].guest,'bath-1',true,[])).toEqual({fee:0});
    expect(snap().windEntry).toBe(false);
    market.detach('bath-1');
    expect(market.canServe('bath-1','晚风汤')).toBe(false);
    go('hang','bath-2',1);
    expect(market.canServe('bath-2','晚风汤')).toBe(true);
    market.reserve(-1,'bath-2','晚风汤');
    expect(snap().bags[0]).toMatchObject({left:1,held:false,locked:1,used:1});
    market.cancel(-1);
    expect(snap().bags[0]).toMatchObject({left:1,held:true,locked:0,used:1});
    market.hold(undefined);
    expect(snap().bags[0]).toMatchObject({left:2,held:false});
    expect(snap().recipes).toHaveLength(0);
  });
  it('闻枝只接受亲手扎的暖柚汤。临时谢客返还预约，批配包可接待普通客',()=>{
    const {market,go,craft,snap}=shop();
    go('buy','herbs');craft(undefined,'add0','add2','smell','makeHerb');
    go('supply','',0,1);go('supply','',2,1);go('blend','暖柚汤',1);
    go('hang','bath-1',2);go('hang','bath-2',1);
    market.hold('暖柚汤');
    expect(market.canServe('bath-1','暖柚汤')).toBe(false);
    expect(market.canServe('bath-2','暖柚汤')).toBe(true);
    market.reserve(-11,'bath-2','暖柚汤');
    expect(market.canServe('bath-2','暖柚汤')).toBe(false);
    market.cancel(-11);expect(snap().bags[0].held).toBe(true);
    market.reserve(-12,'bath-2','暖柚汤');
    expect(market.checkout(-12,'bath-2',false,[]).fee).toBe(6);
    expect(snap().bags[0]).toMatchObject({left:2,held:false,locked:0,used:1});
  });
  it('同一步耗尽时低池号优先续包，不扣成品费，没余药就停',()=>{
    const {market,go,snap,money}=shop();
    go('buy','sample');go('buy','sample');go('buy','sample');
    go('hang','bath-2',1);go('hang','bath-1',2);go('renew','bath-2');go('renew','bath-1');
    for(let i=1;i<=6;i++){
      const pool=i<=3?'bath-2':'bath-1';
      market.reserve(-i,pool,'晚风汤');
      expect(market.checkout(-i,pool,false,[]).fee).toBe(6);
      market.depart(-i);
    }
    market.step(true,[],()=>false);
    expect(snap().bags).toMatchObject([{pool:'bath-1',no:3,left:3}]);
    expect(money.fees).toEqual([18,18,18]);
  });
  it('手工记方、刻度杵、分香碟、独家方和无材料停配都使用同一库存',()=>{
    const {go,market,craft,snap,order,charge,money}=shop();
    go('buy','herbs');
    expect(order({kind:'blend',arg:'晚风汤',id:1}).ok).toBe(false);
    craft(undefined,'add1','grind','add0','smell','makeHerb');
    go('hang','bath-1',1);market.reserve(-1,'bath-1','晚风汤');
    market.checkout(-1,'bath-1',true,[]);
    expect(snap().windEntry).toBe(true);
    go('buy','pestle');craft(undefined,'scale','add0','add1','fine','smell','makeHerb');
    go('buy','dish');craft(undefined,'split0','grind','add1','grind','returnDose','smell','makeHerb');
    expect(snap().bags.map(b=>b.name)).toEqual(['晚风汤','清柚汤','两头甜']);
    market.learnSecret();go('buy','mixer');go('mix','闻枝汤',1);
    market.step(true,[],charge);
    expect(snap().mixer.count).toBe(1);
    go('supply','',1,1);go('supply','',2,1);
    market.step(false,[],charge);expect(snap().mixer.count).toBe(1);
    market.step(true,[],charge);market.step(true,[],charge);
    expect(snap().bags.at(-1)?.name).toBe('闻枝汤');
    expect(snap().stock).toEqual([0,0,0]);
    expect(snap().mixer.count).toBe(0);
    expect(money.fees).toEqual([120,18,4,36,4,2,2]);
  });
});

describe('主岛售货与雇工',()=>{
  it('每六位的需求独立打乱，柜面最后一杯只交一次，客未到柜回库，剧情借柜不消费',()=>{
    const {market,go,snap,craft,welcome,order}=shop();
    const group=welcome();
    expect(group.filter(o=>o.snack==='tea')).toHaveLength(3);
    expect(group.filter(o=>o.snack==='dango')).toHaveLength(2);
    expect(group).toEqual(shop().welcome());
    go('buy','tea');
    craft(1,'pour0','pour0','pour0','makeTea');
    const tea=group.filter(o=>o.snack==='tea').map(x=>x.guest);
    for(const n of tea){
      market.reserve(n,'bath-1');
      expect(market.checkout(n,'bath-1',false,[road]).fee).toBe(0);
    }
    expect(snap().carts[0]).toMatchObject({stock:0,reserved:2,sold:0});
    expect(order({kind:'buy',arg:'staff'}).ok).toBe(false);
    expect(market.pass(tea[0],road+1)).toBe(0);
    expect(market.pass(tea[0],road)).toBe(8);
    expect(market.pass(tea[0],road)).toBe(0);
    expect(market.pass(tea[2],road)).toBe(0);
    market.depart(tea[1]);
    expect(snap().carts[0]).toMatchObject({stock:1,reserved:0,sold:1});
    expect(order({kind:'pack',arg:'1'}).ok).toBe(false);
    market.depart(tea[0]);market.reserve(-3,'bath-1');market.borrow(-3,road);
    expect(order({kind:'pack',arg:'1'}).ok).toBe(false);
    market.checkout(-3,'bath-1',false,[road]);
    expect(market.pass(-3,road)).toBe(0);
    market.depart(-3);
    go('pack','1');
    expect(snap().streetSales).toBe(1);
    expect(snap().trails).toHaveLength(3);
  });
  it('雇工只在交付后、通路且开门才补，买料需许可，整盘缺钱不动账，筛后每盘 15 文',()=>{
    const {market,go,snap,craft,welcome,charge,money}=shop();
    go('buy','tea');craft(1,'pour0','pour0','pour0','makeTea');
    const people=welcome().filter(o=>o.snack==='tea');
    for(const {guest} of people.slice(0,2)){market.reserve(guest,'bath-1');market.checkout(guest,'bath-1',false,[road]);}
    market.pass(people[0].guest,road);
    go('buy','staff');go('buy','sieve');go('staff','',1,3);
    market.step(true,[road],charge);expect(snap().staff.trays).toBe(3);
    market.pass(people[1].guest,road);market.step(true,[road],charge);
    expect(snap().staff.trays).toBe(3);
    go('restock');market.step(false,[road],charge);market.step(true,[],charge);
    expect(snap().staff.trays).toBe(3);
    money.cash=14;market.step(true,[road],charge);
    expect(snap().staff.trays).toBe(3);
    expect(money.cash).toBe(14);
    money.cash=15;market.step(true,[road],charge);market.step(true,[road],charge);
    expect(money.cash).toBe(0);
    expect(snap().staff.trays).toBe(2);
    expect(snap().carts[0].stock).toBe(6);
    for(const {guest} of people)market.depart(guest);
    go('pack','1');expect(snap().staff.trays).toBe(0);
  });
  it('双味饮品、双签炉、小刷、留料、挂推荐都改变岛上的真实制售',()=>{
    const {market,go,snap,craft,welcome,money,order}=shop();
    go('buy','tea');go('buy','dango');
    expect(order({kind:'tray',id:2,front:0}).ok).toBe(false);
    craft(1,'pour0','pour0','pour0','makeTea');
    go('buy','tray');craft(1,'tray00','tray12','pourAgain','makeTea');
    craft(2,'fire','flip','fire','brush0','makeDango');
    go('buy','grill');
    craft(2,'second','firePair','flipPair','firePair','brush1','makeDango','swap');
    go('buy','brush');craft(2,'brush0','small','paint24','makeDango');
    expect(money.fees.slice(-1)).toEqual([6]);
    const income:number[]=[];
    for(let i=1;i<13;i+=6){
      for(const {guest} of welcome(i)){
        market.reserve(guest,'bath-1');market.checkout(guest,'bath-1',false,[road]);
        income.push(market.pass(guest,road));market.depart(guest);
      }
    }
    expect(income.filter(n=>n===9)).toHaveLength(2);
    expect(income.filter(n=>n===12)).toHaveLength(1);
    go('buy','recommend');go('recommend','tea',1);
    const group=welcome(13);
    expect(group.filter(g=>g.flavor===1)).toHaveLength(1);
    go('buy','clip');go('buy','clip2');go('supply','',0,1);go('clip','tea');
    go('buy','herbs');craft(undefined,'add0','add1','grind','smell','makeHerb');
    expect(snap().stock[0]).toBe(1);
    expect(order({kind:'send',arg:'herbs',id:0}).ok).toBe(false);
    craft(1,'pour0','pour0','pour0','makeTea');
    expect(snap().stock[0]).toBe(0);
    expect(snap().clips).toHaveLength(0);
  });
  it('现金不足保留手作进度和已分配的原料，重复确认不再扣钱',()=>{
    const {money,craft,go,snap,order}=shop(111);
    go('buy','tea');craft(1,'pour0','pour0','pour0');
    const before=snap();
    expect(order({kind:'craft',arg:'makeTea',id:1}).ok).toBe(false);
    expect(snap()).toEqual(before);
    money.cash=4;craft(1,'makeTea');
    expect(order({kind:'craft',arg:'makeTea',id:1}).ok).toBe(false);
    expect(money.fees).toEqual([108,4]);
  });
});
