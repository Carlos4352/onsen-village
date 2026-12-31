import type {Vec2} from './types';

export type MaintenanceRules=Readonly<typeof import('../../data/maintenance.json')>;
export type DirtPatch=Readonly<{
  id:number;
  label:string;
  point:Vec2;
  y:number;
  halfWidth:number;
  halfHeight:number;
  wall?:readonly Vec2[];
  stand:Vec2;
  layers:number;
}>;
export function patchCount(area:number,dirt:number,r:MaintenanceRules){
  if(!dirt)return 0;
  return Math.min(r.maxPatches,Math.max(r.minPatches,Math.ceil(area/r.patchAreaM2)+r.patchOffset)
    +Number(dirt>=r.extraPatchAtDirt));
}
