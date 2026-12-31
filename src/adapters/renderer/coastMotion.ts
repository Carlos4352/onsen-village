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
import {railZ} from './coastSea';
import {sprayVisibility} from './coastCamera';

// B01 faces +Z and its feet sit at the local origin. B12 is a separate ring
// above the two leaves. Both use the same asset library across all visitors.
const mossScale=1.41,haloHeight=.576;
export function createMoss(kit:CoastAssets,seed:number,id:string){
  const spirit=kit.model('moss');
  const halo=new T.Mesh(kit.ring,kit.material(variation(seed,id)%2?0xffc465:0xadebda));
  halo.rotation.x=Math.PI/2;
  halo.position.y=haloHeight;
  halo.scale.setScalar(.24);
  spirit.add(halo);
  spirit.scale.setScalar(mossScale);
  return spirit;
}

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
export function traveler(view:CoastView,g:Visit,time:number,alpha:number,pier:number) {
  const at=standingPoint(view.grid.cell(g.steps[g.index])),phase=variation(7,g.id)*.01;
  const float=Math.sin(time*3+phase)*.046;
  const bathHeight=(surfaceY:number)=>surfaceY-.16+float*.36;
  const startY=baseY(view,g.steps[g.index]);
  let yaw=.18*Math.sin(time+phase),y=startY+.13+float,position=at;
  if(g.age===1) {
    const boat={x:pier,z:railZ+.38};
    position=offset(boat,sub(at,boat),alpha);
    y+=.25*Math.sin(Math.PI*alpha);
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
  } else if(g.stage==='boarding') {
    const boat={x:pier+.23,z:railZ+.75};
    position=offset(at,sub(boat,at),Math.min(1,(view.train.phase==='stopped'?.88:.45)));
    yaw=Math.PI;
  } else position={x:at.x-.22,z:at.z};
  return {position,yaw,y};
}

export class CoastMotion {
  readonly root=new T.Group();
  private readonly attendant:CoastAttendant;
  get firstHand(){return this.attendant.firstHand;}
  private readonly column=new T.Group();
  private readonly plume=new T.Group();
  private readonly particles:T.Mesh[]=[];
  private readonly sprites:T.Sprite[]=[];
  private readonly spirits=new Map<string,T.Group>();
  private readonly ripples:T.Mesh[]=[];
  private readonly foam=new T.MeshBasicMaterial({color:0xcdfff3,transparent:true,opacity:.59,depthWrite:false});
  private readonly vapor:T.SpriteMaterial;
  private readonly jetMat=new T.MeshStandardMaterial({
    color:0x8af2e7,emissive:0x1c9590,emissiveIntensity:.4,transparent:true,opacity:.8,roughness:.17});
  private readonly flash=new T.MeshBasicMaterial({color:0xffde88,transparent:true,opacity:.83,depthWrite:false});
  private readonly impact:T.Mesh;
  private actionTime=-10;
  constructor(private kit:CoastAssets) {
    this.attendant=new CoastAttendant(kit);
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
  guestHead(id:string) {
    const p=this.spirits.get(id)?.position;
    if(p)return {x:p.x,y:p.y+haloHeight*mossScale+.068,z:p.z};
  }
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
    for(const [id,guest] of this.spirits)if(!view.guests.some(g=>g.id===id)){
      this.root.remove(guest);this.spirits.delete(id);
    }
    let queueIndex=0,boardingIndex=0;
    const departing=view.guests.filter(g=>g.stage==='boarding').length;
    view.guests.forEach(g=>{
      let spirit=this.spirits.get(g.id);
      if(!spirit){
        spirit=createMoss(this.kit,view.seed,g.id);
        this.spirits.set(g.id,spirit);this.root.add(spirit);
      }
      const {position,yaw,y}=traveler(view,g,time,alpha,pier);
      // Stand in two lines at the station, leaving the walking path clear.
      const dx=g.stage==='waiting' ? (queueIndex++-(view.waiting-1)/2)*.74 :
        g.stage==='boarding' ? (boardingIndex++-(departing-1)/2)*.74 : 0;
      spirit.position.set(position.x+dx,y,position.z);spirit.rotation.y=yaw;
    });
  }
  dispose(){
    this.spirits.forEach(guest=>this.root.remove(guest));this.spirits.clear();
    this.attendant.dispose();
    this.plume.traverse(m=>{if(m instanceof T.Mesh)m.geometry.dispose();});
    this.foam.dispose();this.jetMat.dispose();this.flash.dispose();this.vapor.map?.dispose();this.vapor.dispose();
  }
}
