import { terraceConfig } from '../../content/load';
import { coastGrid } from '../../domain/dualIsland';
import { islandElevations } from '../../domain/coastElevation';
import { SpringDiscovery, type SpringAction } from '../../domain/springDiscovery';
import { icon } from '../../ui/coastIcons';
import { FieldMap } from './geometry';
import { landscape } from './landscape';
import { drawing, type FieldOptions } from './field';
import { actions, notes, steps, tools } from './journal';
import './spring.css';

const root = document.querySelector<HTMLElement>('#spring-lab')!;
const board = root.querySelector<SVGSVGElement>('#board')!;
const background = board.querySelector('#landscape')!;
const drawingLayer = board.querySelector('#drawing')!;
const island = root.querySelector<HTMLElement>('#island')!;
const buttons = root.querySelector<HTMLElement>('#tools')!;
const chapter = root.querySelector<HTMLElement>('#chapter')!;
const journal = root.querySelector<HTMLElement>('#journal')!;
const commands = root.querySelector<HTMLElement>('#actions')!;
const notice = root.querySelector<HTMLElement>('#notice')!;
let reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

function round(seed:number) {
  const grid = coastGrid(seed,terraceConfig.coast.grid);
  const heights = islandElevations(grid);
  const game = new SpringDiscovery(grid, {heightM:id=>heights[id]});
  return {grid,game,heights};
}

const rawSeed = new URLSearchParams(location.search).get('seed');
let {grid,game,heights} = round(rawSeed && /^\d+$/.test(rawSeed) && +rawSeed<=0xffffffff ? +rawSeed : 1);
const options: FieldOptions = {filling:false,tracing:false,helping:false};
let overview = false;
let map: FieldMap | undefined;
let framing = '';

function paint() {
  const w = board.clientWidth, h = board.clientHeight;
  if (!w || !h) return;
  const view = game.snapshot();
  const close = !view.rocks.length, wide = overview && !options.tracing;
  const key = [grid.seed,w,h,close,wide].join('/');
  if (key!==framing || !map) {
    const frame = close ? [view.hotStone] : grid.survey.map(t=>t.i);
    if (wide) frame.push(...view.stream, view.bank!);
    map = new FieldMap(grid,w,h,frame,wide);
    framing = key;
    board.setAttribute('viewBox',`0 0 ${w} ${h}`);
    background.innerHTML = landscape(map,heights);
  }
  board.classList.toggle('filling',options.filling);
  board.classList.toggle('first',close);
  drawingLayer.innerHTML = drawing(map,view,options);
  options.recent = undefined;
}

function tell(text:string, warning=false) {
  notice.classList.toggle('warning',warning);
  notice.innerHTML = icon(warning?'eye':game.snapshot().stage==='flowing'?'steam':'dig')+'<span></span>';
  notice.lastElementChild!.textContent = text;
}

function controls() {
  root.classList.toggle('reduced',reduced);
  buttons.innerHTML = tools(reduced,grid.seed);
  island.textContent = '潮见岛 · '+(grid.seed===1?'例题':'地图')+' '+String(grid.seed).padStart(2,'0');
}

function refresh() {
  const view = game.snapshot();
  root.dataset.stage = view.stage;
  chapter.innerHTML = steps(view);
  journal.innerHTML = notes(view,options);
  commands.innerHTML = actions(view,options,overview);
  paint();
}

function start(seed:number) {
  if (seed!==grid.seed) ({grid,game,heights}=round(seed));
  else game = new SpringDiscovery(grid, {heightM:id=>heights[id]});
  options.filling=options.helping=options.tracing=overview=false;
  options.recent=undefined;
  controls();
  refresh();
  tell('点击冒着热气的石头，揭开草皮。');
}

function perform(action:SpringAction) {
  const before = game.snapshot();
  const result = game.act(action);
  const view = game.snapshot();
  const missed = view.contradiction!==undefined;
  if (result.ok) {
    if (before.stage!==view.stage) options.helping=false;
    if (action.type==='fill') options.filling=false;
    if (action.type==='open') overview=!!view.stream.length;
    options.recent=action;
  }
  tell(result.message,!result.ok || missed);
  refresh();
}

function use(action:string, id:number) {
  switch (action) {
    case 'motion': reduced=!reduced; controls(); return;
    case 'reset': start(grid.seed); return;
    case 'sample': start(1); return;
    case 'next': start((grid.seed+1)>>>0); return;
    case 'begin': perform({type:'reveal', id:game.snapshot().hotStone}); return;
    case 'pin': perform({type:'mark',id}); return;
    case 'strike': perform({type:'open',id}); return;
    case 'open': case 'confirm': case 'reveal': case 'mark': case 'fill': case 'exclude':
      perform({type:action,id}); return;
    case 'fillMode':
      options.filling=!options.filling;
      options.helping=false;
      tell(options.filling?'点选一块裸岩，放回它上面的草皮。':'回填工具已收好。');
      break;
    case 'help':
      options.helping=!options.helping;
      tell(!options.helping?'已收起提示。':game.snapshot().stage==='choose'?
        '手记列出了已看见的暖砂和水槽。':'白色虚线内的草皮都能揭开。');
      break;
    case 'print':
      options.tracing=!options.tracing;
      tell(options.tracing?'这是开泉前留下的围岩拓印。':'沿着溪流，可以看见泉水从哪里入海。');
      break;
    case 'zoom':
      overview=!overview;
      tell(overview?'取水岸留给木桶，溪水从另一侧入海。':'热石在取水岸，泉眼就在旁边。');
      break;
    default: return;
  }
  refresh();
}

function activate(el: Element, keyboard:boolean) {
  const action = el.getAttribute('data-action')!;
  const id = el.getAttribute('data-id');
  use(action, Number(id));
  if (keyboard) {
    const selector = `[data-action="${action}"]`+(id ? `[data-id="${id}"]` : '');
    const next = root.querySelector<HTMLElement>(selector)
      ?? root.querySelector<HTMLElement>('#drawing [role="button"], #actions button:not(:disabled)');
    next?.focus({preventScroll:true});
  }
}

root.addEventListener('click',event=>{
  const target = event.target as Element;
  const item = target.closest('[data-action]');
  if (item) activate(item,event.detail===0);
  else if (board.contains(target)) {
    const view = game.snapshot();
    if (view.stage==='dig' && !options.filling) {
      const point = new DOMPoint(event.clientX,event.clientY).matrixTransform(board.getScreenCTM()!.inverse());
      const tile = map?.pick(point);
      if (tile) perform({type:'reveal',id:tile.i});
      else tell('点热石或坑边伸出的白岩。');
    } else if (options.filling) tell('请点已经露出的岩面。');
    else if (view.stage==='choose') tell('点岩盖插签，再按手记下方的按钮定眼。');
    else if (view.stage==='opening') tell('回到已定眼的盖上，或在手记里下铲。');
  }
});
root.addEventListener('keydown',event=>{
  if (event.key!=='Enter' && event.key!==' ') return;
  if (event.repeat) { event.preventDefault(); return; }
  const spot = (event.target as Element).closest('.spot');
  if (spot) {
    event.preventDefault();
    activate(spot,true);
  }
});
controls();
refresh();
tell('点击冒着热气的石头，揭开草皮。');
new ResizeObserver(paint).observe(board);
