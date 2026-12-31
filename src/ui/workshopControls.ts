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
      line(bedName(s,i)+' · '+crops[b.crop],stages[b.age]+(b.keep?'　已留景':b.rotate?'　轮种中':''))+
      block(btn('seed'+i,'下茬 · '+crops[b.next??b.crop])+btn('keep'+i,b.keep?'摘下留景牌':'挂留景牌',b.keep)+
        (s.tools.includes('rotation')?btn('rotate'+i,b.rotate?'停轮种':'轮种',!!b.rotate,'',b.next===null):''))).join('')+
    ok(btn('harvest','整园收 '+harvestCount(s)+' 份',false,primary,harvestCount(s)===0)+
       (island?'':btn('nextTrain','模拟来车 · '+s.train)))+
    (island?'<p class="fine">收完自动再种。离开药圃后，每来一班车长一段，第三班成熟。</p>':
    '<p class="fine">每班长一段，第三班成熟。正式游戏要退出近景，等列车进站。</p>')
  }
  if(key==='dango'){
    const d=dangoInfo(s)
    const pair=s.spare
    return instruct(s.detailBrush?'先蘸酱，拖过要刷的丸子。刷错可覆盖，一串最多两味。':'点团子烤，点竹签翻面。按住刷子，拖进酱碟，再扫过团子。')+
      (s.tools.includes('grill')?pair?
        line('后签 · '+(pair.face?'背':'正')+'面朝上',roasts[pair.heat[0]]+' / '+roasts[pair.heat[1]])+
        block(btn('firePair','同烤')+btn('flipPair','同翻')+btn('swap','换签')):
        block(btn('second','再架一串')):'')+
      line('现在朝上',s.face===0?'正面':'背面')+
      block(btn('fire','烤一下',false,'',s.heat[s.face]>=2)+btn('flip','翻面')+btn('back','退一档',false,'',!s.heat[s.face]))+
      line('正面 · '+roasts[s.heat[0]],'背面 · '+roasts[s.heat[1]])+
      (s.tools.includes('brush')?block(btn('small',s.detailBrush?'换整串刷':'换小刷',!!s.detailBrush))+
        line('签尖 → 柄',d.pattern.map(i=>sauces[i]?.slice(0,2)??'未刷').join(' · ')):'')+
      readings(sauces.map((n,i)=>reading('sauce'+i,n,d.pattern.includes(i)?'已刷上':i===s.dip?'已蘸取':['左碟','中碟','右碟'][i],i===s.dip)))+
      '<div class="stat" data-part="brush"><b>刷头</b><span>'+(s.dip<0?'还没蘸酱':sauces[s.dip])+'</span></div>'+
      ok(btn('makeDango','确认烤好',false,primary,!d.canMake)+secondary('clearDango','重试'))+
      '<p class="fine">'+(pair?'单独操作和确认只管前签。':'')+'确认才扣料，每种酱料各一份，米团 2 文。</p>'
  }
  if(key==='tea'){
    const t=teaInfo(s)
    return '<p class="goal" data-part="spout">'+(t.full?'两杯都满了。想换倒法可以退一步。':'按住茶壶，拖到杯口松手倒一口。一杯倒满，剩下的自动倒进另一杯。')+'</p>'+
      block(crops.map((n,i)=>btn('tea'+i,n,t.flavors.includes(i))).join(''))+
      (s.tools.includes('tray')?instruct('点选整壶口味。想分味，从左上料碟拖到对应的杯口。')+
        line('左杯 · '+crops[t.flavors[0]],'右杯 · '+crops[t.flavors[1]]):'')+
      '<div class="pours" aria-label="六口出茶顺序">'+pours.map((v,i)=>'<span class="'+(s.tea.length>i?'done':s.tea.length===i?'next':'')+'">'+(s.tea[i]!==undefined?(s.tea[i]?'右':'左')+' · ':'')+shade[v]+'</span>').join('')+'</div>'+
      readings(t.cups.map((list,i)=>reading('cup'+i,i?'右杯':'左杯',list.length+'/3 · '+t.labels[i],!!list.length)))+
      ok(btn('makeTea','确认分茶',false,primary,!t.canMake)+btn('undoTea','退一步',false,'',!s.tea.length)+secondary('clearTea','重试'))+
      '<p class="fine">确认后用'+t.ingredients.map(i=>crops[i]+'一份').join('、')+'和 '+t.cost+' 文茶底，做成两杯。</p>'
  }
  const h=herbInfo(s)
  return '<p class="goal"><span data-part="mortar">从料碗把药材拖进石钵。</span><span data-part="grind">按住研磨棒绕钵心转，'+
    (s.doubleGrind?'第一格轻捣，第二格细末。':'看到「松手」就放开，一次磨一档。')+'</span></p>'+
    (s.tools.includes('pestle')?block(btn('scale',s.doubleGrind?'改回单档':'磨到细末',!!s.doubleGrind)):'')+
    (s.tools.includes('dish')?'<div class="stat" data-part="plate"><b>分香碟</b><span>'+
      (s.split?crops[s.split.id]+(s.split.grade===0?' · 拖回石钵':' · 已回钵'):'拖一味到碟里留半份')+'</span></div>':'')+
    readings(s.grind.map((v,i)=>reading('bowl'+i,crops[i],grades[v],v>0)))+
    '<div class="taste">'+(s.tested?'<b>'+html(h.name)+'</b>　':'')+html(h.text)+'</div>'+
    ok(btn('smell','试香',false,'',!h.ready)+btn('makeHerb','确认扎包',false,primary,!h.canMake)+secondary('clearHerb','重试'))+
    '<p class="fine">放错了点「重试」清空石钵。扎包才扣料，每种一份。</p>'
}
function bedName(s:State,i:number){
  return s.beds.length===2?(i?'右畦':'左畦'):'第'+(i+1)+'畦'
}
export function describe(id:string,s:State){
  if(/^(keep|seed)[0-3]$/.test(id)){
    const i=Number(id.at(-1))
    return bedName(s,i)+' · '+(id.startsWith('seed')?'换下茬':s.beds[i].keep?'摘下留景牌':'挂留景牌')
  }
  const name:Record<string,string>={
    swap:'换到前签，单独翻烤或刷酱',plate:s.split?.grade===0?'把留着的半份拖回石钵':'拖入一味留半份',
    harvest:'整园采收 · '+harvestCount(s)+' 份',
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
