import type {IslandGrid} from './quadGrid';
import {gap} from './quadGrid';
import {same,variation} from './tilemap';
import type {Tile,Vec2} from './types';

// A terrace is measured from the station. Excavation is measured from its
// own terrace, so a high meadow is neither a hole nor pre-dug pool space.
export const terraceStepM=.25;

interface Relief {
  readonly elevations:readonly number[];
}
interface WorkingSurface extends Relief {
  readonly holes:readonly (Tile & {height:number})[];
  readonly pools:readonly {shape:{cells:readonly Tile[]};surfaceY:number}[];
}

export function baseY(view:Relief,tile?:Tile){
  return tile ? view.elevations[tile.i]??0 : 0;
}

export function surfaceY(view:WorkingSurface,tile?:Tile){
  if(!tile)return 0;
  const pool=view.pools.find(p=>p.shape.cells.some(t=>same(t,tile)));
  return pool?.surfaceY??baseY(view,tile)+(view.holes.find(h=>same(h,tile))?.height??0);
}

// Distances on the actual shared-edge graph. A split edge counts once.
function distances(grid:IslandGrid,starts:readonly Tile[]){
  const distance=Array<number>(grid.cells.length).fill(Infinity);
  const queue:Tile[]=[];
  for(const t of starts)if(distance[t.i]!==0){
    distance[t.i]=0;
    queue.push(t);
  }
  for(const t of queue)for(const next of grid.adjacent(t)){
    if(distance[next.i]!==Infinity)continue;
    distance[next.i]=distance[t.i]+1;
    queue.push(next);
  }
  return distance;
}

/** Natural ground in metres, indexed by dual parcel id. No saved commands
 * or edits are involved. The old four-corner tools use an empty, flat map. */
export function islandElevations(grid:IslandGrid):readonly number[]{
  if(!grid.primal)return [];
  const {station,survey,cells,width,depth,seed}=grid;
  const centre=survey[0];
  // Leave room for the starter bath and a separate low outlet to the sea.
  // Never route runoff through the train platform.
  const shores=cells.filter(q=>q.fan!.boundary&&gap(q.center,grid.center(station))>width*.25);
  const shore=shores.sort((a,b)=>gap(a.center,grid.center(centre))-gap(b.center,grid.center(centre)))[0];
  const lawn=distances(grid,survey);
  const valley=distances(grid,[...grid.stroke(station,centre),
    ...(shore?grid.stroke(centre,shore.id,t=>!same(t,station)):[])]);

  // Broad, asymmetric crests leave level ground for gardens at the top.
  // Distance changes by at most one on an edge. Taking the min or max of
  // these fields preserves that bound even where two hills meet.
  const inland=cells.filter(q=>!q.fan!.boundary);
  const anchor=(name:string,x:number,z:number)=>{
    const jitter=(axis:string)=>variation(seed,'ridge/'+name+axis)/0x100000000-.5;
    const point:Vec2={x:width*(x+jitter('x')*.12),z:depth*(z+jitter('z')*.12)};
    return inland.reduce((a,b)=>gap(a.center,point)<gap(b.center,point)?a:b).id;
  };
  const ridge=(name:string,x:number,z:number,endX:number,endZ:number)=>
    distances(grid,grid.stroke(anchor(name+'A',x,z),anchor(name+'B',endX,endZ)));
  const west=ridge('west',.15,.58,.31,.78);
  const headland=ridge('headland',.62,.86,.84,.71);
  const east=ridge('east',.8,.27,.89,.34);
  return Object.freeze(cells.map(({id:{i}})=>{
    const crest=Math.max(Math.min(6,10-west[i]),Math.min(3,7-headland[i]),Math.min(2,6-east[i]));
    return terraceStepM*Math.max(0,Math.min(lawn[i]-4,valley[i]-2,crest));
  }));
}
