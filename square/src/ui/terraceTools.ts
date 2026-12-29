import type {GridOverlay} from '../adapters/renderer/coastRenderer';
import type {TerrainPreview} from '../adapters/renderer/terraceView';
import type {TerrainOp} from '../domain/squareRelief';
import {stepHeight} from '../domain/squareRelief';
import type {CoastView} from '../domain/coast';
import type {Tile} from '../domain/types';
import './terrace.css';

const operations:Record<TerrainOp,[string,string,string]>={
  cut:['斜切','青绿在上，琥珀在下。点一格或沿斜线拖动，按 Q 转向。','M2 10 11 5l10 5-9 5ZM2 10v4l10 5 9-5v-4m-9 5v4M2 10h19'],
  raise:['抬高','选一格空地抬高一层，可连成平坦的高台。','M3 15l9-4 9 4-9 5Zm9-8V2M8 6l4-4 4 4M3 15v3l9 4 9-4v-3'],
  lower:['降低','削低一层。已有物件时先拆除，再整地。','M3 16l9-4 9 4-9 5ZM12 2v8m-4-4 4 4 4-4M3 12l3-1m12 0 3 1'],
  ramp:['坡道','选低处的平格，让坡顶朝向高台。按 Q 转向，沿坡面铺路。','M3 16l10-12 8 4v9l-10 4ZM3 16l8 5 10-13M6 12l6 3m-3-7 6 3'],
  level:['整平','把斜切或坡道恢复到较低的一层。想留高地，用「抬高」。','M2 13l10-5 10 5-10 5ZM2 13v3l10 5 10-5v-3M8 4h8'],
};
const glyph=(path:string)=>'<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
const turnGlyph=glyph('M20 10a8.2 8.2 0 1 0-.7 6M20 4v6h-6');
const gridGlyph=glyph('M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18');
const undoGlyph=glyph('M9 4 3 10l6 6M3 10h11a7 7 0 0 1 7 7v3');

export function terraceTools(){
  const list=Object.entries(operations).map(([op,[title,help,shape]])=>
    '<button data-terrain="'+op+'" title="'+help+'" aria-label="'+title+'">'+glyph(shape)+'<span>'+title+'</span></button>').join('');
  return `<nav class="co-tools tr-tools" aria-label="地形修整" hidden>
    <button data-act="terrain" class="tr-back" aria-label="返回造园工具">${glyph('M20 12H4M11 5l-7 7 7 7')}<span>造园</span></button>
    ${list}
    <button data-act="slope-turn" title="旋转斜切角或坡道"><kbd>Q</kbd>${turnGlyph}<span>转向</span></button>
    <button data-act="terrain-undo" title="撤回最后一次地形操作"><kbd>Z</kbd>${undoGlyph}<span>撤回</span></button>
  </nav>`;
}
export function terraceButton(){
  return '<button class="tr-enter" data-act="terrain" aria-label="修地形" title="斜切半格、修整台地与坡道"><kbd>9</kbd>'+
    glyph('M2 13l6-3V6l7-3 7 4v7l-12 6-8-4Zm6-7 7 4 7-3m-7 3v4l-5 3-8-4m6-3 7 4m-5 3v3')+'<span>地形</span></button>';
}
export function terraceMapTools(){
  return `<nav class="tr-map" aria-label="方格视图">
    <button data-act="map-left" title="向左旋转 45°（[）" aria-label="向左旋转视角">${turnGlyph}</button>
    <button data-act="grid" title="切换方格、隐藏和对偶格">${gridGlyph}<span>方格</span><kbd>G</kbd></button>
    <button data-act="map-right" title="向右旋转 45°（]）" aria-label="向右旋转视角">${turnGlyph}</button>
    <button data-act="map-out" title="缩小（−）" aria-label="缩小">${glyph('M5 12h14')}</button>
    <button data-act="map-in" title="放大（+）" aria-label="放大">${glyph('M5 12h14M12 5v14')}</button>
    <button data-act="map-home" title="全岛复位（R）" aria-label="全岛复位">${glyph('M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0')}</button>
  </nav>`;
}
// The four icons rotate with the camera. A click always selects the world
// corner drawn in teal, even when the square projects as a diamond.
export function terraceFacings(){
  const choices=[2,3,0,1].map(n=>`<button type="button" data-facing="${n}">
    <svg viewBox="-17 -17 34 34" width="32" height="32" aria-hidden="true">
      <g stroke="#163d37" stroke-width="1.4" stroke-linejoin="round">
        <rect x="-11.5" y="-11.5" width="23" height="23" fill="#ffc46b"/>
        <path d="M-11.5 -11.5H11.5L-11.5 11.5Z" fill="#66d6ac" class="tr-wet"/>
        <path d="M-11.5 -11.5H11.5V0H-11.5Z" fill="#66d6ac" class="tr-high"/>
        <path d="M0 8V-7M-5 -2L0 -7L5 -2" stroke-width="2" fill="none" class="tr-high"/>
      </g>
    </svg></button>`).join('');
  return '<div class="tr-facings" role="group" aria-label="朝向" hidden>'+choices+'</div>';
}
const directions=['上','右上','右','右下','下','左下','左','左上'];
function syncFacings(root:HTMLElement,edit:TerrainPreview,angle:number){
  const group=root.querySelector<HTMLElement>('.tr-facings')!;
  const ramp=edit.op==='ramp';
  group.hidden=!ramp&&edit.op!=='cut';
  if(group.hidden)return;
  const signature=[edit.op,edit.turn,angle,edit.basin].join('/');
  if(group.dataset.selection===signature)return;
  group.dataset.selection=signature;
  group.classList.toggle('tr-ramp',ramp);
  group.classList.toggle('tr-pool',!!edit.basin&&!ramp);
  for(const btn of group.querySelectorAll<HTMLButtonElement>('[data-facing]')){
    const n=Number(btn.dataset.facing);
    const orientation=(4+2*n+angle)%8;
    const label=(ramp?'坡顶朝':edit.basin?'保留水面在':'高半格在')+directions[(orientation+(ramp?0:7))%8];
    btn.querySelector('svg')!.style.transform='rotate('+orientation*45+'deg)';
    btn.setAttribute('aria-pressed',String(n===edit.turn));
    btn.setAttribute('aria-label',label);
    btn.title=label;
  }
}
export function terrainHelp(edit:TerrainPreview){
  if(edit.basin&&edit.op==='cut')return {title:'斜切池角',help:'选汤池的外凸角。青色保留水面，琥珀色补草地。按 Q 转向。'};
  if(edit.basin&&edit.op==='level')return {title:'补全池角',help:'点击切过的池角，恢复整格水面。池容会增大，可按需补水。'};
  const [title,help]=operations[edit.op];
  return {title:edit.op==='cut'?'斜切半格':title,help};
}
const meters=(height:number)=>height.toFixed(1)+' 米';
export function terrainDetail(v:CoastView,hover:Tile|undefined,edit?:TerrainPreview){
  if(!edit||!v.relief)return '';
  if(edit.line){
    if(edit.error)return edit.error+' · 松开取消';
    return '连切 '+(Math.abs(edit.line.span)+1)+' 格 · 共调整 '+edit.line.tiles.length+' 格 · 松开确认 · Esc 取消';
  }
  if(edit.error){
    const form=hover&&v.relief.get(hover);
    if(!edit.basin&&form&&form.kind===edit.op&&form.turn===edit.turn)
      return form.kind==='cut'?'斜切半格 · 沿斜线拖动可延长 · Q 转向':'已是这个朝向 · Q 调整坡顶';
    if(hover&&edit.op==='cut'&&edit.basin&&v.pools.some(p=>p.cuts.some(c=>c.i===hover.i&&c.j===hover.j)))
      return '斜岸已收口 · 整平可补回池角';
    return edit.error;
  }
  if(!hover)return edit.op==='cut'?'左键点按或斜拖 · Q 转向 · Z 撤回':'左键确认 · Z 撤回 · 9 返回造园';
  if(edit.basin)return edit.op==='level'?'还原为整格池面 · 点击确认':'青色留水 · 琥珀色补岸 · Q 转向';
  const next=v.relief.preview(hover,edit.op,edit.turn);
  if(!next)return '换一格试试';
  const {kind,level}=next.get(hover);
  if(kind==='cut')return '高半格 '+meters((level+1)*stepHeight)+' · 低半格 '+meters(level*stepHeight)+' · Q 转向';
  if(kind==='ramp')return '坡道 '+meters(level*stepHeight)+' → '+meters((level+1)*stepHeight)+' · Q 转向';
  return '调整后海拔 '+meters(level*stepHeight)+' · 点击确认 · Z 撤回';
}

export function updateTerrainControls(root:HTMLElement,overlay:GridOverlay,edit:TerrainPreview|undefined,undo:boolean,angle:number){
  root.classList.toggle('tr-edit',!!edit);
  const nav=root.querySelector<HTMLElement>('.tr-tools')!;
  nav.hidden=!edit;
  root.querySelector<HTMLElement>('.co-tools:not(.tr-tools)')!.hidden=!!edit;
  root.querySelector<HTMLElement>('.tr-map span')!.textContent=overlay==='off'?'无格线':overlay==='dual'?'对偶格':'方格';
  if(!edit)return;
  syncFacings(root,edit,angle);
  for(const button of nav.querySelectorAll<HTMLButtonElement>('[data-terrain]')){
    button.setAttribute('aria-pressed',String(button.dataset.terrain===edit.op));
  }
  nav.querySelector<HTMLButtonElement>('[data-act="slope-turn"]')!.disabled=!['cut','ramp'].includes(edit.op);
  nav.querySelector<HTMLButtonElement>('[data-act="terrain-undo"]')!.disabled=!undo;
}
