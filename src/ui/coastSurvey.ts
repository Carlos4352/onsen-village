import type {CoastView} from '../domain/coast';
import {bucketPreview,displayLiters} from '../domain/coastWater';
import type {FieldView,RockView,RodSignal,SpringView} from '../domain/springDiscovery/field';
import type {Tile} from '../domain/types';
import type {Inlet} from '../domain/watercourse';

export interface SurveyState {
  active:boolean;
  rod:boolean;
  channel:boolean;
  selected?:number;
  nearStone?:boolean;
  signal?:RodSignal;
}

export const surveyHelp='在草间找成簇的小热石，靠近后用 1 拿铲、F 揭土。沿白碎石找齐三盖。按 Tab 选盖，R 对准，E 走近，F 插签，X 划掉或恢复，Enter 确认。定眼后再挖三铲开泉。泉上砌池会自行注水，远池可用桶送水。按 Y 花 1 点研究寻龙尺，Q 换尺或铲，双尺合拢时 F 探定深泉。地面有沟线时用 N 切换跟线和探泉。';

type Task={chapter:string;count:string;title:string;help:string};
interface Note {
  task?:Task;
  controls?:string;
  hint?:string;
  action?:string;
  hideGuide?:boolean;
  reading?:boolean;
  resumeFromChannel?:boolean;
}

export function rodReading(signal?:RodSignal){
  if(signal&&!signal.locked&&signal.strength===0)
    return {count:'无感应',hint:'未探到泉脉 · 先清出一片平地',action:''};
  const locked=signal?.locked;
  const turn=!signal?'顺着尺尖走':Math.abs(signal.bearing)<.15?'尺尖向前 · 继续走':signal.bearing>0?'向右转，再往前走':'向左转，再往前走';
  return {
    count:locked?'已合拢':signal?Math.round(signal.strength*100)+'%':'探测中',
    hint:locked?'双尺合拢 · 按 F 留下尺印':'寻龙尺 · '+turn,
    action:locked?'F 探定泉脉':'',
  };
}

function evidence(r:RockView,deep:boolean){
  if(deep)return (r.crystal?'赤晶':'灰岩')+' · '+(r.highJet?'高涌':'低涌');
  const trail=r.connection==='joined'?'连通':r.connection==='broken'?'中断':'未明';
  return (r.warm?'暖土内':'暖土外')+' · 水痕'+trail;
}

// A button only changes the target. Marking and opening still require the
// session's first-person distance checks. Never style a row as the solution.
function candidates(site:SpringView,deep:boolean,selected?:number){
  return ['松','竹','石'].map(cap=>{
    const rock=site.rocks.find(r=>r.cap===cap);
    if(!rock)return '';
    const {id}=rock,active=id===selected,excluded=site.excluded.includes(id);
    const note=evidence(rock,deep);
    const status=site.marked===id?'已签':excluded?'划掉':active?'选中':'';
    return `<button type="button" data-act="survey-cap-${id}" data-cap="${cap}" data-evidence="${note}"
      aria-pressed="${active}" data-excluded="${excluded}" data-marked="${site.marked===id}">
      <b>${cap}盖</b><span>${note}</span><small>${status}</small></button>`;
  }).join('');
}

const rodButton=(equipped:boolean)=>`<button type="button" data-act="survey-rod" aria-pressed="${equipped}"><kbd>Q</kbd>${equipped?'换回铲子':'拿寻龙尺找深泉'}</button>`;

/** The task replaces the left journal's existing copy only while surveying.
 * On a business tool the same journal can carry one optional return action. */
export function surveyNote(field:FieldView,state:SurveyState|undefined,first:boolean,hover?:number,planned=0):Note{
  const site=field.deep??field.shallow;
  const deep=!!field.deep;
  const hiddenStone=!deep&&!site.rocks.length;
  const chapter=deep?'深泉手记':'浅泉手记';
  if(!first){
    if(field.shallow.stage==='flowing')return {};
    return {task:{chapter:'俯视',count:'45°',title:'先回现场探泉',
      help:'按 M 回到第一人称，用 1 拿铲。'+(hiddenStone?'在草间找成簇的赭色小热石。':'沿灰白碎石继续揭土。')},hideGuide:true};
  }
  if(site.stage==='flowing'){
    if(deep)return {};
    if(!field.unlocked)return field.points?{controls:'<button type="button" data-act="survey-research" title="花 1 点研究点解锁并拿起寻龙尺"><kbd>Y</kbd>研究寻龙尺 · 1 点</button>'}:{};
    if(!state?.rod)return {controls:rodButton(false)};
    return {task:{chapter:'深泉手记',count:'探测中',title:'跟着寻龙尺走',help:'顺着尺尖走。双尺合拢时按 F，留下深泉的尺印。'},
      controls:rodButton(true),reading:true,hideGuide:true};
  }
  if(!state?.active||state.channel){
    const controls='<button type="button" data-act="survey-resume"><kbd>'+(state?.channel?'N':'1')+'</kbd>继续探泉</button>';
    if(deep)return {controls,resumeFromChannel:state?.channel};
    return {task:{chapter,count:'01 / 04',title:'寻找泉眼',help:hiddenStone?
      '按 1 拿铲，在草间找成簇的小热石。':'按 1 拿铲，回到已经揭开的岩面。'},controls,hideGuide:hiddenStone};
  }
  const change=planned?' · N 跟沟线':'';
  const here=site.rocks.find(r=>r.id===hover);
  if(site.stage==='dig'){
    const count=site.rocks.length+' / '+site.total;
    if(hiddenStone)return {
      task:{chapter,count,title:'寻找泉眼',help:'在草间找成簇的赭色小热石。靠近后对准按 F 揭土。'},
      hint:state.nearStone?'热石 · 按 F 揭开草皮':'WASD 走动 · 在草间找小热石',
      action:state.nearStone?'F 揭土':undefined,hideGuide:true,
    };
    const hard=field.partial!==undefined;
    const initial=deep&&!site.rocks.length;
    const title=initial?(hard?'挖穿硬泥':'在尺印下挖两铲'):'沿白碎石揭土';
    const help=initial?(hard?'草皮已经揭开。在原地再挖一铲。':'看准尺印，第一铲揭草皮，第二铲挖穿硬泥。'):
      '碎石密的一侧还在探泉区。'+(deep?'找出三块岩盖，留意赤晶和涌水高度。':'找齐三块岩盖，留意淡金暖土和深色水痕。');
    const hint=here?.cap?here.cap+'盖 · '+evidence(here,deep):'R 对准 · E 走近 · F '+(hard?'挖穿硬泥':'揭土');
    return {task:{chapter,count,title,help},hint:hint+change,action:hover!==undefined&&site.frontier.includes(hover)?hard?'F 挖穿硬泥':'F 揭土':undefined};
  }
  const marked=site.rocks.find(r=>r.id===site.marked)?.cap;
  if(site.stage==='choose'){
    const selected=state.selected??(here?.cap?here.id:site.marked);
    const title=marked?'确认'+marked+'盖':'辨认三块岩盖';
    const rule=deep?'找长着赤晶、涌水又高的岩盖。':'选暖土内、水痕通往气孔的岩盖。';
    const conflict=site.rocks.find(r=>r.id===site.contradiction);
    const reason=!conflict?'':deep?(conflict.crystal?'刚才那块涌水太低。':'刚才那块没有赤晶。'):
      conflict.broken?'刚才的水痕中断了。':'刚才那块在暖土外。';
    const help=marked?'按 Enter 定眼。确认前可以换签。':reason+rule;
    const verb=here?.id===site.marked&&marked?'收签':marked?'换签':'插签';
    const keys=marked?'Enter 定眼 · Tab 换盖':'Tab 选盖 · R 对准 · E 走近';
    const exclude=selected!==undefined&&site.excluded.includes(selected)?'恢复':'排除';
    return {task:{chapter,count:'3 / 3',title,help},controls:candidates(site,deep,selected),
      hint:keys+' · F '+verb+' · X '+exclude+change,action:here?.cap?'F '+verb:undefined};
  }
  const verb=['挑开盖缝里的泥','撬走卡石','掀盖放水'][site.strokes];
  const help=site.strokes===2?'原坑会蓄水。用 5 回填多余的坑，自己挖沟通海。':'对准已定眼的'+(marked??'岩')+'盖，逐铲开泉。';
  return {task:{chapter,count:site.strokes+' / 3',title:verb,help},
    hint:'R 对准 · E 走近 · F '+verb+change,action:hover===site.source?'F '+verb:undefined};
}

export const temperature=(value?:number)=>value===undefined?'':Number(value.toFixed(1))+' ℃';
export const springName=(v:CoastView,id:number)=>id===v.field?.deep?.source?'赤晶泉':'暖雾泉';
const sourceReading=(s:Inlet)=>'源温 '+temperature(s.temperatureC)+' · 流量 '+displayLiters(s.flowLPerTick)+' 升 / 分钟';

/** A lined bath takes inspection priority over the source beneath it.
 * Retain each source reading even after joining two baths. */
export function poolSprings(v:CoastView,cells:readonly Tile[]){
  if(!v.field||!v.waterway)return '';
  return v.waterway.sources.filter(s=>cells.some(t=>t.i===s.id))
    .map(s=>'。'+springName(v,s.id)+' · '+sourceReading(s)).join('');
}

export function springInspection(v:CoastView,tile?:Tile){
  const bucket='桶中 '+displayLiters(v.bucket)+' 升';
  if(!v.field)return {name:'泉眼',text:'可取 '+displayLiters(v.reserve)+' 升 · '+bucket};
  const target=tile??v.source;
  const source=v.waterway?.sources.find(s=>s.id===target?.i);
  if(!source||!target)return {name:'泉眼',text:bucket};
  const name=springName(v,source.id);
  const pool=v.pools.find(p=>p.shape.cells.some(c=>c.i===source.id));
  const cell=v.waterway?.cells.find(c=>c.id===source.id);
  const amount=pool?.volume??cell?.liters??0;
  const temp=temperature(pool?pool.temperatureC:cell?.temperatureC);
  const stored=(pool?'池中 ':'坑中 ')+displayLiters(amount)+' 升'+(amount&&temp?' · '+temp:'');
  const quote=bucketPreview(v,target);
  const take=quote?.intent==='fill'&&quote.liters?' · 可取 '+displayLiters(quote.liters)+' 升':'';
  return {name,text:sourceReading(source)+'。'+stored+' · '+bucket+take};
}
