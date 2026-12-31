import * as T from 'three/webgpu';
import {groundY} from '../../domain/coastElevation';
import {gap,offset,sub,unit} from '../../domain/quadGrid';
import {Surface} from './coastMasonry';
import {spoutReach,type Fitting,type PipeNode,type SupplySite} from './coastSupplyLayout';
import {point,radial,Shapes} from './spring3d/shapes';

const iron=0x324646,bronze=0x9b5930,gold=0xf4b959,verdigris=0x367e74,lacquer=0xc44329;
const tau=2*Math.PI;
const V=T.Vector3;
export const spoutHeight=.115;

function seat(s:Shapes,fit:Fitting,draw:()=>void){
  const matrix=new T.Matrix4().makeRotationY(Math.atan2(fit.into.x,fit.into.z));
  s.transform(matrix.setPosition(point(fit.at,fit.y)),draw);
}

/** A hollow cast handwheel. Only the six spokes meet the spindle. */
function wheel(s:Shapes,y:number,r:number,color:number){
  const ring=(z:number,radius:number)=>Array.from({length:12},(_,k)=>radial(new V(),radius,y+z,tau*k/12));
  const top=ring(.012,r),low=ring(-.012,r),inner=ring(.012,r-.023),under=ring(-.012,r-.023);
  s.join(low,top,color);s.join(inner,under,bronze);
  s.join(top,inner,color);s.join(under,low,bronze);
  for(let i=0;i<6;i++)s.bar(new V(0,y,0),radial(new V(),r-.011,y,tau*i/6),.008,color,.009,5);
  s.stack(new V(0,y,0),[[-.021,.021,bronze],[.013,.022,gold],[.021,.015,iron]],6);
}

/** Cast bell pump and split collar. A bronze bracket is long enough to
 * sound the original shaft without putting a box over the eruption. */
export function pump(s:Shapes,fit:Fitting,valve:boolean){
  seat(s,fit,()=>{
    s.stack(new V(),[[-.118,.12,iron],[.007,.14,iron],[.028,.122,0x687976],
      [.044,.118,bronze],[.054,.105,gold],[.074,.091,iron],[.223,.088,verdigris],
      [.238,.11,bronze],[.255,.108,gold],[.294,.072,iron],[.304,.047,verdigris],
      [.32,.041,gold],[.36,.019,bronze]],10);
    for(let i=0;i<6;i++){
      const a=tau*i/6;
      s.bar(radial(new V(),.088,.061,a),radial(new V(),.086,.238,a),.011,bronze,.009,5);
    }
    const elbow=new V(0,.139,spoutReach);
    s.bar(new V(0,.139,.055),elbow,.043,0xc48d47);
    s.bar(new V(0,.139,.102),new V(0,.139,.132),.057,gold);
    s.bar(new V(0,.139,.21),elbow,.052,iron);
    s.stack(elbow,[[-.38,.05,bronze],[-.35,.052,gold],[-.055,.045,0xbd8552],
      [-.039,.056,bronze],[.023,.056,iron],[.044,.033,verdigris]],8);
    wheel(s,.362,.116,valve?0x32b89d:lacquer);
    if(valve)for(const x of [-1,1]){
      s.bar(new V(x*.065,.13,0),new V(x*.159,.13,0),.039,iron);
      s.bar(new V(x*.123,.13,0),new V(x*.146,.13,0),.051,gold);
    }
  });
}

/** A fluted celadon cartridge, crossed hoops and a removable slotted lid. */
export function purifier(s:Shapes,fit:Fitting){
  seat(s,fit,()=>{
    s.stack(new V(),[[-.031,.126,iron],[.028,.128,iron],[.043,.113,gold],
      [.067,.096,0x307069],[.245,.103,0x92d5bb],[.261,.12,verdigris],
      [.28,.119,gold],[.315,.078,0x52b3a2],[.322,.068,0xffebae]],12);
    for(let i=0;i<10;i++){
      const a=tau*i/10;
      s.bar(radial(new V(),.099,.063,a),radial(new V(),.107,.258,a+.26),.009,0xeed192,.011,5);
    }
    s.stack(new V(),[[.136,.114,bronze],[.155,.114,verdigris],[.163,.11,0xe8a95a]],12);
    for(const x of [-.03,0,.03]){
      const d=x?.032:.05;
      s.bar(new V(x,.323,-d),new V(x,.323,d),.007,0x2a6c67,.007,5);
    }
    for(const x of [-.041,.041]){
      s.bar(new V(x,.101,.079),new V(x,.101,.194),.017,bronze,.017,6);
      s.bar(new V(x,.113,.19),new V(x,-.068,.19),.022,verdigris,.016,6);
    }
  });
}

/** No water is part of the spout. Its brass lip seats an independent jet. */
export function inlet(s:Shapes,fit:Fitting,broken:boolean){
  seat(s,fit,()=>{
    s.stack(new V(),[[-.04,.09,iron],[.018,.103,iron],[.033,.091,gold],
      [.064,.048,bronze],[.159,.049,verdigris],[.197,.065,iron],
      [.218,.043,bronze],[.255,.018,gold]],8);
    const end=new V(0,.17,spoutReach);
    s.bar(new V(0,.17,.03),end,.045,0xd1a953,.042);
    for(const z of [.067,.223])s.bar(new V(0,.17,z),new V(0,.17,z+.024),.055,broken?lacquer:bronze);
    s.stack(end,[[spoutHeight-.17,.055,gold],[-.036,.056,gold],[-.029,.049,bronze],
      [.021,.051,iron],[.036,.038,verdigris]],8);
    s.bar(new V(0,spoutHeight-.002,spoutReach),new V(0,spoutHeight+.006,spoutReach),.039,iron);
    wheel(s,.257,.088,broken?lacquer:0x236d75);
  });
}

/** Meter-scaled grain runs along the culm, with a narrow iron tie and
 * amber knuckle near the end. All lengths reuse the bridge's cedar atlas. */
export function pipe(s:Shapes,wood:Surface,a:PipeNode,b:PipeNode){
  if(a.broken||b.broken)return;
  const p=point(a.at,a.y),q=point(b.at,b.y),length=p.distanceTo(q);
  if(length<.012)return;
  const dir=q.clone().sub(p).normalize();
  const frame=new T.Quaternion().setFromUnitVectors(new V(0,1,0),dir);
  const section=(i:number)=>radial(new V(),.046,0,tau*i/8).applyQuaternion(frame);
  const vertex=(i:number,high:boolean,t:number)=>{
    const v=section(i).add(high?q:p);
    return wood.vertex(v,v.y,0xe9b663,high?length:0,t);
  };
  for(let i=0;i<8;i++){
    // Independent side normals keep the octagonal culm readable in shade.
    wood.quad(vertex(i,false,.033),vertex(i+1,false,.12),vertex(i+1,true,.12),vertex(i,true,.033));
  }
  if(length<.26||a.buried&&b.buried)return;
  const at=(t:number)=>p.clone().addScaledVector(dir,t);
  const start=a.buried?length-.16:.11;
  s.bar(at(start),at(start+.044),.054,iron,.054);
  s.bar(at(start+.017),at(start+.032),.056,gold,.056);
}

export function coupling(s:Shapes,n:PipeNode){
  if(n.broken||n.buried)return;
  s.stack(point(n.at,n.y),[[-.059,.044,iron],[-.036,.066,bronze],[.039,.066,0xbb7c38],
    [.056,.048,gold]],8);
}

/** A flush access plate on the road or bridge. Every corner follows the
 * slope's real fan, rather than balancing a rigid disk on the ramp centre. */
export function plate(s:Shapes,v:SupplySite,n:PipeNode){
  if(!n.buried||n.hub===undefined)return;
  const q=v.grid.cells[n.hub],bridge=v.bridges?.ids.includes(n.hub);
  const row=(r:number,h:number)=>Array.from({length:10},(_,i)=>{
    const p=radial(point(n.at,0),r,0,tau*i/10);
    return p.setY((bridge?n.top:groundY(v,q.id,p))+h);
  });
  const y=bridge?.008:.029;
  const low=row(.082,-.015),outer=row(.081,y),inner=row(.058,y+.003);
  s.join(low,outer,iron);s.join(outer,inner,gold);
  const hub=point(n.at,n.top+y+.006);
  for(let i=0;i<10;i++)s.tri(hub,inner[(i+1)%10],inner[i],i%5===2?0xf6e5b0:0x31686d);
}

/** The dashed survey stays distinct from solid installed pipework. */
export function trace(s:Shapes,nodes:readonly PipeNode[],preview:boolean,broken=false){
  const tint=broken?0xff6746:preview?0x7ff8dd:0xffce76;
  const height=preview?.153:.102;
  for(const [i,a] of nodes.entries()){
    const b=nodes[i+1],p=point(a.at,a.top+height);
    if(preview&&(!i||!b))s.stack(p,[[-.024,.135,0x245052],[0,.135,0x245052],[.014,.095,tint]],10);
    if(!b||gap(a.at,b.at)<.04)continue;
    const q=point(b.at,b.top+height);
    if(preview||broken){
      const count=Math.max(1,Math.round(gap(a.at,b.at)/.26));
      for(let j=0;j<count;j++)s.strip(p.clone().lerp(q,j/count),p.clone().lerp(q,(j+.68)/count),.081,tint);
    }else if(a.buried||b.buried){
      s.strip(p,q,.039,tint);
    }
    if(!preview||i%2||gap(a.at,b.at)<.23)continue;
    const d=unit(sub(b.at,a.at)),mid=p.clone().lerp(q,.51);
    s.strip(point(offset(mid,d,-.072),mid.y+.018),point(offset(mid,d,.08),mid.y+.018),.19,0xffed98,.015);
  }
}
