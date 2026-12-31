import {crops,sauces,grades,roast as roasts,pours,teaInfo,herbInfo,dangoInfo,harvestCount,type Station,type State} from '../domain/workshop.ts'

export const html=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')

const stages=['种下','发芽','开花','成熟']
const shade=['','浅','中','浓']
const btn=(cmd:string,text:string,selected=false,css='',disabled=false)=>
  '<button data-act="'+cmd+'" class="'+css+(selected?' chosen':'')+'"'+(disabled?' disabled':'')+'>'+html(text)+'</button>'
const block=(body:string)=>'<div class="buttons">'+body+'</div>'
const line=(title:string,value:string)=>'<div class="stat"><b>'+html(title)+'</b><span>'+html(value)+'</span></div>'
const ok=(content:string)=>'<div class="confirm">'+content+'</div>'
const instruct=(goal:string)=>'<p class="goal">'+html(goal)+'</p>'
const secondary=(cmd:string,t:string)=>btn(cmd,t,false,'textBtn')
export function controls(key:Station,s:State,island=false) {
  const primary=island?'ws-main':'primary'
  if(key==='garden') {
    return instruct(island?'点竹篮收成熟的作物。点木牌可以留下这一畦，点作物换下茬。':'点作物换下茬，点木牌留景。收好以后，按「模拟来车」看下一茬怎么长。')+
    s.beds.map((b,i)=>
      line((i?'右畦 · ':'左畦 · ')+crops[b.crop],stages[b.age]+(b.keep?'　已留景':''))+
      block(btn('seed'+i,'下茬 · '+crops[b.next??b.crop])+btn('keep'+i,b.keep?'摘下留景牌':'挂留景牌',b.keep))).join('')+
    ok(btn('harvest','整园收 '+harvestCount(s)+' 份',false,primary,harvestCount(s)===0)+
       (island?'':btn('nextTrain','模拟来车 · '+s.train)))+
    (island?'<p class="fine">收完自动再种。离开药圃后，每来一班车长一段，第三班成熟。</p>':
    '<p class="fine">每班长一段，第三班成熟。正式游戏要退出近景，等列车进站。</p>')
  }
  if(key==='dango'){
    const d=dangoInfo(s)
    return instruct('点团子烤，点竹签翻面。拖起刷子蘸酱，扫过团子。点酱碟也能直接刷。')+
      line('现在朝上',s.face===0?'正面':'背面')+
      block(btn('fire','烤一下',false,'',s.heat[s.face]>=2)+btn('flip','翻面')+btn('back','退一档',false,'',!s.heat[s.face]))+
      line('正面 · '+roasts[s.heat[0]],'背面 · '+roasts[s.heat[1]])+
      block(sauces.map((n,i)=>btn('sauce'+i,n,s.sauce===i)).join(''))+
      block(btn('brush',s.dip<0?'刷子 · 先拖到酱碟里':'刷上'+sauces[s.dip]))+
      ok(btn('makeDango','确认烤好',false,primary,!d.canMake)+secondary('clearDango','重试'))+
      '<p class="fine">确认后用一份酱料原料和 2 文米团，做成一串。</p>'
  }
  if(key==='tea'){
    const t=teaInfo(s)
    return instruct('拖杯子到壶嘴下，松手接一口。也能直接点杯子。先接满同一杯，另一杯会自动倒满。')+
      block(crops.map((n,i)=>btn('tea'+i,n,s.flavor===i)).join(''))+
      '<div class="pours" aria-label="六口出茶顺序">'+pours.map((v,i)=>'<span class="'+(s.tea.length>i?'done':s.tea.length===i?'next':'')+'">'+(s.tea[i]!==undefined?(s.tea[i]?'右':'左')+' · ':'')+shade[v]+'</span>').join('')+'</div>'+
      block(t.cups.map((list,i)=>btn('cup'+i,(i?'右杯':'左杯')+'　'+list.length+'/3 · '+t.labels[i],false,'',t.full)).join(''))+
      block(btn('spout','壶嘴 · 给茶少的一杯添一口',false,'',t.full))+
      ok(btn('makeTea','确认分茶',false,primary,!t.canMake)+btn('undoTea','退一步',false,'',!s.tea.length)+secondary('clearTea','重试'))+
      '<p class="fine">确认后用一份'+crops[s.flavor]+'和 2 文茶底，做成两杯。</p>'
  }
  const h=herbInfo(s)
  return instruct('拖料入钵，握住研磨棒转半圈，松手一起磨一档。想让某一味先出香，就先磨它再加料。')+
    '<div class="grinds">'+s.grind.map((v,i)=>'<button data-act="bowl'+i+'" class="'+(v?'chosen':'')+'">'+crops[i]+'<b>'+grades[v]+'</b></button>').join('')+'</div>'+
    block(btn('mortar','把现有的料都放入钵')+btn('grind','磨一档',false,'',!h.canGrind))+
    '<div class="taste">'+(s.tested?'<b>'+html(h.name)+'</b>　':'')+html(h.text)+'</div>'+
    ok(btn('smell','试香',false,'',!h.ready)+btn('makeHerb','确认扎包',false,primary,!h.canMake)+secondary('clearHerb','重试'))+
    '<p class="fine">点碗可单独换粗细或取出。扎包才扣料，每种一份。</p>'
}
export function describe(id:string,s:State){
  const name:Record<string,string>={
    keep0:s.beds[0].keep?'左畦 · 摘下留景牌':'左畦 · 挂留景牌',keep1:s.beds[1].keep?'右畦 · 摘下留景牌':'右畦 · 挂留景牌',
    seed0:'左畦 · 换下茬',seed1:'右畦 · 换下茬',harvest:'整园采收 · '+harvestCount(s)+' 份',
    fire:'烤当前面一次',flip:'翻到另一面',smell:'试香',makeHerb:'扎成一包',
    cup0:'拖左杯接一口',cup1:'拖右杯接一口',spout:'把杯子拖到壶嘴下',
    brush:s.dip<0?'拖到酱碟里蘸酱':'已蘸'+sauces[s.dip]+'，扫过团子',
    mortar:'把原料拖进石钵',grind:'转半圈，松手磨一档',
  }
  const n=+id.slice(-1)
  if(id.startsWith('tea'))return '选'+crops[n]
  if(id.startsWith('sauce'))return '刷'+sauces[n]
  if(id.startsWith('bowl'))return s.grind[n]?crops[n]+' · '+grades[s.grind[n]]+' → '+grades[(s.grind[n]+1)%grades.length]:'拖入石钵 · '+crops[n]
  if(id.startsWith('cup')&&teaInfo(s).full)return '两杯已满，可退一步'
  return name[id]??''
}
export function pocket(s:State){
  return '<div><strong>原料篮</strong>'+s.stock.map((qty,i)=>'<span>'+crops[i]+' <b>'+qty+'</b></span>').join('')+'</div>'+
    '<div><strong>已制作</strong><span>茶 <b>'+s.drinks+'</b> 杯</span><span>团子 <b>'+s.skewers+'</b> 串</span><span>药包 <b>'+s.bags+'</b> 个</span><span>花费 <b>'+s.spent+'</b> 文</span></div>'
}
