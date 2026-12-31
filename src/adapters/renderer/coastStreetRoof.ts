import {Matrix4,Vector3 as V} from 'three/webgpu';
import type {CoastView} from '../../domain/coast';
import {canCross,groundY} from '../../domain/coastElevation';
import {crossing,gap,mid,sideStarts,type GridCell} from '../../domain/quadGrid';
import {bridgeOutline} from '../../domain/tileBridgeShape';
import type {Vec2} from '../../domain/types';
import type {StreetBatch} from './coastStreetParts';
import {point,shift} from './spring3d/shapes';

const ink=0x2f505b,slate=0x446a75,teal=0x377b76,gold=0xe7b358,red=0x9d4230;

function pillar(top:StreetBatch,at:V,to:number){
  top.beam(at,new V(at.x,to,at.z),.069,.069,red);
  top.detail.stack(new V(at.x,to-.149,at.z),
    [[0,.049,ink],[.028,.052,gold],[.09,.086,red],[.114,.09,ink]],6);
}

/** Borrow the deck's true C–M–C port trims, never its elevation. The
 * two roof halves agree at the eave ends AND the pitched socket midpoint. */
export function corridor(v:Pick<CoastView,'ramps'|'elevations'>,q:GridCell,covered:ReadonlySet<number>,
  low:StreetBatch,top:StreetBatch,plan:StreetBatch){
  const mouths=new Map<number,Vec2>();
  const links=sideStarts(q).flatMap(k=>{
    const t=q.sides[k];
    if(t)mouths.set(t.i,crossing(q,k));
    return t&&covered.has(t.i)&&canCross(v,q.id,t)?[t.i]:[];
  });
  const y=(p:Vec2)=>groundY(v,q.id,p);
  const {corners,center}=bridgeOutline(q,{id:q.id.i,kind:'span',links,roads:[],y:y(q.center),walkable:true});
  const ridge=point(center,y(center)+2.385),s=top.detail;
  const under=(v:V)=>shift(v,0,-.068,0);
  const panel=(a:V,b:V,color:number)=>{
    s.tri(ridge,b,a,color);
    s.tri(under(ridge),under(a),under(b),0x815135);
  };
  for(const [i,{p,gate,open}] of corners.entries()){
    const next=corners[(i+1)%corners.length].p;
    const a=point(p,y(p)+2.169),b=point(next,y(next)+2.169);
    if(open&&gate!==undefined){
      const m=mouths.get(gate)!;
      const joint=point(m,y(m)+2.385);
      panel(a,joint,slate);panel(joint,b,ink);
      s.bar(ridge,joint,.028,teal,.028,6);
    }else{
      panel(a,b,i%2?ink:slate);
      s.quad(a,b,under(b),under(a),teal);
      top.beam(under(a),under(b),.052,.076,0xc97a41);
      plan.detail.strip(point(p,y(p)+.068),point(next,y(next)+.068),.044,gold);
    }
    // Through spans share the two columns at each gate. Narrow corners
    // stay post-free to keep the centre line clear on both approaches.
    if(gate!==undefined){
      if(q.id.i>gate||gap(p,mouths.get(gate)!)<.204)continue;
    }else if(links.length>1||links.length===1&&gap(p,mouths.get(links[0])!)<.53)continue;
    if(gap(p,center)<.29)continue;
    const seat=point(p,y(p));
    low.detail.stack(seat,[[-.073,.082,ink],[.068,.082,slate],[.092,.062,0x9c9983],[.132,.053,gold]],6);
    pillar(top,shift(seat,0,.118,0),a.y-.056);
  }
}

/** Flared hip, two courses and a capped ridge on both shelters. */
function hip(top:StreetBatch,w:number,d:number,y:number){
  const s=top.detail;
  const rim=(x:number,z:number,h:number)=>{
    const row=[[-x,-z],[0,-z],[x,-z],[x,0],[x,z],[0,z],[-x,z],[-x,0]];
    return row.map(([a,b],i)=>new V(a,h+(i%2?0:.054),b));
  };
  const eave=rim(w,d,y),under=rim(w,d,y-.065),slope=rim(w*.58,d*.54,y+.092);
  s.join(under,eave,teal);s.join(eave,slope,slate);
  const peak=new V(0,y+.34,0);
  for(let i=0;i<8;i++){
    const j=(i+1)%8;
    s.tri(peak,slope[j],slope[i],i%2?slate:ink);
    s.tri(new V(0,y+.217,0),under[i],under[j],0x805133);
    if(i%2)continue;
    s.bar(eave[i],slope[i],.026,teal,.021,5);
    s.bar(slope[i],peak,.021,teal,.018,5);
  }
  s.stack(peak,[[-.039,.073,ink],[.023,.065,teal],[.045,.039,gold],[.103,.009,gold]],6);
}

export function pavilion(low:StreetBatch,top:StreetBatch){
  for(const i of [-1,1]){
    for(const j of [-1,1]){
      const at=new V(.349*i,0,.266*j);
      low.detail.stack(at,[[-.022,.065,ink],[.088,.072,slate],[.117,.058,gold]],6);
      pillar(top,shift(at,0,.108,0),2.046);
    }
    top.beam(new V(-.421,2.022,.266*i),new V(.421,2.022,.266*i),.074,.083);
    low.beam(new V(.225*i,-.012,-.108),new V(.225*i,.383,-.108),.073,.214);
    low.beam(new V(.155*i-.133,.444,-.102),new V(.155*i+.133,.444,-.102),.227,.063,0xc54639);
  }
  low.beam(new V(-.34,.383,-.112),new V(.34,.383,-.112),.291,.067,0xe0a455);
  low.beam(new V(-.34,.646,-.255),new V(.34,.646,-.255),.052,.157);
  top.detail.stack(new V(0,1.656,.265),[[0,.029,red],[.057,.034,gold],[.075,.058,ink],
    [.18,.087,0xfdb568],[.264,.058,0xffe0a4],[.296,.061,ink],[.339,.01,red]],7);
  hip(top,.467,.374,2.105);
}

/** Match Scenery's shoreline anchor and existing capped mooring posts.
 * Leave the rail-side eave at z=-1.455, clear of the moving carriages. */
export function stationRoof(q:GridCell,top:StreetBatch,plan:StreetBatch){
  const n=q.points.length;
  const k=q.sides.findIndex((t,i)=>!t&&q.points[i].z===0&&q.points[(i+1)%n].z===0);
  if(k<0)return;
  const x=mid(q.points[k],q.points[(k+1)%n]).x;
  const pose=new Matrix4().makeTranslation(x,0,-.705);
  top.place(pose,()=>{
    for(const i of [-1,1]){
      for(const j of [-1,1])pillar(top,new V(.655*i,.444,.615*j),2.167);
      top.beam(new V(-.824,2.145,.615*i),new V(.824,2.145,.615*i),.091,.105);
      top.beam(new V(.655*i,2.157,-.719),new V(.655*i,2.157,.719),.073,.085);
      top.beam(new V(-.333,1.992,.615*i),new V(.333,1.992,.615*i),.059,.211,ink);
      top.detail.bar(new V(0,1.992,.641*i),new V(0,1.992,.654*i),.078,gold,.078,6);
      plan.detail.strip(new V(x+.51*i,.082,-.117),new V(x+.51*i,.082,-1.285),.056,gold);
    }
    hip(top,.873,.75,2.224);
  });
}
