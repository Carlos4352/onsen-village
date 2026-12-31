import {cross,gap,offset,sub} from '../domain/quadGrid';
import type {DirtPatch,MaintenanceRules} from '../domain/coastMaintenance';
import {brushReach} from '../domain/coastWashFloor';
import type {CoastView} from '../domain/coast';
import type {Vec2} from '../domain/types';

type Pool=CoastView['pools'][number];
export interface BrushContact {
  readonly id:number;
  /** Metres on the unwrapped stone, so a turn is a continuous stroke. */
  readonly u:number;
  readonly v:number;
  readonly error?:string;
}

type Point=Vec2&{y:number};
function intersect(o:Point,d:Point,s:DirtPatch){
  if(!s.wall){
    const t=(s.y-o.y)/d.y;
    if(!Number.isFinite(t)||t<=0)return;
    const point=offset(o,d,t);
    return {t,point,u:point.x-s.point.x,v:point.z-s.point.z};
  }
  let hit;
  for(let i=1;i<s.wall.length;i++){
    const a=s.wall[i-1],b=s.wall[i],edge=sub(b,a),det=cross(d,edge);
    if(Math.abs(det)<1e-9)continue;
    const rel=sub(a,o),t=cross(rel,edge)/det,f=cross(rel,d)/det;
    if(t<=0||f< -1e-7||f>1.0000001||hit&&t>=hit.t)continue;
    const u=((i-1+f)/(s.wall.length-1)*2-1)*s.halfWidth;
    hit={t,point:offset(o,d,t),u,v:o.y+t*d.y-s.y};
  }
  return hit;
}

/** Ignore the usual pit-mouth selection plane while standing in a dry bath.
 * Test the same ribbons and floor ellipses used to draw the visible deposits. */
export function brushContact(pool:Pool,eye:Point,yaw:number,pitch:number):BrushContact|undefined {
  const m=pool.maintenance;
  if(!m?.inside||!m.floor)return;
  const dir={x:Math.sin(yaw)*Math.cos(pitch),z:-Math.cos(yaw)*Math.cos(pitch),y:Math.sin(pitch)};
  let nearest=Infinity,contact:BrushContact|undefined;
  for(const s of m.patches){
    if(!s.layers)continue;
    const hit=intersect(eye,dir,s);
    if(!hit||hit.t>=nearest||(hit.u/s.halfWidth)**2+(hit.v/s.halfHeight)**2>1)continue;
    const error=brushReach(m.floor,eye,hit.point,eye.y+hit.t*dir.y,pool.baseY);
    nearest=hit.t;
    contact={id:s.id,u:hit.u,v:hit.v,error};
  }
  return contact;
}

/** The transient press never enters a save. A release can commit only one
 * layer of the original patch, regardless of samples or clock multiplier. */
export class BrushDrag {
  private length=0;
  private last:BrushContact;
  private broken=false;
  constructor(readonly pointer:number,first:BrushContact,private readonly began:number,
    private readonly rules:MaintenanceRules){
    this.last=first;this.broken=!!first.error;
  }
  get active(){return !this.broken;}
  sample(p:BrushContact|undefined){
    if(!p||p.error||p.id!==this.last.id)this.broken=true;
    if(!p||this.broken)return;
    this.length+=gap({x:p.u,z:p.v},{x:this.last.u,z:this.last.v});this.last=p;
  }
  progress(now:number){
    return this.broken?0:Math.max(0,Math.min(1,this.length/this.rules.minStrokeM,(now-this.began)/(this.rules.minStrokeS*1000)));
  }
  finish(now:number){
    if(this.broken)return {error:'刷子离开了起手污迹，请重新按下'} as const;
    if(this.progress(now)<1)return {error:'在同一片上拖刷至少 '+Math.round(this.rules.minStrokeM*100)+' 厘米，持续 '+this.rules.minStrokeS+' 秒'} as const;
    return {patch:this.last.id} as const;
  }
}
