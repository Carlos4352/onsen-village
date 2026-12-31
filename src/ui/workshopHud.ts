import { crops, dangoInfo, harvestCount, herbInfo, teaInfo, type Product, type State, type Station } from '../domain/workshop'
import { orderGuide, previewMatch, tableCount, type OrderBook, type Ticket } from '../domain/workshopOrders'
import { controls, describe, html } from './workshopControls'
import {workshopBook} from './workshopTech'
import './workshop.css'

const names = {garden:'药圃', tea:'茶摊', dango:'团子摊', herbs:'调香案'}
const titles = {garden:'药圃采收', tea:'煮茶分杯', dango:'烤团子', herbs:'调汤扎包'}
const verbs = {garden:'采收', tea:'分茶', dango:'烤团子', herbs:'调汤'}
const stamps = {
  tea:'<path d="M4 10h16l-1 6a5 5 0 0 1-5 4h-4a5 5 0 0 1-5-4ZM5 13q3-1 7 0t7 0M9 22h6M10 2c-3 3 3 3 0 6m5-6c-3 3 3 3 0 6"/>',
  dango:'<path d="m3 21 5-5M20 4l1-1"/><circle cx="8.5" cy="15.5" r="3.1"/><circle cx="13" cy="11" r="3.1"/><circle cx="17.5" cy="6.5" r="3.1"/>',
  herbs:'<path d="m9 8-2-5 5 1 5-1-2 5q13 14-3 14T9 8Zm-1 0h8m-4 1-3 3m3-3 3 3"/><path d="M12 18q-4 0-4-3 4 0 4 3Zm0 0q4 0 4-3-4 0-4 3Z"/>',
}
const guest=(t: Ticket)=>(t.guest<0?'预约':'苔灵')+' '+String(Math.abs(t.guest)).padStart(2,'0')
const walk=(id: Station)=>`<button data-walk="${id}"><kbd>E</kbd> 去${names[id]}</button>`

function card(t:Ticket,selected:boolean){
  const d=t.dish
  const ready=t.status==='ready', done=t.status==='served'
  const flag=done?'✓ 已交':ready?'交单 +'+d.price+'文':d.price+' 文'
  return `<button class="ws-ticket" data-ticket="${t.id}" data-status="${t.status}" data-kind="${d.kind}"
    aria-pressed="${selected}" title="${done?'已经交给客人':ready?'点一下交单收钱':html(d.how)}" ${done?'disabled':''}>
    <span class="ws-number">${guest(t)}<b>${flag}</b></span>
    <svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true">${stamps[d.kind]}</svg>
    <strong>${html(d.name)}</strong><small>${html(d.detail)}</small></button>`
}

function gardenHint(s:State, book:OrderBook, missing?: number) {
  const ripe=harvestCount(s)
  if(!s.stock.some(Boolean) && !s.spent && !s.bags && ripe) return '先点竹篮，收一篮月柚和风铃叶。'
  if(book.round===2 && s.beds[1].crop===1 && s.beds[1].next===null && !s.beds.some(b=>b.crop===2||b.next===2))
    return '下一桌要用姜。采收前点一次右畦，把下茬换成赤穗姜。'
  if(missing!==undefined){
    const what=crops[missing]
    if(s.stock[missing]>0) return `${what}已经被别的订单夹住了。按 T 松夹，或再收一茬。`
    const target=s.beds.filter(b=>b.crop===missing && !b.keep).sort((a,b)=>b.age-a.age)[0]
    if(target) return target.age===3?`点竹篮，把${what}收进来。`:`还差 ${3-target.age} 班车，${what}就熟了。`
    if(s.beds.some(b=>b.crop===missing && b.keep)) return `摘下${what}的留景牌，成熟后就能收。`
    if(s.beds.some(b=>b.next===missing))return `先收完这茬，再等三班车就能收${what}。`
    return `缺${what}。点作物换下茬，再收掉这一茬。`
  }
  return ripe?'点篮子一次收完。':'每来一班车长一段，第三班成熟。'
}

function nextButton(book:OrderBook,guide:ReturnType<typeof orderGuide>,station?:Station){
  if(guide.done) return '<button data-next>接下一桌</button>' +
    (book.round>=tableCount ? '<button data-replay>重新开张</button>':'')
  if(guide.ready.length) return `<button data-serve="${guide.ready.map(t=>t.id).join(',')}"><kbd>E</kbd> 交单 +${guide.ready.reduce((n,t)=>n+t.dish.price,0)} 文</button>`
  return guide.goal!=='done' && guide.goal!==station ? walk(guide.goal) : ''
}

export function workshopHud(order:readonly Station[],backend:string) {
  const root=document.createElement('div')
  root.className='ws'
  root.dataset.backend=backend
  const island=new URL(location.href)
  island.searchParams.delete('preview')
  island.searchParams.set('mode','coast')
  root.innerHTML=`
    <header><div class="ws-brand"><i>湯</i><span>潮见岛<em>池畔手作</em></span></div>
      <nav class="ws-order" aria-label="客人点单"></nav>
      <aside class="ws-till"><span></span><strong></strong><button data-tech><kbd>T</kbd> 手作科技树</button></aside>
    </header>
    <aside class="ws-stock" aria-label="原料篮"></aside>
    <section class="ws-yard">
      <div class="ws-links"><button data-wait title="直接等到下一班列车进站">等下一班车</button><a>返回海岛</a></div>
      <div class="ws-labels">${order.map((id,i)=>`<button data-walk="${id}"><kbd>${i+1}</kbd>${names[id]}</button>`).join('')}</div>
      <div class="ws-aim"></div>
      <div class="ws-guide" aria-live="polite"></div>
      <footer>点订单带路　·　WASD 走动　·　点击画面转头　·　V 换视角　·　1–4 选工位　·　Esc 放开鼠标</footer>
    </section>
    <section class="ws-detail" hidden>
      <div class="ws-frame"></div><span class="ws-pointer" hidden></span>
      <article><div class="ws-title"><h1></h1><button data-leave>离开 <kbd>Esc</kbd></button></div>
        <div class="ws-wish"></div>
        <div class="ws-controls"></div>
        <div class="ws-response" role="status"></div>
      </article>
    </section>
    <button class="ws-resume" hidden>点一下，继续手作</button>
    <dialog class="ws-book" aria-label="手作科技树"></dialog>`
  const el=<T extends HTMLElement=HTMLElement>(q:string)=>root.querySelector<T>(q)!
  el<HTMLAnchorElement>('a').href=island.href
  const labels=order.map(id=>el(`[data-walk="${id}"]`))
  const target=el('.ws-pointer'),panel=el('.ws-controls'),guide=el('.ws-guide')
  const frame=el('.ws-frame'),train=el<HTMLButtonElement>('[data-wait]')
  let state:State,active:Station|undefined,book:OrderBook,route:ReturnType<typeof orderGuide>
  let lastGuide=''
  function show(s:State,orders:OrderBook,station?:Station,message='',product?:Product){
    lastGuide=''
    const changed=station!==active
    active=station
    state=s
    book=orders
    route=orderGuide(book,s,station)
    const {goal,focus,ready,done,local,missing}=route
    const paid=book.tickets.filter(t=>t.status==='served').length
    Object.assign(root.dataset,{station:station??'yard',goal,round:book.round,income:book.income,served:paid,shelf:book.shelf.length})
    el('.ws-yard').hidden=!!station
    el('.ws-detail').hidden=!station
    el('.ws-order').innerHTML=book.tickets.map(t=>card(t,t.id===(local??focus)?.id)).join('')
    el('.ws-till span').textContent=`第 ${book.round} 桌　已交 ${paid}/${book.tickets.length}`
    el('.ws-till strong').textContent=`收入 ${book.income} 文`
    root.dataset.budget=String(book.income-s.spent)
    root.dataset.tools=s.tools.join(',')
    const shelf=book.shelf.map(p=>p.name).join('、')
    el('.ws-stock').innerHTML=crops.map((c,i)=>{
      const held=s.clips.filter(row=>row.ingredients.includes(i)).length
      return `<span>${c} <b>${s.stock[i]}</b>${held?' · 留'+held:''}</span>`
    }).join('')+
      `<span>花费 <b>${s.spent}</b> 文</span>`+
      (shelf?`<span class="ws-shelf" title="${html(shelf)}">柜里 ${book.shelf.length} 份</span>`:'')
    labels.forEach((item,i)=>item.classList.toggle('next',order[i]===goal && !ready.length))
    if(!station) return
    const focused=(document.activeElement as HTMLElement)?.dataset.act
    if(changed || product) el('article').scrollTop=0
    el('h1').textContent=titles[station]
    const wish=el('.ws-wish')
    wish.textContent=station==='garden' ? gardenHint(s,book,missing) : local?.dish.how ?? ''
    wish.hidden=!!product || !wish.textContent
    panel.innerHTML=product ? `
      <div class="ws-made">
        <small>${ready.some(t=>t.dish.kind===station)?'可交单':'已做好'}　× ${product.count}</small>
        <h2>${html(product.name)}</h2>
        <div>${html(product.detail)}</div>
        ${product.kind==='herbs'?'<div class="fine">一包供三人，交一份后其余留在柜里。</div>':''}
        <button data-more>再做一份</button>
      </div>` : controls(station,s,true)
    if(focused) panel.querySelector<HTMLButtonElement>(`[data-act="${focused}"]`)?.focus({preventScroll:true})
    let next=nextButton(book,route,station)
    const tips={
      garden:'点竹篮整园收菜，点作物选下一茬。',
      tea:teaInfo(s).text,
      dango:'刷子在右下角。蘸一次就能刷整串。',
      herbs:'想让哪一味先出香，就先磨它，再加别的料。',
    }
    let feedback=message || tips[station]
    const matches=previewMatch(book,s,station)
    if(done) feedback=`这桌已交齐。累计净赚 ${book.income-s.spent} 文。`
    else if(product){
      if(!message || message===s.message) feedback=ready.some(t=>t.dish.kind===station)?
        '做好了。点上面的单子也能单独交。':'已留在柜里。口味对上才能交单。'
    } else if(station==='garden' && !ready.length && goal==='garden' && !harvestCount(s) && s.beds.some(b=>b.age<3)){
      next='<button data-wait>出去等一班车</button>'
    } else if(matches && !matches.length && s.clips.some(c=>c.kind===station)){
      feedback='这份与夹住的单不符。换回客人点的做法，或在手作科技树里松夹。'
      panel.querySelector<HTMLButtonElement>('.ws-main')?.setAttribute('disabled','')
    } else if(matches){
      feedback=matches.length?`刚好符合 ${matches.length} 张单，确认后可以交单。`:'这份和点单不符。可以重试，确认后会留在柜里。'
    } else if(station==='dango') feedback=dangoInfo(s).lack || feedback
    else if(station==='tea' && teaInfo(s).full) feedback=teaInfo(s).text
    else if(station==='herbs' && s.tested && !herbInfo(s).canMake) feedback=herbInfo(s).text
    el('.ws-response').innerHTML=`<span>${html(feedback)}</span>${next}`
  }
  function field(near:Station|undefined,walking:Station|undefined,toArrival:number,note=''){
    const {goal,ready,focus,missing,done}=route
    const line=[goal,near,walking,note,state.train].join('|')
    if(line!==lastGuide){
      lastGuide=line
      const enter=near?`<button data-enter><kbd>F</kbd> ${verbs[near]}</button>`:''
      const hint=done?`这桌已交齐，累计净赚 ${book.income-state.spent} 文。`:ready.length?'餐点好了，可以交给客人。':
        goal==='garden'?(near==='garden'?gardenHint(state,book,missing):`先去药圃收${crops[missing??0]}。`):
        focus?`${guest(focus)} 想要${focus.dish.name}，${focus.dish.detail}。`:''
      guide.innerHTML=walking?`正走向${names[walking]}　<small>按 WASD 可停下</small>`:
        `<span>${html(note||hint)}</span>${enter}${nextButton(book,route,near)}`
      root.dataset.near=near??''
      root.dataset.walking=walking??''
    }
    const label=`等下一班车 · ${toArrival} 秒`
    if(train.textContent!==label) train.textContent=label
  }
  function label(index:number,pos?:{x:number,y:number}){
    const node=labels[index]
    node.hidden=!pos || pos.y<161 || pos.y>root.clientHeight-104 || pos.x<50 || pos.x>root.clientWidth-50
    if(pos && !node.hidden) node.style.transform=`translate(${Math.round(pos.x)}px,${Math.round(pos.y)}px) translate(-50%,-100%)`
  }
  function tip(cmd?:string,ndc?:{x:number,y:number},drag?:string){
    const text=cmd?drag || describe(cmd,state):''
    target.hidden=!text || !ndc
    if(text && ndc){
      target.classList.toggle('moving',drag!==undefined)
      target.textContent=text
      const x=(1+ndc.x)*50
      target.style.left=(drag?Math.max(11,Math.min(89,x)):x)+'%'
      target.style.top=Math.max(10,(1-ndc.y)*50)+'%'
    }
  }
  return {root,frame,show,field,label,tip,resume:el('.ws-resume'),tech:workshopBook(el<HTMLDialogElement>('.ws-book'))}
}
