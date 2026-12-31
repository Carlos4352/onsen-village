import type {CoastView} from '../../domain/coast';
import {baseY,rampAt} from '../../domain/coastElevation';
import {pointInPolygon} from '../../domain/geometry';
import {gap,offset,standingPoint,sub,type GridCell} from '../../domain/quadGrid';
import {variation} from '../../domain/tilemap';
import type {Vec2} from '../../domain/types';
import type {Batch,CoastAssets} from './coastAssets';
import {turfDrop} from './duoSurface';
import {shoreRails} from './duoShore';

type Plant=Vec2&{tile:number;model:'g01'|'g02'|'g03';y:number;scale:number;yaw:number};

// The pine has spreading roots about 40 cm from the trunk at full size.
// Move in from the rounded coast until the roots have level ground.
const rootRing=Array.from({length:12},(_,i)=>({x:Math.cos(i*Math.PI/6),z:Math.sin(i*Math.PI/6)}));
function treeBed(view:CoastView,q:GridCell,p:Vec2,radius:number){
  const h=baseY(view,q.id);
  const beds=[q.id,...view.grid.adjacent(q.id)]
    .filter(t=>!rampAt(view,t)&&baseY(view,t)===h)
    .map(t=>view.grid.cell(t))
    .map(c=>c.fan?.boundary?[...shoreRails(c).slice(1,-1).map(a=>a.at),...c.points.slice(1)]:c.points);
  for(const step of [0,.3,.6]){
    const at=offset(p,sub(p,q.center),step);
    if(pointInPolygon(at,q.points)&&rootRing.every(d=>{
      const tip=offset(at,d,radius);
      return beds.some(b=>pointInPolygon(tip,b));
    }))return at;
  }
}

/** Wild growth only. Keep trees on the outer lip, small flowers on inland
 * shoulders, and both ends of every pass clear. A player edit clears the
 * affected patch without re-rolling any of its neighbours. */
export function groveSites(view:CoastView):Plant[]{
  if(!view.ramps.length)return [];
  const {grid,seed}=view,sites:Plant[]=[];
  const clear=new Set<number>();
  for(const r of view.ramps)if(r){
    for(const t of [r.low,r.tile,r.high])clear.add(t.i);
  }
  const candidates=grid.cells.filter(q=>!clear.has(q.id.i)&&baseY(view,q.id)>0)
    .map(q=>({q,salt:variation(seed,'grove/'+q.id.i)})).sort((a,b)=>a.salt-b.salt);
  for(const {q,salt} of candidates){
    const outer=q.fan?.boundary;
    const h=baseY(view,q.id);
    const edge=q.sides.findIndex(t=>t&&!rampAt(view,t)&&baseY(view,t)<h);
    if(!outer&&(edge<0||salt%4!==0))continue;
    const p=standingPoint(q);
    const tree=outer&&salt%3!==0;
    const model=tree?(salt%5<3?'g01':'g03'):'g02';
    // Wild plants are walkable. Keep their crowns below normal eye level.
    const size=variation(salt,'size')/0x100000000;
    const scale=tree ? .65+.13*size : .66+.23*size;
    const at=tree?treeBed(view,q,p,(model==='g01' ? .4 : .21)*scale+.025):
      outer?p:offset(p,sub(q.points[edge],p),.38);
    if(!at)continue;
    if(sites.some(s=>gap(s,at)<(tree&&s.model!=='g02'?2.65:1.02)))continue;
    sites.push({...at,tile:q.id.i,model,scale,y:h-turfDrop+.02*scale,
      yaw:Math.PI*2*variation(salt,'yaw')/0x100000000});
  }
  const busy=new Set([...view.roads,...view.holes,...view.lamps,...view.buildings,
    ...view.pools.flatMap(p=>p.shape.cells)].map(t=>t.i));
  return sites.filter(p=>!busy.has(p.tile)&&!grid.adjacent(grid.cells[p.tile].id).some(t=>busy.has(t.i)));
}

export function plantGrove(view:CoastView,batch:Batch,kit:CoastAssets,clear?:ReadonlySet<number>){
  if(!kit.has('g01')||!kit.has('g02')||!kit.has('g03'))return;
  for(const {tile,model,x,y,z,scale,yaw} of groveSites(view)){
    if(!clear?.has(tile))batch.model(model,x,y,z,yaw,scale,scale,scale);
  }
}
