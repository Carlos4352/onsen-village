import * as T from 'three/webgpu';
import type {CoastAssets} from './coastAssets';
import {CoastAttendant} from './coastAttendant';
export {buildAttendant} from './coastAttendant';
import type {CoastTool,CoastView} from '../../domain/coast';
import {bridgeDeck} from '../../domain/tileBridge';
import {baseY,groundY,surfaceY} from '../../domain/coastElevation';
import type {Visit} from '../../domain/coastGuests';
import {crossing,gap,offset,standingPoint,sub,type Quad} from '../../domain/quadGrid';
import {same,variation} from '../../domain/tilemap';
import type {Vec2} from '../../domain/types';
import {GuestPlatform,platformPlace,railZ} from './coastSea';
import {sprayVisibility} from './coastCamera';
import {MossBatch} from './coastMoss';
export {createMoss} from './coastMoss';

// Bathers occupy the centre of each quad. Keep the visible inlet inside the
// source cell but away from that seat and the landing, even after an expansion.
export function springOutlet(cell:Quad,landing?:Vec2) {
  const away=landing??cell.center;
  const corner=cell.points.reduce((best,q)=>gap(q,away)>gap(best,away)?q:best);
  return offset(cell.center,sub(corner,cell.center),.61);
}

function leg(view:CoastView,guest:Visit,index:number,step:number,alpha:number){
  const grid=view.grid;
  const from=grid.cell(guest.steps[index]),to=grid.cell(guest.steps[index+step]);
  const n=from.sides.findIndex(t=>t&&same(t,to.id));
  const slot=Math.max(index,index+step)===guest.entryIndex?guest.landing:undefined;
  const between=slot??crossing(from,n);
  const a=standingPoint(from),b=standingPoint(to),position=alpha<.5?offset(a,sub(between,a),alpha*2):
    offset(between,sub(b,between),alpha*2-1);
  const d=sub(b,a);
  return {position,yaw:Math.atan2(d.x,d.z),onSteps:!!slot};
}
type Stop={stage:Visit['stage'];column:number};
const onDeck=(stage:Visit['stage'])=>stage==='waiting'||stage==='boarding';

// A clear lane between the lamp and the outer mooring post. Running it in
// reverse serves a returning guest without cutting diagonally across water.
function gangway(at:Vec2,pier:number,slot:Vec2,t:number,outbound:boolean){
  const path=[slot,{x:pier-1.49,z:slot.z},{x:pier-1.24,z:-.84},{x:pier,z:-.84},{x:pier,z:0},at];
  if(!outbound)path.reverse();
  const lengths=path.slice(1).map((p,i)=>gap(path[i],p));
  let left=t*lengths.reduce((a,b)=>a+b,0);
  for(const [i,length] of lengths.entries()){
    if(left<=length||i===lengths.length-1){
      const d=sub(path[i+1],path[i]);
      return {position:offset(path[i],d,left/length),yaw:Math.atan2(d.x,d.z)};
    }
    left-=length;
  }
  throw Error('栈桥行程为空');
}

export function traveler(view:CoastView,g:Visit,time:number,alpha:number,pier:number,column=0,before?:Stop) {
  const at=standingPoint(view.grid.cell(g.steps[g.index])),phase=variation(7,g.id)*.01;
  const float=Math.sin(time*3+phase)*.046;
  const bathHeight=(surfaceY:number)=>surfaceY-.16+float*.36;
  const startY=baseY(view,g.steps[g.index]);
  let yaw=.18*Math.sin(time+phase),y=startY+.13+float,position=at;
  const previous=before&&onDeck(before.stage)?platformPlace(pier,before.column,before.stage==='boarding'):undefined;
  const departing=g.stage==='boarding'&&view.train.phase==='stopped'&&view.train.toDeparture===1;
  const outbound=previous&&g.stage==='walking'&&g.index===0;
  if(outbound||before&&!previous&&onDeck(g.stage)){
    // A dispatch shares this tick with the first road step. A late return
    // may also need to board before departure during the very same tick.
    const share=outbound ? .65 : departing ? .36 : 1;
    const slot=previous??platformPlace(pier,column,g.stage==='boarding');
    if(alpha<share)return {...gangway(at,pier,slot,alpha/share,!!outbound),y};
    alpha=share===1?1:(alpha-share)/(1-share);
  }
  if(g.stage==='waiting'||g.stage==='boarding'){
    const boarding=g.stage==='boarding';
    position=platformPlace(pier,column,boarding);
    if(previous)position=offset(previous,sub(position,previous),alpha*alpha*(3-2*alpha));
    if(boarding)yaw=Math.PI;
    const transfer=departing?alpha:!boarding&&g.age===1?1-alpha:0;
    if(transfer>0){
      // Cross the rail-side edge together, then fan out inside the carriage.
      // Moving sideways first would cut through the outer mooring post.
      const rear=view.queueLimit>4?3.73:1.65;
      const seat=pier+T.MathUtils.clamp((view.queueLimit-column)*.78-rear,-rear,1.65);
      position={x:T.MathUtils.lerp(position.x,seat,T.MathUtils.smoothstep(transfer,.57,1)),
        z:T.MathUtils.lerp(position.z,railZ,Math.min(1,transfer/.78))};
      y+=.36*Math.sin(Math.PI*transfer);
    }
  } else if(g.blocked) {
    // The final step into the bath is withheld until cleaning is complete.
    yaw=0;
  } else if(g.stage==='walking'||g.stage==='returning') {
    const step=g.stage==='walking'?1:-1;
    const move=leg(view,g,g.index,step,alpha);
    position=move.position;yaw=move.yaw;
    if(g.entryIndex!==undefined&&Math.max(g.index,g.index+step)>=g.entryIndex){
      const p=view.pools.find(p=>p.id===g.poolId)!;
      const level=bathHeight(p.surfaceY);
      const f=move.onSteps?(step>0?alpha:1-alpha):1;
      y=y+(level-y)*f;
    }else{
      // Each half-leg belongs to one side of the shared crossing. Sample
      // the walker's actual position so the climb reverses on the way home.
      const tile=g.steps[alpha<.5?g.index:g.index+step];
      y=((view.bridges&&bridgeDeck(view.bridges,tile.i))??groundY(view,tile,position))+.13+float;
    }
  }else if(g.stage==='bathing'){
    const pool=view.pools.find(p=>p.id===g.poolId)!;
    y=bathHeight(pool.surfaceY);
    if(g.landing)yaw+=Math.atan2(g.landing.x-at.x,g.landing.z-at.z);
  }
  return {position,yaw,y};
}

export class CoastMotion {
  readonly root=new T.Group();
  private readonly attendant:CoastAttendant;
  private readonly platform:GuestPlatform;
  private columnTick=-1;
  private lastColumns=new Map<string,Stop>();
  private columns=new Map<string,Stop>();
  get firstHand(){return this.attendant.firstHand;}
  private readonly column=new T.Group();
  private readonly plume=new T.Group();
  private readonly particles:T.Mesh[]=[];
  private readonly sprites:T.Sprite[]=[];
  private readonly spirits:MossBatch;
  private readonly ripples:T.Mesh[]=[];
  private readonly foam=new T.MeshBasicMaterial({color:0xcdfff3,transparent:true,opacity:.59,depthWrite:false});
  private readonly vapor:T.SpriteMaterial;
  private readonly jetMat=new T.MeshStandardMaterial({
    color:0x8af2e7,emissive:0x1c9590,emissiveIntensity:.4,transparent:true,opacity:.8,roughness:.17});
  private readonly flash=new T.MeshBasicMaterial({color:0xffde88,transparent:true,opacity:.83,depthWrite:false});
  private readonly impact:T.Mesh;
  private actionTime=-10;
  constructor(kit:CoastAssets) {
    this.attendant=new CoastAttendant(kit);
    this.platform=new GuestPlatform(kit);
    this.spirits=new MossBatch(kit);
    this.root.add(this.platform.root,this.spirits.root);
    this.impact=new T.Mesh(kit.ring,this.flash);this.impact.rotation.x=-Math.PI/2;
    this.root.add(this.attendant.avatar,this.column,this.impact);this.column.add(this.plume);
    const mist=document.createElement('canvas');mist.width=64;mist.height=64;
    const ctx=mist.getContext('2d')!,grad=ctx.createRadialGradient(32,32,0,32,32,32);
    grad.addColorStop(0,'rgba(255,255,255,.68)');grad.addColorStop(.55,'rgba(232,255,251,.27)');grad.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=grad;ctx.fillRect(0,0,64,64);
    this.vapor=new T.SpriteMaterial({map:new T.CanvasTexture(mist),transparent:true,opacity:.47,depthWrite:false});
    for(let n=0;n<6;n++){
      const s=new T.Sprite(this.vapor);this.sprites.push(s);this.column.add(s);
    }
    for(let n=0;n<4;n++){
      const a=n*2.3,pts=Array.from({length:12},(_,i)=>{
        const t=i/11,r=t*(.27+.035*n);
        return new T.Vector3(Math.cos(a)*r,-.48+(1.09+.1*n)*4*t*(1-t),Math.sin(a)*r);
      });
      const stream=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts),18,.042,6,false),this.jetMat);
      this.plume.add(stream);
    }
    for(let i=0;i<3;i++){
      const ring=new T.Mesh(kit.ring,this.foam);ring.rotation.x=-Math.PI/2;
      this.ripples.push(ring);this.column.add(ring);
    }
    for(let n=0;n<16;n++){
      const p=new T.Mesh(kit.ball,this.jetMat);this.particles.push(p);this.column.add(p);
    }
  }
  guestHead(id:string) {return this.spirits.head(id);}
  action(point:Vec2,time:number,groundY=0,showRing=true){
    this.actionTime=time;
    this.flash.visible=showRing;
    this.impact.position.set(point.x,groundY+.06,point.z);
  }
  update(view:CoastView,tool:CoastTool|null,p:Vec2,yaw:number,first:boolean,time:number,alpha:number,pier:number,shoulderPitch?:number,shoulderCamera?:T.PerspectiveCamera,groundY=surfaceY(view,view.grid.at(p),p),pressing=false) {
    const since=time-this.actionTime;
    this.impact.visible=since<.6&&!(view.maintenance&&tool==='brush');
    this.impact.scale.setScalar(.26+since*1.5);
    this.flash.opacity=Math.max(0,1-since*1.7);
    const bathing=!!view.maintenance&&view.pools.some(pool=>pool.volume>0&&pool.maintenance?.inside);
    this.attendant.update(view,bathing?null:tool,{position:p,groundY,yaw,first,time,sinceAction:since,shoulderPitch,shoulderCamera,pressing});
    this.column.visible=!!view.source&&(!view.waterway||view.pools.some(p=>p.source&&!!p.maintenance));
    if(view.source&&this.column.visible){
      const cell=view.grid.cell(view.source);
      const age=view.tick+alpha-view.discovered!;
      const burst=Math.max(0,1-age/4);
      const local=view.pools.find(pool=>pool.source);
      // A capped well feeds the bucket only. Use a small pair of concentric
      // rings at the collection point, never a plume over an empty basin.
      const capped=local?.maintenance;
      const outlet=local?springOutlet(cell,local.door?.slot):cell.center;
      const visible=shoulderCamera?sprayVisibility(p,shoulderCamera.position,outlet):1;
      this.jetMat.opacity=.8*visible;
      this.jetMat.depthWrite=visible===1;
      this.vapor.opacity=.47*visible;
      this.plume.visible=!capped&&visible>0;
      this.column.position.set(outlet.x,local?.surfaceY??baseY(view,view.source),outlet.z);
      this.plume.scale.x=this.plume.scale.z=local?.38:1;
      this.ripples.forEach((ring,n)=>{
        if(capped){
          ring.visible=capped.inletOpen&&n<2;
          ring.position.y=.009;
          const size=n===0?.093:.158+.01*Math.sin(time*3);
          ring.scale.set(size,size,.119);
          return;
        }
        ring.visible=!!local?.volume;
        if(!local?.volume)return;
        const t=(time*.39+n/3)%1;
        ring.position.y=.006;
        ring.scale.set(.09+.32*t,.08+.3*t,.085);
      });
      const height=(local?.31:.81)+1.85*burst;
      this.plume.scale.y=height*(1+.07*Math.sin(time*5.3));
      this.plume.rotation.y=time*.65;
      this.particles.forEach((drop,n)=>{
        drop.visible=!capped&&visible>0;
        const t=(n*.721+time*.878)%1,r=(local?.14:.42)*t;
        drop.position.set(Math.cos(n*1.9)*r,height*(1.14*4*t*(1-t)-.15),Math.sin(n*1.9)*r);
        drop.scale.set(.06,.118,.06);
      });
      this.sprites.forEach((s,n)=>{
        s.visible=!capped;
        const t=(time*.45+n/6)%1;
        s.position.set(t*.35+.22*Math.sin(time+n),.21+1.38*t,.18*Math.cos(n));
        s.scale.setScalar(Math.sin(t*Math.PI)*.86);
      });
    }
    this.platform.update(pier,view);
    if(view.tick!==this.columnTick){
      this.lastColumns=view.tick===this.columnTick+1?this.columns:new Map();
      this.columns=new Map();this.columnTick=view.tick;
    }
    let queueIndex=0,boardingIndex=0;
    this.spirits.update(view.seed,view.guests,g=>{
      const column=g.stage==='waiting'?queueIndex++:g.stage==='boarding'?boardingIndex++:0;
      const current=this.columns.get(g.id);
      if(current?.stage!==g.stage||current.column!==column)this.columns.set(g.id,{stage:g.stage,column});
      return traveler(view,g,time,alpha,pier,column,this.lastColumns.get(g.id));
    });
  }
  dispose(){
    this.platform.dispose();
    this.spirits.dispose();
    this.attendant.dispose();
    this.plume.traverse(m=>{if(m instanceof T.Mesh)m.geometry.dispose();});
    this.foam.dispose();this.jetMat.dispose();this.flash.dispose();this.vapor.map?.dispose();this.vapor.dispose();
  }
}
