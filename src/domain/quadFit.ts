import {bindSquare,mapSquare} from './quadCage';
import {cross,dot,gap,length,mid,normal,offset,sub,times,unit,type QuadGrid} from './quadGrid';
import {tangent,same,type BankEdge,type Footprint} from './tilemap';
import type {Vec2} from './types';

export type Section=Readonly<{at:Vec2;across:Vec2}>;
export type Piece=Readonly<{
  part:'straight'|'concave'|'convex'|'ladder'|'steps';
  a:Section; b:Section; corner?:Section; variant:number;
}>;
export interface Landing extends BankEdge { slot:Vec2 }

// Intersect permissible center intervals against ALL half-planes of each convex host face.
// Keep both rigid meshes interchangeable. Slot, rail feet, bottom stone and approach need room.
export function landing(grid:QuadGrid,e:BankEdge):Landing|undefined {
  if(!grid.contains(e.dry)||same(e.dry,grid.station))return;
  const t=tangent(e),n=normal(t),span=gap(e.start,e.end);
  let lo=.545,hi=span-.545;
  for(const [depth,halfWidth] of [[-.345,.302],[.05,.4],[.533,.4],[.621,.352]]) {
    const q=grid.cell(depth<0?e.dry:e.water);
    for(let i=0;i<4;i++){
      const a=q.points[i],edge=unit(sub(q.points[(i+1)%4],a));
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
export function entrances(grid:QuadGrid,shape:Footprint) {
  return shape.outer.edges.map(e=>landing(grid,e)).filter((e):e is Landing=>!!e);
}

const section=(e:BankEdge,d:number):Section=>({at:offset(e.start,tangent(e),d),across:normal(tangent(e))});

/** Curved and oblique loops use the same shared profile at every seam, including island rings.
 * A compact corner can narrow, but never consumes reserved ladder length. */
export function fitBanks(shape:Footprint,door?:Landing,entry:'ladder'|'steps'='ladder') {
  const pieces:Piece[]=[];
  for(const loop of [shape.outer,...shape.islands]){
    const edges=loop.edges;
    const bounds=edges.map(e=>{
      const span=gap(e.start,e.end),slot=e.id===door?.id?gap(e.start,door.slot):undefined;
      const head=slot===undefined?Math.min(span/2,.48):Math.min(slot-.5,.48);
      const tail=slot===undefined?Math.min(span/2,.48):Math.min(span-slot-.5,.48);
      return {span,slot,head,tail};
    });
    for(let i=0;i<edges.length;i++) {
      const j=(i+edges.length-1)%edges.length,prev=edges[j],e=edges[i];
      const {head,tail,span,slot}=bounds[i];
      const a=section(prev,bounds[j].span-bounds[j].tail),b=section(e,head);
      const miter=times(mid(a.across,b.across),2/(1+dot(a.across,b.across)));
      // Prevent the inside of a short turn from folding back beyond its end cap.
      const shift=Math.abs(dot(miter,tangent(e)))*.34;
      const squeeze=Math.min(1,.46/(length(miter)*.34),.78*Math.min(head,bounds[j].tail)/Math.max(1e-8,shift));
      const corner={at:e.start,across:times(miter,squeeze)};
      const variant=e.variant;
      const straight=(start:Section,end:Section)=>{
        if(gap(start.at,end.at)>1e-7)pieces.push({part:'straight',a:start,b:end,variant});
      };
      if(e.corner==='straight'){straight(a,b);}
      else pieces.push({part:e.corner==='concave'?'concave':'convex',a,b,corner,variant});
      const last=section(e,span-tail);
      if(slot===undefined)straight(b,last);
      else {
        const left=section(e,slot-.5),right=section(e,slot+.5);
        straight(b,left);pieces.push({part:entry,a:left,b:right,variant});straight(right,last);
      }
    }
  }
  return pieces;
}

/** Inverse the authored right-angle sweep, then remap each ring to the new bisector.
 * Only stone deforms. The x/z transform of an entry is rigid and exactly one metre. */
export function fitPoint(piece:Piece,x:number,z:number):Vec2 {
  const {a,b,corner}=piece;
  const strip=(start:Section,end:Section,f:number,q:number)=>
    mapSquare(bindSquare(f,q+.5),[
      offset(start.at,start.across,-.5),offset(end.at,end.across,-.5),
      offset(end.at,end.across,.5),offset(start.at,start.across,.5),
    ]);
  if(!corner)return strip(a,b,x+.5,z);
  const turn=piece.part==='concave'?1:-1;
  if(x+turn*z<=0)return strip(a,corner,(x+.5)/(.5-turn*z),z);
  const depth=-turn*x;
  return strip(corner,b,turn*(z-depth)/(.5-turn*depth),depth);
}
