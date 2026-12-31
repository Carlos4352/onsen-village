import {variation} from './tilemap';
import {err,ok} from './types';
import type {MarketSite} from './coastMarket';

export type StoryRecipe='晚风汤'|'暖柚汤';
export type Street='tea'|'dango';
export type Goods={flavor:number;price:number;hand:boolean};
export type Cart={no:number;kind:Street;id?:number;front?:number;goods:Goods[];sold:number};
type Bag={no:number;name:string;hand:boolean;source:'sample'|'blend'|'hand';pool?:string;used:number;locked:number;held:boolean};
type Guest={snack?:Street;aroma?:string;flavor?:number;pool?:string;bag?:Bag;paid?:boolean;item?:Goods;cart?:Cart};
type Trail={guest:number;route:readonly number[];snack?:Street;status:string};
const snacks=['tea','tea','tea','dango','dango',undefined] as const;
const aromas=['晚风汤','晚风汤','回甘汤','暖柚汤','原汤',undefined] as const;
const left=(b:Bag)=>3-b.used-b.locked-Number(b.held);
const suits=(b:Bag,name:StoryRecipe)=>b.name===name&&(name!=='暖柚汤'||b.hand);
const byRest=(a:Bag,b:Bag)=>left(a)-left(b)||a.no-b.no;

// Customer groups use separate, seed-stable permutations. Only disembarking guests advance them.
function draw<T>(list:readonly T[],seed:number,stream:string,n:number):T {
  const group=Math.floor(n/list.length);
  return list.map((value,i)=>({value,rank:variation(seed,stream+'/'+group+'/'+i)}))
    .sort((a,b)=>a.rank-b.rank)[n%list.length].value;
}

export class MarketCounter {
  readonly carts:Cart[]=[];
  readonly favorites={tea:new Set<number>(),dango:new Set<number>()};
  readonly learned=new Map<string,number[]>();
  private readonly bags:Bag[]=[];
  private readonly renewals=new Map<string,{name:string;number:number}>();
  private readonly guests=new Map<number,Guest>();
  private readonly trails:Trail[]=[];
  private customer=0;
  private readonly flexible=new Set<Street>();
  private scent=0;
  private nextBag=1;
  private request?:StoryRecipe;
  private holding?:Bag;
  handTea=false;
  handSold=false;
  windEntry=false;
  herbSales=0;
  streetSales=0;
  recommend?:{kind:Street;flavor:number};

  constructor(private readonly seed:number){}

  private hung(pool:string){return this.bags.find(b=>b.pool===pool);}
  private keep(){
    const name=this.request;
    if(!name||this.holding)return;
    const b=this.bags.filter(x=>suits(x,name)&&left(x)>0)
      .sort((a,b)=>Number(!a.pool)-Number(!b.pool)||byRest(a,b))[0];
    if(b){b.held=true;this.holding=b;}
  }
  hold(recipe:StoryRecipe|undefined){
    if(recipe===this.request&&this.holding)return;
    if(this.holding)this.holding.held=false;
    this.holding=undefined;this.request=recipe;this.keep();
  }
  canServe(pool:string,recipe:StoryRecipe){
    const b=this.hung(pool);
    return !!b&&suits(b,recipe)&&(this.request===recipe&&this.holding?this.holding===b&&b.held:left(b)>0);
  }
  addBag(name:string,hand:boolean,source:Bag['source']=hand?'hand':'sample'){
    this.bags.push({no:this.nextBag++,name,hand,source,used:0,locked:0,held:false});
    this.keep();
  }
  hang(no:number,pool:string,site:MarketSite){
    const b=this.bags.find(x=>x.no===no);
    const target=site.pools.find(p=>p.id===pool);
    if(!b||b.pool)return err('柜里没有这包药');
    if(!target?.canHang)return err('先注水复业，等本池客人离座再挂包');
    if(this.hung(pool))return err('每池一包，请先把余包收回柜里');
    b.pool=pool;
    return ok(b.name+'已挂上 '+target.number+' 号池，客人泡完才收药费');
  }
  detach(pool:string){
    const b=this.hung(pool);
    if(b?.locked)return;
    if(b)b.pool=undefined;
    this.renewals.delete(pool);
  }
  take(pool:string){
    const b=this.hung(pool);
    if(!b)return err('池上没有药包');
    if(b.locked)return err('已有客人动身，等结清药费再换包');
    this.detach(pool);
    return ok(b.name+'已收回柜里，保留剩余份数');
  }
  renew(pool:string,site:MarketSite){
    if(this.renewals.delete(pool))return ok('已停用续包');
    const b=this.hung(pool),p=site.pools.find(x=>x.id===pool);
    if(!b||!p)return err('先选一包药挂在池上');
    this.renewals.set(pool,{name:b.name,number:p.number});
    return ok('用完自动续'+b.name+'，只取柜里的余包');
  }
  // Resolve all exhausted pools together, before the next guest departs.
  refill(){
    for(const [pool,p] of [...this.renewals].sort((a,b)=>a[1].number-b[1].number)){
      if(this.hung(pool))continue;
      const b=this.bags.filter(x=>!x.pool&&x.name===p.name).sort(byRest)[0];
      if(b)b.pool=pool;
      else this.renewals.delete(pool);
    }
  }
  welcome(guest:number){
    if(guest<=0||this.guests.has(guest))return;
    if(this.customer%6===0)this.flexible.clear();
    const snack=draw(snacks,this.seed,'counter',this.customer++);
    let aroma:string|undefined=this.nextBag>1?draw(aromas,this.seed,'bath',this.scent++):undefined;
    if(aroma&&aroma!=='原汤'&&aroma!=='晚风汤'&&!this.learned.has(aroma))aroma=undefined;
    // 额外配方只给原本随意、愿试新方的客人，不挤走晚风汤指定客。
    if(!aroma)aroma=this.bags.find(b=>b.pool&&!aromas.some(x=>x===b.name)&&left(b)>0)?.name;
    // Each group has at most one flexible buyer of each product.
    const flavor=snack&&snack===this.recommend?.kind&&!this.flexible.has(snack)?this.recommend.flavor:undefined;
    if(snack)this.flexible.add(snack);
    this.guests.set(guest,{snack,aroma,flavor});
  }
  prefer(guest:number,pool:string){
    if(this.renewals.has(pool)&&!this.hung(pool))this.refill();
    const b=this.hung(pool),wanted=this.guests.get(guest)?.aroma;
    return Number(wanted==='原汤'?!b:!!b&&wanted===b.name&&left(b)>0);
  }
  reserve(guest:number,pool:string,recipe?:StoryRecipe){
    if(this.renewals.has(pool)&&!this.hung(pool))this.refill();
    const g:Guest|undefined=this.guests.get(guest)??(guest<0?{}:undefined);
    if(!g||g.paid||g.pool||recipe&&!this.canServe(pool,recipe))return;
    g.pool=pool;this.guests.set(guest,g);
    const b=this.hung(pool);
    if(!b||!recipe&&(b.name!==g.aroma||left(b)<=0))return;
    if(recipe&&b===this.holding){b.held=false;}
    b.locked++;g.bag=b;
  }
  cancel(guest:number){
    const g=this.guests.get(guest);
    if(!g||g.paid)return;
    if(g.bag){
      g.bag.locked--;
      if(guest<0&&g.bag===this.holding)g.bag.held=true;
    }
    g.bag=undefined;g.pool=undefined;
    if(guest<0)this.guests.delete(guest);
  }
  busy(cart:Cart){return [...this.guests.values()].some(g=>g.cart===cart);}
  reserved(cart:Cart){return [...this.guests.values()].filter(g=>g.cart===cart&&g.item).length;}
  borrow(guest:number,front:number){
    if(guest>=0)return;
    const g:Guest=this.guests.get(guest)??{};
    g.cart=this.carts.find(c=>c.kind==='tea'&&c.front===front);
    this.guests.set(guest,g);
  }

  checkout(guest:number,pool:string,wind:boolean,route:readonly number[]):{fee:number;name?:string}{
    const g=this.guests.get(guest);
    if(!g||g.paid||g.pool!==pool)return {fee:0};
    g.paid=true;
    const b=g.bag;
    if(b){
      b.locked--;b.used++;this.herbSales++;this.handSold ||=b.hand;
      if(wind&&b.hand&&b.name==='晚风汤')this.windEntry=true;
      if(guest<0&&this.holding===b)this.hold(undefined);
      if(b.used===3)this.bags.splice(this.bags.indexOf(b),1);
    }
    if(guest>0){
      const trail:Trail={guest,route:[...route],snack:g.snack,status:g.snack?'没经过柜面':'不买茶点'};
      this.trails.unshift(trail);
      if(this.trails.length>12)this.trails.pop();
      if(g.snack)for(const tile of route){
        for(const c of this.carts){
          if(c.kind!==g.snack||c.front!==tile)continue;
          const i=g.flavor===undefined?0:c.goods.findIndex(item=>item.flavor===g.flavor);
          if(!c.goods.length||i<0){trail.status=i<0?'推荐味缺货':'缺货';continue;}
          g.cart=c;g.item=c.goods.splice(i,1)[0];
          trail.status='已留货';break;
        }
        if(g.item)break;
      }
    }
    return b?{fee:6,name:b.name}:{fee:0};
  }
  pass(guest:number,tile:number){
    const g=this.guests.get(guest);
    if(!g?.item||!g.cart||g.cart.front!==tile)return 0;
    const {item,cart}=g;
    this.handTea ||=cart.kind==='tea'&&item.hand;
    this.handSold ||=item.hand;
    this.favorites[cart.kind].add(item.flavor);
    cart.sold++;this.streetSales++;
    const trail=this.trails.find(t=>t.guest===guest);
    if(trail)trail.status='已收 '+item.price+' 文';
    g.item=undefined;
    return item.price;
  }
  depart(guest:number){
    const g=this.guests.get(guest);
    if(g?.item&&g.cart){
      g.cart.goods.unshift(g.item);
      const trail=this.trails.find(t=>t.guest===guest);
      if(trail)trail.status='未经过，已退货';
    }
    this.cancel(guest);this.guests.delete(guest);
  }

  recent(kind:Street){
    return this.trails.filter(t=>t.snack===kind).flatMap(t=>t.route);
  }
  snapshot(){
    return {
      bags:this.bags.map(b=>({...b,left:left(b),renew:b.pool!==undefined&&this.renewals.has(b.pool)})),
      carts:this.carts.map(cart=>{
        const {goods,...c}=cart;
        return {...c,stock:goods.length,reserved:this.reserved(cart),busy:this.busy(cart)};
      }),
      trails:this.trails.map(t=>({...t,route:t.route.slice()})),
      orders:[...this.guests].filter(([n,g])=>n>0&&!g.paid).map(([guest,g])=>({guest,aroma:g.aroma,snack:g.snack,flavor:g.flavor})),
      windEntry:this.windEntry,handTea:this.handTea,handSold:this.handSold,
      herbSales:this.herbSales,streetSales:this.streetSales,recommend:this.recommend&&{...this.recommend},
      recipes:[...this.learned].map(([name,ingredients])=>({name,ingredients:[...ingredients]}))
    };
  }
}
