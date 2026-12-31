import {pointInPolygon} from './geometry';
import {cross,crossing,dot,gap,normal,offset,sideStarts,standingPoint,sub,unit,type GridCell,type IslandGrid} from './quadGrid';
import {bridgeGate,type BridgePlan,type BridgeTile} from './tileBridge';
import type {Tile,Vec2} from './types';

interface Corner {
  p:Vec2;
  /** Both posts belong to one gate. The outgoing edge of the first post is open. */
  gate?:number;
  open?:boolean;
  road?:boolean;
}

/** A gate uses both real C–M half-edges. Its width is trimmed independently
 * on either side of M, to exactly the same points on the reverse traversal. */
export function bridgeOutline(q:GridCell,t:BridgeTile) {
  const sides=sideStarts(q),center=standingPoint(q),n=sides.length;
  const inset=(p:Vec2)=>offset(center,sub(p,center),Math.min(.76,.59/gap(center,p)));
  const gates=sides.map(side=>{
    const id=q.sides[side]?.i;
    if(id===undefined)return;
    const road=t.roads.includes(id);
    if(!road&&!t.links.includes(id))return;
    const [a,b]=bridgeGate(q,side,road);
    return [{p:a,gate:id,open:true,road},{p:b,gate:id,road}];
  });
  const corners:Corner[]=[];
  for(const [k,i] of sides.entries()){
    const gate=gates[k];
    if(gate){corners.push(...gate);continue;}
    const before=gates[(k+n-1)%n],after=gates[(k+1)%n];
    const a=before?.[1].p??inset(q.points[i]),b=after?.[0].p??inset(q.points[sides[(k+1)%n]]);
    if(!before)corners.push({p:a});
    // Keep the outside of tight turns wide enough at the hub. On typical
    // through tiles the two edges directly connect the matching posts.
    if((before||after)&&cross(sub(a,center),sub(b,center))<.30*gap(a,b)){
      corners.push({p:inset(crossing(q,i))});
    }
  }
  // Align transverse planks with the long axis of the actual crossing.
  // Rotation never depends on the order in which the player laid tiles.
  const sockets=gates.flatMap((gate,k)=>gate?[crossing(q,sides[k])]:[]);
  let run=sockets.length?sub(sockets[0],center):normal(sub(corners[0].p,corners[1].p));
  for(const a of sockets)for(const b of sockets){
    const line=sub(b,a);
    if(dot(line,line)>dot(run,run))run=line;
  }
  return {center,corners,run:unit(run)};
}

/** Only suspended decks restrict the floor within a cell. Check the same
 * outline that supplies the visible rail, even on a diagonal turn. */
export function bridgeFooting(grid:IslandGrid,plan:BridgePlan|undefined,tile:Tile,point:Vec2):boolean {
  const part=plan?.tiles.find(t=>t.id===tile.i);
  if(!part||part.kind==='end')return true;
  if(!part.walkable)return false;
  const {corners}=bridgeOutline(grid.cell(tile),part);
  // Grid picking can resolve a shared seam to either owner. Allow 1 mm
  // there, but reserve the physical half-width of each closed handrail.
  let onSeam=false;
  for(const [i,{p,open}] of corners.entries()){
    const edge=sub(corners[(i+1)%corners.length].p,p);
    const t=Math.max(0,Math.min(1,dot(sub(point,p),edge)/dot(edge,edge)));
    const distance=gap(point,offset(p,edge,t));
    if(!open&&distance<.035)return false;
    if(open&&distance<=.001)onSeam=true;
  }
  return onSeam||pointInPolygon(point,corners.map(v=>v.p));
}
