import {deliveries,type MarketOrder,type MarketSite,type CoastMarket} from '../domain/coastMarket';
import {shopNames,shops,type Delivery} from '../domain/coastMarketCraft';
import {harvests,varieties} from '../domain/coastMarketGarden';
import {crops,grades,sauces,teas,type Craft} from '../domain/workshop';
import './coastMarket.css';

type Market=ReturnType<CoastMarket['snapshot']>;
type Cart=Market['carts'][number];
type Page={s:Market;site:MarketSite;cash:number;paid:boolean};
type Tab='herbs'|'garden'|'street';
type Quote=Market['tea']['quote'];
const text=(str:string)=>str.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const routeNames:Record<Delivery,string>={basket:'留篮',split:'各一份',...shopNames};
const row=(body:string)=>'<div class="wu-row">'+body+'</div>';
const card=(body:string,klass='')=>'<section class="wu-card '+klass+'">'+body+'</section>';
const title=(heading:string,value='')=>'<div class="wu-pair"><h3>'+heading+'</h3><b>'+value+'</b></div>';
const grid=(body:string)=>'<div class="wu-grid">'+body+'</div>';
const note=(s:string)=>'<small>'+s+'</small>';
const words=(s:string)=>'<p>'+s+'</p>';
const heading=(s:string)=>'<h4>'+s+'</h4>';
const list=(ids:readonly number[])=>ids.map((n,i)=>crops[i]+' '+n).join('　');
const cmd=(kind:string,arg='',id?:number,front?:number)=>
  'mk-'+[kind,encodeURIComponent(arg),id,front].join(':').replace(/:+$/,'');
const button=(key:string,name:string,off=false,klass='')=>
  `<button type="button" data-book="${key}" class="${klass}" ${off?'disabled':''}>${name}</button>`;
const pill=(key:string,label:string,on:boolean)=>button(key,label,false,on?'wu-active':'');

export function marketOrder(key:string):MarketOrder|undefined{
  if(!/^mk-[a-z]+(?::[\w%.~-]*)?(?::\d*)?(?::\d+)?$/.test(key))return;
  const [kind,arg,id,front]=key.slice(3).split(':');
  try{
    return {kind,...(arg?{arg:decodeURIComponent(arg)}:{}),...(id?{id:Number(id)}:{}),...(front?{front:Number(front)}:{})};
  }catch{return;}
}

function offer(p:Page,id:string){
  const t=p.s.offers.find(x=>x.id===id)!;
  const due=Math.max(0,t.price-p.cash);
  const lock=!p.paid?'首单后开放':!t.ready?t.requires:due?'还差 '+due+' 文':'';
  const owned=p.paid&&t.owned;
  const repeat=p.s.carts.some(c=>c.kind===id);
  const caption=owned?'已启用':lock||(repeat?'再买一辆':id==='sample'?'买一包':id==='tea'?'开茶摊':id==='dango'?'开团子摊':'置办'+t.name);
  return card(title(t.name,t.price?t.price+' 文':'免费试用')+words(t.effect)+
    note((p.paid&&t.ready?'已满足 · ':'前置 · ')+t.requires)+row(button(cmd('buy',id),caption,owned||!!lock,owned?'owned':'wu-primary')));
}
const offers=(p:Page,ids:string[])=>grid(ids.map(id=>offer(p,id)).join(''));
const fee=(q:Quote)=>'用料 '+q.need.map((n,i)=>n?crops[i]+' × '+n:'').filter(Boolean).join('、')+
  '　已有 '+(q.need.reduce((a,b)=>a+b,0)-q.count)+' 份 · 补买 '+q.count+' 份'+(q.base?' · 底料 '+q.base+' 文':'');
function confirm(p:Page,q:Quote,cmd:string,label:string,ready:boolean){
  const short=Math.max(0,q.cost-p.cash);
  return note(fee(q))+row(button(cmd,short?'还差 '+short+' 文':label+' · '+q.cost+' 文',!ready||!!short,'wu-primary'));
}
function materials(p:Page){
  const s=p.s;
  const open=shops.filter(kind=>kind==='herbs'?s.table:s.carts.some(c=>c.kind===kind)||s.shares[kind].some(Boolean));
  return card(title('共用料篮',list(s.stock))+words('每份 2 文。先用工位的料，再取篮中余料。制作时显示缺口，确认才补买。')+
    row(crops.map((name,i)=>button(cmd('supply','',i,1),'买'+name+' × 1',!p.paid||p.cash<2)).join(''))+
    open.map(kind=>'<div class="mk-shelf">'+note(shopNames[kind]+'　'+list(s.shares[kind]))+
      row(crops.map((name,i)=>button(cmd('send',kind,i),'送'+name,!s.stock[i]||kind!=='herbs'&&!s.carts.some(c=>c.kind===kind&&c.id!==undefined))+
        (s.shares[kind][i]?button(cmd('back',kind,i),'取回'+name):'')).join(''))+'</div>').join('')+
    (s.clips.length?words('留料中　'+s.clips.map(x=>shopNames[x.kind]+' · '+x.ingredients.map(i=>crops[i]).join('、')).join('　')):''));
}
function clip(s:Market,kind:Craft){
  return s.tools.includes('clip')?button(cmd('clip',kind),s.clips.some(c=>c.kind===kind)?'松开夹子':'夹住用料'):'';
}

function bags({s,site}:Page){
  if(!s.bags.length)return '';
  return heading('药柜与挂包')+grid(s.bags.map(b=>{
    const pool=site.pools.find(x=>x.id===b.pool);
    const controls=b.pool?button(cmd('take',b.pool),'收回药柜',!!b.locked)+pill(cmd('renew',b.pool),b.renew?'续包已开':'自动续包',b.renew):
      site.pools.map(p=>button(cmd('hang',p.id,b.no),'挂 '+p.number+' 号池'+(p.canHang?'':' · 待复业或空席'),!p.canHang||s.bags.some(x=>x.pool===p.id),'wu-primary')).join('');
    return card(title(b.name+' · '+(b.hand?'亲手':b.source==='blend'?'批配':'成品'),'第 '+b.no+' 包 · '+(pool?pool.number+' 号池':'柜中'))+
      words('可用 '+b.left+'　预约 '+Number(b.held)+'　动身 '+b.locked+'　已用 '+b.used)+
      (controls?row(controls):note('先建一口池，注水复业后挂包。')));
  }).join(''));
}
function stone(p:Page){
  const {s}=p,h=s.herbs;
  const action=(arg:string,label:string,off=false)=>button(cmd('craft',arg),label,off);
  const chips=crops.map((name,i)=>action('add'+i,h.grind[i]?name+' · '+grades[h.grind[i]]:'放'+name,!!h.grind[i])).join('');
  const fine=s.tools.includes('pestle')?pill(cmd('craft','scale'),'连磨到细末',!!h.fine):'';
  const dish=s.tools.includes('dish')?(h.held?action('returnDose','半份回钵'):action('split0','半份柚留碟',!!h.grind[0])):'';
  return card(title('调香案',h.tested?h.name:'免费试香')+
    words('晚风汤先磨风铃叶，再放月柚。回甘汤先磨柚。暖柚汤用姜和柚，粗细要相同。')+
    row(chips+dish)+row(fine+action(h.fine?'fine':'grind',h.fine?'磨至细末':'磨一档',!h.canGrind)+
      action('smell','试香',!h.ready)+action('clearHerb','清钵')+clip(s,'herbs'))+
    words(h.text)+(h.ready?confirm(p,h.quote,cmd('craft','makeHerb'),'扎包记方',h.canMake):''));
}
function herbPage(p:Page){
  const {s}=p;
  const recipes=s.recipes.map(r=>{
    const key=encodeURIComponent(r.name);
    return card(title(text(r.name),r.ingredients.map(i=>crops[i]).join('、'))+
      row(button('mk-blend:'+key+':1','配一包')+button('mk-blend:'+key+':3','配三包')+
      (s.mixer.hired?button('mk-mix:'+key+':1','交给师傅 × 1')+button('mk-mix:'+key+':3','交给师傅 × 3'):'')));
  }).join('');
  return offers(p,['sample','herbs'])+bags(p)+(s.table?heading('试香与制药')+stone(p):'')+
    (recipes?heading('已记药方 · 批配只用现料')+grid(recipes):'')+
    (s.mixer.hired?card(title('调香师',s.mixer.count?s.mixer.formula+' · 余 '+s.mixer.count+' 包':'空闲')+
      words(s.mixer.note)+button(cmd('mix','',0),'停配',!s.mixer.count)):'')+
    (s.table?materials(p):'')+heading('调香工具')+offers(p,['mixer','pestle','dish'])+
    (s.windEntry?card(title('图鉴已记 · 柚香风铃汤','手作晚风汤 × 风铃纹')+words('起身时，点汤客把水纹抹成月牙。')):'');
}

function gardenPage(p:Page){
  const {s}=p;
  const plots=s.beds.map((b,i)=>{
    const available=varieties.map((name,j)=>j<3||s.bred.includes(j)?{name,j}:undefined).filter(x=>!!x);
    const choices=(next:boolean)=>available.map(({name,j})=>pill(cmd(next?'next':'plant','',i,j),name,(next?(b.next??b.crop):b.crop)===j)).join('');
    return card(title('第 '+(i+1)+' 畦 · '+varieties[b.crop],['播种','发芽','开花','成熟'][b.age]+'　'+b.age+' / 3')+
      '<div class="mk-age"><i style="width:'+b.age/3*100+'%"></i></div>'+
      note(b.id+' 格 · 采收得 '+crops[harvests[b.crop]]+' 三份')+
      (!b.age?row(note('本茬')+choices(false)):'')+row(note('下茬')+choices(true))+
      row(pill(cmd('keep','',i),b.keep?'留景中':'留景',b.keep)+button(cmd('shift','',i),'挪一格')+button('locate-'+b.id,'查看田畦')+
        (s.tools.includes('rotation')?button(cmd('rotate','',i),b.rotate?'轮种中':'轮种',b.next===null,b.rotate?'wu-active':''):'')));
  }).join('');
  const crosses=s.discovered.map(i=>button(cmd('breed','',i),s.bred.includes(i)?'已育成'+varieties[i]:'选育'+varieties[i]+' · 免费',s.bred.includes(i))).join('');
  const has=(id:string)=>s.offers.some(o=>o.id===id&&o.owned);
  return (plots?card(title('药圃',list(s.stock))+row(button(cmd('harvest'),'整园采收',!s.beds.some(b=>b.age===3&&!b.keep),'wu-primary')+
    (has('auto')?pill(cmd('auto'),s.auto?'代收中':'开启代收',s.auto):'')+
    (has('shelf')?button(cmd('sort'),'各处分一份'):'')+
    (has('delivery')?pill(cmd('delivery'),s.deliver?'配送中':'开启配送',s.deliver):'')))+grid(plots)+
    card(title('邻畦选育')+words('让不同作物共边，等它们同时成熟。可先给早熟的一畦留景。')+row(crosses))+
    (has('delivery')?card(title('每畦三份 · 收获去向')+crops.map((crop,i)=>row(note(crop)+deliveries.map(d=>pill(cmd('route',d,i),routeNames[d],s.delivery[i]===d)).join(''))).join('')):'')+
    materials(p):offers(p,['garden']))+heading('扩园与分货')+offers(p,['bed3','bed4','rotation','auto','shelf','delivery']);
}

function pour(p:Page,c:Cart){
  const {s}=p,t=s.tea;
  const split=s.tools.includes('tray')?[0,1].map(cup=>row(note(cup?'右杯':'左杯')+
    crops.map((name,i)=>pill(cmd('craft','tray'+cup+i,c.no),name,t.flavors[cup]===i)).join(''))).join(''):'';
  return words('分六口 · 浅浅、中中、浓浓。前三口给左杯，余茶自动倒右杯，记住左淡右浓的倒法。')+
    row(teas.map((name,i)=>pill(cmd('craft','tea'+i,c.no),name,t.flavors.every(n=>n===i))).join(''))+split+
    row(t.cups.map((cup,i)=>button(cmd('craft','pour'+i,c.no),(i?'右':'左')+'杯 '+cup.length+'/3 · '+t.labels[i],cup.length>=3)).join('')+
      button(cmd('craft','undoTea',c.no),'撤回',!t.cups.some(c=>c.length))+
      (s.learnedPour?button(cmd('craft','pourAgain',c.no),'照方分茶'): '')+clip(s,'tea'))+
    words(t.text)+confirm(p,t.quote,cmd('craft','makeTea',c.no),'确认两杯',t.canMake);
}
function cook(p:Page,c:Cart){
  const {s}=p,d=s.dango;
  const act=(arg:string,label:string)=>button(cmd('craft',arg,c.no),label);
  const pair=s.tools.includes('grill')?(d.pair?act('swap','换签')+act('firePair','同烤')+act('flipPair','同翻'):act('second','再架一串')):'';
  const small=s.tools.includes('brush')?pill(cmd('craft','small',c.no),'逐颗刷',!!d.small):'';
  const saucesRow=d.small?[0,1,2].map(j=>row(note('第 '+(j+1)+' 颗')+sauces.map((name,i)=>
      pill(cmd('craft','paint'+i+(1<<j),c.no),name,d.pattern[j]===i)).join(''))).join(''):
    row(sauces.map((name,i)=>pill(cmd('craft','brush'+i,c.no),'刷'+name,d.pattern.every(k=>k===i))).join(''));
  return words((d.face?'背面':'正面')+'朝火 · '+d.sides+'。两面各烤一下，再刷酱。')+
    row(act('fire','烤一下')+act('flip','翻面')+act('back','退一档')+pair+small+clip(s,'dango'))+saucesRow+
    (d.lack?words(d.lack):'')+confirm(p,d.quote,cmd('craft','makeDango',c.no),'确认一串',d.canMake);
}
function cart(p:Page,c:Cart){
  const {s,site}=p;
  const move=(op:string,name:string,front?:number)=>button(cmd(op,String(c.no),undefined,front),name,c.busy);
  const open=c.id!==undefined&&c.front!==undefined;
  const traffic=site.traffic??[];
  const transit=open&&traffic.includes(c.front!);
  const targetRoads=[...new Set(traffic)].filter(t=>t!==c.front&&site.free.some(i=>site.fronts?.get(i)?.includes(t))).slice(0,5);
  const name=shopNames[c.kind]+' · '+c.no+' 号车';
  const position=open?c.id+' 格朝 '+c.front+' 格　'+(transit?'通池路上':'柜前暂时无客路'):'已收车';
  const stock='库存 '+c.stock+'　已留 '+c.reserved+'　卖出 '+c.sold;
  const place=row(move('move',open?'挪摊':'重新摆车')+(open?move('turn','转向')+move('pack','收车')+button('locate-'+c.id,'查看摊位'):'')+
    (c.busy?note('等客人回站后再挪'):''));
  const roads=targetRoads.length?row(note('移到客路旁')+targetRoads.map(t=>move('move',t+' 格',t)).join('')):'';
  if(!open)return card(title(name,'已收车')+words(stock)+place+roads);
  const tea=c.kind==='tea';
  const wages=s.staff.hired?row(note('授权摊员')+[1,3].map(n=>button(cmd('staff','',c.no,n),'补 '+n+' 盘',!tea&&!s.skewers)).join('')):'';
  const batches=(tea?teas:sauces).map((label,i)=>{
    const q=s.trays[c.kind][i];
    return button(cmd('tray','',c.no,i),label+' · '+q.cost+' 文',p.cash<q.cost||(!tea&&!s.skewers));
  }).join('');
  return card(title(name,stock)+note(position)+place+roads+
    '<div class="mk-rule">'+title(tea?'亲手分茶':'亲手烤团子',tea?(s.learnedPour?'已记倒法':'目标 · 左淡右浓'):(s.skewers?'已记火候':'先烤一串'))+
    (tea?pour(p,c):cook(p,c))+'</div>'+
    '<div class="mk-rule">'+title('整盘备货',tea?'一盘三壶六杯':'一盘六串')+
    note('按柚、叶、姜顺序，需另买 '+s.trays[c.kind].map(q=>q.count).join('、')+' 份。按钮已含底料和补买费。')+row(batches)+wages+'</div>');
}
function streetPage(p:Page){
  const {s}=p;
  const staff=s.staff;
  const help=staff.hired?card(title('摊员',staff.trays?staff.cart+' 号车 · 待补 '+staff.trays+' 盘':'未派车')+
    words(staff.note+'。用最近一次制作的口味。工钱每盘 6 文，售罄后再补。')+
    row(pill(cmd('restock'),staff.buy?'允许补买':'仅用现料',staff.buy)+button(cmd('staff','',0,0),'停补',!staff.trays))):'';
  const picks=s.tools.includes('recommend')?card(title('今日推荐','只影响之后下车的客人')+
    (['tea','dango'] as const).map(kind=>row((kind==='tea'?teas:sauces).map((name,i)=>
      pill(cmd('recommend',kind,i),name+(kind==='tea'?'':'团子'),s.recommend?.kind===kind&&s.recommend.flavor===i)).join(''))).join('')+
    button(cmd('recommend','off'),'收起推荐',!s.recommend)):'';
  const trails=s.trails.map(t=>'<li>'+t.guest+' 号 · '+(t.snack?shopNames[t.snack]:'不买')+'　'+t.status+
    '<small>'+t.route.join(' → ')+'</small></li>').join('');
  return offers(p,['tea','dango'])+s.carts.map(c=>cart(p,c)).join('')+help+picks+
    (trails?card(title('回程脚印','最近 '+s.trails.length+' 位')+'<ol class="mk-trails">'+trails+'</ol>'):'')+
    (s.carts.length?materials(p):'')+heading('雇工与手作工具')+
    offers(p,['staff','sieve','tray','grill','brush','clip','clip2','recommend']);
}
export function marketPage(tab:Tab,state:Market,site:MarketSite,cash:number,paid:boolean):string{
  const p={s:state,site,cash,paid};
  const intro={
    herbs:['药汤与香气','一包三人份。点汤客动身时留药，出浴才加收 6 文。换包或检修时余包退柜。'],
    garden:['药圃与分货','种一次，每三班车收三份。暂停迎客照长，挂留景牌不采。'],
    street:['回程商街','开车优先选通池路。客人泡完留一份，走到柜前才付款。不绕路，不拦客。']
  }[tab];
  const count=tab==='herbs'?'已收 '+state.herbSales+' 份汤费':tab==='garden'?'已到站 '+state.trains+' 班':'已成交 '+state.streetSales+' 单';
  const demand=state.orders.map(g=>tab==='herbs'?g.aroma??'随意':g.snack?shopNames[g.snack]:'不买');
  const caption=paid?(tab!=='garden'&&demand.length?'在岛客人　'+demand.join(' · '):'与主岛共用钱袋。独立手作练习另记账。'):'等第一笔浴资到账后再置办。';
  return '<div class="mk-page">'+card(title(intro[0],count)+words(intro[1])+note(caption),'wu-lead')+
    (tab==='herbs'?herbPage(p):tab==='garden'?gardenPage(p):streetPage(p))+
    (paid?note('本页通过手册操作，费用从岛上扣。池畔手作的三维练习与这里分开。'):'')+'</div>';
}
