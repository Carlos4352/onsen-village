import type { Tile,Vec2 } from './types';

export const key = ({i,j}:Tile) => i + ',' + j;
export const same = (a:Tile,b:Tile) => a.i === b.i && a.j === b.j;
export type CornerKind='straight'|'concave'|'convex';

export interface BankEdge {
  readonly id:string;
  readonly start:Vec2;
  readonly end:Vec2;
  readonly water:Tile;
  readonly dry:Tile;
  readonly corner:CornerKind;
  readonly variant:number;
}
export interface BankLoop {
  readonly edges:readonly BankEdge[];
  readonly vertices:readonly Vec2[];
  readonly signedArea:number;
}
/** The two exterior sides become one diagonal. turn selects the wet right angle.
 * Cells still reserve a whole construction site even when only half is water. */
export type PoolCut=Readonly<Tile & {turn:number}>;
export interface Footprint {
  readonly cells:readonly Tile[];
  readonly cuts?:readonly PoolCut[];
  readonly areaM2:number;
  readonly perimeterM:number;
  readonly outer:BankLoop;
  readonly islands:readonly BankLoop[];
}
export type ShapeError = 'EMPTY'|'INVALID_CELL'|'DISCONNECTED'|'PINCH';

// Stable per-edge noise. Neither discovery order nor a loop's first vertex is an ID.
export function variation(seed:number,id:string) {
  let h=seed|0;
  for (let n=0;n<id.length;n++) h=Math.imul(h^id.charCodeAt(n),16777619);
  h=Math.imul(h^(h>>>16),0x7feb352d);
  return (h^(h>>>15))>>>0;
}

export function tangent(edge:BankEdge):Vec2 {
  const dx=edge.end.x-edge.start.x, dz=edge.end.z-edge.start.z;
  const length=Math.hypot(dx,dz);
  return {x:dx/length,z:dz/length};
}
export type Joint = 'single'|'end'|'line'|'bend'|'tee'|'cross';
export function jointKind(mask:number):Joint {
  return mask===0?'single':mask===15?'cross':(mask & (mask-1))===0?'end':
    mask===5||mask===10?'line':[7,11,13,14].includes(mask)?'tee':'bend';
}

// Shortest path through placed road tiles only. Stable tie breaking in face-edge order.
export function roadRoute<E extends BankEdge=BankEdge>(station:Tile,roads:ReadonlySet<string>,doors:readonly E[],adjacent:(t:Tile)=>Tile[]) {
  const exits=new Map<string,E>();
  for (const e of doors) if (!exits.has(key(e.dry))) exits.set(key(e.dry),e);
  if (!roads.has(key(station))) return;
  const queue=[station], back=new Map<string,Tile|null>([[key(station),null]]);
  for (let n=0;n<queue.length;n++) {
    const t=queue[n],door=exits.get(key(t));
    if (door) {
      const path:Tile[]=[];
      for(let p:Tile|null=t;p;p=back.get(key(p))!) path.push(p);
      return {path:path.reverse(),door};
    }
    for(const p of adjacent(t)) if(roads.has(key(p))&&!back.has(key(p))) {
      queue.push(p);back.set(key(p),t);
    }
  }
}
