import {intersects,pointInPolygon} from './geometry';
import {mapSweep,turnSegments} from './quadCage';
import {fitBanks,type Landing,type Piece} from './quadFit';
import {cross,dot,gap,normal,offset,sub,unit} from './quadGrid';
import {tangent,type Footprint} from './tilemap';
import {clamp,type Vec2} from './types';
import {patchCount,type DirtPatch,type MaintenanceRules} from './coastStains';

type Mark=Omit<DirtPatch,'layers'|'id'>;
type Segment=readonly [Vec2,Vec2];
export interface WashFloor {
  readonly shape:Footprint;
  readonly wall:readonly Segment[];
  readonly bins:ReadonlyMap<string,readonly Segment[]>;
  readonly radius:number;
  readonly reach:number;
  readonly landing:Vec2;
  readonly axis:Vec2;
}
export interface BathAccess {
  readonly foot:Vec2;
  readonly floor:WashFloor;
  readonly spots:readonly Mark[];
  readonly nodes:readonly Vec2[];
  readonly parent:readonly number[];
}

function distance2(p:Vec2,a:Vec2,b:Vec2){
  const x=b.x-a.x,z=b.z-a.z,dx=p.x-a.x,dz=p.z-a.z;
  const t=clamp((dx*x+dz*z)/(x*x+z*z||1),0,1);
  return (dx-t*x)**2+(dz-t*z)**2;
}

// A flood step is short. A chord beyond the disk + one step cannot be hit.
const stride=.15;
function wallBins(wall:readonly Segment[],radius:number){
  const bins=new Map<string,Segment[]>(),pad=radius+stride+1e-8;
  for(const edge of wall){
    const [a,b]=edge;
    for(let x=Math.floor(Math.min(a.x,b.x)-pad);x<=Math.floor(Math.max(a.x,b.x)+pad);x++)
      for(let z=Math.floor(Math.min(a.z,b.z)-pad);z<=Math.floor(Math.max(a.z,b.z)+pad);z++){
        const id=x+','+z;
        if(!bins.has(id))bins.set(id,[]);
        bins.get(id)!.push(edge);
      }
  }
  return bins;
}
const nearby=(f:WashFloor,p:Vec2)=>f.bins.get(Math.floor(p.x)+','+Math.floor(p.z))??[];
function onStairs(f:WashFloor,p:Vec2){
  const to=sub(p,f.landing),depth=dot(to,f.axis);
  return depth>=-.02&&depth<.43&&Math.abs(cross(f.axis,to))<.405;
}

/** Stand on the lined bottom even when the waterline is higher. Step down
 * from the lip over one foot radius, or follow the longer ladder treads. */
export function bathFootHeight(f:WashFloor,p:Vec2,baseY:number){
  const local=sub(p,f.landing),depth=dot(local,f.axis);
  const steps=Math.abs(cross(local,f.axis))<.36&&depth>=-.02&&depth<.55;
  let distance=f.radius;
  for(const [a,b] of nearby(f,p))distance=Math.min(distance,Math.sqrt(distance2(p,a,b)));
  const t=steps?clamp(depth/.55,0,1):distance/f.radius;
  return baseY-.5*t*t*(3-2*t);
}

/** The walkable disk and the brush both use the actual swept stone chords.
 * Keep the original island holes too, including concave or split shorelines. */
export function washStanding(f:WashFloor,p:Vec2){
  const {shape,radius}=f;
  if(!pointInPolygon(p,shape.outer.vertices)||shape.islands.some(i=>pointInPolygon(p,i.vertices)))return false;
  return !onStairs(f,p)&&!nearby(f,p).some(([a,b])=>distance2(p,a,b)<radius*radius-1e-9);
}
function clear(wall:readonly Segment[],a:Vec2,b:Vec2){
  return !wall.some(([u,v])=>intersects(a,b,u,v));
}
export function washWalk(f:WashFloor,a:Vec2,b:Vec2){
  return washStanding(f,b)&&walkBetween(f,a,b);
}
function walkBetween(f:WashFloor,a:Vec2,b:Vec2){
  const length=gap(a,b),wall=length<=stride+1e-8?nearby(f,b):f.wall;
  // Neither a long E step nor a frame skip may cut a corner.
  if((length>=f.radius&&!clear(wall,a,b))||wall.some(([u])=>distance2(u,a,b)<f.radius*f.radius-1e-9))return false;
  const steps=Math.ceil(length/.055),d=sub(b,a);
  for(let i=1;i<steps;i++)if(onStairs(f,offset(a,d,i/steps)))return false;
  return true;
}
export function brushReach(f:WashFloor,from:Vec2,at:Vec2,y:number,baseY:number){
  // The working hand is 0.90 m above the empty floor, below the camera.
  if(Math.hypot(gap(from,at),baseY+.40-y)>f.reach+1e-6)return '离污迹太远，按 E 走近';
  if(!clear(f.wall,from,at))return '池壁挡住了刷子，按 E 绕到污迹前';
  // The two uprights on A05 stand at ±0.352, 0.438 m past the landing.
  const front=offset(f.landing,f.axis,.438);
  for(const x of [-.352,.352]){
    const rail=offset(front,normal(f.axis),x);
    if(distance2(rail,from,at)<.045**2)return '扶手挡住了刷子，按 E 绕到污迹前';
  }
}
function sample(piece:Piece){
  const n=piece.corner?turnSegments:1;
  return Array.from({length:n+1},(_,i)=>mapSweep(piece,i/n,0));
}

/** Flood out from the foot. Every generated stand has a reversible path to
 * this ladder. The graph is private to this pool and need not be serialised. */
function reachable(f:WashFloor,foot:Vec2){
  const nodes=[foot],parent=[-1],coords=[[0,0]],visited=new Set(['0,0']);
  for(let i=0;i<nodes.length;i++){
    const [x,z]=coords[i];
    for(const [a,b] of [[x+1,z],[x,z+1],[x-1,z],[x,z-1]]){
      const k=a+','+b;
      if(visited.has(k))continue;
      const p={x:foot.x+stride*a,z:foot.z+stride*b};
      if(!washStanding(f,p)){visited.add(k);continue;}
      if(!walkBetween(f,nodes[i],p))continue;
      visited.add(k);coords.push([a,b]);nodes.push(p);parent.push(i);
    }
  }
  return {nodes,parent};
}

export function washPath(access:BathAccess,from:Vec2,to:Vec2){
  const {nodes,parent,floor}=access;
  if(washWalk(floor,from,to))return [to];
  const dest=nodes.indexOf(to);
  if(dest<0)return;
  const branch:Vec2[]=[];
  for(let i=dest;i>=0;i=parent[i]){
    if(washWalk(floor,from,nodes[i]))return [nodes[i],...branch.reverse()];
    branch.push(nodes[i]);
  }
  // Manual movement may have gone past a bend on another branch.
  let start=-1,best=Infinity;
  for(let i=0;i<nodes.length;i++){
    const d=gap(from,nodes[i]);
    if(d<best&&washWalk(floor,from,nodes[i])){best=d;start=i;}
  }
  if(start<0)return;
  const head:Vec2[]=[];
  for(let i=start;i>=0;i=parent[i]){
    const turn=branch.indexOf(nodes[i]);
    if(turn>=0)return [...head,...branch.slice(0,turn+1).reverse()];
    head.push(nodes[i]);
  }
}

function ribbon(points:Vec2[],half:number){
  const lengths=[0];
  for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+gap(points[i-1],points[i]));
  const center=lengths.at(-1)!/2;
  if(center<half)return;
  return Array.from({length:17},(_,i)=>{
    const d=center+half*(i/8-1);
    const j=clamp(lengths.findIndex(t=>t>=d),1,points.length-1);
    const a=points[j-1],b=points[j],dir=unit(sub(b,a));
    return offset(offset(a,dir,d-lengths[j-1]),normal(dir),.006);
  });
}
function findStand(f:WashFloor,nodes:Vec2[],point:Vec2,y:number,ends?:Segment){
  let stand:Vec2|undefined,best=Infinity;
  for(const node of nodes){
    const d=gap(node,point);
    if(d<.25||d>f.reach)continue;
    const score=Math.abs(d-.87)+.1*gap(node,nodes[0]);
    if(score>=best||brushReach(f,node,point,y,0))continue;
    if(ends&&ends.some(p=>brushReach(f,node,p,y,0)))continue;
    stand=node;best=score;
  }
  return stand;
}

export function planBathAccess(shape:Footprint,door:Landing,r:MaintenanceRules):BathAccess|undefined {
  const pieces=fitBanks(shape,door);
  const runs=pieces.map(piece=>({piece,points:sample(piece)}));
  const wall=runs.flatMap(({points})=>points.slice(1).map((p,i)=>[points[i],p] as const));
  const axis=normal(tangent(door));
  const floor:WashFloor={shape,wall,bins:wallBins(wall,r.avatarRadiusM),radius:r.avatarRadiusM,
    reach:r.brushReachM,landing:door.slot,axis};
  const foot=[.78,.69,.6,.51,.45].map(d=>offset(door.slot,axis,d)).find(p=>washStanding(floor,p));
  if(!foot)return;
  const {nodes,parent}=reachable(floor,foot);
  const spots:Mark[]=[];
  // Place the first floor mark beyond the last tread, then a waterline and
  // an actual return. A stable enumeration avoids flicker on reload.
  const targets=nodes.filter(p=>dot(sub(p,door.slot),axis)>.68||Math.abs(cross(axis,sub(p,door.slot)))>.54);
  const byFoot=(p:Vec2)=>Math.abs(gap(p,foot)-.7)-.1*dot(sub(p,foot),axis);
  targets.sort((a,b)=>byFoot(a)-byFoot(b));
  function addFloor(label:string){
    for(const point of targets){
      if(spots.some(s=>gap(point,s.point)<.43))continue;
      const y=-.494,stand=findStand(floor,nodes,point,y);
      if(stand){
        spots.push({label,point,y,halfWidth:.205,halfHeight:.16,stand});
        return true;
      }
    }
    return false;
  }
  if(!addFloor('池底石面')){
    // In a compact one-cell spring the exposed strip beyond the tread is
    // wide enough for a brush head, but too narrow to put both feet on it.
    const open={...floor,radius:.122};
    for(const dx of [.31,-.31,.23,-.23,.15,-.15,0]){
      const point=offset(offset(door.slot,axis,.754),tangent(door),dx);
      if(!washStanding(open,point))continue;
      const y=-.494,stand=findStand(floor,nodes,point,y);
      if(stand){spots.push({label:'梯脚石面',point,y,halfWidth:.12,halfHeight:.113,stand});break;}
    }
    if(!spots.length)return;
  }
  const sides=runs.filter(({piece})=>piece.part!=='ladder'&&piece.part!=='steps');
  const walls:Omit<Mark,'stand'>[]=[];
  for(const {piece,points} of sides){
    const len=points.slice(1).reduce((sum,p,i)=>sum+gap(p,points[i]),0);
    const halfWidth=Math.min(.235,len*.475);
    if(halfWidth<.135)continue;
    const strip=ribbon(points,halfWidth);
    if(!strip)continue;
    const point=strip[8],y=piece.corner?-.316:-.226;
    if(gap(point,door.slot)<.48)continue;
    walls.push({label:piece.corner?'转角石缝':'内壁水线',point,y,wall:strip,halfWidth,halfHeight:.102});
  }
  function addWall(choice:typeof walls,title?:string){
    for(const m of choice){
      if(spots.some(s=>s.wall&&gap(s.point,m.point)<.39))continue;
      const label=title??(gap(m.point,door.slot)<1.15?'梯旁内壁':m.label);
      const y=label==='内壁水线'?-.226:m.y;
      const stand=findStand(floor,nodes,m.point,y,[m.wall![4],m.wall![12]]);
      if(!stand)continue;
      spots.push({...m,label,y,stand});
      return true;
    }
    return false;
  }
  const away=walls.sort((a,b)=>gap(b.point,door.slot)-gap(a.point,door.slot));
  if(!addWall(away.filter(m=>m.label==='内壁水线'),'内壁水线')&&!addWall(away,'内壁水线'))return;
  // Keep the first return in front of the handrails when possible.
  const depth=(p:Vec2)=>dot(sub(p,door.slot),axis);
  const turns=away.filter(m=>m.label==='转角石缝').sort((a,b)=>depth(b.point)-depth(a.point));
  if(!addWall(turns,'转角石缝')&&!addWall(away,'转角石缝'))return;
  const near=[...walls].reverse();
  // Enough sites even if several customers finish the same tick.
  const required=patchCount(shape.areaM2,r.extraPatchAtDirt,r);
  while(spots.length<required)if(!addWall(near)&&!addFloor('池底水渍'))return;
  return {floor,foot,nodes,parent,spots};
}
