import {DualIsland} from './dualIsland';
import {crossing,dot,gap,IslandGrid,mid,offset,sub,unit,type GridCell} from './quadGrid';
import {key} from './tilemap';
import {canCross,rampAt,slope,terraceStepM,type Ramp} from './coastElevation';
import {bridgeCrossing} from './islandWorks';
import {bridgePlan} from './tileBridge';
import {intersects,polygonArea} from './geometry';
import type {CoastView} from './coast';
import type {Tile,Vec2} from './types';

export const districts={vale:'雾谷',maple:'枫坡'} as const;
export const landPrice=600;
export type District=keyof typeof districts;
export type DistrictRecord={kind:District;from:number;to:number;bridge:readonly number[];channel:readonly number[];outlet:number};
export type LandOrder={kind:'land';district:District;head:number}|{kind:'grade';tiles:readonly number[]};
type Mouth={a:number;b:number;start:Vec2;end:Vec2};
type Join={vertices:Vec2[];faces:number[][];index:(row:number,col:number)=>number};

/** Append primal faces on one vacant coastline side. Old anchor indices stay
 * stable; only the two previously empty terminal fans gain a sector. */
class ExtendedMesh extends IslandGrid {
  readonly vertices:Vec2[];
  readonly cells:GridCell[];
  readonly stats:IslandGrid['stats'];
  readonly width:number;
  readonly depth:number;
  readonly survey:readonly Tile[];
  readonly station:Tile;
  constructor(base:IslandGrid,{vertices,faces}:Join){
    super(base.seed);
    this.width=base.width;this.depth=base.depth;this.survey=base.survey;this.station=base.station;
    this.vertices=vertices;
    const data=[...base.cells.map(q=>({id:q.id,indices:q.indices,center:q.center})),
      ...faces.map((indices,i)=>({id:{i:base.cells.length+i,j:0},indices,
        center:mid(mid(vertices[indices[0]],vertices[indices[2]]),mid(vertices[indices[1]],vertices[indices[3]]))}))];
    const ends=data.map(q=>Array<Tile|undefined>(q.indices.length).fill(undefined));
    const edges=new Map<number,[number,number]>();
    this.cells=data.map(({id,indices,center},i)=>{
      const points=indices.map(n=>vertices[n]);
      indices.forEach((a,j)=>{
        const b=indices[(j+1)%indices.length],other=edges.get(b*vertices.length+a);
        if(other){
          ends[i][j]=data[other[0]].id;ends[other[0]][other[1]]=id;edges.delete(b*vertices.length+a);
        }else edges.set(a*vertices.length+b,[i,j]);
      });
      const cell={id,points,indices,center,sides:ends[i],area:polygonArea(points)};
      this.byId.set(key(id),cell);
      return cell;
    });
    this.stats={...base.stats,quads:this.cells.length};
  }
}
function shore(grid:IslandGrid):Mouth[]{
  return grid.cells.flatMap(q=>q.sides.flatMap((next,i)=>{
    const j=(i+1)%q.indices.length;
    return next?[]:[{a:q.indices[i],b:q.indices[j],start:q.points[i],end:q.points[j]}];
  }));
}

function patch(base:IslandGrid,m:Mouth,coast:readonly Mouth[],kind:District){
  const along=unit(sub(m.end,m.start)),out={x:along.z,z:-along.x},center=mid(m.start,m.end);
  const vertices=base.vertices.slice(),faces:number[][]=[],rows=[new Map([[0,m.a],[1,m.b]])];
  const index=(r:number,k:number)=>rows[r].get(k)!;
  const span=[0,0,1,2,2,2,1];
  for(let r=1;r<=6;r++){
    const row=new Map<number,number>();
    rows.push(row);
    for(let k=-span[r];k<=span[r]+1;k++){
      const curve=kind==='vale'?Math.sin((r-1)*.77)*.52:0;
      const width=r===1?1.72:1.46;
      const u=(k-.5)*width+curve,v=r*1.32+(r>2?.075*Math.sin(k*2.1+r*.9):0);
      const p=offset(offset(center,out,v),along,u);
      if(p.z<1.35||base.at(p))return;
      row.set(k,vertices.push(p)-1);
    }
    const count=Math.min(span[r-1],span[r]);
    for(let k=-count;k<=count;k++){
      const face=[index(r-1,k+1),index(r-1,k),index(r,k),index(r,k+1)];
      for(let i=0;i<4;i++){
        const a=face[i],b=face[(i+1)%4];
        if(coast.some(e=>e.a!==a&&e.a!==b&&e.b!==a&&e.b!==b&&intersects(vertices[a],vertices[b],e.start,e.end)))return;
      }
      faces.push(face);
    }
  }
  return {vertices,faces,index};
}

function dryAccess(v:CoastView,skip:ReadonlySet<number>=new Set()){
  const blocked=new Set([...v.buildings,...v.lamps,...v.pools.flatMap(p=>p.shape.cells),
    ...v.holes.filter(t=>!v.bridges?.tiles.some(b=>b.id===t.i&&b.walkable))].map(t=>t.i));
  const seen=new Set([v.station.i]);
  for(const i of seen){
    const from=v.grid.cells[i].id;
    for(const t of v.grid.adjacent(from))if(!seen.has(t.i)&&!skip.has(t.i)&&!blocked.has(t.i)&&
      canCross(v,from,t)&&bridgeCrossing(v.bridges,from,t))seen.add(t.i);
  }
  return seen;
}

function clear(v:CoastView){
  const used=new Set([...v.roads,...v.buildings,...v.lamps,...v.pools.flatMap(p=>p.shape.cells),
    ...v.holes,...v.pools.flatMap(p=>p.door?[p.door.dry]:[])].map(t=>t.i));
  for(const p of v.supply?.lines??[])for(const i of p.path)used.add(i);
  for(const i of v.bridges?.ids??[])used.add(i);
  for(const t of v.waterway?.cells??[])used.add(t.id);
  if(v.supply?.candidate)used.add(v.supply.candidate.id);
  for(const r of v.ramps)if(r)for(const t of [r.tile,r.low,r.high])used.add(t.i);
  return used;
}

/** No mutation or spending during a quote. The domain replays the search at
 * confirmation so a changed gate, bank or occupied landing cannot be bought. */
export function landOffer(v:CoastView&{districts?:readonly DistrictRecord[]},kind:District){
  const base=v.grid.primal;
  if(!base||!Object.hasOwn(districts,kind)||v.districts?.some(d=>d.kind===kind))return;
  const baseCount=v.districts?.[0]?.from??v.grid.cells.length,side=kind==='vale'?-1:1;
  const coast=shore(base),used=clear(v),walk=dryAccess(v);
  const rank=(m:Mouth)=>{
    const p=mid(m.start,m.end),n=unit(sub(m.end,m.start));
    return side*(p.x-base.width/2)+side*n.z*5-Math.abs(p.z-base.depth*.54)*.22-2*(v.elevations[m.a]??0);
  };
  for(const m of [...coast].sort((x,y)=>rank(y)-rank(x))){
    const {a,b}=m;
    if(a>=baseCount||b>=baseCount||used.has(a)||used.has(b)||!walk.has(a)||!walk.has(b))continue;
    const y=v.elevations[a]??0;
    if(y!==(v.elevations[b]??0)||Math.min(m.start.z,m.end.z)<2||gap(m.start,m.end)<.79)continue;
    if((m.end.z-m.start.z)*side<.22)continue;
    const piece=patch(base,m,coast,kind);
    if(!piece)continue;
    const grid=new DualIsland(new ExtendedMesh(base,piece),v.survey.length,v.grid);
    const first=v.grid.cells.length,idx=piece.index;
    const levels=Array.from({length:grid.cells.length},(_,i)=>i<first?v.elevations[i]??0:y);
    // Rebuilding the dual mesh creates new shared edge midpoints. Rebind
    // all earlier slopes so their fan and the terrain share vertex objects.
    const ramps=grid.cells.map(q=>{
      const r=v.ramps[q.id.i];
      return r&&slope(q,r.low,r.high,r.bottom);
    });
    if(kind==='maple'){
      for(let k=-2;k<=3;k++)levels[idx(5,k)]=y+terraceStepM;
      for(let k=-1;k<=2;k++)levels[idx(6,k)]=y+terraceStepM;
      const toe=grid.cells[idx(4,0)];
      ramps[toe.id.i]=slope(toe,grid.cells[idx(3,0)].id,grid.cells[idx(5,0)].id,y);
    }
    const bridge=[a,idx(1,0),idx(2,0)],channel=[idx(1,0),idx(1,1)];
    const deck=bridgePlan(grid,bridge,i=>({kind:channel.includes(i)?'gap':'land',y:levels[i]}));
    if(!deck.complete||!grid.trace(grid.cells.map(q=>q.id)).ok)continue;
    const plot:DistrictRecord={kind,bridge,channel,from:first,to:grid.cells.length-1,outlet:idx(3,3)};
    const available=grid.cells.filter(q=>q.id.i>=first&&!channel.includes(q.id.i)&&!bridge.includes(q.id.i)&&!ramps[q.id.i]);
    if(!available.some(q=>q.area>1.4))continue;
    return {plot,available:available.length,grid,elevations:Object.freeze(levels),ramps:Object.freeze(ramps)};
  }
}

/** Each new slope must have two opposing, flat mouths and preserve all of
 * the old foot network even if the slope itself were closed. */
export function grading(v:CoastView){
  const used=clear(v),before=dryAccess(v),picked:Ramp[]=[],removed=new Set<number>();
  const shares=new Set<number>();
  for(const h of v.holes)for(const n of v.grid.adjacent(h))used.add(n.i);
  for(const ramp of v.ramps)if(ramp)for(const index of v.grid.cell(ramp.tile).indices)shares.add(index);
  for(const q of v.grid.cells){
    const id=q.id.i;
    if(used.has(id)||q.fan?.boundary||q.indices.some(i=>shares.has(i))||!before.has(id))continue;
    const flat=v.grid.adjacent(q.id).filter(t=>!used.has(t.i)&&!rampAt(v,t)&&before.has(t.i));
    const bottom=v.elevations[id];
    const lows=flat.filter(t=>v.elevations[t.i]===bottom);
    const highs=flat.filter(t=>Math.abs(v.elevations[t.i]-bottom-terraceStepM)<1e-6);
    const mouth=(t:Tile)=>unit(sub(crossing(q,q.sides.indexOf(t)),q.center));
    const pair=highs.flatMap(high=>lows.map(low=>({low,high,d:dot(mouth(low),mouth(high))})))
      .filter(({low,high,d})=>d<-.61&&!q.sides.some((s,i)=>s===high&&
        (q.sides[(i+1)%q.sides.length]===low||q.sides.at(i-1)===low))).sort((a,b)=>a.d-b.d)[0];
    if(!pair)continue;
    removed.add(id);
    if(dryAccess(v,removed).size+removed.size<before.size){removed.delete(id);continue;}
    picked.push(slope(q,pair.low,pair.high,bottom));
    for(const i of q.indices)shares.add(i);
    for(const t of [pair.low,pair.high,q.id])used.add(t.i);
    if(picked.length===3)break;
  }
  return picked;
}
