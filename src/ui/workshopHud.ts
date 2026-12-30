import { crops, dangoInfo, harvestCount, herbInfo, teaInfo, trialGoal, trialNeeds, type Product, type State, type Station } from '../domain/workshop'
import { controls, describe, html } from './workshopControls'
import './workshop.css'

const names = {garden:'药圃', tea:'茶摊', dango:'团子摊', herbs:'调香案'}
const titles = {garden:'药圃采收', tea:'煮茶分杯', dango:'烤团子', herbs:'调汤扎包'}
const verbs = {garden:'采收', tea:'分茶', dango:'烤团子', herbs:'调汤'}
const steps = {garden:'先收一篮月柚和风铃叶', tea:'分一壶茶，装满两只杯子', dango:'烤一串团子，别忘了刷酱', herbs:'选两味药材，试香后扎包', done:'茶点和药包都备好了'}

export function workshopHud(order: readonly Station[], backend: string) {
  const root = document.createElement('div')
  root.className = 'ws'
  root.dataset.backend = backend
  const island = new URL(location.href)
  island.searchParams.delete('preview')
  island.searchParams.set('mode','coast')
  root.innerHTML = `
    <header><div class="ws-brand"><i>湯</i><span>潮见岛<em>池畔手作</em></span></div>
      <div class="ws-order" aria-label="备货进度"></div>
      <div class="ws-links"><button data-wait title="让岛上的时间走到下一班车">等下一班车</button><a>返回海岛</a></div>
    </header>
    <aside class="ws-stock" aria-label="原料篮"></aside>
    <section class="ws-yard">
      <div class="ws-labels">${order.map((id,i)=>`<button data-walk="${id}"><kbd>${i+1}</kbd>${names[id]}</button>`).join('')}</div>
      <div class="ws-aim"></div>
      <div class="ws-guide" aria-live="polite"></div>
      <footer>WASD 走动　·　点击画面转头　·　V 换视角　·　1–4 走到工位　·　Esc 放开鼠标</footer>
    </section>
    <section class="ws-detail" hidden>
      <div class="ws-frame"></div><span class="ws-pointer" hidden></span>
      <article><div class="ws-title"><h1></h1><button data-leave>离开 <kbd>Esc</kbd></button></div>
        <div class="ws-controls"></div>
        <div class="ws-response" role="status"></div>
      </article>
    </section>
    <button class="ws-resume" hidden>点一下，继续手作</button>`
  const el = <T extends HTMLElement = HTMLElement>(q:string) => root.querySelector<T>(q)!
  el<HTMLAnchorElement>('a').href = island.href
  const labels = order.map(id => el(`[data-walk="${id}"]`))
  const target = el('.ws-pointer'), panel = el('.ws-controls'), guide = el('.ws-guide')
  const frame = el('.ws-frame'), train = el<HTMLButtonElement>('[data-wait]')
  const walk = (id:Station) => `<button data-walk="${id}"><kbd>E</kbd> 去${names[id]}</button>`
  const replay = '<button data-replay>再玩一次</button>'
  let state:State, active:Station|undefined
  let lastGuide = ''
  function show(s:State, station?:Station, message='', product?:Product) {
    lastGuide = ''
    const changed = station !== active
    active = station
    state = s
    const goal = trialGoal(s)
    root.dataset.station = station ?? 'yard'
    root.dataset.goal = goal
    el('.ws-yard').hidden = !!station
    el('.ws-detail').hidden = !station
    el('.ws-links').hidden = !!station
    el('.ws-order').innerHTML = `<strong>${goal==='done'?'备齐了':'备货单'}</strong>`+
      [['茶',s.drinks,trialNeeds.drinks],['团子',s.skewers,trialNeeds.skewers],['药包',s.bags,trialNeeds.bags]].map(([name,n,max])=>
        `<span class="${n>=max?'met':''}">${name} <b>${n}</b>/${max}</span>`).join('')
    el('.ws-stock').innerHTML = crops.map((c,i)=>`<span>${c} <b>${s.stock[i]}</b></span>`).join('')+
      `<span>花费 <b>${s.spent}</b> 文</span>`
    labels.forEach((item,i)=>item.classList.toggle('next', order[i]===goal))
    if (!station) return
    const focused = (document.activeElement as HTMLElement)?.dataset.act
    if (changed || product) el('article').scrollTop = 0
    el('h1').textContent = titles[station]
    panel.innerHTML = product ? `
      <div class="ws-made">
        <small>已备好　× ${product.count}</small>
        <h2>${html(product.name)}</h2>
        <div>${html(product.detail)}</div>
        <button data-more>再做一份</button>
      </div>` : controls(station,s,true)
    if (focused) panel.querySelector<HTMLButtonElement>(`[data-act="${focused}"]`)?.focus({preventScroll:true})
    const next = goal==='done' ? replay : goal!==station ? walk(goal) : ''
    let feedback = message || '可以直接点实物，也可以点按钮。'
    if (product) {
      if (goal==='done') feedback = `备货完成，共花了 ${s.spent} 文。`
      else feedback = product.cost ? `这份花了 ${product.cost} 文。` : '药包可供三人使用。'
    } else if (station==='dango') feedback = dangoInfo(s).lack || feedback
    else if (station==='tea' && teaInfo(s).full) feedback = teaInfo(s).text
    else if (station==='herbs' && s.tested) feedback = herbInfo(s).canMake ? '点右边的药包扎紧袋口。' : '补齐原料就能扎包。'
    el('.ws-response').innerHTML = `<span>${html(feedback)}</span>${next}`
  }
  function field(near: Station|undefined, walking: Station|undefined, toArrival:number, note='') {
    const goal = trialGoal(state)
    const line = [goal,near,walking,note,state.train].join('|')
    if (line !== lastGuide) {
      lastGuide = line
      const ready = near ? `<button data-enter><kbd>F</kbd> ${verbs[near]}</button>` : ''
      const next = goal==='done' ? replay : goal===near ? '' : walk(goal)
      let hint = goal==='garden' && (state.train || state.stock.some(Boolean)) ? '去药圃收一篮原料' : steps[goal]
      if (goal==='garden' && !harvestCount(state))
        hint = state.beds.some(b=>b.keep&&b.age===3) ? '摘下留景牌，再点篮子采收' : '等列车进站，作物就会长大'
      guide.innerHTML = walking ? `正走向${names[walking]}　<small>按 WASD 可停下</small>` :
        `<span>${html(note || hint)}</span>${ready}${next}`
      root.dataset.near = near ?? ''
      root.dataset.walking = walking ?? ''
    }
    const label = `等下一班车 · ${toArrival} 秒`
    if (train.textContent !== label) train.textContent = label
  }
  function label(index:number, pos?:{x:number,y:number}) {
    const node = labels[index]
    node.hidden = !pos || pos.y < 104 || pos.y>root.clientHeight-104 || pos.x<58 || pos.x>root.clientWidth-58
    if (pos && !node.hidden) node.style.transform = `translate(${Math.round(pos.x)}px,${Math.round(pos.y)}px) translate(-50%,-100%)`
  }
  function tip(cmd?:string, ndc?:{x:number,y:number}) {
    target.hidden = !cmd || !ndc
    if (cmd && ndc) {
      target.textContent = describe(cmd,state)
      target.style.left = (1+ndc.x)*50+'%'
      target.style.top = (1-ndc.y)*50+'%'
    }
  }
  return {root, frame, show, field, label, tip, resume:el('.ws-resume')}
}
