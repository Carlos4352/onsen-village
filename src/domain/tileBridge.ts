import type {IslandGrid} from './quadGrid';

/** y is the elevation of the intact terrain, in metres, even after digging. */
export interface BridgeSite {
  readonly kind:'land'|'gap'|'blocked';
  readonly y:number;
  readonly road?:boolean;
  readonly reason?:string;
}
export type BridgeSiteAt=(id:number)=>BridgeSite;

export interface BridgeTile {
  readonly id:number;
  readonly kind:'end'|'span';
  /** Walking surface in world coordinates. */
  readonly y:number;
  readonly links:readonly number[];
  /** Neighbouring road exits on dry land, excluding other bridge tiles. */
  readonly roads:readonly number[];
  readonly walkable:boolean;
}

export interface BridgePlan {
  readonly ok:boolean;
  readonly message:string;
  /** The only bridge data needed by a save. */
  readonly ids:readonly number[];
  readonly tiles:readonly BridgeTile[];
  readonly complete:boolean;
  /** Failed preview locations. A failed edit retains the previous plan. */
  readonly invalid:readonly number[];
}

const sortIds=(ids:readonly number[])=>[...new Set(ids)].sort((a,b)=>a-b);
const sameLevel=(a:BridgeSite,b:BridgeSite)=>Math.abs(a.y-b.y)<1e-5;
const deckLift=.09;

/** A water crossing needs distinct landings touching the same run of spans.
 * Stop at each landing so an adjacent finished bridge cannot complete a stub. */
function connectedSpans(tiles:ReadonlyMap<number,BridgeTile>){
  const visited=new Set<number>(),ready=new Set<number>();
  for(const t of tiles.values()){
    if(t.kind!=='span'||visited.has(t.id))continue;
    const spans=[t],ends=new Set<number>();
    visited.add(t.id);
    for(const span of spans)for(const id of span.links){
      const next=tiles.get(id)!;
      if(next.kind==='end')ends.add(id);
      else if(!visited.has(id)){visited.add(id);spans.push(next);}
    }
    if(ends.size>=2)for(const span of spans)ready.add(span.id);
  }
  return ready;
}

/** Resolve against live terrain. IDs, not connector masks or prior excavation
 * heights, are authoritative. This also handles digging/filling under a deck. */
export function bridgePlan(grid:IslandGrid,ids:readonly number[],site:BridgeSiteAt):BridgePlan {
  const selected=sortIds(ids),invalid:number[]=[],sites=new Map<number,BridgeSite>();
  let error='';
  for(const id of selected){
    if(!Number.isSafeInteger(id)||grid.cells[id]?.id.i!==id){
      error||='桥只能铺在岛上的地格。';
      invalid.push(id);
      continue;
    }
    const s=site(id);
    if(s.kind==='blocked'||!Number.isFinite(s.y)){
      error||=s.reason||'这格不能架桥，请换一格。';
      invalid.push(id);
    }else sites.set(id,s);
  }
  const parts=new Map<number,BridgeTile>();
  for(const [id,s] of sites){
    const links:number[]=[],roads:number[]=[];
    // A dual edge is usually two segments. adjacent() deduplicates them.
    for(const {i} of grid.adjacent(grid.cells[id].id)){
      const other=sites.get(i);
      if(other){
        if(sameLevel(s,other))links.push(i);
      }else if(s.kind==='land'){
        const exit=site(i);
        if(exit.road&&exit.kind==='land'&&sameLevel(s,exit))roads.push(i);
      }
    }
    parts.set(id,{id,kind:s.kind==='land'?'end':'span',y:s.y+deckLift,links,roads,walkable:s.kind==='land'});
  }
  const ready=connectedSpans(parts);
  const tiles=[...parts.values()].map(t=>ready.has(t.id)?{...t,walkable:true}:t);
  const complete=!error&&ready.size>0&&tiles.every(t=>t.walkable);
  const message=error||(!tiles.length?'':complete?'桥面已接通，可以过桥。':'沿同一高度铺过沟渠，桥身两头都要接到岸上。');
  return {ok:!error,message,ids:selected,tiles,complete,invalid};
}

/** A click and a whole grid.stroke() are both single, atomic edits. */
export function bridgePlace(grid:IslandGrid,ids:readonly number[],add:readonly number[],site:BridgeSiteAt):BridgePlan {
  const next=bridgePlan(grid,[...ids,...add],site);
  const reject=(message:string,invalid:readonly number[])=>({...bridgePlan(grid,ids,site),ok:false,message,invalid});
  if(!next.ok)return reject(next.message,next.invalid);
  if(!add.length)return reject('请先选择要架桥的地格。',[]);
  const heights=new Set(add.map(id=>site(id).y));
  if(Math.max(...heights)-Math.min(...heights)>=1e-5)return reject('桥面需要等高，请在同一层铺桥。',sortIds(add));
  return next;
}

export function bridgeRemove(grid:IslandGrid,ids:readonly number[],id:number,site:BridgeSiteAt):BridgePlan {
  if(!ids.includes(id))return {...bridgePlan(grid,ids,site),ok:false,message:'这格没有桥可以拆除。',invalid:[id]};
  const next=bridgePlan(grid,ids.filter(i=>i!==id),site);
  return {...next,message:next.ok?'已拆除这格木桥。':next.message};
}

export function bridgeDeck(plan:BridgePlan,id:number):number|undefined {
  return plan.tiles.find(t=>t.id===id&&t.walkable)?.y;
}
