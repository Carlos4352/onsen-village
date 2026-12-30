import {mid,type IslandGrid} from './quadGrid';
import {key} from './tilemap';
import type {Tile,Vec2} from './types';

export type DualState='land'|'dug'|'pool'|'road';
export type DualKind='grass'|'earth'|'road'|'water'|'tip'|'bank'|'inlet'|'split';
export interface DualSector {
  readonly tile:Tile;
  readonly corner:number;
  /** Same positive winding as the primal face; midpoint objects are welded. */
  readonly points:readonly Vec2[];
  /** Outer edge indices in an editable fan. -1 denotes an internal spoke. */
  readonly rim?:readonly number[];
}
export interface DualCell {
  readonly vertex:number;
  readonly center:Vec2;
  readonly boundary:boolean;
  readonly sectors:readonly DualSector[];
  /** Ordered, implicitly closed outer contour, without a repeated endpoint. */
  readonly points:readonly Vec2[];
}
export interface DualTile extends DualCell {
  readonly states:readonly DualState[];
  readonly poolMask:number;
  readonly dugMask:number;
  readonly roadMask:number;
  readonly kind:DualKind;
}

function kind(states:readonly DualState[],boundary:boolean):DualKind {
  const wet=states.map(s=>s==='pool'),count=wet.filter(Boolean).length;
  if(!count)return states.includes('dug')?'earth':states.includes('road')?'road':'grass';
  if(!boundary&&count===states.length)return 'water';
  // Outside an open fan is dry. Its endpoints must never join across the void.
  const runs=wet.reduce((n,w,i)=>n+Number(w&&!(i?wet[i-1]:!boundary&&wet.at(-1))),0);
  if(runs>1)return 'split';
  if(count===1)return 'tip';
  if(!boundary&&count===states.length-1)return 'inlet';
  return 'bank';
}

function resolveCell(cell:DualCell,values:DualState[]):DualTile {
  const states=Object.freeze(values);
  const mask=(state:DualState)=>states.reduce((m,s,i)=>m|(s===state?1<<i:0),0);
  return Object.freeze({...cell,states,poolMask:mask('pool'),dugMask:mask('dug'),
    roadMask:mask('road'),kind:kind(states,cell.boundary)});
}

/** Barycentric dual of the actual quad complex. Construct once per map.
 * Example: new DualGrid(grid).resolve(t => built.has(key(t)) ? 'pool' : 'land').
 */
export class DualGrid {
  readonly cells:readonly DualCell[];
  private readonly byTile=new Map<string,readonly DualCell[]>();

  constructor(grid:IslandGrid,layout:'parcels'|'junctions'='parcels') {
    if(grid.primal){
      if(layout==='junctions'){
        // Turn each existing corner sector around. Four sectors now meet
        // at a primal centre, so cuts, soil walls and road shoulders can
        // read neighbouring parcels without inventing a third subdivision.
        const groups=new Map<string,DualSector[]>();
        for(const q of grid.cells){
          const fan=q.fan!;
          fan.sectors.forEach(({tile,corner,points:[p,m,c,n]},i)=>{
            const first=2*i+Number(fan.boundary),last=i===fan.sectors.length-1;
            const rim=[first+1,fan.boundary&&last?first+2:-1,fan.boundary&&!i?0:-1,first];
            const id=key(tile),group=groups.get(id)??[];
            group[corner]=Object.freeze({tile:q.id,corner,points:Object.freeze([c,n,p,m]),rim:Object.freeze(rim)});
            groups.set(id,group);
          });
        }
        const incidence=new Map<string,DualCell[]>();
        this.cells=Object.freeze(grid.primal.cells.map((q,vertex)=>{
          const sectors=Object.freeze(groups.get(key(q.id))!);
          const cell=Object.freeze({vertex,center:q.center,points:q.points,boundary:false,sectors});
          for(const s of sectors){
            const id=key(s.tile),fans=incidence.get(id)??[];
            fans.push(cell);incidence.set(id,fans);
          }
          return cell;
        }));
        for(const [id,fans] of incidence)this.byTile.set(id,Object.freeze(fans));
      }else{
        // A single journal entry owns the full fan, at any valence.
        this.cells=Object.freeze(grid.cells.map(q=>{
          const fan=q.fan!;
          const sectors=Object.freeze(fan.sectors.map(s=>Object.freeze({...s,tile:q.id})));
          const cell=Object.freeze({...fan,sectors});
          this.byTile.set(key(q.id),Object.freeze([cell]));
          return cell;
        }));
      }
      return;
    }
    const edges=new Map<string,Vec2>();
    const midpoint=(a:number,b:number)=>{
      const id=Math.min(a,b)+'/'+Math.max(a,b);
      let p=edges.get(id);
      if(!p){p=Object.freeze(mid(grid.vertices[a],grid.vertices[b]));edges.set(id,p);}
      return p;
    };
    const fans=grid.vertices.map(()=>[] as {sector:DualSector;next:number;prev:number;open:boolean}[]);
    for(const q of grid.cells)q.indices.forEach((v,corner)=>{
      const next=q.indices[(corner+1)%q.indices.length];
      const prev=q.indices[(corner+q.indices.length-1)%q.indices.length];
      const sector=Object.freeze({tile:q.id,corner,points:Object.freeze([
        grid.vertices[v],midpoint(v,next),q.center,midpoint(prev,v),
      ])});
      fans[v].push({sector,next,prev,open:q.sides[corner]===undefined});
    });
    this.cells=Object.freeze(fans.map((fan,vertex):DualCell=>{
      // Advance through shared edges, rather than angle sorting (which can hide gaps).
      const boundary=fan.some(s=>s.open);
      const start=fan.find(s=>s.open)??fan[0];
      const ordered:typeof fan=[];
      let here:typeof start|undefined=start;
      while(here&&!ordered.includes(here)){
        ordered.push(here);
        const prev:number=here.prev;
        here=fan.find(s=>s.next===prev);
      }
      if(ordered.length!==fan.length)throw Error('对偶网格邻接面不连续');
      const sectors=Object.freeze(ordered.map(s=>s.sector));
      const points:Vec2[]=boundary?[grid.vertices[vertex]]:[];
      for(const s of sectors)points.push(s.points[1],s.points[2]);
      if(boundary)points.push(sectors[sectors.length-1].points[3]);
      return Object.freeze({vertex,center:grid.vertices[vertex],boundary,sectors,points:Object.freeze(points)});
    }));
    for(const q of grid.cells)this.byTile.set(key(q.id),Object.freeze(q.indices.map(v=>this.cells[v])));
  }

  around(tile:Tile):readonly DualCell[] {
    const cells=this.byTile.get(key(tile));
    if(!cells)throw Error('地格不存在');
    return cells;
  }

  resolve(read:(tile:Tile)=>DualState):readonly DualTile[] {
    // Read each primal state once, keeping all sectors of a face consistent.
    const statesByTile=new Map<string,DualState>();
    for(const cell of this.cells)for(const sector of cell.sectors){
      const id=key(sector.tile);
      if(!statesByTile.has(id))statesByTile.set(id,read(sector.tile));
    }
    return Object.freeze(this.cells.map(c=>resolveCell(c,c.sectors.map(s=>statesByTile.get(key(s.tile))!))));
  }

  /** Re-evaluate only touched junctions. Several edits can share a vertex or
   * cancel out before the next snapshot (drag strokes and save replay). */
  update(previous:readonly DualTile[],edits:Iterable<Tile>,read:(tile:Tile)=>DualState):readonly DualTile[]{
    const changed=new Map<string,DualState>(),dirty=new Set<DualCell>();
    for(const tile of edits){
      const id=key(tile);
      if(changed.has(id))continue;
      for(const cell of this.around(tile))dirty.add(cell);
      changed.set(id,read(tile));
    }
    let next:DualTile[]|undefined;
    for(const cell of dirty){
      const old=previous[cell.vertex];
      if(old?.sectors!==cell.sectors)throw Error('对偶贴块与当前地图不匹配');
      const states=cell.sectors.map((s,i)=>changed.get(key(s.tile))??old.states[i]);
      if(states.every((s,i)=>s===old.states[i]))continue;
      next??=previous.slice();
      next[cell.vertex]=resolveCell(cell,states);
    }
    return next?Object.freeze(next):previous;
  }
}
