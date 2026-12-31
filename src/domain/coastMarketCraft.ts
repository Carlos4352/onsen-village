import {accepts,act,availableStock,crops,dangoInfo,herbInfo,initial,teaInfo,type Craft,type State} from './workshop';
import {err,ok} from './types';
import type {Cart,MarketCounter} from './coastMarketCounter';
import type {Charge} from './coastTech';

export const shops=['herbs','tea','dango'] as const;
export const shopNames={herbs:'调香案',tea:'茶摊',dango:'团子摊'} as const;
export const batches=[1,3] as const;
const empty=()=>[0,0,0];
const repeat=(n:number,ids:number[])=>Array.from({length:n},()=>ids).flat();
export type Shelf=Record<Craft,number[]>;
export type Delivery=Craft|'split'|'basket';
type Quote=ReturnType<typeof supplyQuote>;

// One quote for the order form and the debit. A unit exists at the station OR in the basket.
function supplyQuote(s:State,shares:Shelf,kind:Craft,ingredients:readonly number[],base=0){
  const need=empty();
  for(const id of ingredients)need[id]++;
  const local=need.map((qty,i)=>Math.min(qty,shares[kind][i]));
  const basket=need.map((qty,i)=>Math.min(qty-local[i],availableStock(s,kind,i)));
  const missing=need.map((qty,i)=>qty-local[i]-basket[i]);
  const count=missing.reduce((a,b)=>a+b,0);
  return {local,basket,missing,count,base,cost:base+count*2,need};
}

function formula(s:State){
  const h=herbInfo(s);
  if(h.name!=='自配药汤')return h.name;
  // Distinguish custom recipes by ingredients and scent sequence rather than by grind motion.
  return [...new Set(h.layers.map(x=>x.grade))]
    .map(g=>h.layers.filter(x=>x.grade===g).map(x=>crops[x.id]).join('＋')).join('→')+'汤';
}

export class MarketKitchen {
  // Only draft actions use workshop rules. Trial stock, starter plots and credit never enter the island.
  draft:State={...initial(),stock:empty(),beds:[]};
  readonly shares:Shelf={herbs:empty(),tea:empty(),dango:empty()};
  readonly delivery:Delivery[]=['basket','basket','basket'];
  table=false;
  private pour?:number[];
  get learnedPour(){return !!this.pour;}
  readonly staff={hired:false,cart:0,trays:0,buy:false,note:'未授权补货'};
  readonly mixer={hired:false,formula:'',count:0,note:'未授权配药'};
  readonly last={tea:0,dango:0};

  constructor(private readonly counter:MarketCounter){}

  open(kind:Craft){
    return kind==='herbs'?this.table:this.counter.carts.some(c=>c.kind===kind&&c.id!==undefined);
  }
  receive(crop:number,auto:boolean){
    this.draft.stock[crop]+=3;
    const to=this.delivery[crop];
    if(!auto||to==='basket')return;
    for(const shop of shops)if((to==='split'||to===shop)&&this.open(shop)){
      const units=to==='split'?1:3;
      this.draft.stock[crop]-=units;this.shares[shop][crop]+=units;
    }
  }
  transfer(kind:Craft,crop:number,back:boolean){
    if(!shops.includes(kind)||!crops[crop])return err('请选择原料和工位');
    if(back){
      if(!this.shares[kind][crop])return err('该处没有余料');
      this.shares[kind][crop]--;this.draft.stock[crop]++;
    }else{
      if(!this.open(kind))return err('该处尚未开张');
      if(!this.free(crop))return err('篮里没有可分的余料');
      this.draft.stock[crop]--;this.shares[kind][crop]++;
    }
    return ok(crops[crop]+(back?'已取回':'已送至'+shopNames[kind]));
  }
  free(crop:number){
    return this.draft.stock[crop]-this.draft.clips.filter(c=>c.ingredients.includes(crop)).length;
  }
  distribute(){
    let units=0;
    for(const id of crops.keys())for(const kind of shops){
      if(!this.open(kind)||!this.free(id))continue;
      this.transfer(kind,id,false);units++;
    }
    return units?ok('已将 '+units+' 份原料依次分给营业中的工位'):err('缺少可分配的余料或营业工位');
  }
  private ingredients(kind:Craft){
    const s=this.draft;
    return kind==='tea'?teaInfo(s).ingredients:kind==='dango'?dangoInfo(s).ingredients:herbInfo(s).pick;
  }
  clip(kind:Craft){
    const s=this.draft;
    if(!shops.includes(kind)||!s.tools.includes('clip'))return err('先置办留料夹');
    if(s.clips.some(c=>c.kind===kind)){
      s.clips=s.clips.filter(c=>c.kind!==kind);
      return ok('已松开留料夹');
    }
    if(!this.open(kind))return err('该处尚未开张');
    if(s.clips.length>=(s.tools.includes('clip2')?2:1))return err('没有空夹了');
    const ingredients=this.ingredients(kind);
    if(!ingredients.length)return err('请先选料');
    if(ingredients.some(i=>!this.free(i)))return err('篮里还没有足够的余料');
    s.clips.push({kind,ingredients});
    return ok('已给'+shopNames[kind]+'留好'+ingredients.map(i=>crops[i]).join('、'));
  }
  private pay(quote:Quote,kind:Craft,charge:Charge,external:boolean,reason:string){
    if(quote.count&&!external)return '原料不够，已保留授权';
    if(quote.cost&&!charge(quote.cost,reason))return '钱不够，未扣料';
    quote.local.forEach((n,i)=>{
      this.shares[kind][i]-=n;this.draft.stock[i]-=quote.basket[i];
    });
    if(quote.basket.some(Boolean))this.draft.clips=this.draft.clips.filter(c=>c.kind!==kind);
    return '';
  }
  private quote(kind:Craft,ingredients:readonly number[],base=0){
    return supplyQuote(this.draft,this.shares,kind,ingredients,base);
  }
  // Keep the physical workshop's recipe, pour, brush and heat rules, with free trials before confirmation.
  craft(kind:Craft,cmd:string,charge:Charge,cart?:Cart){
    if(!shops.includes(kind)||!this.open(kind)||kind!=='herbs'&&(!cart||cart.kind!==kind||cart.id===undefined))
      return err('先开张并选一辆已摆好的车');
    const s=this.draft;
    if(kind==='tea'&&cmd==='pourAgain'){
      if(!this.pour)return err('先亲手分好一壶左淡右浓');
      s.tea=[...this.pour];return ok('照记过的倒法分好两杯，确认才扣料');
    }
    if(!accepts(kind,cmd,'click')&&!accepts(kind,cmd,'drag'))return err('工位上没有这项操作');
    if(cmd==='smell'&&!herbInfo(s).ready)return err('先放齐药材再试香');
    // One sample per ingredient lets the shared recipe logic preview missing shop stock.
    // Only pay() below can take island ingredients or money.
    const preview={...s,stock:[1,1,1],clips:[]};
    const next=act(preview,cmd);
    if(next===preview)return err('请先置办工具或调整当前做法');
    if(!cmd.startsWith('make')){
      this.draft={...next,stock:s.stock,clips:s.clips};
      return ok(next.message||'已更新');
    }
    if(next.bags===s.bags&&next.drinks===s.drinks&&next.skewers===s.skewers)
      return err(next.message||'先做完这份手作');
    const ingredients=this.ingredients(kind);
    const q=this.quote(kind,ingredients,next.spent-s.spent);
    const why=this.pay(q,kind,charge,true,shopNames[kind]+'手作');
    if(why)return err(why);
    this.draft={...next,stock:s.stock,clips:s.clips.filter(c=>c.kind!==kind)};
    let name='';
    if(kind==='herbs'){
      name=formula(s);this.counter.learned.set(name,ingredients);this.counter.addBag(name,true);
    }else if(kind==='tea'){
      const tea=teaInfo(s);name=tea.name;
      if(tea.sums[0]<tea.sums[1])this.pour=[...s.tea];
      this.last.tea=tea.flavors[0];
      for(const flavor of tea.flavors)cart!.goods.push({flavor,hand:true,price:ingredients.length>1?9:8});
    }else{
      name=dangoInfo(s).glaze+'团子';this.last.dango=ingredients[0];
      cart!.goods.push({flavor:ingredients[0],hand:true,price:ingredients.length>1?12:10});
    }
    return ok(name+'已入柜 · 花了 '+q.cost+' 文'+(kind==='tea'&&!this.learnedPour?'。试试左淡右浓来记倒法':''));
  }
  blend(name:string,n:number,charge:Charge,automatic=false){
    const ids=this.counter.learned.get(name);
    if(!this.table||!ids||!batches.some(k=>k===n))return err('只能照已学的药方配一包或三包');
    const q=this.quote('herbs',repeat(n,ids));
    const why=this.pay(q,'herbs',charge,false,'照方批配');
    if(why)return err(automatic?why:'缺少药材，先分货或买料');
    for(let i=0;i<n;i++)this.counter.addBag(name,false,'blend');
    return ok('已配 '+n+' 包'+name);
  }
  trayCost(kind:'tea'|'dango',flavor:number,automatic=false){
    const tea=kind==='tea',n=tea?3:6;
    const base=tea&&this.draft.tools.includes('sieve')?1:2;
    return this.quote(kind,Array(n).fill(flavor),base*n+(automatic?6:0));
  }
  tray(cart:Cart|undefined,flavor:number,charge:Charge,automatic=false){
    if(!cart||cart.id===undefined||!crops[flavor])return err('请先摆好车，选一种口味');
    const kind=cart.kind;
    if(kind==='dango'&&!this.draft.skewers)return err('先烤好一串再整盘备货');
    const q=this.trayCost(kind,flavor,automatic);
    const why=this.pay(q,kind,charge,!automatic||this.staff.buy,(automatic?'摊员补货':'整盘备货')+' · '+shopNames[kind]);
    if(why)return err(why);
    this.last[kind]=flavor;
    for(let i=0;i<6;i++)cart.goods.push({flavor,hand:false,price:kind==='tea'?8:10});
    return ok('已备好六份，花了 '+q.cost+' 文');
  }

  step(open:boolean,traffic:readonly number[],charge:Charge){
    const mix=this.mixer,staff=this.staff;
    if(mix.count&&open){
      const r=this.blend(mix.formula,1,charge,true);
      if(r.ok)mix.count--;
      mix.note=r.ok?r.value:r.error;
    }
    if(!staff.trays)return;
    const cart=this.counter.carts.find(c=>c.no===staff.cart);
    if(!open)staff.note='暂停迎客，暂不补货';
    else if(!cart||cart.front===undefined||!traffic.includes(cart.front))staff.note='柜前没有通池客路';
    else if(cart.goods.length||this.counter.reserved(cart))staff.note='待最后一份交货';
    else{
      const r=this.tray(cart,this.last[cart.kind],charge,true);
      if(r.ok)staff.trays--;
      staff.note=r.ok?r.value:r.error;
    }
  }

  snapshot(){
    const s=this.draft;
    const rich={...s,stock:[1,1,1],clips:[],split:s.split&&{...s.split}};
    const h=herbInfo(rich),t=teaInfo(rich),d=dangoInfo(rich);
    return {
      stock:[...s.stock],shares:{herbs:[...this.shares.herbs],tea:[...this.shares.tea],dango:[...this.shares.dango]},
      clips:s.clips.map(c=>({...c,ingredients:[...c.ingredients]})),tools:[...s.tools],delivery:[...this.delivery],
      table:this.table,learnedPour:this.learnedPour,skewers:s.skewers,
      staff:{...this.staff},mixer:{...this.mixer},last:{...this.last},
      tea:{...t,flavors:[...t.flavors],quote:this.quote('tea',t.ingredients,t.cost)},
      dango:{...d,pattern:[...d.pattern],face:s.face,pair:!!s.spare,small:s.detailBrush,quote:this.quote('dango',d.ingredients,2)},
      herbs:{...h,name:formula(s),tested:s.tested,grind:[...s.grind],held:s.split?.grade===0,fine:s.doubleGrind,quote:this.quote('herbs',h.pick)},
      trays:{tea:crops.map((_,i)=>this.trayCost('tea',i)),dango:crops.map((_,i)=>this.trayCost('dango',i))}
    };
  }
}
