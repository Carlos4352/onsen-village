import * as T from 'three/webgpu';
import {crossing,dot,normal,standingPoint,sub,unit,type GridCell} from '../../domain/quadGrid';
import {Surface} from './coastMasonry';
import {point,radial,Shapes,shift} from './spring3d/shapes';

const V=T.Vector3,up=new V(0,1,0);
const cedar=0xb3693e,heart=0x793c2a,honey=0xe5a35d,brass=0xe5aa49;
const jade=0x287664,red=0xbf493e,cream=0xffdf9b,slate=0x365963;

/** Local +Z faces the actual shared mouth. Fit the footprint to the
 * half-planes of its host, keeping wheels, teapots and fruit round. */
export function stallPose(q:GridCell,y:number,front:number|undefined,w:number,d:number){
  const center=standingPoint(q);
  const side=front===undefined?-1:q.sides.findIndex(t=>t?.i===front);
  const face=side<0?{x:0,z:1}:unit(sub(crossing(q,side),center));
  const right={x:face.z,z:-face.x};
  let scale=1;
  for(const [i,a] of q.points.entries()){
    const n=normal(unit(sub(q.points[(i+1)%q.points.length],a)));
    const reach=w*Math.abs(dot(n,right))+d*Math.abs(dot(n,face));
    scale=Math.min(scale,(dot(n,sub(center,a))-.012)/reach);
  }
  return new T.Matrix4().makeBasis(point(right,0),up,point(face,0))
    .scale(new V().setScalar(Math.max(.01,scale))).setPosition(point(center,y));
}

/** All pieces in one visibility layer share two draws. Longitudinal wood
 * UVs stay in metres on the stock, including the inclined eave boards. */
export class StreetBatch {
  readonly detail=new Shapes();
  readonly wood=new Surface();
  private pose?:T.Matrix4;

  place(pose:T.Matrix4,draw:()=>void){
    this.pose=pose;
    this.detail.transform(pose,draw);
    this.pose=undefined;
  }

  beam(a:T.Vector3,b:T.Vector3,width:number,height:number,tint=cedar){
    const axis=b.clone().sub(a);
    if(axis.lengthSq()<1e-10)return;
    axis.normalize();
    const across=Math.abs(axis.y)>.999?new V(1,0,0):new V().crossVectors(axis,up).normalize();
    const lift=new V().crossVectors(across,axis).normalize();
    const ring=(p:T.Vector3)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>{
      const v=p.clone().addScaledVector(across,i*width/2).addScaledVector(lift,j*height/2);
      return this.pose?v.applyMatrix4(this.pose):v;
    });
    const lo=ring(a),hi=ring(b),timber=this.wood;
    const vert=(p:T.Vector3,s:number,t:number)=>timber.vertex(p,p.y,tint,s,t+.01);
    function panel(p:T.Vector3,q:T.Vector3,r:T.Vector3,s:T.Vector3){
      const run=p.distanceTo(s),span=p.distanceTo(q);
      timber.quad(vert(p,0,0),vert(q,0,span),vert(r,run,span),vert(s,run,0));
    }
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      panel(lo[i],lo[j],hi[j],hi[i]);
    }
    panel(lo[3],lo[2],lo[1],lo[0]);
    panel(hi[0],hi[1],hi[2],hi[3]);
  }
}

/** Fruit is exclusively a signal from the crop snapshot. */
export function bed(batch:StreetBatch,ripe:boolean){
  const s=batch.detail;
  for(const dir of [-1,1]){
    batch.beam(new V(-.4,.066,dir*.31),new V(.4,.066,dir*.31),.044,.16);
    batch.beam(new V(dir*.38,.065,-.29),new V(dir*.38,.065,.29),.046,.16,heart);
    for(const x of [-.38,.38])batch.beam(new V(x,0,dir*.31),new V(x,.175,dir*.31),.058,.058,honey);
    s.bar(new V(-.36,.048,.14*dir),new V(.36,.048,.14*dir),.145,0x734435,.145,6);
    for(const x of [-.225,0,.225]){
      const base=new V(x,.17,dir*.14);
      for(let leaf=0;leaf<5;leaf++){
        const a=1.257*leaf+dir*x*3,tip=radial(base,.109,.095+.022*Math.cos(2*a),a);
        const l=radial(base,.083,.065,a-.48),r=radial(base,.083,.065,a+.48);
        const vein=radial(base,.057,.09,a);
        s.tri(base,vein,l,0x80b149);s.tri(vein,tip,l,0x80b149);
        s.tri(base,r,vein,0x42804b);s.tri(vein,r,tip,0x42804b);
      }
      if(ripe){
        const fruit=shift(base,.015,.125,.01);
        s.stack(fruit,[[-.049,.031,brass],[0,.061,0xef842c],[.047,.037,0xffbe42],[.056,.012,0x487540]],6);
      }
    }
  }
}

function wheel(s:Shapes,x:number){
  const hub=new V(x,.181,-.071);
  const ring=(d:number,r:number)=>Array.from({length:10},(_,i)=>{
    const a=i*Math.PI/5;
    return shift(hub,d,Math.cos(a)*r,-Math.sin(a)*r);
  });
  const outer=ring(.022,.186),inner=ring(.022,.144),back=ring(-.022,.186),hole=ring(-.022,.144);
  s.join(back,outer,heart);s.join(outer,inner,honey);s.join(inner,hole,cedar);s.join(hole,back,honey);
  for(let i=0;i<3;i++){
    const y=Math.cos(i*Math.PI/3)*.152,z=Math.sin(i*Math.PI/3)*.152;
    s.bar(shift(hub,0,-y,-z),shift(hub,0,y,z),.018,cedar,.018,4);
  }
  s.bar(shift(hub,-.041,0,0),shift(hub,.041,0,0),.036,brass,.036,6);
}

function teaSet(s:Shapes){
  const pot=new V(-.146,.68,.034);
  s.stack(pot,[[0,.057,jade],[.023,.095,slate],[.088,.111,jade],[.145,.066,0x70b798],
    [.158,.074,brass],[.174,.023,0x306957],[.194,.019,brass]],8);
  s.bar(shift(pot,.075,.061,0),shift(pot,.179,.151,0),.037,jade,.023,6);
  const bail=[[-.099,.094],[-.121,.206],[-.068,.264],[.068,.264],[.121,.206],[.099,.094]];
  for(let i=1;i<bail.length;i++){
    const at=(j:number)=>shift(pot,bail[j][0],bail[j][1],0);
    s.bar(at(i-1),at(i),.009,heart,.009,4);
  }
  for(const x of [.124,.243])s.stack(new V(x,.68,.088),
    [[0,.028,jade],[.057,.044,cream],[.065,.043,0x9e5e31]],6);
}

function skewers(batch:StreetBatch){
  const s=batch.detail;
  batch.beam(new V(-.262,.697,.051),new V(.262,.697,.051),.19,.034,heart);
  for(const x of [-.125,.125]){
    s.bar(new V(x,.714,.085),new V(x,.983,.012),.009,honey,.008,4);
    for(const [i,tint] of [0x92ba62,0xffefc7,0xf38780].entries()){
      s.stack(new V(x,.779+i*.081,.068-i*.022),[[-.043,.022,tint],[0,.047,tint],[.043,.022,tint]],6);
    }
  }
}

/** On clipped shore lots, only the cabinet and the uprights lengthen.
 * The counter stays within reach and wheels and ceramics keep their shape. */
export function cart(low:StreetBatch,top:StreetBatch,pose:T.Matrix4,tea:boolean){
  const scale=pose.elements[5];
  const lift=Math.max(0,.56/scale-.68),rise=Math.max(0,1.125/scale-1.42);
  const raised=(height:number)=>pose.clone().multiply(new T.Matrix4().makeTranslation(0,height,0));
  low.place(pose,()=>{
    for(const dir of [-1,1]){
      wheel(low.detail,dir*.367);
      low.beam(new V(dir*.255,-.011,.176),new V(dir*.255,.448,.176),.052,.052,heart);
    }
    low.beam(new V(-.364,.18,-.071),new V(.364,.18,-.071),.064,.065,heart);
    low.beam(new V(-.329,.418+lift/2,0),new V(.329,.418+lift/2,0),.448,.43+lift);
  });
  low.place(raised(lift),()=>counter(low,tea));
  top.place(raised(rise),()=>awning(top,tea,rise-lift));
}

function counter(low:StreetBatch,tea:boolean){
  const dye=tea?jade:red;
  low.beam(new V(-.373,.656,0),new V(.373,.656,0),.538,.048,honey);
  low.beam(new V(-.284,.432,.233),new V(.284,.432,.233),.021,.193,dye);
  low.detail.bar(new V(0,.43,.241),new V(0,.43,.251),.078,cream,.079,6);
  if(tea)teaSet(low.detail);else skewers(low);
}

function awning(top:StreetBatch,tea:boolean,extra:number){
  const dye=tea?jade:red;
  for(const dir of [-1,1]){
    top.beam(new V(dir*.302,.667-extra,-.159),new V(dir*.302,1.398,-.159),.043,.043,heart);
    top.beam(new V(dir*.302,1.22,-.159),new V(dir*.302,1.32,.119),.032,.032,honey);
  }
  top.beam(new V(-.419,1.381,-.142),new V(.419,1.381,-.142),.278,.047,dye);
  top.beam(new V(-.419,1.344,.139),new V(.419,1.344,.139),.293,.045,dye);
  top.beam(new V(-.424,1.323,.273),new V(.424,1.323,.273),.037,.053,honey);
  for(const i of [-1,0,1]){
    const x=.243*i,y=1.118+.038*Math.abs(i);
    curtain(top.detail,x,y,dye,tea);
  }
}

/** Sewn split valance. Fold the lower hem out, leaving a gap between
 * panels, with a pair of leaves or a three-colour skewer on the centre. */
function curtain(s:Shapes,x:number,y:number,dye:number,tea:boolean){
  const upper=[-.112,0,.112].map(t=>new V(x+t,1.31,.263));
  const hem=[-.106,0,.106].map(t=>new V(x+t,y+(t===0?0:.012),t===0?.274:.258));
  for(let i=0;i<2;i++){
    const a=upper[i],b=upper[i+1],c=hem[i+1],d=hem[i];
    const left=shift(d,0,.015,0),right=shift(c,0,.015,0);
    s.quad(left,right,b,a,dye);
    s.quad(a,b,c,d,dye);
    s.quad(d,c,right,left,cream);
  }
  if(x!==0){
    s.bar(new V(x,y+.081,.265),new V(x,y+.081,.276),.032,cream,.032,4);
  }else if(tea){
    for(const dir of [-1,1]){
      const at=(dx:number,dy:number)=>new V(dx*dir,y+dy,.276);
      const a=at(.006,.054),b=at(.055,.078),c=at(.069,.142),d=at(.023,.123);
      if(dir===1)s.quad(a,b,c,d,cream);else s.quad(d,c,b,a,cream);
    }
  }else{
    for(const [i,tint] of [0x97c561,cream,0xffb0a1].entries()){
      const h=y+.056+i*.044;
      s.bar(new V(x,h,.267),new V(x,h,.276),.021,tint,.021,6);
    }
  }
}
