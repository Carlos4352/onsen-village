import {gap,sub,type GridCell,type IslandGrid} from '../../domain/quadGrid';
import type {Vec2} from '../../domain/types';
import type {Surface} from './coastMasonry';
import {fitBend,port,type Port} from './duoCorner';

export const tideY=-.37;

/** Shoreline closure belongs to the clipped fan, never a synthetic neighbour.
 * The sea cutout and the wall base must use exactly the same plan view. */
export function shoreRails(q:GridCell):Port[] {
  const a=q.points.at(-1)!,p=q.center,b=q.points[1];
  const start=port(a,sub(p,a)),finish=port(b,sub(b,p));
  const curve=fitBend(start,p,finish,.28);
  return curve.length===2?[start,port(p,sub(b,a)),finish]:curve;
}

export function coastRing(grid:IslandGrid,ring:readonly Vec2[]) {
  if(!grid.primal)return ring;
  const bends=new Map<Vec2,Vec2[]>();
  for(const q of grid.cells)if(q.fan?.boundary)
    bends.set(q.center,shoreRails(q).slice(1,-1).map(p=>p.at));
  return ring.flatMap(p=>bends.get(p)??[p]);
}

/** A pit below the water plane exposes the section between the clipped
 * ocean and the dry ground. One flat quad per exposed shoreline segment. */
export function shoreBacking(surface:Surface,q:GridCell,h:number){
  if(h>=tideY)return;
  const rail=shoreRails(q);
  let distance=0;
  const points=rail.map(({at},i)=>{
    if(i)distance+=gap(rail[i-1].at,at);
    const u=(268+231*i/(rail.length-1))/512;
    const top=surface.vertex(at,tideY,0x92a890,u,419/512,1,distance,-tideY);
    const base=surface.vertex(at,h,0x636550,u,490/512,1,distance,-h);
    return {top,base};
  });
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    surface.quad(a.top,b.top,b.base,a.base);
  }
}
