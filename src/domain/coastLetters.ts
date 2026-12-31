import type {Wish} from './coastHospitality';
import type {CoastMarket} from './coastMarket';
import {quickSteps,type CoastStreet,type StreetRoute} from './coastStreet';
import {comfortable,type Mixture,type WaterKind} from './supplyMix';
import {ok,err} from './types';

export const letters={
  mail:{name:'折笺',text:'海上有封旧信被雨泡散了。我想从站台走过三格相连的廊，边走边拼好它。',gift:'廊下路签',size:'小池',location:'幽静'},
  breeze:{name:'小满',text:'我还记得那碗先凉后甜的晚风汤。成品或手作都好，给我留一份好吗？',gift:'一碗晚风',size:'小池',location:'临海'},
  tea:{name:'半盏',text:'我来核对一枚茶印。请让茶摊柜面朝向入浴路，空着柜子也行。',gift:'茶印拓片',size:'大池',location:'繁华'},
  return:{name:'半盏回访',text:'这回想在另一种泉纹里读完旧信。选一种新泉，至少配足三分之一。',gift:'两岸旧信',size:'小池',location:'幽静'},
  herb:{name:'闻枝',text:'请亲手磨一包暖柚汤。月柚和赤穗姜磨得一样细，在我来时挂池。',gift:'独家方笺',size:'小池',location:'幽静'},
  grove:{name:'祖孙',text:'我们想看果柄上长着铃叶的熟柚。记得在药圃挂上留景牌。',gift:'铃月柚画笺',size:'小池',location:'繁华'},
} as const satisfies Record<string,Wish&{name:string;text:string;gift:string}>;
export type Chapter=keyof typeof letters;
export type LetterOrder=
  |{kind:'invite';chapter:Chapter;spring?:WaterKind}
  |{kind:'cancel'|'later'};
type Ticket={id:number;day:number;chapter:Chapter;spring?:WaterKind;stage:'booked'|'waiting'|'walking'|'returning'};
const recipe=(c:Chapter)=>c==='breeze'?'晚风汤':c==='herb'?'暖柚汤':undefined;
type Route={pool:string;path:readonly number[];mix?:Mixture};

/** A story ticket has its own platform seat and negative passenger number.
 * It neither advances the ordinary six-guest deck nor creates a second sale. */
export class CoastLetters {
  private readonly inbox=new Set<Chapter>();
  private readonly gifts:{chapter:Chapter;pool:string;spring?:WaterKind}[]=[];
  private ticket?:Ticket;
  private serial=0;
  private sequence=0;
  private pending=false;
  private note='';
  constructor(private readonly market:CoastMarket,private readonly street:CoastStreet){}
  get day(){return Math.max(1,Math.ceil(this.sequence/8));}
  get train(){return this.sequence?1+(this.sequence-1)%8:0;}
  get waiting(){return this.ticket?.stage==='waiting'?this.ticket.id:undefined;}
  private done(chapter:Chapter){return this.gifts.some(g=>g.chapter===chapter);}
  observe(routes:readonly StreetRoute[]){
    if(!this.pending&&!this.inbox.has('mail')&&routes.some(r=>quickSteps(r.path,this.street.covered).length))
      this.pending=true;
  }
  act(order:LetterOrder,discovered:readonly WaterKind[]){
    const t=this.ticket;
    if(t&&['walking','returning'].includes(t.stage))return err('先等来访的客人回站');
    if(order.kind==='cancel'||order.kind==='later'){
      if(!t)return err('目前没有预约');
      this.market.hold(undefined);
      this.ticket=order.kind==='later'?{...t,id:--this.serial,stage:'booked',day:t.day+3}:undefined;
      return ok(this.note=this.ticket?'已改至第 '+this.ticket.day+' 天第三班':'已收回预约，原信保留');
    }
    if(order.kind!=='invite'||!this.inbox.has(order.chapter)||this.done(order.chapter))return err('这封信还不能回约');
    if(t)return err('请先取消上一张车票');
    const {chapter,spring}=order;
    if(chapter==='return'&&(!spring||spring==='mist'||!discovered.includes(spring)))return err('请先找到另一眼泉再选回访泉纹');
    this.ticket={chapter,id:--this.serial,day:this.day+1,stage:'booked',spring:chapter==='return'?spring:undefined};
    this.market.hold(recipe(chapter));
    return ok(this.note=letters[chapter].name+' 将于第 '+this.ticket.day+' 天第三班来访');
  }
  private miss(t:Ticket){
    this.market.hold(undefined);
    this.ticket={...t,id:--this.serial,day:t.day+3,stage:'booked'};
    this.note='本次错过，已改约到第 '+this.ticket.day+' 天第三班';
  }
  arrival(paid:number){
    if(!paid)return;
    this.sequence++;
    const story=this.market.story(),t=this.ticket;
    const queue:Chapter[]=[];
    if(this.pending)queue.push('mail');
    if(this.inbox.has('mail')){
      if(story.table)queue.push('herb');
      if(story.bred)queue.push('grove');
      if(this.done('mail')&&paid>=4)queue.push('breeze');
      if(this.done('mail')&&paid>=6)queue.push('tea');
      if(this.done('breeze')&&this.done('tea'))queue.push('return');
    }
    const letter=queue.find(c=>!this.inbox.has(c));
    let news='';
    if(letter){
      this.inbox.add(letter);
      if(letter==='mail')this.pending=false;
      news=letters[letter].name+' 来信了 · B 查看来信';
    }
    if(t?.stage==='booked'&&this.train===1&&this.day===t.day-1){
      this.market.hold(recipe(t.chapter));
      news=letters[t.chapter].name+' 明天到站';
    }
    if(t&&this.day===t.day){
      if(this.train===3&&t.stage==='booked'){
        t.stage='waiting';this.market.hold(recipe(t.chapter));news=letters[t.chapter].name+' 已到站';
      }
      if(t.stage==='waiting'&&this.train===7)news='来访客人还在等候，下一班前请准备好';
      if(t.stage==='waiting'&&this.train===8){this.miss(t);return this.note;}
    }
    if(news)this.note=news;
    return news;
  }
  passenger(){
    const t=this.ticket;
    if(!t||t.stage!=='waiting')return;
    const {size,location,name}=letters[t.chapter];
    return {number:t.id,wish:{size,location},name};
  }
  accepts(route:Route){
    const t=this.ticket;
    if(!t)return false;
    const {path,pool,mix}=route;
    switch(t.chapter){
      case 'mail':return quickSteps(path,this.street.covered).length>0;
      case 'breeze':return this.market.canServe(pool,'晚风汤');
      case 'tea':return this.market.story().teaFronts.some(id=>path.includes(id));
      case 'return':return !!(mix&&t.spring&&comfortable(mix.temperature)&&mix.marks.includes(t.spring));
      case 'herb':return this.market.canServe(pool,'暖柚汤');
      case 'grove':return this.market.story().ripe;
    }
  }
  reserve(route:Route){
    const t=this.ticket!;
    t.stage='walking';
    this.market.reserve(t.id,route.pool,recipe(t.chapter));
    if(t.chapter==='tea')this.market.borrow(t.id,this.market.story().teaFronts.find(id=>route.path.includes(id))!);
  }
  retreat(number:number){
    const t=this.ticket;
    if(t?.id!==number)return;
    if(this.day>t.day||this.day===t.day&&this.train===8)this.miss(t);
    else t.stage='waiting';
  }
  checkout(number:number,pool:string){
    const t=this.ticket;
    if(!t||t.id!==number||this.done(t.chapter))return;
    this.gifts.push({chapter:t.chapter,pool,spring:t.spring});
    t.stage='returning';
    this.market.hold(undefined);
    if(t.chapter==='herb')this.market.learnSecret();
    this.note=letters[t.chapter].name+' 留下了「'+letters[t.chapter].gift+'」';
  }
  returned(number:number){
    if(this.ticket?.id===number&&this.ticket.stage==='returning')this.ticket=undefined;
  }
  snapshot(){
    return {inbox:[...this.inbox],gifts:this.gifts.map(g=>({...g})),day:this.day,train:this.train,
      ticket:this.ticket&&{...this.ticket},note:this.note};
  }
}
