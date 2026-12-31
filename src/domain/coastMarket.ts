import type {Result} from '../ports/types';
import type {IslandGrid} from './quadGrid';
import type {Charge} from './coastTech';
import {err,ok} from './types';
import {crops,type Craft} from './workshop';
import {workshopTech,type WorkshopTechId} from './workshopTech';
import {MarketCounter,type Cart,type StoryRecipe,type Street} from './coastMarketCounter';
import {MarketLand,varieties} from './coastMarketGarden';
import {MarketKitchen,shopNames,shops,type Delivery} from './coastMarketCraft';

export type MarketSite=Readonly<{
  free:readonly number[];
  roads:readonly number[];
  traffic?:readonly number[];
  fronts?:ReadonlyMap<number,readonly number[]>;
  pools:readonly {id:string;number:number;canHang:boolean}[];
}>;
export type MarketPlace={id:number;kind:'bed'|'tea'|'dango';front?:number;ripe?:boolean};
export type MarketOrder=Readonly<{kind:string;arg?:string;id?:number;front?:number}>;
export const deliveries=['basket','split',...shops] as const;
type Response=Result<string,string>;
type Offer={id:string;name:string;price:number;effect:string;requires:string;owned:boolean;ready:boolean};
const islandEffects:Partial<Record<WorkshopTechId,string>>={
  tray:'可为两杯各选一种料，分味茶每杯九文。',pestle:'开启连磨后，一次可把整钵磨至细末。',
  clip:'保留本次手作的原料，其他工位不得取用。',clip2:'可同时给两处工位留料。'
};

/** Counters own product reservations. Only the enclosing island credits the returned fees. */
export class CoastMarket {
  private readonly land:MarketLand;
  private readonly counter:MarketCounter;
  private readonly kitchen:MarketKitchen;
  private readonly licensed=new Set<string>();
  constructor(grid:IslandGrid,seed:number){
    this.land=new MarketLand(grid);
    this.counter=new MarketCounter(seed);
    this.kitchen=new MarketKitchen(this.counter);
  }
  regrid(grid:IslandGrid){this.land.regrid(grid);}

  private offers():Offer[]{
    const {counter:c,land:g,kitchen:k}=this;
    const open=shops.filter(kind=>k.open(kind)).length;
    const basic=(id:string,name:string,price:number,effect:string,requires='已收首笔浴资',ready=true)=>
      ({id,name,price,effect,requires,ready,owned:this.licensed.has(id)});
    const unlocks:Record<WorkshopTechId,boolean>={
      bed3:g.harvested,bed4:g.beds.length>=3,rotation:g.changed,sieve:c.handTea,tray:k.learnedPour,
      grill:k.draft.skewers>0,brush:k.draft.glazes.length>=2,pestle:k.draft.bags>0,
      dish:c.learned.has('晚风汤')&&c.learned.has('清柚汤'),clip:c.handSold,
      clip2:this.licensed.has('clip'),recommend:c.favorites.tea.size>=2||c.favorites.dango.size>=2
    };
    return [
      basic('sample','成品晚风汤',18,'每包三份，直接挂池。成品不记方。'),
      basic('herbs','调香案',120,'附月柚、风铃叶各一份。试香免费，扎包才扣料。'),
      basic('mixer','雇调香师',0,'按授权数量照方制作，缺料就等。','亲手记下一方',k.draft.bags>0),
      basic('garden','苗圃',72,'自动选两格空地种柚和叶，三班车后每畦收三份。'),
      basic('auto','整园代收',0,'成熟后自动采收，跳过留景畦。','已扩第三畦',g.beds.length>=3),
      basic('shelf','分货架',0,'一键把各味原料分到营业的三处。','收过一茬',g.harvested),
      basic('delivery','自动配送',0,'按每种收成的去向分货，关门的份留在篮里。','已置办分货架，至少两类工位开张',this.licensed.has('shelf')&&open>=2),
      basic('tea','茶车',108,'柜面朝向共边的普通客路，每杯 8 文。'),
      basic('dango','团子车',144,'烤成一串后可备整盘，每串 10 文。','已经开过茶摊',c.carts.some(x=>x.kind==='tea')),
      basic('staff','雇摊员',90,'每盘另付 6 文。只给获授权的车补货。','亲手分茶并实际卖出一杯',c.handTea),
      ...workshopTech.map(t=>({...t,effect:islandEffects[t.id]??t.effect,owned:this.licensed.has(t.id),ready:unlocks[t.id]}))
    ];
  }
  private cart(no:number){return this.counter.carts.find(c=>c.no===no);}
  private free(site:MarketSite){return this.land.empty(site,id=>this.blocks(id));}
  private position(site:MarketSite,kind:Street,order:MarketOrder,cart?:Cart){
    const current=cart?.id!==undefined&&cart.front!==undefined?{id:cart.id,front:cart.front}:undefined;
    const choices=this.land.fronts(site,this.free(site),this.counter.recent(kind),current);
    return choices.find(p=>(order.id===undefined||order.id===p.id)&&(order.front===undefined||order.front===p.front)&&
      (order.kind!=='turn'||p.id===current?.id));
  }
  private buy(order:MarketOrder,site:MarketSite,charge:Charge):Response{
    const item=this.offers().find(x=>x.id===order.arg);
    if(!item)return err('找不到这项置办');
    if(item.owned)return err('已经置办过了');
    if(!item.ready)return err('还需'+item.requires);
    const {id,name,price}=item,{land:g,counter:c,kitchen:k}=this;
    const beds=id==='garden'?2:id==='bed3'||id==='bed4'?1:0;
    const plots=beds?g.plots(this.free(site),beds,order.id):[];
    if(plots.length!==beds)return err('缺 '+beds+' 格可用平地，请先清出空地');
    const vehicle=id==='tea'||id==='dango';
    const pos=vehicle?this.position(site,id,order):undefined;
    if(vehicle&&!pos)return err('请在普通客路旁留一格共边的空地');
    if(price&&!charge(price,name))return err('钱不够，未置办'+name);
    if(vehicle&&pos){
      const no=c.carts.length+1;
      c.carts.push({no,kind:id,...pos,goods:[],sold:0});
      return ok(name+'已摆在 '+pos.id+' 格，柜面朝向 '+pos.front+' 格');
    }
    if(id==='sample'){
      c.addBag('晚风汤',false);return ok('已购晚风汤一包，可挂给三位客人');
    }
    this.licensed.add(id);
    if(id==='herbs'){k.table=true;k.shares.herbs[0]++;k.shares.herbs[1]++;}
    if(id==='auto')g.auto=true;
    if(id==='delivery')g.deliver=true;
    if(id==='staff')k.staff.hired=true;
    if(id==='mixer')k.mixer.hired=true;
    const tool=workshopTech.find(t=>t.id===id);
    if(tool)k.draft.tools.push(tool.id);
    plots.forEach((tile,i)=>g.newPlot(tile,id==='bed3'?2:i));
    return ok(name+'已启用 · '+item.effect);
  }
  private move(order:MarketOrder,site:MarketSite){
    const c=this.cart(Number(order.arg));
    if(!c)return err('找不到这辆摊车');
    if(this.counter.busy(c))return err('客人已留货或借柜，等回站后再挪车');
    if(order.kind==='pack'){
      if(c.id===undefined)return err('已经收车');
      c.front=c.id=undefined;
      if(this.kitchen.staff.cart===c.no)this.stopStaff();
      return ok('已收车，保留库存并清除补货授权');
    }
    const dest=this.position(site,c.kind,order,c);
    if(!dest)return err(order.kind==='turn'?'这一格没有别的共边客路':'请在客路旁留一格共边空地');
    Object.assign(c,dest);
    return ok('车在 '+dest.id+' 格，柜面朝向 '+dest.front+' 格');
  }
  private stopStaff(){
    Object.assign(this.kitchen.staff,{cart:0,trays:0,buy:false,note:'已停补'});
    return ok('摊员已停补');
  }
  private authorize(no:number,count:number){
    const a=this.kitchen.staff,c=this.cart(no);
    if(!a.hired)return err('请先雇摊员');
    if(!count)return this.stopStaff();
    if(!c||c.id===undefined||![1,3].includes(count))return err('请选择已开张的车和盘数');
    if(c.kind==='dango'&&!this.kitchen.draft.skewers)return err('先亲手烤成一串');
    if(a.trays&&a.cart!==no)count=a.trays;
    Object.assign(a,{cart:no,trays:count,note:'等库存售罄再补'});
    return ok('已授权 '+no+' 号车补 '+count+' 盘，不预扣工钱');
  }
  act(order:MarketOrder,site:MarketSite,charge:Charge):Response{
    const {kind,arg='',id=-1,front=-1}=order;
    if(typeof arg!=='string'||!Number.isSafeInteger(id)||!Number.isSafeInteger(front))return err('经营指令无效');
    const {kitchen:k,land:g,counter:c}=this;
    const shop=arg as Craft;
    switch(kind){
      case 'buy':return this.buy(order,site,charge);
      case 'move':case 'turn':case 'pack':return this.move(order,site);
      case 'hang':return c.hang(id,arg,site);
      case 'take':return c.take(arg);
      case 'renew':return c.renew(arg,site);
      case 'harvest':return g.harvest(k);
      case 'shift':return g.shift(id,this.free(site),order.front);
      case 'plant':case 'next':case 'rotate':case 'keep':return g.tweak(kind,id,front,this.licensed.has('rotation'));
      case 'breed':{
        if(!g.discovered.has(id)||g.bred.has(id))return err('先让两畦相邻、异种的作物同时成熟');
        g.bred.add(id);return ok('已选育'+varieties[id]+'，现在可以种了');
      }
      case 'auto':case 'delivery':{
        if(!this.licensed.has(kind))return err('请先置办对应升级');
        if(kind==='auto')g.auto=!g.auto;
        else g.deliver=!g.deliver;
        return ok((kind==='auto'?'整园代收':'自动配送')+((kind==='auto'?g.auto:g.deliver)?'已开启':'已关闭'));
      }
      case 'route':{
        if(!this.licensed.has('delivery')||!crops[id]||!deliveries.includes(arg as Delivery))return err('先开通自动配送并选择去向');
        k.delivery[id]=arg as Delivery;return ok('已修改'+crops[id]+'的收获去向');
      }
      case 'supply':{
        if(!crops[id]||![1,3].includes(front))return err('请选择有效原料和数量');
        if(!charge(2*front,'补买'+crops[id]))return err('钱不够，未买料');
        k.draft.stock[id]+=front;return ok('篮里添了 '+front+' 份'+crops[id]);
      }
      case 'send':case 'back':return k.transfer(shop,id,kind==='back');
      case 'sort':return this.licensed.has('shelf')?k.distribute():err('先置办分货架');
      case 'clip':return k.clip(shop);
      case 'craft':{
        const cart=this.cart(id);
        if(id!==-1&&!cart)return err('请先选车');
        return k.craft(cart?.kind??'herbs',arg,charge,cart);
      }
      case 'blend':return k.blend(arg,id,charge);
      case 'mix':{
        if(!k.mixer.hired)return err('还没有调香师');
        if(id===0){k.mixer.count=0;k.mixer.note='已停配';return ok('已停配');}
        if(!c.learned.has(arg)||![1,3].includes(id))return err('请选择已记下的药方和数量');
        Object.assign(k.mixer,{formula:arg,count:id,note:'只用已有原料'});
        return ok('已交给调香师，按份配制');
      }
      case 'tray':return k.tray(this.cart(id),front,charge);
      case 'staff':return this.authorize(id,front);
      case 'restock':
        if(!k.staff.hired)return err('还没有摊员');
        k.staff.buy=!k.staff.buy;return ok(k.staff.buy?'补货时可按缺口买料':'补货时只用已有原料');
      case 'recommend':{
        if(!this.licensed.has('recommend'))return err('先置办今日推荐');
        if(arg==='off'){c.recommend=undefined;return ok('已撤下推荐');}
        if((arg!=='tea'&&arg!=='dango')||!crops[id]||!k.open(arg))return err('请选择开张中的摊位和口味');
        c.recommend={kind:arg,flavor:id};return ok(shopNames[arg]+'已挂上推荐，下一位新客可选');
      }
      default:return err('手册上没有这项操作');
    }
  }

  snapshot(){
    const places:MarketPlace[]=this.land.beds.map(b=>({id:b.id,kind:'bed',ripe:b.age===3}));
    for(const c of this.counter.carts)if(c.id!==undefined)places.push({id:c.id,kind:c.kind,front:c.front});
    return {places:places as readonly MarketPlace[],offers:this.offers(),...this.land.snapshot(),...this.counter.snapshot(),...this.kitchen.snapshot()} as const;
  }
  blocks(id:number){
    return this.land.beds.some(b=>b.id===id)||this.counter.carts.some(c=>c.id===id||c.front===id);
  }
  arrival(){this.land.arrival(this.kitchen);}
  step(open:boolean,traffic:readonly number[],charge:Charge){
    this.counter.refill();
    this.kitchen.step(open,traffic,charge);
  }
  welcome(guest:number){this.counter.welcome(guest);}
  prefer(guest:number,pool:string){return this.counter.prefer(guest,pool);}
  reserve(guest:number,pool:string,recipe?:StoryRecipe){this.counter.reserve(guest,pool,recipe);}
  cancel(guest:number){this.counter.cancel(guest);}
  checkout(guest:number,pool:string,wind:boolean,returnPath:readonly number[]){
    return this.counter.checkout(guest,pool,wind,returnPath);
  }
  pass(guest:number,tile:number){return this.counter.pass(guest,tile);}
  depart(guest:number){this.counter.depart(guest);}
  detach(pool:string){this.counter.detach(pool);}
  story(){
    const teaFronts=this.counter.carts.flatMap(c=>c.kind==='tea'&&c.front!==undefined?[c.front]:[]);
    return {table:this.kitchen.table,bred:!!this.land.discovered.size,ripe:this.land.beds.some(b=>b.crop===3&&b.age===3),
      teaFront:teaFronts.at(0),teaFronts};
  }
  canServe(pool:string,recipe:StoryRecipe){return this.counter.canServe(pool,recipe);}
  hold(recipe:StoryRecipe|undefined){this.counter.hold(recipe);}
  borrow(guest:number,front:number){this.counter.borrow(guest,front);}
  learnSecret(){this.counter.learned.set('闻枝汤',[1,2]);}
}
