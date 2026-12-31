import {crops,type State} from '../domain/workshop'
import {clipOptions,menuOptions,nextDishes,type OrderBook} from '../domain/workshopOrders'
import {quoteTech,workshopBudget,workshopTech} from '../domain/workshopTech'

const tabs={tools:'工位升级', clips:'订单留料', menu:'下桌试卖'}
type Tab=keyof typeof tabs
const names={tea:'茶摊',dango:'团子摊',herbs:'调香案'}

function upgrades(s:State,book:OrderBook){
  return '<div class="ws-tech-list">'+workshopTech.map(item=>{
    const {owned,canBuy,reason}=quoteTech(s,book,item)
    return `<section data-owned="${owned}">
      <div><small>${item.category}</small><h3>${item.name}</h3><b>${item.price} 文</b></div>
      <p>${item.effect}</p>
      <div><span>${owned?'✓ 已置办':canBuy?'条件已满足':reason}</span>
      <button data-buy="${item.id}" aria-label="置办${item.name}" ${canBuy?'':'disabled'}>${owned?'已购':'置办'}</button></div>
    </section>`
  }).join('')+'</div>'
}

function clips(s:State,book:OrderBook){
  if(!s.tools.includes('clip')) return '<p>交一份手作订单后，用 12 文置办留料夹。夹住茶单时，同一壶的两杯只占一夹。</p>'
  const rows=clipOptions(book,s)
  return `<p>留料只占篮里的份数。松夹不扣料，确认制作才会用掉。可同时留 ${s.tools.includes('clip2')?2:1} 份。</p>
    <div class="ws-tech-list">${rows.map(row=>`<section data-owned="${row.held}"><h3>${names[row.kind]}</h3>
      <p>${row.ingredients.map(i=>crops[i]+' × 1').join('、')}</p>
      <div><span>${row.held?'✓ 留料中':row.reason}</span>
      <button data-clip="${row.kind}" ${row.reason?'disabled':''}>${row.held?'松夹':'留料'}</button></div>
    </section>`).join('')}</div>${rows.length?'':'<p>这桌的菜都做好了，下一桌再夹单。</p>'}`
}

function menu(s:State,book:OrderBook){
  const {trial,choices,waiting}=menuOptions(book,s)
  const choice=(mode:'sample'|'feature',items:typeof choices)=>
    items.map(x=>`<button data-${mode}="${x.id}" aria-pressed="${book[mode]===x.id}">${x.name}</button>`).join('')+
    (book[mode]?`<button data-${mode}="">${mode==='sample'?'取消试卖':'摘下推荐'}</button>`:'')
  return `<section class="ws-menu">
    <h3>下桌客单预览</h3><div class="ws-sample">${nextDishes(book).map(d=>`<span><b>${d.name} · ${d.price} 文</b>${d.detail}</span>`).join('')}</div>
    ${waiting?'<p>下桌客人已有指定口味，保留当前选择，等愿意尝新的客人。</p>':''}
    <h3>新品试卖</h3><p>分味杯托、小刷、分香碟各附一次机会。只在接下一桌时使用，试卖优先于推荐。</p>
    <div>${trial.length?choice('sample',trial):'暂无试卖机会'}</div>
    <h3>今日推荐</h3><p>同一摊卖过两种口味后可置办推荐牌。一次挂一道，换菜免费。当前订单保持原样。</p>
    <div>${choices.length?choice('feature',choices):'还没有推荐牌'}</div>
  </section>`
}

// 原生对话框约束焦点和交互范围。手册只发送标识，成交时由会话重查报价。
export function workshopBook(dialog:HTMLDialogElement){
  let tab:Tab='tools'
  dialog.innerHTML=`<div class="ws-book-title">
    <div><small>潮见岛　/　池畔手作</small><h2>手作科技树</h2></div>
    <span></span><button data-close>收起 <kbd>Esc</kbd></button></div>
    <nav aria-label="手作手册分页">${(Object.keys(tabs) as Tab[]).map(k=>`<button data-tab="${k}">${tabs[k]}</button>`).join('')}</nav>
    <div class="ws-book-content"></div><div class="ws-book-note" role="status"></div>`
  const content=dialog.querySelector<HTMLElement>('.ws-book-content')!
  function show(s:State,book:OrderBook,note='',page?:string){
    const active=document.activeElement
    const selector=active instanceof HTMLButtonElement && dialog.contains(active) ?
      Object.entries(active.dataset).map(([k,v])=>'button[data-'+k+'="'+v+'"]').join(''):''
    if(page && Object.hasOwn(tabs,page)){tab=page as Tab;content.scrollTop=0}
    const balance=workshopBudget(s,book)
    dialog.querySelector('.ws-book-title span')!.textContent=(balance<0?'垫付 '+(-balance):'可用 '+balance)+' 文'
    dialog.querySelectorAll('nav button').forEach(item=>item.setAttribute('aria-pressed',String(item.getAttribute('data-tab')===tab)))
    content.innerHTML=({tools:upgrades, clips, menu})[tab](s,book)
    dialog.querySelector('.ws-book-note')!.textContent=note || '交单收钱，扣除手作和置办花费后才能再买。离开本次试玩会重置。'
    if(selector){
      const button=dialog.querySelector<HTMLButtonElement>(selector)
      const target=button && !button.disabled?button:dialog.querySelector<HTMLButtonElement>('[data-tab="'+tab+'"]')
      target?.focus({preventScroll:true})
    }
  }
  return {dialog,show}
}
