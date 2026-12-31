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
// 只读信息可悬停找到对应实物，不生成可点击的制作指令。
const reading=(id:string,name:string,value:string,active=false)=>
  '<span data-part="'+id+'"'+(active?' class="lit"':'')+'>'+html(name)+'<b>'+html(value)+'</b></span>'
const readings=(items:string[])=>'<div class="readings">'+items.join('')+'</div>'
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
    return instruct('点团子烤，点竹签翻面。按住刷子，拖进酱碟，再扫过团子。')+
      line('现在朝上',s.face===0?'正面':'背面')+
      block(btn('fire','烤一下',false,'',s.heat[s.face]>=2)+btn('flip','翻面')+btn('back','退一档',false,'',!s.heat[s.face]))+
      line('正面 · '+roasts[s.heat[0]],'背面 · '+roasts[s.heat[1]])+
      readings(sauces.map((n,i)=>reading('sauce'+i,n,i===s.sauce?'已刷上':i===s.dip?'已蘸取':['左碟','中碟','右碟'][i],i===s.dip)))+
      '<div class="stat" data-part="brush"><b>刷头</b><span>'+(s.dip<0?'还没蘸酱':sauces[s.dip])+'</span></div>'+
      ok(btn('makeDango','确认烤好',false,primary,!d.canMake)+secondary('clearDango','重试'))+
      '<p class="fine">确认后用一份酱料原料和 2 文米团，做成一串。</p>'
  }
  if(key==='tea'){
    const t=teaInfo(s)
    return '<p class="goal" data-part="spout">'+(t.full?'两杯都满了。想换倒法可以退一步。':'按住茶壶，拖到杯口松手倒一口。一杯倒满，剩下的自动倒进另一杯。')+'</p>'+
      block(crops.map((n,i)=>btn('tea'+i,n,s.flavor===i)).join(''))+
      '<div class="pours" aria-label="六口出茶顺序">'+pours.map((v,i)=>'<span class="'+(s.tea.length>i?'done':s.tea.length===i?'next':'')+'">'+(s.tea[i]!==undefined?(s.tea[i]?'右':'左')+' · ':'')+shade[v]+'</span>').join('')+'</div>'+
      readings(t.cups.map((list,i)=>reading('cup'+i,i?'右杯':'左杯',list.length+'/3 · '+t.labels[i],!!list.length)))+
      ok(btn('makeTea','确认分茶',false,primary,!t.canMake)+btn('undoTea','退一步',false,'',!s.tea.length)+secondary('clearTea','重试'))+
      '<p class="fine">确认后用一份'+crops[s.flavor]+'和 2 文茶底，做成两杯。</p>'
  }
  const h=herbInfo(s)
  return '<p class="goal"><span data-part="mortar">从料碗把药材拖进石钵。</span><span data-part="grind">按住研磨棒绕钵心转，看到「松手」就放开，一次磨一档。</span></p>'+
    readings(s.grind.map((v,i)=>reading('bowl'+i,crops[i],grades[v],v>0)))+
    '<div class="taste">'+(s.tested?'<b>'+html(h.name)+'</b>　':'')+html(h.text)+'</div>'+
    ok(btn('smell','试香',false,'',!h.ready)+btn('makeHerb','确认扎包',false,primary,!h.canMake)+secondary('clearHerb','重试'))+
    '<p class="fine">放错了点「重试」清空石钵。扎包才扣料，每种一份。</p>'
}
export function describe(id:string,s:State){
  const name:Record<string,string>={
    keep0:s.beds[0].keep?'左畦 · 摘下留景牌':'左畦 · 挂留景牌',keep1:s.beds[1].keep?'右畦 · 摘下留景牌':'右畦 · 挂留景牌',
    seed0:'左畦 · 换下茬',seed1:'右畦 · 换下茬',harvest:'整园采收 · '+harvestCount(s)+' 份',
    fire:'烤当前面一次',flip:'翻到另一面',smell:'试香',makeHerb:'扎成一包',
    cup0:'左杯 · 把茶壶拖到这里',cup1:'右杯 · 把茶壶拖到这里',spout:'按住壶身或提梁，拖向茶杯',
    brush:s.dip<0?'拖到酱碟里蘸酱':'已蘸'+sauces[s.dip]+'，扫过团子',
    mortar:'把原料拖进石钵',grind:'按住研磨棒，绕钵心转',
  }
  const n=+id.slice(-1)
  if(id.startsWith('tea'))return '选'+crops[n]
  if(id.startsWith('sauce'))return sauces[n]+' · 把刷子拖到这里蘸酱'
  if(id.startsWith('bowl'))return s.grind[n]?crops[n]+'已入钵 · '+grades[s.grind[n]]:'拖入石钵 · '+crops[n]
  if((id.startsWith('cup')||id==='spout')&&teaInfo(s).full)return '两杯已满，可退一步'
  return name[id]??''
}
export function pocket(s:State){
  return '<div><strong>原料篮</strong>'+s.stock.map((qty,i)=>'<span>'+crops[i]+' <b>'+qty+'</b></span>').join('')+'</div>'+
    '<div><strong>已制作</strong><span>茶 <b>'+s.drinks+'</b> 杯</span><span>团子 <b>'+s.skewers+'</b> 串</span><span>药包 <b>'+s.bags+'</b> 个</span><span>花费 <b>'+s.spent+'</b> 文</span></div>'
}
