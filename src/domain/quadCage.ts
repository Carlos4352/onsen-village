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
