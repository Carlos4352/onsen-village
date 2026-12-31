import type {CoastView} from '../../domain/coast';
import type {CoastSupply} from '../../domain/coastSupply';
import {baseY,groundY} from '../../domain/coastElevation';
import {pointInPolygon} from '../../domain/geometry';
import {mapSweep} from '../../domain/quadCage';
import {crossing,dot,gap,normal,offset,sideStarts,standingPoint,sub,unit} from '../../domain/quadGrid';
import {bridgeDeck} from '../../domain/tileBridge';
import {tangent} from '../../domain/tilemap';
import type {Vec2} from '../../domain/types';

type Pool=CoastView['pools'][number];
export const spoutReach=.275;
export type SupplyLine=Pick<ReturnType<CoastSupply['snapshot']>['lines'][number],'source'|'pool'|'path'|'flow'|'broken'>;
export type SupplySite=Pick<CoastView,'grid'|'elevations'|'ramps'|'bridges'|'roads'|'pools'|'holes'|'revision'>;
export interface Fitting {
  at:Vec2;
  /** Local +Z points into the water, as on the rigid ladder. */
  into:Vec2;
  y:number;
}

function nearEntrance(v:SupplySite,p:Vec2,r:number){
  return v.pools.some(({door})=>{
    if(!door)return false;
    const side=tangent(door),d=sub(p,door.slot),depth=dot(normal(side),d);
    // Includes the sign, drain wheel, rails, lowest tread and dry landing.
    const x=dot(d,side);
    if(depth>-.35-r&&depth<.63+r&&Math.abs(x)<.4+r)return true;
    return depth>-.22-r&&depth<.02+r&&x>-.51-r&&x<.58+r;
  });
}

/** Fit the actual cut stone, never the centre of a pool tile. The hidden
 * tail of the supply runs inside the wall if it arrives under the ladder. */
export function rimFitting(v:SupplySite,pool:Pool,target:Vec2,taken:readonly Fitting[]){
  let best:Fitting|undefined,cost=Infinity;
  for(const piece of pool.parts){
    if(piece.part==='steps'||piece.part==='ladder')continue;
    for(const t of [.5,.25,.75,.125,.375,.625,.875,0]){
      const lip=mapSweep(piece,t,0),back=mapSweep(piece,t,-.30);
      const depth=gap(lip,back);
      if(depth<.17)continue;
      const into=unit(sub(lip,back));
      // Seat further back on the same coping if the bottom step or a
      // return occupies the first mounting position. Never shrink a valve.
      for(const setback of [.145,.215]){
        if(setback>depth-.025)continue;
        const at=offset(lip,into,-setback),mouth=offset(at,into,spoutReach);
        if(nearEntrance(v,at,.145)||taken.some(p=>gap(p.at,at)<.32))continue;
        if(nearEntrance(v,mouth,.056)||!pointInPolygon(mouth,pool.shape.outer.vertices)||
          pool.shape.islands.some(h=>pointInPolygon(mouth,h.vertices)))continue;
        const score=gap(target,at)+Math.abs(.30-depth)*3+(setback-.145)*5;
        if(score<cost){cost=score;best={at,into,y:pool.baseY};}
      }
    }
  }
  return best;
}

/** Dry collar adjacent to the spring. Keep the original spout and covered
 * roads clear. A well with no spare bank gets a bracket inside the shaft. */
export function wellFitting(v:SupplySite,source:number,towards:number|undefined,taken:readonly Fitting[]){
  const q=v.grid.cells[source];
  const pool=v.pools.find(p=>p.shape.cells.some(t=>t.i===source));
  const next=v.grid.cells[towards??source],goal=standingPoint(next??q);
  if(pool)return rimFitting(v,pool,goal,taken);
  let best:Fitting|undefined,cost=Infinity;
  for(const side of sideStarts(q)){
    const tile=q.sides[side];
    if(!tile)continue;
    const bank=crossing(q,side),dry=standingPoint(v.grid.cell(tile));
    if(gap(q.center,bank)<.001||gap(dry,bank)<.001)continue;
    const into=unit(sub(q.center,bank));
    const blocked=v.pools.some(p=>p.shape.cells.some(t=>t.i===tile.i))||v.holes.some(t=>t.i===tile.i)||
      v.roads.some(t=>t.i===tile.i)||v.bridges?.ids.includes(tile.i)||baseY(v,tile)!==baseY(v,q.id);
    const at=blocked?offset(bank,into,.14):offset(bank,unit(sub(dry,bank)),.18);
    if(nearEntrance(v,at,.145)||taken.some(p=>gap(p.at,at)<.35))continue;
    const score=gap(goal,at)+(blocked?10:0);
    if(score<cost){cost=score;best={at,into,y:baseY(v,q.id)};}
  }
  return best;
}

export interface PipeNode {
  key:string;
  at:Vec2;
  /** Actual conduit centre and the top face for map markings, in metres. */
  y:number;
  top:number;
  buried:boolean;
  broken:boolean;
  hub?:number;
}

/** Endpoints at C–M–C crossings, even on clipped dual parcels. Road pipes
 * go below the pavers. Bridge pipes hang 6 cm below the 135 mm deck. */
export function pipeNodes(v:SupplySite,path:readonly number[]){
  const nodes:PipeNode[]=[];
  const road=new Set(v.roads.map(t=>t.i)),holes=new Set(v.holes.map(t=>t.i));
  for(let i=0;i<path.length;i++){
    const id=path[i],q=v.grid.cells[id];
    if(!q)return [];
    const at=standingPoint(q),end=i===0||i===path.length-1;
    const deck=v.bridges&&bridgeDeck(v.bridges,id),covered=road.has(id)||deck!==undefined;
    const top=deck??groundY(v,q.id,at);
    const broken=!end&&deck===undefined&&holes.has(id);
    const y=deck!==undefined?deck-.195:top+(covered?-.112:.009);
    nodes.push({at,y,top,buried:covered,broken,key:'h'+id,hub:id});
    if(i===path.length-1)break;
    const other=path[i+1],to=v.grid.cells[other],side=q.sides.findIndex(p=>p?.i===other);
    if(side<0||!to)return [];
    const seam=crossing(q,side),adjacent=v.bridges&&bridgeDeck(v.bridges,other);
    const high=deck??adjacent??groundY(v,q.id,seam);
    const buried=covered||road.has(other)||adjacent!==undefined;
    const height=high+(deck!==undefined||adjacent!==undefined?-.195:buried?-.112:.009);
    nodes.push({key:Math.min(id,other)+'/'+Math.max(id,other),at:seam,top:high,y:height,buried,broken:false});
  }
  return nodes;
}
