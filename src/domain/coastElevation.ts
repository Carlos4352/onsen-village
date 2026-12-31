import {cross,crossing,dot,gap,sub,unit,type GridCell,type IslandGrid} from './quadGrid';
import {same,variation} from './tilemap';
import type {Tile,Vec2} from './types';

// A terrace is measured from the station. Excavation is measured from its
// own terrace, so a high meadow is neither a hole nor pre-dug pool space.
export const terraceStepM=.8;

/** Each mouth is a complete C–M–C side of a dual parcel. The other
 * sides are retaining walls, even where their height tapers to zero. */
export interface Ramp {
  readonly tile:Tile;
  readonly low:Tile;
  readonly high:Tile;
  readonly bottom:number;
  readonly center:Vec2;
  readonly points:readonly Vec2[];
  readonly heights:readonly number[];
}

interface Relief {
  readonly elevations:readonly number[];
  readonly ramps?:readonly (Ramp|undefined)[];
}
interface WorkingSurface extends Relief {
  readonly holes:readonly (Tile & {height:number})[];
  readonly pools:readonly {shape:{cells:readonly Tile[]};surfaceY:number}[];
}

export function rampAt(view:Relief,tile?:Tile){
  return tile && view.ramps?.[tile.i];
}

export function baseY(view:Relief,tile?:Tile){
  if(!tile)return 0;
  const ramp=rampAt(view,tile);
  return ramp ? ramp.bottom+terraceStepM/2 : view.elevations[tile.i]??0;
}

/** Sample the same triangle fan used for the grass, picking and paving.
 * A distorted parcel's two mouths need not be parallel. */
export function groundY(view:Relief,tile:Tile|undefined,p:Vec2){
  const r=rampAt(view,tile);
  if(!r)return baseY(view,tile);
  const {center,points,heights,bottom}=r;
  const d=sub(p,center),middle=bottom+terraceStepM/2;
  for(let i=0;i<points.length;i++){
    const j=(i+1)%points.length;
    const a=sub(points[i],center),b=sub(points[j],center),det=cross(a,b);
    const u=cross(d,b)/det,v=cross(a,d)/det;
    if(u>=-1e-8&&v>=-1e-8){
      const y=middle+u*(heights[i]-middle)+v*(heights[j]-middle);
      return Math.max(bottom,Math.min(bottom+terraceStepM,y));
    }
  }
  return middle;
}

/** Adjacent tiles only. Construction, walking and guests share these ports. */
export function canCross(view:Relief,a:Tile,b:Tile){
  const ra=rampAt(view,a),rb=rampAt(view,b);
  if(ra)return same(ra.low,b)||same(ra.high,b);
  if(rb)return same(rb.low,a)||same(rb.high,a);
  return baseY(view,a)===baseY(view,b);
}

export function surfaceY(view:WorkingSurface,tile?:Tile,p?:Vec2){
  if(!tile)return 0;
  if(p&&rampAt(view,tile))return groundY(view,tile,p);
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

/** The starting lawn, the station approach and a low outlet to the coast
 * remain open. A headland and two shoulders frame the view from the pier. */
function landscape(grid:IslandGrid){
  const {station,survey,cells,width,depth,seed}=grid;
  const centre=survey[0];
  // Leave room for the starter bath and a separate low outlet to the sea.
  // Never route runoff through the train platform.
  const shores=cells.filter(q=>q.fan!.boundary&&gap(q.center,grid.center(station))>width*.25);
  const shore=shores.sort((a,b)=>gap(a.center,grid.center(centre))-gap(b.center,grid.center(centre)))[0];
  const lawn=distances(grid,survey);
  const valley=distances(grid,[...grid.stroke(station,centre),
    ...(shore?grid.stroke(centre,shore.id,t=>!same(t,station)):[])]);

  const shift=(name:string)=>variation(seed,'bluff/'+name)/0x100000000-.5;
  const west=width*(.33+.05*shift('west')),east=width*(.71+.05*shift('east'));
  const north=depth*(.665+.045*shift('north'));
  return cells.map(({id:{i},center:{x,z}})=>{
    const ridge=Math.max(west-x-.38*Math.abs(z-depth*.59),
      z-north-.19*Math.abs(x-width*.61),
      Math.min(2,x-east-.63*Math.abs(z-depth*.27)));
    return {ridge,protected:lawn[i]<=3||valley[i]<=2,keepFlat:lawn[i]<=2||valley[i]<=1};
  });
}

function regions(grid:IslandGrid,tiles:readonly Tile[]){
  const left=new Set(tiles.map(t=>t.i)),groups:Tile[][]=[];
  for(const start of tiles)if(left.delete(start.i)){
    const group=[start];
    for(const t of group)for(const n of grid.adjacent(t))if(left.delete(n.i))group.push(n);
    groups.push(group);
  }
  return groups;
}

export function slope(q:GridCell,low:Tile,high:Tile,bottom:number):Ramp{
  const {id:tile,points,center,sides}=q;
  const a=crossing(q,sides.indexOf(low)),b=crossing(q,sides.indexOf(high));
  const axis=sub(b,a);
  const heights=points.map((p,i)=>{
    const before=sides[(i+points.length-1)%points.length],after=sides[i];
    if(before===low||after===low)return bottom;
    if(before===high||after===high)return bottom+terraceStepM;
    const ratio=dot(sub(p,a),axis)/dot(axis,axis);
    return bottom+terraceStepM*Math.max(0,Math.min(1,ratio));
  });
  return Object.freeze({tile,low,high,bottom,center,points,heights:Object.freeze(heights)});
}

/** Lift each shelf as a whole, reserving a low flat approach and an
 * opposing high landing. Never strand a flat pocket behind a new cliff. */
export function islandRelief(grid:IslandGrid){
  if(!grid.primal)return {elevations:[],ramps:[]};
  const {cells,station}=grid,shape=landscape(grid);
  const elevations=Array<number>(cells.length).fill(0);
  const ramps=Array<Ramp|undefined>(cells.length).fill(undefined);
  const used=new Set<number>(),passes:Ramp[]=[];
  const flat=(t:Tile,y:number)=>!ramps[t.i]&&elevations[t.i]===y;
  const free=(q:GridCell)=>!q.indices.some(v=>used.has(v));
  const pier=grid.center(station);
  for(const bottom of [0,terraceStepM]){
    const top=bottom+terraceStepM;
    const lift=new Set(cells.filter(q=>flat(q.id,bottom)&&free(q)&&
      !shape[q.id.i].protected&&shape[q.id.i].ridge>=(bottom?3:0)&&
      grid.adjacent(q.id).every(t=>flat(t,bottom))).map(q=>q.id.i));
    // Keep the lower side of a shelf connected even on narrow peninsulas.
    for(const plain of regions(grid,cells.filter(q=>flat(q.id,bottom)).map(q=>q.id))){
      const rest=regions(grid,plain.filter(t=>!lift.has(t.i))).sort((a,b)=>b.length-a.length);
      if(!rest.length){for(const t of plain)lift.delete(t.i);continue;}
      for(const pocket of rest.slice(1)){
        for(const t of grid.stroke(pocket[0],rest[0][0],t=>flat(t,bottom)))lift.delete(t.i);
      }
    }
    const shelves=regions(grid,cells.filter(q=>lift.has(q.id.i)).map(q=>q.id))
      .filter(g=>g.length>=7).sort((a,b)=>b.length-a.length);
    for(const group of shelves)for(const t of group)elevations[t.i]=top;
    for(const group of shelves){
      const candidates=[];
      for(const high of group)for(const tile of grid.adjacent(high)){
        const q=grid.cell(tile);
        if(!flat(tile,bottom)||q.fan!.boundary||!free(q)||shape[tile.i].keepFlat)continue;
        const up=crossing(q,q.sides.indexOf(high)),axis=unit(sub(up,q.center));
        for(const low of grid.adjacent(tile)){
          if(!flat(low,bottom))continue;
          // Two mouths that share a corner cannot both meet level ground.
          if(q.sides.some((s,i)=>s===high&&
            (q.sides[(i+1)%q.sides.length]===low||q.sides.at(i-1)===low)))continue;
          const down=crossing(q,q.sides.indexOf(low)),direction=unit(sub(q.center,down));
          const alignment=dot(axis,direction);
          if(alignment<.55)continue;
          const facing=dot(axis,unit(sub(q.center,pier)));
          const outer=grid.cell(high).fan!.boundary||grid.cell(low).fan!.boundary;
          const score=2*alignment+gap(up,down)+.6*facing+(q.sides.length===8 ? .5 : 0)-(outer?1:0);
          candidates.push({q,low,high,score});
        }
      }
      let placed=0;
      for(const {q,low,high} of candidates.sort((a,b)=>b.score-a.score)){
        if(!free(q)||!flat(low,bottom)||passes.some(r=>gap(q.center,r.center)<(placed?4.6:2.3)))continue;
        // Removing the toe from the flat must leave all its former neighbours linked.
        const other=grid.adjacent(q.id).filter(t=>flat(t,bottom)&&t!==low);
        if(other.some(t=>!grid.stroke(low,t,u=>u!==q.id&&flat(u,bottom)).length))continue;
        const ramp=slope(q,low,high,bottom);
        ramps[q.id.i]=ramp;
        passes.push(ramp);
        for(const v of q.indices)used.add(v);
        if(++placed>=Math.min(5,Math.ceil(group.length/22)))break;
      }
      if(!placed)for(const t of group)elevations[t.i]=bottom;
    }
  }
  return {elevations:Object.freeze(elevations),ramps:Object.freeze(ramps)};
}

/** Low port elevation for each parcel. Flat legacy layouts have no relief. */
export function islandElevations(grid:IslandGrid):readonly number[]{
  return islandRelief(grid).elevations;
}
