import {DualGrid} from './dualGrid';
import {polygonArea} from './geometry';
import {IslandGrid,QuadGrid,type GridCell,type QuadRules} from './quadGrid';
import {key} from './tilemap';
import type {Tile,Vec2} from './types';

/** One editable parcel per primal vertex, including clipped shoreline fans.
 * The stable tile ID is (vertex,0). Half-edges share point objects by
 * construction, so adjacency requires neither rounding nor proximity tests. */
export class DualIsland extends IslandGrid {
  readonly vertices:readonly Vec2[];
  readonly cells:readonly GridCell[];
  readonly width:number;
  readonly depth:number;
  readonly station:Tile;
  readonly survey:readonly Tile[];
  readonly stats:QuadGrid['stats'];

  constructor(override readonly primal:QuadGrid,surveySize:number,
    original?:Pick<IslandGrid,'station'|'survey'>&{cells?:readonly GridCell[]}){
    super(primal.seed);
    this.width=primal.width;this.depth=primal.depth;this.stats=primal.stats;
    const points:Vec2[]=[],ids=new Map<Vec2,number>();
    const index=(p:Vec2)=>{
      if(!ids.has(p))ids.set(p,points.push(p)-1);
      return ids.get(p)!;
    };
    const dual=new DualGrid(primal);
    const cells=dual.cells.map(fan=>{
      // Expanding the coast appends vertices. Keep every old landmark and
      // route referring to the same tile object as the rebuilt side table.
      const id=original?.cells?.[fan.vertex]?.id??{i:fan.vertex,j:0},indices=fan.points.map(index);
      const sides=Array<Tile|undefined>(indices.length).fill(undefined);
      const cell={id,fan,center:fan.center,points:fan.points,indices,sides,area:polygonArea(fan.points)};
      this.byId.set(key(id),cell);
      return cell;
    });
    const edges=new Map<number,{tile:number;side:number}>();
    for(const q of cells)q.indices.forEach((a,i)=>{
      const b=q.indices[(i+1)%q.indices.length],other=edges.get(b*points.length+a);
      if(other){
        q.sides[i]=cells[other.tile].id;
        cells[other.tile].sides[other.side]=q.id;
        edges.delete(b*points.length+a);
      }else edges.set(a*points.length+b,{tile:q.id.i,side:i});
    });
    if(edges.size!==dual.cells.filter(c=>c.boundary).length*2)throw Error('对偶地块共边不完整');
    this.vertices=points;this.cells=cells;
    const {station,survey}=original??this.landmarks(surveySize);
    this.station=station;this.survey=survey;
  }
}

export function coastGrid(seed:number,rules:QuadRules):IslandGrid {
  const primal=new QuadGrid(seed,rules);
  return rules.quality==='pole-aware-v1'?new DualIsland(primal,rules.surveySize):primal;
}
