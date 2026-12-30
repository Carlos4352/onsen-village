import {terrainSites} from '../app/coastTerrainScene';
import type {CoastView} from '../domain/coast';
import type {Vec2} from '../domain/types';
import {standingPoint} from '../domain/quadGrid';
import './terrainReview.css';

/** Inspection controls leave map input, tools and command targeting intact. */
export function terrainReview(ui:HTMLElement,view:CoastView,site:string|null,move:(p:Vec2)=>void,showPieces:(active:boolean)=>void){
  const panel=document.createElement('section');
  panel.className='co-review co-panel';
  panel.setAttribute('aria-label','地形验收');
  panel.innerHTML=`
    <header><strong>地形验收</strong><small>地图 1 · 不存进度</small></header>
    <nav aria-label="切换验收位置"></nav>
    <output></output>
    <div><button data-act="grid">切换格线 <kbd>G</kbd></button><button data-pieces aria-pressed="false">分件着色</button><button data-reset>还原样地</button></div>`;
  ui.append(panel);
  const nav=panel.querySelector('nav')!,label=panel.querySelector('output')!;
  let selected=terrainSites.find(t=>String(t.id)===site)??terrainSites[1];
  const select=(entry:typeof selected)=>{
    selected=entry;
    const q=view.grid.cells[entry.id];
    for(const el of nav.querySelectorAll('button'))el.setAttribute('aria-pressed',String(el.dataset.site===String(entry.id)));
    panel.dataset.site=String(entry.id);
    const caption=q.fan!.boundary?'海岸单独收口':entry.id===64?'内凹与高差':q.fan!.sectors.length+' 件拼成一格';
    label.textContent='P'+entry.id+'　·　'+caption;
    move(standingPoint(q));
  };
  for(const entry of terrainSites){
    const btn=document.createElement('button');
    btn.textContent=entry.name;btn.dataset.site=String(entry.id);
    btn.onclick=()=>select(entry);
    nav.append(btn);
  }
  const pieces=panel.querySelector<HTMLButtonElement>('[data-pieces]')!;
  pieces.onclick=()=>{
    const active=pieces.getAttribute('aria-pressed')!=='true';
    pieces.setAttribute('aria-pressed',String(active));
    showPieces(active);
  };
  panel.querySelector<HTMLButtonElement>('[data-reset]')!.onclick=()=>{
    const url=new URL(location.href);
    url.searchParams.set('site',String(selected.id));
    location.assign(url);
  };
  select(selected);
}
