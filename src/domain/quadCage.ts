import type {Vec2} from './types';

/** Corner sequence 00 -> 10 -> 11 -> 01 in the rest square. A material UV is not a cage UV. */
export type Weights=readonly [number,number,number,number];
export function bindSquare(u:number,v:number):Weights {
  return [(1-u)*(1-v),u*(1-v),u*v,(1-u)*v];
}
export function mapSquare(w:Weights,p:readonly Vec2[]):Vec2 {
  return {
    x:w[0]*p[0].x+w[1]*p[1].x+w[2]*p[2].x+w[3]*p[3].x,
    z:w[0]*p[0].z+w[1]*p[1].z+w[2]*p[2].z+w[3]*p[3].z,
  };
}
export function mapHeight(w:Weights,lower:readonly number[],upper:readonly number[],h:number) {
  let y=0;
  for(let n=0;n<4;n++) y+=w[n]*(lower[n]*(1-h)+upper[n]*h);
  return y;
}

// A ribbon is parameterized by station along the run and depth across the
// profile, independent of both the mineral texture and the edge-wear atlas.
export type Section=Readonly<{at:Vec2;across:Vec2}>;
export type Sweep=Readonly<{a:Section;b:Section;corner?:Section;bend?:number}>;
export const turnSegments=16;

/** Blend a quadratic fillet into the straight arms. Endpoints and their
 * directions are exact. Non-turning pieces (including doors) are affine. */
export function mapSweep(s:Sweep,t:number,depth:number):Vec2 {
  let a=1-t,b=t,c=0;
  if(s.corner){
    const d=2*t-1,r=s.bend??0;
    const trim=r>0?Math.max(0,r-Math.abs(d))**2/(4*r):0;
    a=Math.max(0,-d)+trim;b=Math.max(0,d)+trim;c=1-a-b;
  }
  // On an inside return the quadratic runs over the dry corner. Ease its
  // wet face back through the actual vertex, so the grass cannot protrude
  // above the floor. The outer shoulder keeps the wider arc.
  const turn=s.a.across.x*s.b.across.z-s.a.across.z*s.b.across.x;
  const lift=turn<0?(s.bend??0)*4*t*t*(1-t)*(1-t)*Math.max(0,Math.min(1,1+depth/.30)):0;
  const coord=(axis:'x'|'z')=>a*(s.a.at[axis]+s.a.across[axis]*depth)+
    b*(s.b.at[axis]+s.b.across[axis]*depth)+
    (s.corner?c*(s.corner.at[axis]+s.corner.across[axis]*depth)+
      lift*(2*s.corner.at[axis]-s.a.at[axis]-s.b.at[axis]):0);
  return {x:coord('x'),z:coord('z')};
}
