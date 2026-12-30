import type { SpringView } from '../../domain/springDiscovery';
import { icon } from '../../ui/coastIcons';
import type { FieldOptions } from './field';

const paths = {
  reset: 'M4 4v6h6M4 10a8.6 8.6 0 1 1 0 5',
  next: 'M3 4l6-2 6 3 6-2v17l-6 2-6-3-6 2ZM9 2v17m6-14v17',
  pin: 'M6 21 9 3q5-3 12 2l-3 3 1 5q-6-5-12-2',
  done: 'm4 12 5 5 11-11',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
};
function pen(name: keyof typeof paths) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}

function button(action:string, label:string, settings='', css='') {
  return `<button type="button" data-action="${action}" class="${css}" ${settings}>${label}</button>`;
}

export function tools(reduced:boolean, seed:number) {
  return `${button('motion',(reduced?icon('play'):icon('pause'))+`<span>${reduced?'开启动效':'减少动效'}</span>`,
      `aria-label="${reduced?'开启动效':'减少动效'}" aria-pressed="${reduced}"`,'motion')}
    ${seed===1?'':button('sample','回例题')}
    ${button('reset',pen('reset')+'重来')}
    ${button('next',pen('next')+'换一局')}`;
}

export function steps(view: SpringView) {
  const i = ['dig','choose','opening','flowing'].indexOf(view.stage);
  return `<div class="journal-heading"><span>${pen('book')}探泉手记</span><small>暖雾泉</small></div>
    <ol>${['揭土','定眼','开泉'].map((label,n)=>
      `<li ${i===n?'aria-current="step"':''} class="${n<i?'done':''}"><i>${n<i?pen('done'):n+1}</i>${label}</li>`
    ).join('')}</ol>`;
}

const clues = `<div class="clues">
  <p><i class="sand-sample"></i><span><b>盖在暖砂里</b><small>金色斜纹圈出了暖砂。</small></span></p>
  <p><i class="slot-sample"></i><span><b>水槽通到气孔</b><small>沿槽找到冒泡的小孔，中间不能有断口。</small></span></p>
</div>`;

function evidence(view: SpringView, options: FieldOptions) {
  const choosing = view.stage==='choose' && !options.filling;
  const lids = view.rocks.filter(r=>r.cap);
  const count = lids.filter(r=>!view.excluded.includes(r.id)).length;
  const heading = options.tracing?'围岩拓印':choosing?'插签与排除':'已见岩盖';
  return `<div class="evidence">
    <div class="lined">${heading}${choosing?`<small>余 ${count} 盖</small>`:''}</div>
    ${lids.length?lids.map(r=>{
      const mark = view.marked===r.id, crossed = view.excluded.includes(r.id);
      const state = mark ? 'signed' : crossed ? 'crossed' : '';
      const evidence = r.connection==='joined' ? '槽相通' : r.connection==='broken' ? '槽有断口' : '槽未露全';
      const hint = options.helping || options.tracing ? `<small>${r.warm?'暖砂里':'暖砂外'} · ${evidence}</small>` : '';
      const id = `data-id="${r.id}"`;
      const summary = `<b>${r.cap}盖</b>${hint}${mark?pen('pin'):''}`;
      return `<div class="observed ${state}">
        ${choosing?button('pin',summary,`${id} aria-pressed="${mark}" aria-label="给${r.cap}盖插签"`):`<span>${summary}</span>`}
        ${choosing?button('exclude',crossed?'撤销':'划掉',`${id} aria-pressed="${crossed}" aria-label="${crossed?'撤销划掉':'划掉'}${r.cap}盖"`):''}
      </div>`;
    }).join(''):'<p>岩盖还藏在草皮下。</p>'}
  </div>`;
}

function headline(title:string, text:string) {
  return `<h2>${title}</h2><p class="prompt">${text}</p>`;
}

export function notes(view: SpringView, options: FieldOptions) {
  const count = view.rocks.length;
  const name = view.rocks.find(r=>r.id===view.source)?.cap;
  if (view.stage==='flowing') {
    if (options.tracing) return headline('留下这份拓印','找出的泉眼在'+name+'盖下。沿着完整的水槽，可以追到气孔。')+evidence(view,options)+clues;
    return headline('暖雾泉开了','草皮已铺回，溪水流向大海。热石留在取水岸，日后可以从这里提水去另一处汤池。')+
      `<div class="receipt">
        <h3>${icon('steam')} ${name}盖 · ${view.firstTry?'一铲定眼':'定眼成功'}</h3>
        <p>揭土 / 开泉<b>${view.digs} 铲 / ${view.strokes} 铲</b></p>
        <p>原水温度<b>${view.temperatureC} ℃</b></p>
        <p>泉口流量<b>${view.flowLPerTick} 升 / 步</b></p>
        <p>入海溪长<b>${view.streamLengthM.toFixed(1)} 米</b></p>
        <p class="reward">练习赏钱<b>+ ${view.reward} 文</b></p>
      </div>`;
  }
  if (view.stage==='opening') {
    const tasks = ['挑土','撬石','掀盖'];
    return headline(name+'盖下有泉',view.stream.length?'虚线是泉水将要流过的溪路。取水岸留在旁边，最后一铲就能开泉。':'从盖缝开始，一次下一铲。第二铲撬松卡石，就能看清溪路。')+
      `<div class="strikes">${tasks.map((title,i)=>`<div class="${i===view.strokes?'now':''}">
        <i>${i<view.strokes?pen('done'):i+1}</i><b>${title}</b>
        <span>${['露出横缝','拿掉卡石','让泉水涌出'][i]}</span>
      </div>`).join('')}</div>`;
  }
  if (options.filling) return headline('放回一片草皮','点选已揭开的岩面，把草皮放回原位。重新揭开后，线索还在原处。')+clues;
  if (view.stage==='choose') {
    return headline('哪块盖下有泉？','找一块在暖砂里、槽又通到气孔的岩盖。点盖插签，确认前可以换签。')+
      evidence(view,options)+`<p class="reminder">首眼练习，开泉得 ${view.practiceReward} 文。选错可以再试。</p>`;
  }
  const task = count ? headline('顺着白岩揭土','点坑沿伸出的白岩，或点它指向的草皮。把整片岩面修出来，再选盖。') :
    headline('从热石下铲','点冒着热气的石头，揭开 '+view.depthM+' 米厚的草皮，看看白岩往哪边延伸。');
  const progress = `<div class="progress"><span>已揭岩面 <strong>${count}</strong> / ${view.total}</span>
    <div>${Array.from({length:view.total},(_,i)=>`<i class="${count>i?'found':''}"></i>`).join('')}</div></div>`;
  return task+progress+(options.helping && count ? evidence(view,options) :
    `<div class="lined">辨认泉眼的两条线索</div>${clues}`);
}

export function actions(view:SpringView, options:FieldOptions, overview:boolean) {
  const first = view.rocks.length===0;
  const help = view.stage==='choose'?'对照线索':'看可揭处';
  if (view.stage==='flowing') return `<div class="pair">
    ${button('print',pen('book')+(options.tracing?'回到泉口':'查看拓印'),`aria-pressed="${options.tracing}"`)}
    ${button('zoom',icon('eye')+(overview?'近看泉口':'看入海路'),options.tracing?'disabled':'')}
  </div>${button('next', '再探一眼泉'+pen('arrow'), '', 'primary')}`;
  if (view.stage==='opening') {
    const label = ['第一铲 · 挑土','第二铲 · 撬石','第三铲 · 掀盖'][view.strokes];
    return (view.stream.length?button('zoom',icon('eye')+(overview?'近看泉口':'看入海路')):'')+
      button('open',icon('dig')+label,`data-id="${view.source}"`,'primary');
  }
  if (options.filling) return button('fillMode',icon('dig')+'收起回填工具','','primary');
  if (first) return button('begin',icon('dig')+'揭开第一片草皮','','primary');
  const auxiliary = `<div class="pair">${button('help',icon('eye')+help,`aria-pressed="${options.helping}"`)}
    ${button('fillMode',icon('erase')+'回填')}</div>`;
  if (view.stage==='choose') {
    const selected = view.rocks.find(r=>r.id===view.marked);
    return auxiliary+button('confirm',pen('pin')+(selected?'在'+selected.cap+'盖上定眼':'先在岩盖上插签'),
      selected?`data-id="${selected.id}"`:'disabled','primary');
  }
  return auxiliary;
}
