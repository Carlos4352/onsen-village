import {waterReadout} from './waterReadout'
import {displayLiters} from '../domain/coastWater'
import type {FieldTool} from '../app/waterTools'
import type {SpringSession} from '../application/springSession'
import type {Cap,RockView,RodSignal} from '../domain/springDiscovery/field'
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
  :[r.warm?'暖土内':'暖土外',r.connection==='unknown'?'水痕未明':r.connection==='joined'?'水痕连通':'水痕中断']

function objective(game:SpringSession){
  const {active:s,survey:v,stage}=game,deep=!!v.deep
  switch(stage){
    case 'search':return ['跟着寻龙尺走','顺着尺尖前进。双尺合拢时，按 F 留下尺印。']
    case 'dig':
      if(v.partial!==undefined)return ['挖穿第二层土','露出的是硬泥。对准原来的位置再挖一铲。']
      if(!s.rocks.length)return deep?['在尺印下挖两铲','这里没有热石。先揭草皮，再挖穿下面的硬泥。']:
        ['揭开热石下的草皮','草间有一小片暖色碎石。从这里下铲，找出地下的三块板岩。']
      return ['顺着白碎石揭土',deep?'沿白碎石密集的一侧平铲，留意赤晶和涌水的高低。':'白碎石聚在哪一侧，就往那边挖。留意暖土的淡金纹和土里的深色水痕。']
    case 'choose':return s.marked===undefined?
      ['找出泉眼，插上木签',deep?'找同时长着赤晶、涌水又高的岩盖。':'找出暖土里的岩盖。深色水痕要一路连到冒汽的气孔。']:
      ['确认这块岩盖',s.attempts?'可换签，确认后检查两条线索。':'确认前可以换签。第一次就选对，手记会留下「一签定泉」。']
    case 'opening':return [['挑开盖缝里的泥','撬走卡石','掀盖放水'][s.strokes],
      s.strokes===2?'掀盖后原坑会蓄水。留出想要的池形，往海岸挖一条沟。':'对准定下的岩盖，每按一次只挖一铲。']
    case 'flowing':return deep?['两眼泉都开了','用 B 逐格回填，自己挖沟通海。俯视拖放木桥，水闸贴着沟边。']:
      ['暖雾泉出水了','B 回填多余的坑，F 自己挖沟通海。按 T 用研究点解锁寻龙尺。']
  }
}

type Rubbing=(cap:Cap)=>{size:number;depth:Float32Array}

/** 手记拓印与板岩共享同一凹痕。把局部 +V 翻到画布上方，留一圈空白。 */
function printCap(name:Cap,read:Rubbing){
  const {size,depth}=read(name)
  const canvas=document.createElement('canvas')
  canvas.setAttribute('aria-hidden','true')
  const side=Math.ceil(size*.49),inset=Math.floor((size-side)/2)
  canvas.width=canvas.height=side
  const ctx=canvas.getContext('2d')
  if(ctx){
    const paper=ctx.createImageData(side,side)
    for(let y=0;y<side;y++)for(let x=0;x<side;x++){
      const v=depth[(size-1-inset-y)*size+inset+x]
      if(v<=0)continue
      const i=(y*side+x)*4
      paper.data[i]=245;paper.data[i+1]=222;paper.data[i+2]=168
      paper.data[i+3]=Math.min(252,98+v*5800)
    }
    ctx.putImageData(paper,0,0)
  }
  return canvas
}

export function springFieldHud(backend:string,read:Rubbing){
  const prints={松:printCap('松',read),竹:printCap('竹',read),石:printCap('石',read)}
  const root=document.createElement('div')
  root.className='spring-field'
  root.setAttribute('aria-label','探泉现场')
  Object.assign(root.dataset,{backend,eye:defaultLens.eye,fov:defaultLens.fov,clean:false})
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
    <div class="sf-look"></div><div class="sf-clean">${button('clean','H','隐藏界面')}</div>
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
  const report=waterReadout(task)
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
  let tool:FieldTool='dig',speed=1
  function refresh(game:SpringSession,nextTool=tool,nextSpeed=speed,guide?:'channel'|'survey'){
    const channel=guide==='channel'
    attr(root,'guide',guide??'')
    tool=nextTool
    speed=nextSpeed
    report(game.view)
    const {stage,survey:v,active:s,mode}=game,deep=!!v.deep||game.searching,first=mode==='first'
    const {marked,strokes,rocks}=s
    Object.assign(root.dataset,{stage,mode,moving:game.moving,reach:first&&game.reachable(game.goal),
      spring:deep?'deep':'shallow',tool,speed,bucket:Math.round(game.view.bucket),
      count:game.searching?0:rocks.length,strokes:game.searching?0:strokes,partial:v.partial!==undefined,
      marked:game.searching?'':rocks.find(r=>r.id===marked)?.cap??''})
    const [title,hint]=channel?['沿小旗挖沟','按 R 对准、E 走近，再按 F 挖一格。尺印和已揭开的土都保留。']:game.searching&&tool!=='rod'?
      ['暖雾泉的水路',tool==='dig'?'挖沟、回填都可以继续。按 Q 取出寻龙尺，再找赤晶泉。':'走近施工，按 Q 换铲，再按一次 Q 取出寻龙尺。']:objective(game)
    write(el('.sf-location'),'潮见岛　/　'+(deep?'深层 · 赤晶泉':'浅层 · 暖雾泉'))
    write(el('h1'),first?title:'探泉地形图')
    write(el('.sf-rule'),first?hint:game.opened?'按 N 拖画水沟，回地面逐格挖。按 J 拖动铺桥，K 在沟边安闸。':'按 M 回到第一人称，走近再动手。')
    progress.hidden=!first||stage==='search'||channel
    const opened=stage==='flowing',opening=stage==='opening'
    const n=opening?strokes:rocks.length,total=opening?3:s.total
    write(el('.sf-progress span'),opened?(s.firstTry?'一签定泉':'开泉成功'):opening?'开凿':'揭土')
    el('.sf-progress div').innerHTML=opened?'':Array.from({length:total},(_,i)=>i<n?'<i class="done"></i>':'<i></i>').join('')
    write(el('.sf-progress b'),opened?s.temperatureC+' ℃　'+s.flowLPerTick+' 升 / 分钟':n+' / '+total)
    attr(tech,'ready',!!v.points)
    write(tech.querySelector('span')!,v.points?'科技树　+1':v.unlocked?'手记':'科技树')
    write(map.querySelector('span')!,first?'俯视':'回到地面')
    const compare=stage==='choose'&&first&&tool==='dig'&&!channel
    caps.hidden=!compare
    caps.innerHTML=compare?'<header>岩盖拓印<small>选盖后走近插签</small></header>'+game.caps.map((r,i)=>{
      const [a,b]=evidence(r)
      return `<button type="button" aria-label="查看${r.cap}盖" data-do="cap${i}" data-id="${r.id}"
          data-evidence="${a} · ${b}" data-crossed="${s.excluded.includes(r.id)}" data-signed="${marked===r.id}">
        ${key(String(i+1))}<b>${r.cap}盖</b><span>${a} <em>·</em> ${b}</span></button>`
    }).join(''):''
    if(compare)for(const [i,r] of game.caps.entries()){
      el('[data-do="cap'+i+'"] b').before(prints[r.cap!])
    }
    rod.hidden=!first||tool!=='rod'
    let actions=''
    if(channel)actions=button('go','E','走近')+button('aim','R','对准')+button('work','F','挖沟')+button('fill','B','回填')
    else if(first&&tool==='rod')actions=button('aim','R','顺着尺尖')+button('work','F','探定泉脉')+button('dig','Q','换铲')
    else if(game.opened&&(!first||opened||game.searching||tool!=='dig')){
      if(first)actions=button('dig','Q',game.searching&&tool==='dig'?'换寻龙尺':'铲子')+button('fill','B','回填')+button('bucket','V','木桶')
      else actions=button('map','M','回到地面')+button('sketch','N','画沟线')
      actions+=button('bridge','J','木桥')+button('gate','K','水闸')+button('speed','L',speed+' 倍速')
    }else if(!first)actions=button('map','M','回到地面')
    else{
      actions=button('go','E','走近')+button('aim','R','对准')
      if(compare){
        actions+=button('work','F','插签 / 收签')+button('exclude','X','划记')
        if(marked!==undefined)actions+=button('confirm','↵','确认定眼')
      }else actions+=button('work','F',opening?title:v.partial!==undefined?'挖硬泥':rocks.length?'揭土':'揭草皮')
      if(!opening&&(game.view.holes.length||v.partial!==undefined))actions+=button('fill','B','回填')
    }
    if(guide)actions+=button('sketch','N',channel?'回探泉':'跟沟线')
    tools.innerHTML=actions
    if(!game.searching||tool!=='dig')tools.querySelector('[data-do="'+tool+'"]')?.setAttribute('aria-pressed','true')
    labels.length=0
    world.replaceChildren()
    // 只在俯视图标注位置。第一人称把读到的物证写进手记，石面保持干净。
    if(!first)for(const [spring,name] of [[v.shallow,'暖雾泉'],[v.deep,'赤晶泉']] as const){
      if(!spring)continue
      if(spring.stage==='flowing'){
        label(spring.source!,name,'water',1.08)
      }else if(spring.frontier.includes(spring.hotStone)){
        label(spring.hotStone,spring===v.shallow?'热石':v.partial!==undefined?'硬泥':'尺印','stone',.12)
      }else if(spring.rocks.length)label(spring.hotStone,'探泉区','stone',.12)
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
    project:(id:number,lift:number)=>{x:number;y:number}|undefined,workHint?:string){
    report(game.view)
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
        const xy='translate('+Math.round(p.x)+'px,'+Math.round(p.y)+'px) translate(-50%,-100%)'
        if(element.style.transform!==xy)element.style.transform=xy
      }
    }
    write(look,first?(looking?'WASD 移动　·　左键操作　·　Alt 鼠标':'WASD 移动　·　点击画面转向'):'右键或 WASD 平移　·　滚轮缩放')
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
          focus===s.hotStone?(game.survey.deep?'尺印':'热石'):'白碎石旁'
        text=title+'　·　'+dist+(!near?'　按 E 走近':hover!==focus?'　按 R 对准':'')
      }
      if(rock?.cap&&s.stage==='dig'&&hover!==focus&&notice.hidden)text=rock.cap+'盖　·　'+evidence(rock).join('　·　')
    }
    if(game.opened&&(s.stage==='flowing'||tool!=='dig'||!first||workHint)){
      const cell=game.view.waterway?.cells.find(c=>c.id===hover)
      const amount=cell?displayLiters(cell.liters)+' 升 · '+cell.temperatureC.toFixed(1)+' ℃':''
      const bucket=game.view.bucket
      if(workHint)text=workHint
      else if(!first)text='选 J 拖动铺桥，选 K 点沟边装闸 · 按 M 回地面开挖'
      else if(tool==='bucket')text=(amount?amount+'　':'')+'桶中 '+displayLiters(bucket)+' / '+game.view.bucketCapacity+
        ' 升'+(bucket?' · '+game.bucketTemperature!.toFixed(1)+' ℃':'')+'　F 取水 · Shift + F 倒回'
      else if(tool==='bridge'||tool==='gate')text='瞄准地块，或按 M 俯视施工'
      else if(!signal)text=(amount?amount+'　':'')+(hover===undefined?'低头看向地面':game.reachable(hover)?
        game.view.waterway?.sources.some(s=>s.id===hover)?'泉眼 · V 换桶，F 取水':'F 挖沟 · B 回填 · M 规划桥闸':'按 E 走近，再按 F 开挖')
    }
    write(prompt,text)
    // Keep the notice and the aiming hint on one line of screen space.
    prompt.hidden=!text||!notice.hidden
  }
  function toggleClean(){
    attr(root,'clean',root.dataset.clean!=='true')
  }
  function panel(open:boolean){
    if(open)attr(root,'clean',false)
    book.hidden=!open
    if(open)(learn.disabled?el('.sf-close'):learn).focus({preventScroll:true})
  }
  function confirmNew(){
    const btn=el('[data-do="another"]')
    if(btn.textContent==='确认换岛，放弃本次进度')return true
    write(btn,'确认换岛，放弃本次进度')
    return false
  }
  function sketch(active:boolean,count:number){
    if(root.dataset.sketch!==String(active))attr(root,'sketch',active)
    attr(root,'planned',count)
  }
  return {root,refresh,message,walking,frame,panel,toggleClean,confirmNew,sketch,get clean(){return root.dataset.clean==='true'},get open(){return !book.hidden}}
}
