import {intersects} from '../geometry';
import {gap,type IslandGrid} from '../quadGrid';
import type {Vec2} from '../types';
import {variation} from '../tilemap';
import type {Cap,SpringSite,SpringView} from './types';
import type {SpringPuzzle} from './puzzle';
import {creek} from './stream';

/** 从尺印向外修一片紧凑的岩床，每一铲都需要与之前的岩面共边。 */
function rockBed(grid:IslandGrid,start:number,allowed:Set<number>){
  const ids=[start],edges=new Set<number>(),centre=grid.cells[start].center;
  const radius=(id:number)=>gap(centre,grid.cells[id].center);
  while(ids.length<grid.survey.length){
    for(const t of grid.adjacent(grid.cells[ids.at(-1)!].id)){
      if(allowed.has(t.i)&&!ids.includes(t.i))edges.add(t.i);
    }
    const next=[...edges].sort((a,b)=>radius(a)-radius(b)||a-b)[0];
    if(next===undefined)return;
    edges.delete(next);
    ids.push(next);
  }
  return ids;
}

/** 让三块盖在正常站姿下也能分辨，盖名和哪处出水另行抽取。 */
function lids(grid:IslandGrid,ids:number[],viable?:ReadonlySet<number>){
  const distance=(a:number,b:number)=>gap(grid.cells[a].center,grid.cells[b].center);
  let best=-Infinity,picks:number[]=[];
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)for(let k=j+1;k<ids.length;k++){
    const a=ids[i],b=ids[j],c=ids[k];
    if(viable&&![a,b,c].some(t=>viable.has(t)))continue;
    const score=Math.min(distance(a,b),distance(b,c),distance(a,c));
    if(score>best){picks=[a,b,c];best=score;}
  }
  return picks;
}

/** 浅泉出水后才落第二片岩床。避开旧溪、站台、坡口和第一眼的干岸。 */
export function deepDeposit(grid:IslandGrid,site:SpringSite,shallow:SpringView){
  const {cells,station,survey,seed}=grid;
  const start=site.manualDrainage?shallow.source:shallow.bank;
  if(start===undefined||shallow.source===undefined)return;
  const bank=cells[start],first=cells[shallow.source];
  const occupied=new Set([...shallow.stream,start,...survey.map(t=>t.i)]);
  const blocked=(id:number)=>occupied.has(id)||!!site.blocked?.(id);
  const canWalk=(id:number)=>!shallow.stream.includes(id)&&(site.canWalk?.(id)??!site.blocked?.(id));
  const deepSite={...site,blocked,canWalk,protectedBank:shallow.bank};
  const height=(id:number)=>site.heightM?.(id)??0;
  const flat=(id:number)=>height(id)===height(bank.id.i)&&!site.ramp?.(id)&&canWalk(id);
  const ground=new Set([bank.id.i]);
  for(const id of ground)for(const n of grid.adjacent(cells[id].id)){
    if(flat(n.i)&&(site.canCross?.(id,n.i)??true))ground.add(n.i);
  }
  // A lined bath can surround the old source completely. Rebuild the
  // usable lowland from the station instead of asking the player to stand
  // inside that bath. A road can carry a walker but not a new rock bed.
  if(site.settlement){
    const reachable=new Set([station.i]);
    for(const from of reachable)for(const next of grid.adjacent(cells[from].id)){
      if(canWalk(next.i)&&(site.canCross?.(from,next.i)??true))reachable.add(next.i);
    }
    ground.clear();
    for(const id of reachable)if(flat(id))ground.add(id);
  }
  // 直接比对平地边界，避免短暂跨入崖脚或溪道的尖角。
  const border:[Vec2,Vec2,boolean][]=[];
  for(const id of ground){
    const {points,sides}=cells[id];
    sides.forEach((to,i)=>{
      if(!to||!ground.has(to.i)||site.canCross?.(id,to.i)===false)
        border.push([points[i],points[(i+1)%points.length],!!to&&shallow.stream.includes(to.i)]);
    });
  }
  const clear=(a:Vec2,b:Vec2,allowCreek=false)=>
    !border.some(([p,q,water])=>(!allowCreek||!water)&&intersects(a,b,p,q));
  // 开泉时可能站在盖旁的任意一侧。浅溪可以涉过，不能让尺尖指向坡道侧壁。
  const near=new Set([...survey,...grid.adjacent(first.id)].map(t=>t.i));
  const stands=[...near].filter(i=>ground.has(i)).map(i=>cells[i].center);
  const allowed=new Set([...ground].filter(id=>id!==station.i&&!blocked(id)&&!site.excavated?.(id)&&!cells[id].fan?.boundary));
  const draw=(key:string)=>variation(seed,'ember/2/'+key)/0x100000000;
  // 优先在约六米外的同层草地。尺尖直指入口，不把玩家引往对岸崖脚。
  const locations=[...allowed].map(id=>({
    id,score:Math.abs(gap(first.center,cells[id].center)-6.5)+draw('spot/'+id)*2,
  })).sort((a,b)=>a.score-b.score||a.id-b.id);
  // Prefer a clear sightline, then accept a walk around existing baths.
  const direct=(id:number)=>clear(bank.center,cells[id].center)&&stands.every(p=>clear(p,cells[id].center,true));
  const routes=site.settlement?[true,false]:[true];
  for(const line of routes)for(const {id} of locations){
    const centre=cells[id].center;
    if(line!==direct(id))continue;
    const ids=rockBed(grid,id,allowed);
    if(!ids||!grid.trace(ids.map(i=>cells[i].id)).ok)continue;
    const viable=site.canHost?new Set(ids.filter(i=>site.canHost!(i,ids))):undefined;
    if(viable&&!viable.size)continue;
    const caps=lids(grid,ids,viable);
    const names:Cap[]=['松','竹','石'];
    for(let i=names.length-1;i>0;i--){
      const j=Math.floor(draw('name/'+i)*(i+1));
      [names[i],names[j]]=[names[j],names[i]];
    }
    const order=caps.slice().sort((a,b)=>draw('cap/'+a)-draw('cap/'+b));
    for(const source of order){
      if(viable&&!viable.has(source))continue;
      if(!site.manualDrainage&&!creek(grid,source,deepSite))continue;
      const [crystalOnly,jetOnly]=order.filter(v=>v!==source);
      const puzzle:SpringPuzzle={
        kind:'ember',ids,hotStone:id,source,
        rock(tile,exposed){
          const cap=names[caps.indexOf(tile)];
          return {
            id:tile,cap,warm:false,vent:false,grooves:[],broken:false,
            edges:grid.adjacent(cells[tile].id).map(t=>t.i).filter(n=>ids.includes(n)&&!exposed.has(n)),
            crystal:cap?tile!==jetOnly:undefined,highJet:cap?tile!==crystalOnly:undefined,
          };
        },
      };
      const canProbe=(position:Vec2)=>{
        const here=grid.at(position);
        return !!here&&ground.has(here.i)&&canWalk(here.i)&&!blocked(id)&&clear(position,centre);
      };
      return {puzzle,site:deepSite,canProbe};
    }
  }
}
