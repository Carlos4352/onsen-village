import {crossing,gap,offset,sideStarts,sub,type GridCell,type IslandGrid} from './quadGrid';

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
  readonly rejected?:readonly {id:number;y:number}[];
}

const sortIds=(ids:readonly number[])=>[...new Set(ids)].sort((a,b)=>a-b);
const sameLevel=(a:BridgeSite,b:BridgeSite)=>Math.abs(a.y-b.y)<1e-5;
const deckLift=.09;

/** Shared, unoriented socket width. The two C–M segments are trimmed
 * independently, so the ends agree even when M is off centre. */
export function bridgeGate(q:GridCell,side:number,road=false){
  const n=q.sides.length,next=(side+1)%n;
  const end=q.sides[side]===q.sides[next]?(next+1)%n:next;
  const at=crossing(q,side);
  const tight=gap(q.points[side],q.points[end])<.625;
  const tip=(i:number)=>{
    const p=q.points[i],length=gap(at,p);
    // On short sides reserve up to 55 mm for the post before narrowing
    // the walkway. Board width is capped independently of parcel size.
    const reach=Math.min(road ? .30 : .46,tight ? Math.max(length*.8,length-.055) : length*.8);
    return offset(at,sub(p,at),reach/length);
  };
  return [tip(side),tip(end)] as const;
}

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
    const q=grid.cells[id];
    for(const side of sideStarts(q)){
      const i=q.sides[side]?.i;
      if(i===undefined)continue;
      const other=sites.get(i);
      if(other){
        // A few clipped coastline cells share a sliver. Test the actual
        // crossing, never exclude an entire coastal parcel or gate site.
        if(sameLevel(s,other)&&gap(...bridgeGate(q,side))>=.50)links.push(i);
      }else if(s.kind==='land'){
        const exit=site(i);
        if(exit.road&&exit.kind==='land'&&sameLevel(s,exit))roads.push(i);
      }
    }
    parts.set(id,{id,kind:s.kind==='land'?'end':'span',y:s.y+deckLift,links,roads,walkable:s.kind==='land'});
  }
  const ready=connectedSpans(parts);
  const tiles=[...parts.values()].map(t=>ready.has(t.id)?{...t,walkable:true}:t);
  // A dry landing is walkable on its own, but should not report a new
  // crossing as finished just because a distant bridge already works.
  const joined=new Set(ready);
  for(const id of joined)for(const i of parts.get(id)!.links){
    if(parts.get(i)!.kind==='end')joined.add(i);
  }
  const complete=!error&&ready.size>0&&joined.size===tiles.length;
  const message=error||(!tiles.length?'':complete?'桥面已接通，可以过桥。':'沿同一高度铺过沟渠，桥身两头都要接到岸上。');
  return {ok:!error,message,ids:selected,tiles,complete,invalid};
}

/** A click and a whole grid.stroke() are both single, atomic edits. */
export function bridgePlace(grid:IslandGrid,ids:readonly number[],add:readonly number[],site:BridgeSiteAt):BridgePlan {
  const next=bridgePlan(grid,[...ids,...add],site);
  const reject=(message:string,invalid:readonly number[]):BridgePlan=>{
    const rejected=invalid.flatMap(id=>{
      if(!grid.cells[id])return [];
      const y=site(id).y+deckLift;
      return Number.isFinite(y)?[{id,y}]:[];
    });
    return {...bridgePlan(grid,ids,site),ok:false,message,invalid,rejected};
  };
  if(!next.ok)return reject(next.message,next.invalid);
  if(!add.length)return reject('请先选择要架桥的地格。',[]);
  const tiles=new Map(next.tiles.map(t=>[t.id,t]));
  const level=tiles.get(add[0])!.y;
  if(add.some(id=>Math.abs(tiles.get(id)!.y-level)>=1e-5))return reject('桥面需要等高，请在同一层铺桥。',sortIds(add));
  // A narrow edge can sit inside a wider patch. Reject only a genuine
  // break in the requested route, independent of the selection order.
  const connected=(from:number,to:number)=>{
    const seen=new Set([from]);
    for(const id of seen){
      if(id===to)return true;
      for(const i of tiles.get(id)!.links)seen.add(i);
    }
    return false;
  };
  for(const id of sortIds(add)){
    const tile=tiles.get(id)!;
    for(const {i} of grid.adjacent(grid.cells[id].id)){
      const other=tiles.get(i);
      if(!other||tile.links.includes(i)||tile.kind==='end'&&other.kind==='end')continue;
      if(Math.abs(tile.y-other.y)>=1e-5){
        if(!tile.links.length)return reject('桥面需要等高，请在同一层铺桥。',[id]);
      }else if(!connected(id,i))return reject('这条共边太窄，请从相邻的宽边接桥。',[id,i]);
    }
  }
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
