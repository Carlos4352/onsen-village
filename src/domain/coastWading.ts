import type {CoastView} from './coast';
import {canCross,rampAt} from './coastElevation';
import {crossing,gap,standingPoint} from './quadGrid';
import {same,type Footprint} from './tilemap';
import type {Tile,Vec2} from './types';

export function inBasin(shape:Footprint,tile?:Tile){
  return !!tile&&shape.cells.some(t=>same(t,tile));
}

/** A short physical stride can straddle a coping stone. Longer moves must
 * use the swept disk test or a routed sequence of steps. */
export function shortStep(v:CoastView,a:Vec2,b:Vec2,from:Tile,to:Tile){
  return gap(a,b)<=.16+1e-8&&(same(from,to)||
    v.grid.cell(from).sides.some(t=>t&&same(t,to))&&canCross(v,from,to));
}

export function levelBank(v:CoastView,bank:Tile,wet:Tile){
  return !rampAt(v,bank)&&canCross(v,bank,wet)&&
    !v.holes.some(h=>same(h,bank))&&!v.lamps.some(l=>same(l,bank))&&
    !v.buildings.some(b=>same(b,bank))&&!v.pools.some(p=>inBasin(p.shape,bank));
}

/** A person can stand on the rim outside the interior brush graph. Return
 * to a working position along shared sides of this bath only. */
export function basinPath(v:CoastView,shape:Footprint,from:Vec2,target:Vec2){
  const {grid}=v,start=grid.at(from),end=grid.at(target);
  if(!start||!end||!inBasin(shape,start)||!inBasin(shape,end))return;
  const route=grid.stroke(start,end,t=>inBasin(shape,t));
  if(!route.length)return;
  const points:Vec2[]=[];
  for(const [i,t] of route.entries()){
    const cell=grid.cell(t),next=route[i+1];
    points.push(standingPoint(cell));
    if(next)points.push(crossing(cell,cell.sides.findIndex(s=>s&&same(s,next))));
  }
  return [...points,target];
}
