import garden from '../concepts/garden.png'
import dango from '../concepts/dango.png'
import tea from '../concepts/tea.png'
import herbs from '../concepts/herbs.png'
import inventory from '../art.md?raw'
import systems from '../systems.md?raw'
import type { Station } from './stage.ts'

export type Pin = [number,number,string,string,string]
type Card = {id:Station, group:string, src:string, name:string, caption:string, desc:string, test:string, pins: Pin[]}
export const cards:Card[]=[
  { id:'garden',group:'PL',src:garden, name:'药圃种植', caption:'两畦地，一只收获篮',desc:'一畦种一种，来三班车就熟。玩家只需要决定下茬种什么、哪一畦留着看。',test:'给左畦挂上留景牌，再点篮子。只收右畦的三份风铃叶。',
    pins:[
      [29,35,'月柚和风铃叶','先看果实和叶丛的剪影。黄柚要从叶子里露出来，白铃和成熟叶分开做。','PL-03 / PL-04'],
      [22,68,'选种和留景牌','牌面能翻，挂上留景牌后枝上的果实还在。图里的红绳是装饰，留景要另有标记。','PL-02'],
      [89,44,'整园采收','提梁别挡住篮口。收一畦进三份，留景或没熟的那畦原样保留。','PL-06 / PL-07'],
    ]},
  { id:'dango',group:'DG',src:dango,name:'烤团子',caption:'两面火候，三碟酱',desc:'点丸子烤一下，点签柄翻面。停手就把串搁回离火架，玩家有时间看哪边还差一点。',test:'正面烤一次，翻面烤两次。刷过柚蜜酱，还要看出正面金黄、背面焦香。',
    pins:[
      [44,32,'看火候','三颗丸子共用一根签。正反两面的烤斑要分开，刷酱后仍看得出来。','DG-02 / DG-03'],
      [86,30,'握柄和翻面','竹签右端留长，加一处缺口。绕签的长轴翻半圈，看得到刚烤好的那一面。','DG-02'],
      [36,78,'蘸酱和试刷','从左到右是柚蜜、青叶、姜糖。竹刷分出柄和刷毛，刷完可以换味道再试。','DG-04 / DG-05'],
      [59,54,'炭床和搁架','图中是贴火的一刻。把离火架单独做出来，停手后串要离开炭床。','DG-01 / DG-06'],
    ]},
  { id:'tea',group:'TE',src:tea,name:'煮茶分杯',caption:'一壶六口，左右两杯',desc:'壶上冒一点热气就能倒。点哪只杯，下一口就进哪只。浅、浅、中、中、浓、浓，满杯自动换边。',test:'连点三次左杯，看右杯自动接完余茶。退一步，左杯两口，右杯空。',
    pins:[
      [66,25,'提梁和壶盖','给竹提梁单独留握点。壶身倾斜时，盖子要贴合，提梁别遮住另一只杯。','TE-02 / TE-04'],
      [40,49,'出水点','茶流从壶嘴出发，落在杯口内。换杯前先断流，归位时壶嘴别碰杯沿。','TE-05'],
      [35,70,'左杯与右杯','同一只杯复用两次，内壁有三道刻线。装了几口看水位，浓淡看茶色和文字。','TE-03 / TE-06'],
    ]},
  { id:'herbs',group:'HB',src:herbs,name:'调汤扎包',caption:'选两味，试香再扎包',desc:'药材磨得越细，越早出香。先做一包晚风汤。风铃叶轻捣，月柚留整片，客人就会先闻到凉香。',test:'点一下风铃叶碗，再点试香杯。先浮叶，后浮柚。确认扎包时才扣料。',
    pins:[
      [48,26,'三只料碗','月柚、风铃叶、赤穗姜各用一只碗。碗和原料分开，整片、碎料和细末要能分清。','WS-05 / HB-03'],
      [21,66,'石钵和研杵','杵的触料端落在石钵里。轻捣做短落，磨细沿钵内小圈转，别让握柄压到后排的碗。','HB-02 / HB-07'],
      [58,67,'试香杯','清水只供试香。两味浮料由粗细决定先后，同样细就一起浮，留出两个位置。','HB-04 / HB-05'],
      [83,63,'布包和挂环','布袋有敞口和收口两种状态。先在案上扎好，之后才去池边挂钩，每包供三人。','HB-06 / HB-08'],
    ]},
]
export const groups:Record<string,string>={WS:'共用件',...Object.fromEntries(cards.map(c=>[c.group,c.name]))}
export const tasks = inventory.split(/\r?\n/).filter(line=>/^\| [A-Z]{2}-\d\d \|/.test(line))
  .map(row=>row.split('|').slice(1,-1).map(a=>a.trim().replaceAll('`','')))
export const delivery = inventory.slice(inventory.indexOf('## 交第一版')).split('**查已有件')[0]
export { systems }
export const csvHeaders=['编号','工位','交给美术做什么','数量和做法','拆件和挂点','操作时怎么变','优先级','交付类型']
export const idGroup=(row:string[])=>row[0].slice(0,2)
export const csv=(rows:string[][])=>'\ufeff'+[csvHeaders,...rows.map(r=>[r[0],groups[idGroup(r)],...r.slice(1)])].map(
  r=>r.map(v=>'"'+v.replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n'
export const html=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
// 离线版不依赖 GitHub 路径。只解析本次交接文档实际使用的标题、段落、列表和表格。
export function typeset(source:string) {
  const inline=(t:string)=>html(t).replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
    .replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>')
  let output='', table=false, pre=false
  for(const raw of source.split(/\r?\n/)){
    const line=raw.trim()
    if(line.startsWith('```')) { output+=pre?'</pre>':'<pre>';pre=!pre;continue }
    if(pre){output+=html(line)+'\n';continue}
    if(line.startsWith('|')){
      if(line.startsWith('|---'))continue
      const tag=table?'td':'th'
      if(!table){output+='<div class="scroll"><table>';table=true}
      output+='<tr>'+line.split('|').slice(1,-1).map(t=>'<'+tag+'>'+inline(t.trim())+'</'+tag+'>').join('')+'</tr>'
      continue
    }
    if(table){output+='</table></div>';table=false}
    if(!line||line.startsWith('['))continue
    const head=line.match(/^(#{1,3}) (.*)$/)
    if(head)output+='<h'+head[1].length+'>'+inline(head[2])+'</h'+head[1].length+'>'
    else output+='<p>'+inline(line.replace(/^- /,'•　'))+'</p>'
  }
  return output+(table?'</table></div>':'')
}
