import {stage,cameras} from './stage.ts'
import license from '../../../../node_modules/three/LICENSE?raw'
import {initial,act,workAt,type WorkshopInput} from './model.ts'
import {controls,describe,pocket} from './commands.ts'
import {cards,groups,tasks,delivery,systems,typeset,html,idGroup,csv} from './content.ts'

const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const query=new URLSearchParams(location.search)
$('license').textContent=license
const canvas=$<HTMLCanvasElement>('stage')
let current=cards.find(c=>c.id===query.get('station'))??cards[0]
let sheet=0, page='plates', showPins=true,playing=false, busy=false
let model=initial()
let world: Awaited<ReturnType<typeof stage>>|undefined
let job: ReturnType<typeof stage>|undefined
let shown=tasks
const title=(s:string)=>$<HTMLHeadingElement>('name').textContent=s
const hint=(s:string)=>{ $('hint').textContent=s }
const activate=(selector:string,key:string)=>document.querySelectorAll<HTMLElement>(selector)
  .forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.page===key||b.dataset.place===key)))
function anchors() {
  $('pins').hidden=!showPins||playing
  $('togglePins').textContent=showPins?'隐藏标注':'显示标注'
  $('pins').innerHTML=current.pins.map(([x,y,label],i)=>
    '<button class="pin" data-pin="'+i+'" title="'+label+'" aria-label="'+label+'" aria-pressed="'+(sheet===i)+'" style="left:'+x+'%;top:'+y+'%">'+(i+1)+'</button>').join('')
  $('notes').innerHTML='<p class="desc">'+current.desc+'</p>'+
  '<div class="notelist">'+current.pins.map(([, ,name,detail,codes],i)=>
    '<div class="item"><button data-note="'+i+'" aria-expanded="'+(sheet===i)+'"><span>'+(i+1)+'</span><b>'+name+'</b><small>'+(i===sheet?'−':'+')+'</small></button>'+
    (sheet===i?'<p>'+detail+' <button class="ref" data-refs="'+codes+'">'+codes+' ↗</button></p>':'')+'</div>').join('')+'</div>'+
    '<div class="start"><button class="primary" data-enter>进入 3D 操作 <kbd>F</kbd></button><button class="flat" data-list="'+current.group+'">查看清单 ↗</button></div>'
}
function showTitle(){
  const i=cards.indexOf(current)
  activate('[data-place]',current.id)
  $('indexNo').textContent='潮见岛　/　0'+(i+1)
  $('angle').textContent='试拍俯角 '+cameras[current.id].angle+'°'
  title(current.name)
  $('modeText').textContent=playing?'固定镜头　/　'+(world?.backend??'准备中'):'原创概念图　/　'+current.caption
  $('spread').classList.toggle('play',playing)
  const parent=playing?$('controls').parentElement!:$('plates')
  if($('hint').parentElement!==parent)parent.append($('hint'))
  for(const key of ['visual','imageTools','notes'])$(key).hidden=playing
  for(const key of ['stage','gameTools','controls','pocket'])$(key).hidden=!playing
  $('pins').hidden=playing||!showPins
  const img=$<HTMLImageElement>('visual')
  const full=$<HTMLImageElement>('full')
  if(img.dataset.name!==current.id){
    img.dataset.name=current.id
    img.src=full.src=current.src
    img.alt=full.alt=current.name+' · '+current.caption
  }
}
function updateControls(){
  const id=(document.activeElement as HTMLElement)?.dataset.act
  $('controls').innerHTML=controls(current.id,model)
  $('pocket').innerHTML=pocket(model)
  if(id) $('controls').querySelector<HTMLButtonElement>('[data-act="'+id+'"]')?.focus({preventScroll:true})
}
function drawCard(){
  sheet=0
  showTitle()
  anchors()
  if(playing){
    updateControls()
    world?.show(current.id,model)
  }
  hint((playing?'动手试试　':'验收时看　')+current.test)
}
function output(id:string,input:WorkshopInput='click'){
  if(!playing||busy)return
  const next=id==='nextTrain' && current.id==='garden' && input==='click'
    ? act(model,id) : workAt(model,current.id,id,input)
  if(next===model)return
  model=next
  updateControls()
  hint(model.message)
  world?.show(current.id,model,id)
}
function leave(){
  playing=false
  world?.leave()
  $('loading').hidden=true
  $('tip').hidden=true
  showTitle();anchors();hint('验收时看　'+current.test)
}
function tooltip(p:{id:string,x:number,y:number,hint?:string}|null){
  const tip=$('tip')
  const text=p?p.hint || describe(p.id,model):''
  tip.hidden=!p||!text
  if(!p||!text)return
  tip.textContent=text
  tip.style.left=(p.hint?Math.max(17,Math.min(83,p.x)):p.x)+'%'
  tip.style.top=Math.max(17,p.y)+'%'
}
async function enter(){
  if(page!=='plates'||playing||busy) return
  playing=true;busy=true
  showTitle()
  updateControls()
  $('loading').hidden=false
  $('loading').textContent='正在摆好这套 3D 工位…'
  try {
    job??=stage(canvas,output,tooltip)
    world=await job
    if(!playing||page!=='plates') return
    showTitle()
    world.show(current.id,model)
    $('loading').hidden=true
    hint('动手试试　'+current.test)
  }catch(e){
    console.error(e)
    job=undefined
    leave()
    hint('3D 画面未能启动。请换用支持 WebGL 2 的桌面浏览器。图册与清单仍可查看。')
  }finally{busy=false}
}
function route(next:string){
  if(playing&&next!=='plates') leave()
  page=next
  activate('nav button',next)
  for(const id of ['plates','tasks','tech'])$(id).hidden=next!==id
  if(next==='tasks')filter()
  if(next==='plates')drawCard()
  scrollTo(0,0)
}
const place=$<HTMLSelectElement>('filterPlace'),step=$<HTMLSelectElement>('filterStep')
const type=$<HTMLSelectElement>('filterType'),find=$<HTMLInputElement>('find')
function filter(){
  const words=find.value.trim().toLowerCase().split(/\s*[/／]\s*/).filter(Boolean)
  shown=tasks.filter(r=>(!place.value||idGroup(r)===place.value)&&(!step.value||r[5]===step.value)&&
    (!type.value||r[6]===type.value)&&(!words.length||words.some(q=>r.join(' ').toLowerCase().includes(q))))
  $('rows').innerHTML=shown.map(r=>'<tr>'+r.map((v,i)=>'<td data-label="'+['编号','物件','数量和做法','拆件和挂点','操作反馈','批次','类型'][i]+'">'+
    (i===0?'<button class="ref" data-jump="'+v+'">'+v+' ↗</button>':html(v).replace(/__[A-Z_\d]+/g,'<code>$&</code>'))+'</td>').join('')+'</tr>').join('')
  $('count').textContent=shown.length+' / '+tasks.length+' 项'
  $('empty').hidden=!!shown.length
  $<HTMLButtonElement>('download').disabled=shown.length===0
  $('rows').closest('.sheet')!.scrollTop=0
}
function clearList(){
  place.value=type.value=step.value=find.value=''
}
function csvDownload(){
  const url=URL.createObjectURL(new Blob([csv(shown)],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url
  a.download='潮见岛-'+(groups[place.value]??'美术')+'清单-'+shown.length+'项.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
$('stations').innerHTML=cards.map((c,i)=>'<button data-place="'+c.id+'"><img alt="" src="'+c.src+'"><span><small>0'+(i+1)+'　'+c.group+'</small>'+c.name+'</span></button>').join('')
$('listInfo').textContent='共 '+tasks.length+' 项工作，首轮 '+tasks.filter(r=>r[5]==='首轮').length+' 项。每行按任务计，模型件数看第三列。先看共用件，避免把每个摊的碟子都做一遍。点编号回到图册。'
place.add(new Option('全部工位',''))
for(const [id,label] of Object.entries(groups))place.add(new Option(label,id))
type.add(new Option('全部类型',''))
for(const label of new Set(tasks.map(r=>r[6])))type.add(new Option(label,label))
for(const el of [place,type,step,find])el.addEventListener('input',filter)
$('delivery').innerHTML=typeset(delivery)
$('spec').innerHTML=typeset(systems)
for(const el of document.querySelectorAll<HTMLDialogElement>('dialog')){
  el.querySelector('.close')?.addEventListener('click',()=>el.close())
  el.addEventListener('click',e=>{if(e.target===el)el.close()})
}
$('sources').onclick=()=>$<HTMLDialogElement>('references').showModal()
$('large').onclick=()=>$<HTMLDialogElement>('poster').showModal()
$('togglePins').onclick=()=>{showPins=!showPins;anchors()}
$('download').onclick=csvDownload
$('clear').onclick=()=>{clearList();filter()}
$('exit').onclick=leave
$('reset').onclick=()=>{
  model=initial()
  updateControls()
  world?.show(current.id,model)
  hint('已恢复三种原料各三份，两畦成熟作物，所有草稿和成品已清空。')
}
document.addEventListener('click',e=>{
  const button=(e.target as Element).closest<HTMLButtonElement>('button')
  if(!button)return
  const a=button.dataset
  if(a.page)route(a.page)
  if(a.place){
    current=cards.find(c=>c.id===a.place)!
    drawCard()
  }
  if(a.pin!==undefined||a.note!==undefined){sheet=a.note!==undefined&&+a.note===sheet?-1:Number(a.pin??a.note);anchors()}
  if(a.enter!==undefined)void enter()
  if(a.list||a.refs){
    clearList()
    if(a.list)place.value=a.list
    if(a.refs)find.value=a.refs
    route('tasks')
  }
  if(a.jump){
    const code=a.jump
    const link=cards.find(c=>c.group===code.slice(0,2))
    current=link??(code==='WS-04'?cards[0]:cards[2])
    route('plates')
    const index=current.pins.findIndex(p=>p[4].includes(code))
    if(index>=0){sheet=index;anchors()}
    const row=tasks.find(r=>r[0]===code)!
    hint(code+'　'+row[1]+'　/　'+row[4])
  }
  if(a.act)output(a.act)
})
document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.repeat||document.querySelector('dialog[open]')||page!=='plates')return
  if(e.code==='KeyF'&&!playing){e.preventDefault();void enter()}
  if(e.code==='Escape'&&playing){e.preventDefault();leave()}
})
$('controls').addEventListener('pointerover',e=>{
  const target=(e.target as Element).closest<HTMLElement>('[data-act],[data-part]')
  const id=target?.dataset.act ?? target?.dataset.part
  if(id)tooltip(world?.marker(id)??null)
})
$('controls').addEventListener('pointerout',()=>tooltip(null))
window.addEventListener('pagehide',e=>{if(!e.persisted)world?.destroy()})
drawCard()
if(query.get('page')==='tasks'||query.get('page')==='tech')route(query.get('page')!)
else if(query.get('view')==='3d')void enter()
