import type {SpringSession} from '../application/springSession'
import type {RockView,RodSignal} from '../domain/springDiscovery/field'
import {defaultLens} from '../ports/coastLens'
import './springField.css'

const emblem=`<svg viewBox="0 0 44 44" width="42" height="42" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round">
  <path d="M10 23C-5 30 12 36 22 36s27-6 12-13M10 28c3 3 21 3 24 0" stroke-width="2"/>
  <path d="M15 11c-8 8 7 8 0 15m7-19c-8 10 7 10 0 19m7-15c-8 8 7 8 0 15" stroke-width="2.6"/>
</svg>`
const key=(s:string)=>'<kbd>'+s+'</kbd>'
const button=(cmd:string,binding:string,label:string)=>'<button type="button" data-do="'+cmd+'">'+key(binding)+'<span>'+label+'</span></button>'
const write=(el:HTMLElement,text:string)=>{if(el.textContent!==text)el.textContent=text}
const attr=(el:HTMLElement,k:string,v:string|boolean|number)=>{
  if(el.dataset[k]!==String(v))el.dataset[k]=String(v)
}
const evidence=(r:RockView)=>r.crystal!==undefined
  ?[r.crystal?'赤晶':'灰岩',r.highJet?'高涌':'低涌']
  :[r.warm?'暖砂内':'暖砂外',r.connection==='unknown'?'槽未明':r.connection==='joined'?'槽相通':'槽断开']

function objective(game:SpringSession){
  const {active:s,survey:v,stage}=game,deep=!!v.deep
  switch(stage){
    case 'search':return ['跟着寻龙尺走','顺着尺尖前进。双尺合拢时，按 F 留下尺印。']
    case 'dig':
      if(v.partial!==undefined)return ['挖穿第二层土','露出的是硬泥。对准原来的位置再挖一铲。']
      if(!s.rocks.length)return deep?['在尺印下挖两铲','这里没有热石。先揭草皮，再挖穿下面的硬泥。']:
        ['揭开热石下的草皮','热石只指示范围。沿着白岩边，找出藏在草下的三块岩盖。']
      return ['沿白岩边修出围岩',deep?'贴着深层岩面平铲，留意晶簇和涌水的高低。':'白岩伸进了旁边的草下。沿边揭土，留意金色暖砂和水槽。']
    case 'choose':return s.marked===undefined?
      ['找出泉眼，插上木签',deep?'找同时长着赤晶、涌水又高的岩盖。':'找位于暖砂带内，且水槽与气孔相通的岩盖。']:
      ['确认这块岩盖',s.attempts?'可换签，确认后检查两条线索。':'确认前可以换签。第一次就选对，手记会留下「一签定泉」。']
    case 'opening':return [['挑开盖缝里的泥','撬走卡石','掀盖放水'][s.strokes],
      s.strokes===2?'金色路标通向大海。再挖一铲，让泉水流出去。':'对准定下的岩盖，每按一次只挖一铲。']
    case 'flowing':return deep?['两眼泉都开了','按 M 查看两条入海溪道，或打开手记换一处岩床。']:
      ['暖雾泉出水了','获得 1 点研究点。打开科技树，亲手点亮寻龙尺。']
  }
}

export function springFieldHud(backend:string){
  const root=document.createElement('div')
  root.className='spring-field'
  root.setAttribute('aria-label','探泉现场')
  Object.assign(root.dataset,{backend,eye:defaultLens.eye,fov:defaultLens.fov})
  root.innerHTML=`
    <section class="sf-task sf-plate">
      <header><i>${emblem}</i><div><small class="sf-location"></small><h1></h1></div></header>
      <p class="sf-rule"></p>
      <div class="sf-progress"><span></span><div></div><b></b></div>
    </section>
    <nav>${button('tech','T','科技树')} ${button('map','M','俯视')}</nav>
    <div class="sf-world" aria-hidden="true"></div><div class="sf-cross" aria-hidden="true"></div>
    <div class="sf-caps sf-plate" hidden></div>
    <div class="sf-rod sf-plate" hidden><strong></strong><div></div></div>
    <div class="sf-bottom">
      <div class="sf-flash" role="status" hidden></div><div class="sf-prompt"></div>
      <div class="sf-tools sf-plate"></div>
    </div>
    <div class="sf-look"></div>
    <div class="sf-book" hidden>
      <section role="dialog" aria-modal="true" aria-label="探泉科技树">
        <button type="button" class="sf-close" aria-label="关闭手记" data-do="tech">×</button>
        <small>潮见岛　/　探泉手记</small>
        <h2>探泉科技树</h2>
        <div class="sf-points"></div>
        <div class="sf-research"></div>
        <button type="button" class="sf-learn" data-do="unlock">解锁寻龙尺</button>
        <footer><span></span><button type="button" data-do="another">换一处岩床</button></footer>
      </section>
    </div>`
  const el=(q:string)=>root.querySelector<HTMLElement>(q)!
  const task=el('.sf-task'),progress=el('.sf-progress'),tools=el('.sf-tools'),world=el('.sf-world')
  const book=el('.sf-book'),notice=el('.sf-flash'),prompt=el('.sf-prompt'),rod=el('.sf-rod'),caps=el('.sf-caps')
  const learn=root.querySelector<HTMLButtonElement>('.sf-learn')!
  const tech=el('[data-do="tech"]'),map=el('[data-do="map"]'),look=el('.sf-look')
  const turn=el('.sf-rod strong'),strength=el('.sf-rod div')
  const labels:{id:number;element:HTMLElement;lift:number}[]=[]
  const label=(id:number,text:string,kind:string,lift:number)=>{
    const element=document.createElement('span')
    element.className='sf-pin '+kind
    element.textContent=text
    world.append(element)
    labels.push({id,element,lift})
  }
  let until=0
  function message(text='',bad=false){
    until=performance.now()+(bad?3600:2200)
    notice.hidden=!text
    attr(notice,'bad',bad)
    write(notice,text)
  }
  function refresh(game:SpringSession){
    const {stage,survey:v,active:s,mode}=game,deep=!!v.deep||game.searching,first=mode==='first'
    const {marked,strokes,rocks}=s
    Object.assign(root.dataset,{stage,mode,moving:game.moving,reach:first&&game.reachable(game.goal),
      spring:deep?'deep':'shallow',tool:game.searching?'rod':'dig',
      count:game.searching?0:rocks.length,strokes:game.searching?0:strokes,partial:v.partial!==undefined,
      marked:game.searching?'':rocks.find(r=>r.id===marked)?.cap??''})
    const [title,hint]=objective(game)
    write(el('.sf-location'),'潮见岛　/　'+(deep?'深层 · 赤晶泉':'浅层 · 暖雾泉'))
    write(el('h1'),first?title:'探泉地形图')
    write(el('.sf-rule'),first?hint:'这里只能查看。按 M 回到第一人称继续探泉。')
    progress.hidden=!first||stage==='search'
    const opened=stage==='flowing',opening=stage==='opening'
    const n=opening?strokes:rocks.length,total=opening?3:s.total
    write(el('.sf-progress span'),opened?(s.firstTry?'一签定泉':'开泉成功'):opening?'开凿':'围岩')
    el('.sf-progress div').innerHTML=opened?'':Array.from({length:total},(_,i)=>i<n?'<i class="done"></i>':'<i></i>').join('')
    write(el('.sf-progress b'),opened?s.temperatureC+' ℃　'+s.flowLPerTick+' 升 / 分钟':n+' / '+total)
    attr(tech,'ready',!!v.points)
    write(tech.querySelector('span')!,v.points?'科技树　+1':v.unlocked?'手记':'科技树')
    write(map.querySelector('span')!,first?'俯视':'回到地面')
    const compare=stage==='choose'&&first
    caps.hidden=!compare
    caps.innerHTML=compare?'<header>岩盖拓印<small>选盖后走近插签</small></header>'+game.caps.map((r,i)=>{
      const [a,b]=evidence(r)
      return `<button type="button" aria-label="查看${r.cap}盖" data-do="cap${i}" data-id="${r.id}"
          data-evidence="${a} · ${b}" data-crossed="${s.excluded.includes(r.id)}" data-signed="${marked===r.id}">
        ${key(String(i+1))}<b>${r.cap}盖</b><span>${a} <em>·</em> ${b}</span></button>`
    }).join(''):''
    rod.hidden=!first||!game.searching
    let actions=''
    if(!first)actions=button('map','M','回到地面')
    else if(game.searching)actions=button('aim','R','顺着尺尖')+button('work','F','探定泉脉')
    else if(opened)actions=button('tech','T',deep?'查看手记':'研究寻龙尺')+button('map','M','看溪道')
    else{
      actions=button('go','E','走近')+button('aim','R','对准')
      if(compare){
        actions+=button('work','F','插签 / 收签')+button('exclude','X','划记')
        if(marked!==undefined)actions+=button('confirm','↵','确认定眼')
      }else actions+=button('work','F',opening?title:v.partial!==undefined?'挖硬泥':rocks.length?'修围岩':'揭草皮')
      if(!opening&&(rocks.length||v.partial!==undefined))actions+=button('fill','B','回填')
    }
    tools.innerHTML=actions
    labels.length=0
    world.replaceChildren()
    for(const [spring,name] of [[v.shallow,'暖雾泉'],[v.deep,'赤晶泉']] as const){
      if(!spring)continue
      if(spring.stage==='flowing'){
        label(spring.source!,name,'water',1.08)
        if(!first)label(spring.bank!,'取水岸','bank',.22)
        continue
      }
      if(spring.frontier.includes(spring.hotStone)){
        label(spring.hotStone,spring===v.shallow?'热石':v.partial!==undefined?'硬泥':'尺印','stone',spring===v.shallow?.83:.44)
      }
      if(!first)continue
      for(const id of spring.frontier)if(id!==spring.hotStone)label(id,'','edge',.09)
      for(const r of spring.rocks){
        if(r.cap)label(r.id,(r.id===marked?'已插签 · ':'')+r.cap+'盖','cap',.67)
        if(r.id===spring.contradiction&&!r.cap)label(r.id,'断槽','break',.33)
      }
    }
    write(el('.sf-points'),v.points+' 点研究点')
    el('.sf-research').innerHTML=[
      ['暖雾泉',v.shallow.stage==='flowing',v.shallow.stage==='flowing'?((v.shallow.firstTry?'一签定泉':'已开泉')+' · '+v.shallow.temperatureC+' ℃'):'开出浅泉，获得 1 点研究点'],
      ['寻龙尺',v.unlocked,v.unlocked?'沿着尺尖找到深层入口':'探测没有地表热石的深层泉脉'],
      ['赤晶泉',v.deep?.stage==='flowing',v.deep?.stage==='flowing'?((v.deep.firstTry?'一签定泉':'已开泉')+' · '+v.deep.temperatureC+' ℃'):'挖穿两层土，辨认晶簇与涌水'],
    ].map(([name,done,text],i)=>`<div data-done="${done}"><i>${done?'✓':i+1}</i><div><b>${name}</b><p>${text}</p></div></div>`).join('')
    learn.disabled=!v.points||!first
    write(learn,v.unlocked?'寻龙尺已解锁':!first?'请回到地面':'解锁寻龙尺　·　1 点研究点')
    write(el('.sf-book footer span'),'岩床 '+game.view.seed+'　·　试玩进度不保存')
    write(el('[data-do="another"]'),'换一处岩床')
    attr(task,'complete',opened)
  }
  function walking(active:boolean){attr(root,'moving',active)}
  function frame(game:SpringSession,hover:number|undefined,focus:number|undefined,signal:RodSignal|undefined,looking:boolean,
    project:(id:number,lift:number)=>{x:number;y:number}|undefined){
    const first=game.mode==='first',s=game.active
    const near=signal?.locked??game.reachable(focus)
    walking(game.moving)
    attr(root,'reach',first&&near)
    attr(root,'looking',looking)
    if(performance.now()>until)notice.hidden=true
    if(signal){
      const dir=signal.locked?'locked':Math.abs(signal.bearing)<.15?'ahead':signal.bearing>0?'right':'left'
      if(signal.locked&&root.dataset.turn!=='locked')message()
      const power=Math.round(signal.strength*100)
      attr(root,'turn',dir)
      attr(root,'strength',power)
      write(turn,dir==='locked'?'双尺合拢　·　F 探定':dir==='left'?'向左转　‹':dir==='right'?'向右转　›':'尺尖向前　·　继续走')
      strength.style.setProperty('--power',power+'%')
    }else if(root.dataset.turn){
      delete root.dataset.turn
      delete root.dataset.strength
    }
    const goal=game.goal
    if(!caps.hidden)for(const el of caps.querySelectorAll('button'))attr(el,'active',Number(el.dataset.id)===goal)
    for(const {id,element,lift} of labels){
      const p=project(id,lift)
      element.hidden=!p
      if(p){
        attr(element,'active',id===focus)
        const xy='translate('+Math.round(p.x)+'px,'+Math.round(p.y)+'px) translate(-50%,-100%)'
        if(element.style.transform!==xy)element.style.transform=xy
      }
    }
    write(look,first?(looking?'WASD 移动　·　左键操作　·　Alt 鼠标':'WASD 移动　·　点击画面转向'):'WASD 平移　·　滚轮缩放')
    let text=''
    if(first&&!signal&&s.stage!=='flowing'){
      const rock=s.rocks.find(r=>r.id===hover)
      const target=game.caps.find(r=>r.id===focus)
      if(game.moving)text='正在走近　·　按移动键停下'
      else if(s.stage==='choose'&&s.marked!==undefined)text='已插签　·　'+game.caps.find(r=>r.id===s.marked)?.cap+'盖'
      else if(s.stage==='choose'&&focus===undefined)text='按 1 / 2 / 3 选盖，或直接对准岩盖'
      else if(focus!==undefined){
        const dist=game.distance(focus).toFixed(1)+' 米'
        const title=target?target.cap+'盖':game.survey.partial!==undefined?'硬泥':
          focus===s.hotStone?(game.survey.deep?'尺印':'热石'):'白岩边'
        text=title+'　·　'+dist+(!near?'　按 E 走近':hover!==focus?'　按 R 对准':'')
      }
      if(rock?.cap&&s.stage==='dig'&&hover!==focus&&notice.hidden)text=rock.cap+'盖　·　'+evidence(rock).join('　·　')
    }
    write(prompt,text)
    prompt.hidden=!text
  }
  function panel(open:boolean){
    book.hidden=!open
    if(open)(learn.disabled?el('.sf-close'):learn).focus({preventScroll:true})
  }
  function confirmNew(){
    const btn=el('[data-do="another"]')
    if(btn.textContent==='确认换岛，放弃本次进度')return true
    write(btn,'确认换岛，放弃本次进度')
    return false
  }
  return {root,refresh,message,walking,frame,panel,confirmNew,get open(){return !book.hidden}}
}
