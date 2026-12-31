import * as T from 'three/webgpu';
import {crossing,dot,gap,offset,sub,type GridCell} from '../../../domain/quadGrid';
import type {RockView} from '../../../domain/springDiscovery/types';
import type {Vec2} from '../../../domain/types';
import {point,radial,Shapes,shift} from './shapes';

type V=T.Vector3;
const ivory=0xfff2c8;

export function hotStone(s:Shapes,p:V){
  // Branching quartz seam. Its width and height change on every facet.
  const rise=[.26,.348,.293,.128,.19,.104,.305,.324,.153,.26,.139];
  let previous:V[]=[];
  const course=(tint:number,profile:(i:number,h:number)=>[number,number])=>{
    const ring=rise.map((h,i)=>{
      const [r,y]=profile(i,h);
      const pt=radial(p,r*(.94+.075*Math.sin(i*3.7)),y,(i+.22)*2*Math.PI/rise.length);
      pt.x-=.193*y;
      pt.z=p.z+(pt.z-p.z)*.858+.037*Math.sin(i*4);
      return pt;
    });
    if(previous.length)s.join(previous,ring,tint);
    previous=ring;
  };
  course(0x524234,()=>[.546,-.063]);
  course(0x604b42,(_,h)=>[.608,h*.36]);
  course(0x876044,(_,h)=>[.603-.27*h,h]);
  course(0xffefcd,(i,h)=>[.589-.27*h,h+.051+.031*Math.sin(i*4.8)]);
  course(0x89553b,(i,h)=>[.578-.27*h,h+.104+.021*Math.sin(i*2.4)]);
  course(0xf0bc70,(i,h)=>[.57-.27*h,h+.134+.009*Math.sin(i*3.7)]);
  course(0xa67151,i=>[.416,.522+.041*Math.cos(i*2.2)]);
  course(0x98745c,i=>[.252,.602+.036*Math.cos(i*2.9)]);
  s.top(previous,0xbf9771);
  for(const [angle,r] of [[-.55,.18],[.78,.13],[1.45,.096],[-2.72,.15]]){
    s.stack(radial(p,.513,0,angle),[[-.024,r,0x8f6349],[r*.56,r*.9,0x966a51],[r*.84,r*.5,0xc39265]],6);
  }
}

// Some cells are triangular and the primal anchor need not be the centroid.
export function clearance(center:Vec2,rim:readonly Vec2[]){
  return Math.min(...rim.map((a,i)=>{
    const v=sub(rim[(i+1)%rim.length],a);
    const t=Math.min(1,Math.max(0,dot(sub(center,a),v)/(dot(v,v)||1)));
    return gap(center,offset(a,v,t));
  }));
}

/** White rock emerges at the foot of the dirt, split around any channel
 * that still disappears under the turf. No shape crosses into hidden cells. */
function lip(s:Shapes,towards:V,p:V,channel:boolean){
  const length=towards.distanceTo(p);
  const dir=towards.clone().sub(p).normalize();
  const edge=new T.Vector3(-dir.z,0,dir.x);
  const at=(x:number,y:number,inset:number)=>shift(towards,0,y,0)
    .addScaledVector(dir,-inset*length).addScaledVector(edge,x);
  for(const sign of [-1,1]){
    const a=sign*(channel ? .084 : .008),b=sign*.24;
    const low=[at(a,.023,.39),at(b,.023,.25),at(b,.023,0),at(a,.023,0)];
    const top=[at(a,.09,.19),at(b*.93,.075,.11),at(b*.91,.117,0),at(a,.13,0)];
    s.join(low,top,0xf2e5bd);s.top(top,0xfff9de);
  }
}

function channel(s:Shapes,from:V,to:V,broken:boolean,other?:V){
  // All three bands run to the exact same shared side midpoint on both parcels.
  const d=from.distanceTo(to);
  const start=broken?Math.min(.25,d*.59):0;
  const v=to.clone().sub(from).normalize();
  const across=new T.Vector3(-v.z,0,v.x);
  // Mitre the two arms of a turn. Square ends here would put the lip of
  // one groove across the other, looking like a second break.
  const seam=across.clone();
  if(other){
    const a=from.clone().sub(other).normalize();
    seam.add(new T.Vector3(-a.z,0,a.x)).normalize();
    seam.multiplyScalar(1/seam.dot(across));
  }
  const at=(x:number,y:number,t:number)=>shift(from,0,y,0).addScaledVector(v,t)
    .addScaledVector(seam,x*(1-t/d)).addScaledVector(across,x*t/d);
  const ribbon=(w:number,y:number,tint:number)=>
    s.quad(at(w,y,start),at(w,y,d),at(-w,y,d),at(-w,y,start),tint);
  ribbon(.092,.035,0x384955);
  ribbon(.058,.039,0x278d9b);
  ribbon(.023,.043,0x97e5d8);
  for(const sign of [-1,1]){
    const outer=.104*sign,inner=.065*sign;
    s.quad(at(outer,.032,start),at(outer,.032,d),at(inner,.057,d),at(inner,.057,start),0x819898);
    s.quad(at(inner,.057,start),at(inner,.057,d),at(inner,.035,d),at(inner,.035,start),0x294858);
  }
  if(broken)s.bar(at(-.094,.056,start),at(.094,.056,start),.023,0x33414a);
}

export function bedrock(s:Shapes,q:GridCell,rim:readonly Vec2[],p:V,rock:RockView){
  const sand=rock.warm;
  const tones=sand?[0xe0a449,0xd59844,0xebb554,0xd99f4a]:[0x778f9c,0x708a94,0x78949d,0x6b8290];
  const outer=rim.map(v=>point(v,p.y+.01));
  const inner=outer.map(v=>shift(v,0,.022,0).lerp(shift(p,0,.032,0),.06));
  s.join(outer,inner,sand?0xb37337:0x55717d);
  const center=shift(p,0,.026,0);
  inner.forEach((v,i)=>s.tri(center,inner[(i+1)%inner.length],v,tones[i%tones.length]));
  // Distinct flecks let players read the sand even with little colour contrast.
  if(sand)for(let i=0;i<inner.length;i++){
    const c=center.clone().lerp(inner[i],.72+.09*Math.cos(i*7));
    c.y=p.y+.036;
    s.strip(c,shift(c,.089,0,-.036),.04,0xffe198,.012);
    s.strip(shift(c,-.054,0,-.044),shift(c,-.004,0,-.064),.013,0xffeda5,.027);
  }
  const side=(id:number)=>point(crossing(q,q.sides.findIndex(t=>t?.i===id)),p.y);
  for(const id of rock.edges)lip(s,side(id),p,rock.grooves.includes(id));
  const arms=rock.grooves.map(side);
  arms.forEach((end,i)=>channel(s,p,end,rock.broken,!rock.broken&&arms.length===2?arms[1-i]:undefined));
  if(rock.broken){
    s.stack(p,[[.026,.178,0x88694d],[.088,.162,0x725e4a],[.157,.115,0xa9906d]],6,
      (v,i)=>{v.y+=.022*Math.sin(i*5);v.z=p.z+(v.z-p.z)*.84;});
  }
  if(rock.vent){
    s.stack(p,[[.028,.216,0x2e454c],[.091,.182,0x52636a],[.119,.146,0xc7c09e],
      [.111,.117,ivory],[.076,.1,0x182f38]],9);
  }
}

export function pin(s:Shapes,p:V,probe=false){
  s.bar(p,shift(p,0,.636,0),.021,0x825439,.015);
  s.stack(p,[[.599,.024,0xd6a355],[.64,.04,0xeeb961],[.68,.017,0xffdd96]],6);
  // Fold the cloth once so that a player looking along the seam still sees the flag.
  const at=(t:number,h:number)=>shift(p,-t,h,t<.109?t*.94:.10246-(t-.109)*.39);
  const tint=probe?0xd48a26:0xc84325;
  s.quad(at(0,.608),at(.109,.581),at(.109,.411),at(0,.429),tint);
  s.quad(at(.109,.581),at(.23,.582),at(.196,.5),at(.109,.488),tint);
  s.quad(at(.109,.489),at(.196,.5),at(.234,.411),at(.109,.411),tint);
  s.bar(at(.067,.422),at(.067,.588),.014,ivory);
}

function emblem(s:Shapes,p:V,r:number,name:NonNullable<RockView['cap']>){
  const v=(x:number,z:number,y=0)=>shift(p,x*r,y,z*r);
  if(name==='松'){
    s.strip(v(0,.57),v(0,-.31),r*.14,ivory);
    for(const [i,w] of [.3,.415,.55].entries()){
      const z=-.62+.245*i;
      s.tri(v(0,z,.003),v(-w,z+.47,.003),v(w,z+.47,.003),ivory);
    }
  }else if(name==='竹'){
    for(const x of [-.18,.11]){
      s.strip(v(x-.066,.5),v(x+.084,-.5),.115*r,ivory);
      for(const z of [-.19,.22])s.strip(v(x-.086-z*.15,z,.003),v(x+.097-z*.15,z,.003),.05*r,ivory);
    }
    for(const d of [-1,1]){
      const z=d<0?-.17:.26;
      s.quad(v(.15*d,z),v(.33*d,z-.23),v(.59*d,z-.29),v(.41*d,z-.069),ivory);
    }
  }else{
    for(const [x,z,w] of [[-.16,.24,.43],[.39,.26,.19],[.028,-.23,.36]]){
      const c=v(x,z);
      s.stack(c,[[0,w*r,0xa27d45],[.024,w*r*.74,ivory]],6,(a)=>{a.z=c.z+.69*(a.z-c.z);});
    }
  }
}

function lid(s:Shapes,rock:RockView,at:V,r:number,excluded:boolean){
  s.stack(at,[[.046,r*.84,0x604533],[.129,r*.92,0x7a6e61],[.162,r*.88,0xb4804a],
    [.172,r*.788,0xf0c077],[.186,r*.726,0x455664]],12);
  const face=shift(at,0,.19,0);
  if(excluded){
    for(const k of [-1,1]){
      const a=shift(face,-r*.45,0,r*.45*k),b=shift(face,r*.45,0,-r*.45*k);
      s.strip(a,b,.078,ivory);s.strip(shift(a,0,.004,0),shift(b,0,.004,0),.048,0xb74227);
    }
  }else emblem(s,face,r,rock.cap!);
  if(rock.crystal){
    const base=shift(face,r*.56,0,r*.17);
    for(const [x,z,h] of [[-.026,.046,.154],[.038,-.029,.216],[.115,.074,.123]]){
      const peak=shift(base,x,-.032,z);
      s.stack(peak,[[0,.07,0x903724],[h,.055,0xd63a21],[h+.075,.009,0xff8b51]],5,
        a=>{a.x+=(a.y-peak.y)*x*3;});
    }
  }
}

export function cover(s:Shapes,rock:RockView,p:V,r:number,strokes:number,excluded:boolean){
  s.stack(p,[[.02,r*1.02,0x343d43],[.072,r,0x524c44],[.089,r*.91,0x272e33]],12);
  const spout=shift(p,-r*.19,.19,-r*.36);
  if(!strokes){
    lid(s,rock,p,r,excluded);
    return spout;
  }
  if(strokes===1){
    const wedge=shift(p,.87*r,0,.033);
    s.stack(wedge,[[.03,.094,0x724935],[.114,.085,0xc4894c],[.157,.049,0xf1c778]],6);
  }
  const pivot=shift(p,-.78*r,.066,0);
  const pose=new T.Matrix4().makeRotationZ(strokes===1 ? .145 : .64);
  pose.setPosition(pivot.clone().sub(pivot.clone().applyMatrix4(pose)));
  s.transform(pose,()=>lid(s,rock,p,r,excluded));
  return spout.applyMatrix4(pose);
}
