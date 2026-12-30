import {mapSweep,turnSegments,type Section,type Sweep} from './quadCage';
export type {Section} from './quadCage';
import {cross,dot,gap,length,mid,normal,offset,sub,times,unit,type IslandGrid} from './quadGrid';
import {tangent,same,type BankEdge,type Footprint} from './tilemap';
import type {Vec2} from './types';

export type Piece=Sweep&Readonly<{
  part:'straight'|'concave'|'convex'|'ladder'|'steps';
  variant:number;
}>;
export interface Landing extends BankEdge { slot:Vec2 }

// Intersect permissible center intervals against ALL half-planes of each convex host face.
// Keep both rigid meshes interchangeable. Slot, rail feet, bottom stone and approach need room.
function fitLanding(grid:IslandGrid,e:BankEdge,head:number,tail:number):Landing|undefined {
  if(!grid.contains(e.dry)||same(e.dry,grid.station))return;
  const t=tangent(e),n=normal(t),span=gap(e.start,e.end);
  let lo=.5+head,hi=span-.5-tail;
  for(const [depth,halfWidth] of [[-.345,.32],[-.26,.395],[.05,.4],[.533,.4],[.621,.352]]) {
    const q=grid.cell(depth<0?e.dry:e.water);
    for(let i=0;i<q.points.length;i++){
      const a=q.points[i],edge=unit(sub(q.points[(i+1)%q.points.length],a));
      const slope=cross(edge,t);
      const margin=cross(edge,sub(offset(e.start,n,depth),a))-Math.abs(slope)*halfWidth;
      if(slope>1e-8)lo=Math.max(lo,-margin/slope);
      else if(slope< -1e-8)hi=Math.min(hi,-margin/slope);
      else if(margin< -1e-8)return;
    }
  }
  if(lo>hi)return;
  return {...e,slot:offset(e.start,t,Math.max(lo,Math.min(hi,span*.5)))};
}
/** An isolated straight opening. For a whole loop use entrances to also
 * account for both adjacent returns. */
export function landing(grid:IslandGrid,e:BankEdge){return fitLanding(grid,e,.045,.045);}
export function entrances(grid:IslandGrid,shape:Footprint) {
  const edges=bankRuns(shape.outer.edges);
  // At a return into dry land the jamb must also clear the next wall. The
  // setback of a 34 cm profile is its depth times tan(turn / 2).
  const reserve=edges.map((e,i)=>{
    const before=tangent(edges[(i+edges.length-1)%edges.length]),after=tangent(e);
    return Math.max(.045,-.34*cross(before,after)/(1+dot(before,after))+.015);
  });
  return edges.map((e,i)=>fitLanding(grid,e,reserve[i],reserve[(i+1)%edges.length]))
    .filter((e):e is Landing=>!!e);
}

const section=(e:BankEdge,d:number,scale=1):Section=>({
  at:offset(e.start,tangent(e),d),across:times(normal(tangent(e)),scale),
});

// A fillet cuts across the wet corner even if the hardware passed all
// straight half-planes. Test the actual chords against the last step and
// the two front rails. Tighten only the bend, keeping both sockets fixed.
function clearBend(s:Sweep,door:Landing){
  const t=tangent(door),n=normal(t);
  const intersects=(depth:number,width:number,reach:number)=>{
    let p=sub(mapSweep(s,0,depth),door.slot);
    for(let i=1;i<=turnSegments;i++){
      const q=sub(mapSweep(s,i/turnSegments,depth),door.slot);
      const a=dot(p,n),b=dot(q,n),x=dot(p,t),y=dot(q,t);
      p=q;
      if(Math.max(a,b)<0||Math.min(a,b)>reach)continue;
      // Trim to the occupied depth interval before comparing lateral spans.
      const clip=(z:number)=>z<0?0:z>reach?reach:z;
      const slope=Math.abs(b-a)<1e-10?0:(y-x)/(b-a);
      const left=x+(clip(a)-a)*slope,right=y+(clip(b)-b)*slope;
      if(Math.max(left,right)>-width&&Math.min(left,right)<width)return true;
    }
    return false;
  };
  return !intersects(0,.323,.618)&&!intersects(.025,.388,.474);
}

/** Curved and oblique loops use the same shared profile at every seam, including island rings.
 * A compact corner can narrow, but never consumes reserved ladder length. */
export function fitBanks(shape:Footprint,door?:Landing,entry:'ladder'|'steps'='ladder') {
  const pieces:Piece[]=[];
  for(const loop of [shape.outer,...shape.islands]){
    const edges=bankRuns(loop.edges);
    const bounds=edges.map(e=>{
      const span=gap(e.start,e.end),slot=e.id===door?.id?gap(e.start,door.slot):undefined;
      // Avoid compressing an entire straight GLB into a hairline between turns.
      const arm=(available:number)=>available<.56?available:.48;
      const head=arm(slot===undefined?span/2:slot-.5);
      const tail=arm(slot===undefined?span/2:span-slot-.5);
      return {span,slot,head,tail,start:1,end:1};
    });
    const turns=edges.map((e,i)=>{
      const j=(i+edges.length-1)%edges.length;
      const u=normal(tangent(edges[j])),v=normal(tangent(e));
      const miter=times(mid(u,v),2/(1+dot(u,v)));
      const shift=Math.max(1e-8,Math.abs(dot(miter,tangent(e)))*.34);
      const arm=Math.min(bounds[i].head,bounds[j].tail);
      // Short inside arms can cross even if their shared miter was narrowed.
      // Taper the two approaching stones too. Never squeeze a rigid end.
      if(e.corner==='convex'){
        bounds[j].end=Math.min(1,bounds[j].tail/shift);
        bounds[i].start=Math.min(1,bounds[i].head/shift);
      }
      const squeeze=Math.min(1,.46/(length(miter)*.34),.78*arm/shift);
      const corner={at:e.start,across:times(miter,squeeze)};
      const bend=Math.min(.76,2*arm,.25+.55*squeeze);
      return {corner,bend};
    });
    for(const side of bounds)if(side.slot===undefined&&side.head+side.tail===side.span)
      side.start=side.end=Math.min(side.start,side.end);
    for(let i=0;i<edges.length;i++) {
      const j=(i+edges.length-1)%edges.length,prev=edges[j],e=edges[i];
      const {head,tail,span,slot,start,end}=bounds[i];
      const a=section(prev,bounds[j].span-bounds[j].tail,bounds[j].end),b=section(e,head,start);
      const {corner}=turns[i],variant=e.variant;
      let bend=turns[i].bend;
      if(door&&e.corner==='concave'&&gap(door.slot,e.start)<1.4){
        while(bend>0&&!clearBend({a,b,corner,bend},door))bend=bend>.03?bend*.75:0;
      }
      const straight=(start:Section,end:Section)=>{
        if(gap(start.at,end.at)>1e-7)pieces.push({part:'straight',a:start,b:end,variant});
      };
      if(e.corner==='straight'){straight(a,b);}
      else pieces.push({part:e.corner==='concave'?'concave':'convex',a,b,corner,bend,variant});
      const last=section(e,span-tail,end);
      if(slot===undefined)straight(b,last);
      else {
        const left=section(e,slot-.5),right=section(e,slot+.5);
        straight(b,left);pieces.push({part:entry,a:left,b:right,variant});straight(right,last);
      }
    }
  }
  return pieces;
}

/** Convert the unfilleted, right-angle reference cage to sweep coordinates.
 * Authored GLB rings already carry those coordinates in _SWEEP. */
export function fitPoint(piece:Piece,x:number,z:number):Vec2 {
  if(!piece.corner)return mapSweep(piece,x+.5,z);
  const turn=piece.part==='concave'?1:-1;
  if(x+turn*z<=0)return mapSweep(piece,.5*(x+.5)/(.5-turn*z),z);
  const depth=-turn*x;
  return mapSweep(piece,.5+.5*turn*(z-depth)/(.5-turn*depth),depth);
}

/** A logical dual side is C–M–C. Fit one rigid socket across both halves
 * only if the same land and water touch them and the chord misses M by
 * less than half a millimetre. Picking, pool volume and island rings keep M. */
function bankRuns(ring:readonly BankEdge[]){
  const join=(a:BankEdge,b:BankEdge)=>a.dry.i>=0&&same(a.water,b.water)&&same(a.dry,b.dry)&&
    Math.abs(cross(sub(a.end,a.start),unit(sub(b.end,a.start))))<.0005;
  if(!ring.some((a,i)=>join(a,ring[(i+1)%ring.length])))return ring;
  const start=join(ring.at(-1)!,ring[0])?1:0;
  const out:BankEdge[]=[];
  for(let i=start;i<start+ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length];
    if(join(a,b)){out.push({...a,end:b.end});i++;}
    else out.push(a);
  }
  return out.map((edge,i)=>{
    const prev=out[(i+out.length-1)%out.length],turn=cross(tangent(prev),tangent(edge));
    return {...edge,corner:Math.abs(turn)<1e-9?'straight':turn>0?'concave':'convex'} as BankEdge;
  });
}
