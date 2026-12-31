import type {CoastView,CoastOrder} from '../domain/coast';
import {letters,type Chapter} from '../domain/coastLetters';
import {roofPrice} from '../domain/coastStreet';
import {waters,type WaterKind} from '../domain/supplyMix';

const action=(cmd:string,name:string,locked=false)=>
  `<button type="button" data-book="${cmd}" ${locked?'disabled':''}>${name}</button>`;
const text=(title:string,info:string,buttons='')=>
  `<section class="wu-card"><h3>${title}</h3><p>${info}</p><div class="wu-row">${buttons}</div></section>`;

export function paths(v:CoastView){
  const {tech:t}=v,m=v.market!,street=v.street!,s=v.supply!;
  const bought=(id:string)=>!!m.offers.find(x=>x.id===id)?.owned;
  type Node=[string,string,boolean];
  const branch=(name:string,tab:string,nodes:Node[])=>`<section class="wu-path">
    <button data-book="tab-${tab}">${name}　›</button>
    <div>${nodes.map(([label,go,done])=>`<button type="button" data-book="tab-${go}" class="${done?'wu-unlocked':''}">${done?'✓ ':''}${label}</button>`).join('')}</div>
  </section>`;
  return `<div class="wu-overview"><h3>${t.paid?'首笔浴资已到账 · 四条路线均可起步':'第一笔浴资结清后，四条路线同时开放'}</h3>
    <p>点项目查看条件和报价。做过的事会保留，购买时再核对钱、材料和位置。</p>
    ${branch('建造','tools',[['亲手送水','spring',t.poured],['清池复业','tools',t.reopened],['管道','water',t.piped],['净水器','water',!!s.filters.length||s.inventory.filters>0],['分水阀','tools',s.valve]])}
    ${branch('调汤','herbs',[['调香案','herbs',bought('herbs')],['扎包记方','herbs',!!m.recipes.length],['调香师','herbs',bought('mixer')],['柚香风铃汤','spring',m.windEntry]])}
    ${branch('种植','garden',[['苗圃','garden',bought('garden')],['首茬采收','garden',m.harvested],['扩畦','garden',m.beds.length>2],['分货架','garden',bought('shelf')],['自动配送','garden',bought('delivery')]])}
    ${branch('商街','street',[['连廊','street',street.built],['来信','mail',v.mail!.inbox.length>0],['茶摊','street',m.carts.some(c=>c.kind==='tea')],['团子摊','street',m.carts.some(c=>c.kind==='dango')],['摊员','street',bought('staff')]])}
    <small>✓ 已完成或已置办　·　同一行可有多条支线，具体前置见项目说明。${t.paid&&!s.active?'进入「引水与净化」可启用井储和手动清池。':''}</small>
    </div>`;
}

export function streetPage(v:CoastView){
  const s=v.street!,site=v.marketSite!,lock=!v.tech.paid;
  const cost=(n:number)=>Math.max(0,n-s.stock)*roofPrice;
  const available=site.roads.filter(id=>!s.covered.includes(id));
  const report=`最近 ${s.trains} 班下车 ${s.guests} 位，候位峰值 ${s.peak}，未用名额 ${s.missed}。${site.station?'可切换专线，每班第一位偏好对应泉水。':'在建造与清洁中扩站后可换线。'}`;
  const select=site.station?(['local','wind','ember'] as const).map(id=>action('line-'+id,id==='local'?'本线':waters[id].name+'专线',id===s.service)).join(''):action('tab-tools','查看站台');
  const plans=s.routes.map(r=>{
    const blocked=r.missing.some(id=>site.protected.includes(id)),price=cost(r.missing.length);
    return `<div class="wu-pair"><small>${r.number} 号池 · 单程省 ${r.saved} 步${r.missing.length?' · 拟盖 '+r.missing.join('、')+' 格':''}</small>
    ${r.missing.length?action('roof-'+r.missing.join(','),blocked?'等客回站':'加盖 '+r.missing.length+' 格 · '+price+' 文',lock||blocked||price>v.money.cashMon):'<small>当前路段已无可补的三连廊</small>'}</div>`;
  }).join('');
  return `<div class="wu-grid wu-street">${text('站台客流',report,select)}
    ${text('廊边歇脚亭',s.rest!==undefined?'亭子在 '+s.rest+' 格。第一人称走近后可用 5 收回。':'盖过连廊后可在旁边空地安放，不占浴位。',
      action('rest-'+s.restSites[0],s.rest!==undefined?'已安放':!s.built?'先建一段廊':!s.restSites.length?'廊边缺空地':'安放 · 免费试用',s.rest!==undefined||!s.restSites.length||lock))}
    </div><section class="wu-card wu-roads"><h3>加盖连廊　每格 ${roofPrice} 文 · 库存 ${s.stock} 段</h3>
    <p>取站台到梯口的实际路线，每连续三格，往返各省一步。桥和落脚点打断连廊。</p>
    ${plans||'<small>先铺石路连通站台和池梯。</small>'}
    ${available.length?`<details><summary>单独加盖一格 · ${cost(1)} 文</summary><div class="wu-row">${available.map(id=>action('roof-'+id,'路格 '+id,lock||site.protected.includes(id)||cost(1)>v.money.cashMon)).join('')}</div></details>`:''}</section>`;
}

export function mailPage(v:CoastView){
  const mail=v.mail!,t=mail.ticket,day=mail.day,options=v.supply!.wells.filter(w=>w.type!=='mist');
  const booked=t?`${letters[t.chapter].name} · 第 ${t.day} 天第三班　${({booked:'已预约',waiting:'在站台等候',walking:'已动身',returning:'回站中'})[t.stage]}`:'当前没有预约。每八班迎客列车算一天，暂停迎客时顺延。';
  const can=t&&['booked','waiting'].includes(t.stage);
  const plan=text('海上邮筒 · 第 '+day+' 天　第 '+mail.train+' 班',booked+'<br>'+mail.note,can?action('later','顺延三天')+action('cancel-ticket','先不约'):'');
  const pages=mail.inbox.map(chapter=>{
    const l=letters[chapter],gift=mail.gifts.find(g=>g.chapter===chapter);
    const choice=chapter==='return'?options.length?options.map(w=>action('invite-return-'+w.type,'约明天 · '+w.name)).join(''):action('tab-spring','去找第二眼泉'):action('invite-'+chapter,'请明天来');
    return text(l.name+(gift?'　✓ '+l.gift:''),l.text+(gift?'　已在 '+gift.pool.replace('bath-','')+' 号池留念。':''),t||gift?'':choice);
  });
  return plan+(pages.length?'<div class="wu-grid">'+pages.join('')+'</div>':text('还没有信件','把同一条站台到汤池的道路连续加盖三格。下一班正常迎客的列车会送信来。',action('tab-street','去看客路')));
}

export function pathOrder(cmd:string):CoastOrder|undefined{
  if(cmd.startsWith('roof-'))return {kind:'street',action:{kind:'roof',tiles:cmd.slice(5).split(',').map(Number)}};
  if(cmd.startsWith('rest-'))return {kind:'street',action:{kind:'rest',tile:Number(cmd.slice(5))}};
  if(cmd.startsWith('line-'))return {kind:'street',action:{kind:'line',line:cmd.slice(5) as 'local'|'wind'|'ember'}};
  if(cmd==='later'||cmd==='cancel-ticket')return {kind:'mail',action:{kind:cmd==='later'?'later':'cancel'}};
  if(cmd.startsWith('invite-')){
    const [,chapter,spring]=cmd.split('-');
    return {kind:'mail',action:{kind:'invite',chapter:chapter as Chapter,spring:spring as WaterKind|undefined}};
  }
}
