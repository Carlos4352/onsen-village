import {crossing,gap,sideStarts,type IslandGrid} from '../quadGrid';
import type {Vec2} from '../types';
import type {SpringSite} from './types';

interface Route {
  path:number[];
  mm:number;
}

interface Mouth extends Route {
  side:number;
  outlet:Vec2;
}

function compare(a:Route,b:Route) {
  const distance=a.mm-b.mm||a.path.length-b.path.length;
  if(distance)return distance;
  for(let n=0;n<a.path.length;n++){
    if(a.path[n]!==b.path[n])return a.path[n]-b.path[n];
  }
  return 0;
}

/** 溪路试放后，留出与泉口共边、可从站台步行抵达的取水岸。 */
function dryBank(grid:IslandGrid,path:number[],site:SpringSite) {
  const blocked=new Set(path);
  const queue=[grid.station.i],seen=new Set(queue);
  const banks=new Set(grid.adjacent(grid.cells[path[0]].id).map(t=>t.i));
  const walk=(id:number)=>site.canWalk?.(id)??!site.blocked?.(id);
  if(!walk(grid.station.i)||(site.protectedBank!==undefined&&!walk(site.protectedBank)))return;
  let nearest:number|undefined;
  for(const id of queue){
    if(nearest===undefined&&banks.has(id)&&id!==grid.station.i&&!site.ramp?.(id)&&
      !site.blocked?.(id)&&(site.canCross?.(id,path[0])??true))nearest=id;
    if(nearest!==undefined&&(site.protectedBank===undefined||seen.has(site.protectedBank)))return nearest;
    for(const n of grid.adjacent(grid.cells[id].id)){
      if(!seen.has(n.i)&&!blocked.has(n.i)&&walk(n.i)&&(site.canCross?.(id,n.i)??true)){
        queue.push(n.i);
        seen.add(n.i);
      }
    }
  }
}

/** 单眼空岛试题。只沿对偶共边、同高或下坡选路，按逐段毫米值而非格数排序。 */
export function creek(grid:IslandGrid,source:number,site:SpringSite) {
  if(site.blocked?.(source))return;
  const level=(id:number)=>site.heightM?.(id)??0;
  const mm=(a:Vec2,b:Vec2)=>Math.round(1000*gap(a,b));
  const queue:Route[]=[{path:[source],mm:0}];
  const best=new Map([[source,queue[0]]]);
  const mouths:Mouth[]=[];
  while(queue.length){
    queue.sort((a,b)=>compare(b,a));
    const route=queue.pop()!,id=route.path.at(-1)!;
    if(route!==best.get(id))continue;
    const q=grid.cells[id];
    for(const side of sideStarts(q)){
      const next=q.sides[side],p=crossing(q,side);
      const cost=route.mm+mm(q.center,p);
      if(!next){
        mouths.push({path:route.path,mm:cost,side,outlet:p});
        continue;
      }
      const to=next.i;
      if(to===grid.station.i||site.ramp?.(to)||site.blocked?.(to)||level(to)>level(id))continue;
      const candidate={path:[...route.path,to],mm:cost+mm(p,grid.cells[to].center)};
      const old=best.get(to);
      if(old&&compare(old,candidate)<=0)continue;
      best.set(to,candidate);
      queue.push(candidate);
    }
  }
  mouths.sort((a,b)=>a.mm-b.mm||a.path.length-b.path.length||
    a.path.at(-1)!-b.path.at(-1)!||a.side-b.side||compare(a,b));
  for(const mouth of mouths) {
    const bank=dryBank(grid,mouth.path,site);
    if(bank!==undefined)return {...mouth,bank};
  }
}
