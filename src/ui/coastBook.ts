import {landOffer,districts,landPrice,grading,type District} from '../domain/coastLand';
import type {CoastOrder,CoastView} from '../domain/coast';
import {marketOrder,marketPage} from './coastMarket';
import {mailPage,pathOrder,paths,streetPage} from './coastPaths';
import type {ToolId} from '../domain/coastTech';
import {displayLiters as L} from '../domain/coastWater';
import {intakePreview,pumpRate,wellCapacity,type FillTarget} from '../domain/coastSupply';
import {pipeQuote,supplyPrices,tracePipe,springSite,commissionSite} from '../domain/supplyRoute';
import {comfortable,waters,waterKinds,type Mixture,type WaterKind} from '../domain/supplyMix';
import {workshopTech} from '../domain/workshopTech';
import type {PipeDraft} from '../app/pipeDraft';
import type {Result} from '../ports/types';
import './coastBook.css';

type Handlers={
  view:()=>CoastView;
  order:(o:CoastOrder)=>Result<string,string>;
  plan:(id:number,pool:string)=>void;
  locate:(id:number)=>void;
  seek:(id:number,tool:'dig'|'bucket')=>void;
  finish:(confirm:boolean)=>void;
  closed:()=>void;
};
const tabs={tree:'总览',water:'引水与净化',tools:'建造与清洁',spring:'寻泉与调温',herbs:'调汤',garden:'药圃',street:'商街',mail:'来信',craft:'池畔手作'};
type Tab=keyof typeof tabs;
export function btn(cmd:string,label:string,disabled=false,kind=''){
  return `<button type="button" data-book="${cmd}" class="${kind}" ${disabled?'disabled':''}>${label}</button>`;
}
const degrees=(t?:number)=>t===undefined?'空池':t.toFixed(1)+' ℃';
const option=(value:string|number,label:string,selected:boolean)=>`<option value="${value}" ${selected?'selected':''}>${label}</option>`;
const valid=(mix:Mixture)=>comfortable(mix.temperature)?'适宜入浴':'需调温至 38–43 ℃';
function composition(mix?:Mixture){
  if(!mix?.liters)return '暂无泉水';
  return waterKinds.filter(k=>mix.parts[k]>0).map(k=>
    waters[k].name+' '+L(mix.parts[k])+' 升'+(mix.marks.includes(k)?' ✦':'')).join('　');
}
function inventory(v:CoastView){
  const stock=v.supply!.inventory;
  return `<span>库存　泵 ${stock.pumps}　管 ${stock.pipes}　净水器 ${stock.filters}</span>`;
}
function steps(v:CoastView){
  const t=v.tech;
  return `<div class="wu-steps">${[[t.paid,'首笔浴资'],[t.poured,'亲手送水'],[t.reopened,'清池复业'],[t.piped,'铺设管道']].map(([ok,name],i)=>
    `<span class="${ok?'done':''}"><b>${ok?'✓':i+1}</b>${name}</span>`).join('')}</div>`;
}
const header=(title:string,desc:string)=>`<h3>${title}</h3><p>${desc}</p>`;
const card=(body:string,kind='')=>`<section class="wu-card ${kind}">${body}</section>`;

export class CoastBook {
  private readonly dialog=document.createElement('dialog');
  private readonly bar=document.createElement('section');
  private readonly trigger=document.createElement('button');
  private readonly status=document.createElement('div');
  private tab:Tab='tree';
  private pool='';
  private source=-1;
  private target:FillTarget='minimum';
  private custom=250;
  private note='';
  private failure=false;
  private stamp='';
  get open(){return this.dialog.open;}
  constructor(private readonly root:HTMLElement,private readonly h:Handlers,open:()=>void){
    this.trigger.className='wu-trigger';
    this.trigger.type='button';
    this.trigger.setAttribute('aria-label','科技树与管道');
    this.trigger.title='B 科技手册 · P 水务';
    this.trigger.innerHTML='<kbd>B</kbd> 科技树';
    this.trigger.addEventListener('click',open);
    const top=root.querySelector('.co-top')!;
    top.insertBefore(this.trigger,top.querySelector('button'));
    this.status.className='wu-status';this.status.hidden=true;
    root.querySelector('.co-board')!.append(this.status);
    this.dialog.className='wu-book';this.dialog.setAttribute('aria-labelledby','wu-title');
    this.bar.className='wu-bar';this.bar.hidden=true;
    root.append(this.dialog,this.bar);
    this.dialog.addEventListener('close',h.closed);
    this.dialog.addEventListener('click',e=>{
      e.stopPropagation();
      const action=(e.target as HTMLElement).closest('button')?.dataset.book;
      if(action)this.click(action);
    });
    this.dialog.addEventListener('keydown',e=>{
      e.stopPropagation();
      if((e.code==='KeyB'||e.code==='KeyP')&&!(e.target instanceof HTMLInputElement)&&!e.repeat)this.dialog.close();
    });
    this.dialog.addEventListener('change',e=>{
      const el=e.target;
      if(el instanceof HTMLSelectElement){
        if(el.name==='pool'){this.pool=el.value;this.source=-1;}
        else if(el.name==='well')this.source=Number(el.value);
        this.note='';this.render(true);
      }
    });
    this.dialog.addEventListener('input',e=>{
      const el=e.target;
      if(el instanceof HTMLInputElement&&el.name==='liters'){
        this.custom=el.valueAsNumber;
        this.target=this.custom;
        this.refreshQuote();
      }
    });
    this.bar.addEventListener('click',e=>{
      e.stopPropagation();
      const cmd=(e.target as HTMLElement).closest('button')?.dataset.book;
      if(cmd==='confirm'||cmd==='cancel')h.finish(cmd==='confirm');
    });
  }
  update(v:CoastView,draft?:PipeDraft){
    const s=v.supply!;
    this.trigger.dataset.ready=String(v.tech.paid);
    this.root.dataset.pipes=String(s.lines.length);
    this.root.dataset.filters=String(s.filters.length);
    this.root.dataset.pumping=String(s.lines.some(l=>l.running));
    this.root.dataset.waterworks=String(s.active);
    this.root.dataset.reopened=String(v.tech.reopened);
    const line=s.lines.find(l=>l.running)??s.lines.find(l=>l.pool===this.pool)??s.lines[0];
    const p=v.pools.find(q=>q.id===line?.pool);
    const text=line&&p?'池 '+p.number+' · '+(line.broken?'管线中断':line.running?'泵送 '+L(line.flow)+' 升/步':line.reason)+
      ' · '+L(line.delivered)+' 升'+(s.filters.includes(line.pool)?' · 净水':''):
      s.filters.length?'净水器运行中 · '+s.filters.length+' 池':s.active&&v.tech.reopened?'泵管已解锁　按 P 规划供水':'';
    if(this.status.textContent!==text)this.status.textContent=text;
    this.status.hidden=!text;
    this.root.classList.toggle('wu-drafting',!!draft);
    this.bar.hidden=!draft;
    if(draft){
      const q=draft.quote(v),well=s.wells.find(w=>w.id===draft.source),to=v.pools.find(b=>b.id===draft.pool);
      const desc=q.ok?`${q.length} 格 · 新购泵 ${q.buyPumps} 台、管 ${q.buyPipes} 格　${q.cost} 文`:q.error;
      const stamp=[desc,draft.message,draft.drawing,v.money.cashMon].join('|');
      if(this.stamp===stamp)return;
      this.stamp=stamp;
      this.bar.innerHTML=`<div><b>${well?.name}泉　→　${to?.number} 号池</b>　${desc}
        <p>${draft.message||'默认沿最短可用路线。左键拖过途经点，松开接到池边。右键移图。'}</p></div>
        <div class="wu-row">${btn('cancel','取消　Esc')}${btn('confirm',q.ok&&q.cost>v.money.cashMon?'余额不足':'确认铺管　↵',draft.drawing||!q.ok||q.cost>v.money.cashMon,'wu-primary')}</div>`;
    }else this.stamp='';
  }
  show(tab?:'water'|'tools'){
    const v=this.h.view();
    this.tab=tab??(v.tech.paid?this.tab:'tree');
    this.note='';this.render(false);
    if(!this.open)this.dialog.showModal();
  }
  private render(samePage:boolean){
    const v=this.h.view(),s=v.supply!;
    const oldTop=samePage?this.dialog.querySelector('.wu-body')?.scrollTop??0:0;
    const tab=this.tab;
    const body=tab==='tree'?paths(v):tab==='water'?this.water(v):tab==='tools'?this.tools(v):tab==='spring'?this.springs(v):
      tab==='craft'?this.craft(v):tab==='mail'?mailPage(v):
      (tab==='street'?streetPage(v):'')+marketPage(tab,v.market!,v.marketSite!,v.money.cashMon,v.tech.paid);
    const plumbing=tab==='water'||tab==='tools'||tab==='spring';
    const site=plumbing&&v.tech.paid&&!s.active?commissionSite(v):undefined;
    const extra=Math.max(0,v.bucket-250)+Math.max(0,v.reserve-500);
    const note='启用前自动另存原进度。木桶和泵共用井储，红牌需亲手清池复业。'+
      (extra?'超出的 '+L(extra)+' 升转入迁移罐，在暖雾泉优先提取。':'')+
      (site===undefined?'请先为新泉口留出可达空地。':site!==v.source?.i?
        '保留原 '+v.source?.i+' 格上的汤池，暖雾泉改从附近 '+site+' 格出露。':'现有池形、井水和钱款保留。');
    this.dialog.innerHTML=`<header><div><small>潮见岛　/　经营手册</small><h2 id="wu-title">科技树</h2></div>
      <div class="wu-money">持有　<b>${v.money.cashMon}</b> 文</div>${btn('close','返回游戏　Esc')}</header>
      <nav aria-label="科技分支">${Object.entries(tabs).map(([id,title])=>`<button type="button" aria-pressed="${id===this.tab}" data-book="tab-${id}">${title}</button>`).join('')}</nav>
      <div class="wu-body">${plumbing?steps(v):''}
      ${s.active||!plumbing?'':card(header(v.tech.paid?'在这座岛上启用水务':'结清第一笔浴资，开放经营升级',
        v.tech.paid?note:'先找到泉眼、砌好池岸，给池子注水并铺路到站台。首单前亲手送的水也会记住。')+
        (v.tech.paid?btn('commission','启用水务和手动清池 · 免费',site===undefined,'wu-primary'):''),'wu-lead')}
      ${body}</div><footer role="status" class="${this.failure&&this.note?'warn':''}">${this.note||'查看手册时暂停时间。返回游戏后继续。'}</footer>`;
    this.dialog.querySelector('.wu-body')!.scrollTop=oldTop;
    this.refreshQuote();
  }
  private parcels(v:CoastView){
    if(!v.tech.paid)return '';
    const slopes=v.tech.tools.find(t=>t.id==='grade')?.owned?grading(v):[];
    const plots=(Object.keys(districts) as District[]).map(k=>{
      const owned=v.districts.find(d=>d.kind===k);
      if(owned)return card(header(districts[k],'??? ? ?? '+owned.bridge[0]+' ?')+btn('locate-'+owned.outlet,'????'));
      const offer=landOffer(v,k);
      return card(header(districts[k]+' ? '+landPrice+' ?',offer?'?????? '+offer.plot.bridge[0]+' ? ? ?? '+offer.available+' ?':'??????????')+
        btn('land-'+k,'??'+districts[k],!offer||v.money.cashMon<landPrice));
    }).join('');
    return '<div class="wu-grid">'+plots+(slopes.length?card(header('????','?? '+slopes.map(r=>r.tile.i).join('?'))+btn('grade','????')):'')+'</div>';
  }
  private tools(v:CoastView){
    const active=v.supply!.active;
    return `<div class="wu-grid">${v.tech.tools.map(t=>{
      const price=t.price?t.price+' 文':'免费试用';
      const disabled=(!active&&t.id!=='wide'&&t.id!=='grade'&&t.id!=='station')||!!t.reason||v.money.cashMon<t.price;
      const label=t.owned?'已启用':t.reason?'未解锁':v.money.cashMon<t.price?'还差 '+(t.price-v.money.cashMon)+' 文':'启用'+t.name;
      return card(`<div class="wu-pair"><h3>${t.name}</h3><b>${price}</b></div><p>${t.description}</p>
        <div class="wu-pair"><small>${t.reason??'✓ '+t.condition}</small>${btn('buy-'+t.id,label,disabled||t.owned,t.owned?'owned':'')}</div>`);
    }).join('')}${card(header('管道与净水器','送水并清池复业后，进入引水与净化为每口池单独置办。')+btn('tab-water','查看设备 →'))}</div>
      ${this.parcels(v)}${v.tech.tools.find(t=>t.id==='station')?.owned?card(header('列车定额','每班最多接待 '+v.supply!.train+' 位。')+btn('train2','改为两位')+btn('train3','改为三位')):''}`;
  }
  private springs(v:CoastView){
    const s=v.supply!;
    const options=waterKinds.map(k=>{
      const w=s.wells.find(x=>x.type===k),item=waters[k],marked=s.candidate?.type===k;
      const locked=!w&&!!v.field&&v.field.deep?.stage!=='flowing';
      const label=locked?'? Y ??????':w?'带我去取水':marked?'沿泉脉找泉':'标记露头 · 免费';
      return card(`<div class="wu-pair"><h3>${item.name}泉</h3><b>${item.temperature} ℃</b></div>
        <p>${item.rate} 升/步 · ${({mist:'安眠客加 3 文',ember:'42–43 ℃ 驱寒客加 6 文',wind:'38–40 ℃ 赶车客只泡 6 步',moss:'护石客少积 10 点垢'})[k]}</p>
        <div class="wu-pair"><small>${w?'井储 '+L(w.reserve)+' 升':marked?'还需亲手开泉':'首单后寻泉'}</small>${btn('well-'+k,label,!s.active||locked)}</div>`);
    }).join('');
    return `<div class="wu-grid">${options}</div>${card(header('混泉调温','每种泉水占到三分之一就亮泉纹。500 升暖雾配 250 升风铃是 39 ℃。装水和倒水始终要走到现场，按 3 拿桶，F 操作。')+
      `<div class="wu-row">${s.buckets.map((b,i)=>i&&!v.tech.tools.find(t=>t.id==='cart')?.owned?'':btn('bucket'+i,
        (i===s.current?'使用中 · ':'切换到 ')+'桶 '+(i+1)+'　'+L(b.liters)+' 升',i===s.current)).join('')}
        <label>每次最多 <input name="scoop" type="number" min="0" max="${v.bucketCapacity}" value="${s.portion}"> 升</label>${btn('portion','设定份量',!s.active)}</div>
        <small>0 表示尽量装满或倒空。当前桶 · ${composition(s.buckets[s.current])}</small>`)}`;
  }
  private craft(v:CoastView){
    return card(header('手作工位 · 经营岛','这里用本岛收入置办，去调汤、药圃和商街操作。从开始页进入「池畔手作」也可单独练习，按 T 升级，两处分别记账。'))+
      '<div class="wu-grid">'+workshopTech.map(t=>{
        const entry=v.market!.offers.find(o=>o.id===t.id)!;
        const tab=t.category==='药圃'?'garden':t.category==='石钵'?'herbs':'street';
        const enabled=v.tech.paid&&entry.ready&&v.money.cashMon>=t.price;
        return card(`<div class="wu-pair"><h3>${t.category} · ${t.name}</h3><b>${t.price} 文</b></div><p>${t.effect}</p>
          <small>前置　${t.requires}</small><div class="wu-row">${btn('tab-'+tab,'去工位')+btn('mk-buy:'+t.id,
            entry.owned?'已置办':!entry.ready?'未解锁':enabled?'置办'+t.name:'余额不足',!enabled||entry.owned)}</div>`);
      }).join('')+'</div>';
  }
  private water(v:CoastView){
    const s=v.supply!,p=v.pools.find(b=>b.id===this.pool)??v.pools[0];
    if(!p||!s.active)return card(header('先从手提水开始','给第一口汤池倒水。待积垢后谢客、排空，走下池刷净污迹。上岸关栓，重新注水翻牌，就能在这里铺管、安装净水器。'));
    this.pool=p.id;
    const line=s.lines.find(l=>l.pool===p.id);
    const well=s.wells.find(w=>w.id===this.source)??s.wells.find(w=>w.id===line?.source)??s.wells[0];
    this.source=well.id;
    const plan={source:this.source,pool:p.id,path:tracePipe(v,this.source,p.id)};
    const q=pipeQuote(v,s,plan);
    const lock=v.tech.pipeLock;
    const price=q.ok?q.cost:0;
    const description=lock??(q.ok?`${q.length} 格（含首尾） · 购泵 ${q.buyPumps} 台 × 180 文，补管 ${q.buyPipes} 格 × 8 文`:q.error);
    const filter=s.filters.includes(p.id),expense=s.inventory.filters?0:supplyPrices.filter;
    const info=`<div class="wu-pair"><h3>${filter?'净水器已接通':'池边净水器'}</h3><b>${filter?'减垢 20%':expense?expense+' 文':'库存可用'}</b></div>
      <p>普通新客积垢 25 → 20。原有污迹和已动身的客人不变。红牌仍要下池刷洗。</p>
      ${filter?btn('unfilter','收回净水器',!!line?.running):btn('filter',!v.tech.reopened?'清池复业后可安装':expense>v.money.cashMon?'还差 '+(expense-v.money.cashMon)+' 文':'安装净水器',!v.tech.reopened||expense>v.money.cashMon,'wu-primary')}`;
    const pipes=`<div class="wu-pair"><h3>${line?'改接管线':'铺设管道'}</h3><b>${q.ok?price+' 文':''}</b></div><p>${description}</p>
      <div class="wu-row">${btn('plan',line?'预览改接':'俯视拉管',!!lock||!!line?.running,'wu-primary')}${line?btn('remove','收回管件',line.running):''}</div>`;
    const pump=line?card(`<div class="wu-pair"><h3>${s.wells.find(w=>w.id===line.source)?.name}泉 → ${p.number} 号池</h3>
        <b>${line.path.length} 格 · ${line.broken?'已断开':line.reason}</b></div>
      ${line.running?`<p>已送 ${L(line.delivered)} 升，目标水位 ${L(line.target)} 升。关阀后保留已送水量。</p>${btn('stop','立即关阀',false,'danger')}`:
      `<div class="wu-row wu-target">${btn('minimum','到迎客线',false,this.target==='minimum'?'wu-active':'')}${btn('full','到满池',false,this.target==='full'?'wu-active':'')}
       <label>加 <input name="liters" type="number" min="1" max="${p.capacity}" value="${this.custom}"> 升</label>
       ${btn('start','开阀送水',true,'wu-primary')}</div><p class="wu-estimate"></p>`}`,'wu-pump'):'';
    return `<div class="wu-flow">
      <label>泉眼<select name="well">${s.wells.map(w=>option(w.id,w.name+'泉 · '+w.temperature+' ℃',well.id===w.id)).join('')}</select>
      <small>井储 ${L(well.reserve)} / ${wellCapacity} 升　每步回储 ${well.rate-2} 升${s.migration&&well.type==='mist'?' · 迁移罐 '+L(s.migration)+' 升，提水优先取用':''}</small></label>
      <strong>→</strong><label>目标池<select name="pool">${v.pools.map(b=>option(b.id,b.number+' 号池 · '+degrees(b.mix?.temperature),b.id===p.id)).join('')}</select>
      <small>${L(p.volume)} / ${p.capacity} 升　迎客线 ${p.minimum} 升</small></label></div>
      ${pump}<div class="wu-grid">${card(pipes)}${card(info)}</div>
      <div class="wu-pair wu-hold">${inventory(v)}<span>当前池水　${composition(p.mix)}</span></div>`;
  }
  private refreshQuote(){
    const out=this.dialog.querySelector('.wu-estimate');
    if(!out)return;
    const v=this.h.view(),s=v.supply!,p=v.pools.find(b=>b.id===this.pool)!,line=s.lines.find(l=>l.pool===p.id)!;
    const w=s.wells.find(w=>w.id===line.source)!;
    const {liters,mix}=intakePreview(p,w,this.target);
    const why=line.broken??p.maintenance?.fillError??(s.lines.some(l=>l.source===w.id&&l.running)?'同源泵正在送水，请先关阀':
      !Number.isFinite(liters)?'请输入正整数升数':!liters?'目标已达到，可另选水量':undefined);
    const estimate=why??`送 ${L(liters)} 升 · 每步至多 ${pumpRate} 升 · 少跑 ${Math.ceil(liters/v.bucketCapacity)} 趟　→　${degrees(mix.temperature)} · ${valid(mix)}　${composition(mix)}`;
    out.textContent=estimate;
    this.dialog.querySelector<HTMLButtonElement>('[data-book=start]')!.disabled=!!why;
    for(const key of ['minimum','full'])this.dialog.querySelector('[data-book='+key+']')!.classList.toggle('wu-active',this.target===key);
  }
  private click(cmd:string){
    this.note='';this.failure=false;
    if(cmd==='close'){this.dialog.close();return;}
    if(cmd.startsWith('locate-')){
      const tile=Number(cmd.slice(7));
      if(this.h.view().grid.cells[tile]){this.dialog.close();this.h.locate(tile);}
      return;
    }
    if(cmd.startsWith('tab-')){this.tab=cmd.slice(4) as Tab;this.render(false);return;}
    if(cmd==='plan'){this.dialog.close();this.h.plan(this.source,this.pool);return;}
    if(cmd==='minimum'||cmd==='full'){this.target=cmd;this.refreshQuote();return;}
    const v=this.h.view(),s=v.supply!;
    let order:CoastOrder;
    const branch=pathOrder(cmd);
    if(branch)order=branch;
    else if(cmd==='grade')order={kind:'grade',tiles:grading(v).map(r=>r.tile.i)};
    else if(cmd.startsWith('land-')){
      const district=cmd.slice(5) as District,offer=landOffer(v,district);
      if(!offer)return;
      order={kind:'land',district,head:offer.plot.bridge[0]};
    }
    else if(cmd.startsWith('mk-')){
      const action=marketOrder(cmd);
      if(!action)return;
      order={kind:'market',action};
    }else if(cmd.startsWith('buy-'))order={kind:'buy',id:cmd.slice(4) as ToolId};
    else if(cmd.startsWith('well-')){
      const type=cmd.slice(5) as WaterKind;
      const well=s.wells.find(w=>w.type===type),pending=s.candidate?.type===type?s.candidate:undefined;
      if(well||pending){this.dialog.close();this.h.seek((well??pending)!.id,well?'bucket':'dig');return;}
      const id=springSite(v,type,v.pools.flatMap(p=>p.door?[p.door.dry]:[]));
      if(id===undefined){this.note='暂时没有可用露头，请清出平地。';this.render(true);return;}
      order={kind:'source',id,type};
    }else if(cmd==='commission')order={kind:cmd,outcrop:commissionSite(v)};
    else if(cmd==='filter'||cmd==='unfilter'||cmd==='remove'||cmd==='stop')order={kind:cmd,pool:this.pool};
    else if(cmd==='start')order={kind:cmd,pool:this.pool,target:this.target};
    else if(cmd==='bucket0'||cmd==='bucket1')order={kind:'bucket',second:cmd==='bucket1'};
    else if(cmd==='train2'||cmd==='train3')order={kind:'train',count:cmd==='train3'?3:2};
    else if(cmd==='portion')order={kind:cmd,liters:this.dialog.querySelector<HTMLInputElement>('[name=scoop]')!.valueAsNumber};
    else return;
    const r=this.h.order(order);
    this.note=r.ok?r.value:r.error;this.failure=!r.ok;
    if(r.ok&&order.kind==='start'){this.dialog.close();return;}
    if(r.ok&&order.kind==='source'){this.dialog.close();this.h.seek(order.id,'dig');return;}
    this.render(true);
  }
}
