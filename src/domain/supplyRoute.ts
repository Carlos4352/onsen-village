import {canCross,rampAt,type Ramp} from './coastElevation';
import {bridgeCrossing} from './islandWorks';
import type {IslandGrid} from './quadGrid';
import type {BridgePlan} from './tileBridge';
import type {Tile} from './types';
import {variation} from './tilemap';
import type {WaterKind} from './supplyMix';

export const supplyPrices={pump:180,pipe:8,filter:168} as const;
export interface PipeSite {
  grid:IslandGrid;
  elevations:readonly number[];
  ramps?:readonly (Ramp|undefined)[];
  holes:readonly Tile[];
  bridges?:BridgePlan;
  lamps:readonly Tile[];
  buildings?:readonly Tile[];
  pools:readonly {id:string;shape:{cells:readonly Tile[]};door?:{dry:Tile}}[];
}
export interface Pipe { source:number; pool:string; path:readonly number[] }
export interface Supplies { pumps:number; pipes:number; filters:number }
export interface Plumbing {
  lines:readonly Pipe[];
  wells:readonly {id:number}[];
  valve:boolean;
  inventory:Supplies;
}

/** The commission records the chosen outcrop. A later build cannot silently move it. */
export function springSite(site:PipeSite&{seed:number;roads:readonly Tile[]},type:WaterKind,doors:readonly Tile[],origin?:Tile){
  const {grid}=site;
  const blocked=new Set([...site.holes,...site.lamps,...(site.buildings??[]),...site.roads,...doors,...site.pools.flatMap(p=>p.shape.cells)].map(t=>t.i));
  for(const b of site.bridges?.tiles??[])blocked.add(b.id);
  const obstacles=new Set([...site.lamps,...(site.buildings??[]),...site.holes,...site.pools.flatMap(p=>p.shape.cells)].map(t=>t.i));
  for(const b of site.bridges?.tiles??[])if(b.walkable)obstacles.delete(b.id);
  const queue=[grid.station],seen=new Set<number>([grid.station.i]);
  for(const t of queue)for(const b of grid.adjacent(t)){
    if(seen.has(b.i)||obstacles.has(b.i)||!canCross(site,t,b)||!bridgeCrossing(site.bridges,t,b))continue;
    seen.add(b.i);queue.push(b);
  }
  const cells=queue.filter(t=>!blocked.has(t.i)&&!rampAt(site,t)&&grid.adjacent(t).filter(n=>
    !rampAt(site,n)&&seen.has(n.i)&&canCross(site,t,n)).length>=2);
  if(origin){
    const a=grid.center(origin);
    const distance=(t:Tile)=>Math.hypot(grid.center(t).x-a.x,grid.center(t).z-a.z);
    return cells.sort((b,c)=>distance(b)-distance(c)||b.i-c.i)[0]?.i;
  }
  return cells[variation(site.seed,'outcrop-'+type)%cells.length]?.i;
}

/** Upgrades keep the existing lining and choose a reachable, unoccupied vent.
 * The preview in the book and the confirmed command must name the same tile. */
export function commissionSite(v:PipeSite&{seed:number;roads:readonly Tile[];source?:Tile;field?:unknown}){
  if(v.field)return v.source?.i;
  if(!v.source||!v.pools.some(p=>p.shape.cells.some(t=>t.i===v.source!.i)))return v.source?.i;
  return springSite(v,'mist',v.pools.flatMap(p=>p.door?[p.door.dry]:[]),v.source);
}

function terrain(site:PipeSite,pool:string) {
  const {grid,bridges}=site;
  const end=new Set(site.pools.find(p=>p.id===pool)?.shape.cells.map(c=>c.i));
  const solid=new Set([grid.station.i,...site.lamps.map(p=>p.i),...(site.buildings??[]).map(p=>p.i),...site.pools.flatMap(p=>p.shape.cells.map(c=>c.i))]);
  const cut=new Set(site.holes.map(t=>t.i));
  for(const b of bridges?.tiles??[])if(b.walkable)cut.delete(b.id);
  function reason(a:Tile,b:Tile){
    if(!grid.cell(a).sides.includes(b))return '管节要走共边，不能跨格或只碰角';
    if(!canCross(site,a,b))return '不能翻过陡崖，沿草坡绕行';
    if(!bridgeCrossing(bridges,a,b))return '请顺着可通行的桥面跨溪';
    if(!end.has(b.i)){
      if(cut.has(b.i))return '沟渠和坑地需先架通木桥，或绕开这段';
      if(solid.has(b.i))return '请绕开站台、装饰和其他汤池';
    }
  }
  return {end,reason};
}

/** Auto-route and cursor strokes share the exact same grid and admissible edges. */
export function tracePipe(site:PipeSite,source:number,pool:string,start=source,stop?:number,avoid:readonly number[]=[]){
  const {grid}=site,{end,reason}=terrain(site,pool);
  if(!grid.cells[start]||!end.size)return [];
  const queue=[start],back=new Map<number,number>([[start,-1]]),seen=new Set(avoid);
  for(const id of queue){
    if(end.has(id)||id===stop){
      const path:number[]=[];
      for(let p=id;p>=0;p=back.get(p)!)path.push(p);
      return path.reverse();
    }
    const a=grid.cells[id].id;
    for(const b of grid.adjacent(a)){
      if(back.has(b.i)||seen.has(b.i)||reason(a,b))continue;
      if(stop!==undefined&&!end.has(stop)&&end.has(b.i))continue;
      back.set(b.i,id);
      queue.push(b.i);
    }
  }
  return [];
}
export function pipeError(site:PipeSite,p:Pipe) {
  const {source,pool,path}=p;
  if(!Array.isArray(path)||!path.length||path.length>site.grid.cells.length||path[0]!==source||
    path.some(i=>!Number.isInteger(i)||!site.grid.cells[i]))return '请从已打开的泉眼开始，沿共边接到汤池';
  if(new Set(path).size!==path.length)return '管线不能绕回同一格';
  const {end,reason}=terrain(site,pool);
  if(!end.size||!end.has(path[path.length-1]))return '请把管口接到选定的汤池岸边';
  for(let i=1;i<path.length;i++){
    const a=site.grid.cells[path[i-1]].id,b=site.grid.cells[path[i]].id;
    if(end.has(a.i))return '管线进入汤池后不能继续穿池';
    const why=reason(a,b);
    if(why)return why;
  }
}

export function materials(lines:readonly Pipe[]) {
  // A shared trunk is installed once per source. Different springs never share a pipe.
  const pumps=new Set<number>(),pipes=new Set<string>();
  for(const line of lines){
    pumps.add(line.source);
    for(const id of line.path)pipes.add(line.source+':'+id);
  }
  return {pumps:pumps.size,pipes:pipes.size};
}
export function pipeQuote(site:PipeSite,plumbing:Plumbing,plan:Pipe){
  const {lines,inventory}=plumbing;
  const {source,pool,path}=plan;
  const old=lines.find(l=>l.pool===pool);
  const error=!plumbing.wells.some(w=>w.id===source)?'泉眼还未开放':
    !plumbing.valve&&lines.some(l=>l.source===source&&l.pool!==pool)?'这眼泉已有去向，先安装分水阀':
    pipeError(site,plan);
  if(error)return {ok:false,error} as const;
  if(old&&old.source===source&&old.path.length===path.length&&path.every((id,i)=>old.path[i]===id))
    return {ok:false,error:'这条管道已经接通。改线请拖过新的途经点。'} as const;
  const kept=lines.filter(l=>l!==old);
  const was=materials(lines),remain=materials(kept),now=materials([...kept,plan]);
  const addPumps=now.pumps-remain.pumps,addPipes=now.pipes-remain.pipes;
  const buyPumps=Math.max(0,now.pumps-was.pumps-inventory.pumps);
  const buyPipes=Math.max(0,now.pipes-was.pipes-inventory.pipes);
  const cost=buyPumps*supplyPrices.pump+buyPipes*supplyPrices.pipe;
  const after={...inventory,pumps:inventory.pumps+was.pumps-now.pumps+buyPumps,pipes:inventory.pipes+was.pipes-now.pipes+buyPipes};
  const footprint=site.pools.find(p=>p.id===pool)!.shape.cells.map(c=>c.i);
  const stamp=JSON.stringify([source,pool,path,footprint,old?.path,old?.source,addPumps,addPipes,buyPumps,buyPipes,after.pumps,after.pipes]);
  return {ok:true,cost,stamp,after,addPumps,addPipes,buyPumps,buyPipes,length:path.length,replace:!!old} as const;
}
