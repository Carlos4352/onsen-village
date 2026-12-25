import * as T from 'three/webgpu';
import {Batch,CoastAssets,clearInstances} from './coastAssets';
import type {CoastTool,CoastView} from '../../domain/coast';
import type {Visit} from '../../domain/coastGuests';
import {gap,mid,offset,sub} from '../../domain/quadGrid';
import {same,variation} from '../../domain/tilemap';
import type {Vec2} from '../../domain/types';
import {railZ} from './coastSea';

function leg(view:CoastView,guest:Visit,index:number,step:number,alpha:number){
  const grid=view.grid;
  const from=grid.cell(guest.steps[index]),to=grid.cell(guest.steps[index+step]);
  const n=from.sides.findIndex(t=>t&&same(t,to.id));
  const slot=Math.max(index,index+step)===guest.entryIndex?guest.landing:undefined;
  const between=slot??mid(from.points[n],from.points[(n+1)%4]);
  const position=alpha<.5?offset(from.center,sub(between,from.center),alpha*2):
    offset(between,sub(to.center,between),alpha*2-1);
  const d=sub(to.center,from.center);
  return {position,yaw:Math.atan2(d.x,d.z),onSteps:!!slot};
}
function traveler(view:CoastView,g:Visit,time:number,alpha:number,pier:number) {
  const at=view.grid.center(g.steps[g.index]),phase=variation(7,g.id)*.01;
  const float=Math.sin(time*3+phase)*.046;
  let yaw=.18*Math.sin(time+phase),y=.13+float,position=at;
  if(g.age===1) {
    const boat={x:pier,z:railZ+.38};
    position=offset(boat,sub(at,boat),alpha);
    y+=.25*Math.sin(Math.PI*alpha);
  } else if(g.stage==='walking'||g.stage==='returning') {
    const step=g.stage==='walking'?1:-1;
    const move=leg(view,g,g.index,step,alpha);
    position=move.position;yaw=move.yaw;
    if(g.entryIndex!==undefined&&Math.max(g.index,g.index+step)>=g.entryIndex){
      const p=view.pools.find(p=>p.id===g.poolId)!;
      const level=-.5+p.volume/(1000*p.shape.areaM2)-.16+float*.36;
      const f=move.onSteps?(step>0?alpha:1-alpha):1;
      y=y+(level-y)*f;
    }
  }else if(g.stage==='bathing'){
    const pool=view.pools.find(p=>p.id===g.poolId)!;
    y=-.5+pool.volume/(1000*pool.shape.areaM2)-.16+float*.36;
  } else if(g.stage==='boarding') {
    const boat={x:pier+.23,z:railZ+.75};
    position=offset(at,sub(boat,at),Math.min(1,(view.train.phase==='stopped'?.88:.45)));
    yaw=Math.PI;
  } else position={x:at.x-.22,z:at.z};
  return {position,yaw,y};
}

export class CoastMotion {
  readonly root=new T.Group();
  readonly firstHand=new T.Group();
  private readonly avatar=new T.Group();
  private readonly body=new T.Group();
  private readonly pail=new T.Group();
  private readonly carried=new T.Group();
  private readonly spade=new T.Group();
  private readonly handSpade=new T.Group();
  private readonly column=new T.Group();
  private readonly plume=new T.Group();
  private readonly particles:T.Mesh[]=[];
  private readonly sprites:T.Sprite[]=[];
  private readonly spirits=new Map<string,T.Group>();
  private readonly fill:T.Mesh;
  private readonly fpFill:T.Mesh;
  private readonly ripples:T.Mesh[]=[];
  private readonly foam=new T.MeshBasicMaterial({color:0xcdfff3,transparent:true,opacity:.59,depthWrite:false});
  private readonly vapor:T.SpriteMaterial;
  private readonly jetMat=new T.MeshStandardMaterial({
    color:0x8af2e7,emissive:0x1c9590,emissiveIntensity:.4,transparent:true,opacity:.8,roughness:.17});
  private readonly flash=new T.MeshBasicMaterial({color:0xffde88,transparent:true,opacity:.83,depthWrite:false});
  private readonly impact:T.Mesh;
  private actionTime=-10;
  private readonly spout=new T.Group();
  constructor(private kit:CoastAssets) {
    const body=new Batch(kit);
    // The attendant wears an indigo coat, a red cord and a woven travelling hat.
    body.draw(kit.cone,0x253f5a,0,.47,0,.48,.88,.45);
    body.draw(kit.bar,0x334c64,0,.52,0,.39,.38,.32);
    body.draw(kit.bar,0xc45337,0,.47,0,.4,.066,.373);
    body.draw(kit.ball,0xe3ac74,0,.82,.045,.36,.37,.352);
    body.draw(kit.ball,0x33262a,0,.86,-.038,.39,.38,.36);
    for(const x of [-.105,.105]) {
      body.draw(kit.bar,0x34333a,x,.17,0,.121,.25,.12);
      body.draw(kit.rock,0x573a2a,x,.07,.036,.15,.115,.23);
      body.draw(kit.bar,0x294358,x*2.28,.51,0,.14,.31,.16,0,Math.sign(x)*.25);
      body.draw(kit.ball,0xd79359,x*2.53,.365,0,.1,.11,.118);
      body.draw(kit.ball,0x261d20,x*.61,.82,.208,.026,.032,.031);
    }
    body.draw(kit.cone,0x8b572f,0,.986,0,.709,.235,.709);
    body.draw(kit.cone,0xe5aa4a,0,1.007,0,.717,.232,.717);
    body.draw(kit.cone,0xffda81,0,1.062,0,.42,.134,.42);
    body.draw(kit.bar,0xb8442a,0,1.107,0,.101,.05,.101);
    body.build(this.body);this.avatar.add(this.body);
    const pail=kit.model('pail');this.pail.add(pail);
    this.fill=new T.Mesh(kit.bar,kit.material(0x66e8e8));
    this.fill.scale.set(.306,.011,.306);this.fill.position.y=.28;
    this.pail.add(this.fill);this.fpFill=this.fill.clone();
    this.carried.add(pail.clone(),this.fpFill);
    this.pail.scale.setScalar(.8);this.pail.position.set(-.333,.038,0);
    this.carried.position.set(.232,-.532,-.74);
    this.firstHand.add(this.carried);this.avatar.add(this.pail);
    const makeSpade=(root:T.Group)=>{
      const b=new Batch(kit);
      b.draw(kit.bar,0xa76535,0,.32,0,.039,.99,.039);
      b.draw(kit.bar,0x713722,0,.82,0,.061,.195,.061,0,Math.PI/2);
      b.draw(kit.bar,0x4b5455,0,-.1,0,.057,.181,.057);
      b.draw(kit.rock,0x819397,0,-.25,0,.246,.32,.061);
      b.build(root);
    };
    makeSpade(this.spade);makeSpade(this.handSpade);
    this.spade.position.set(.332,.431,.065);this.spade.rotation.z=-.32;
    this.avatar.add(this.spade);this.firstHand.add(this.handSpade);
    this.handSpade.position.set(.32,-.32,-.64);this.handSpade.rotation.set(-.52,0,-.39);
    this.impact=new T.Mesh(kit.ring,this.flash);this.impact.rotation.x=-Math.PI/2;
    this.root.add(this.avatar,this.column,this.impact);this.column.add(this.plume,this.spout);
    const stone=new Batch(kit);
    for(let i=0;i<9;i++){
      const a=i*Math.PI*2/9;
      stone.draw(kit.rock,[0x725952,0x735447,0x405251][i%3],.23*Math.sin(a),-.055,.23*Math.cos(a),.23,.17+i%3*.045,.197,a);
    }
    stone.build(this.spout);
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
  action(point:Vec2,time:number){
    this.actionTime=time;
    this.impact.position.set(point.x,.06,point.z);
  }
  update(view:CoastView,tool:CoastTool,p:Vec2,yaw:number,first:boolean,time:number,alpha:number,pier:number) {
    const since=time-this.actionTime;
    this.impact.visible=since<.6;
    this.impact.scale.setScalar(.26+since*1.5);
    this.flash.opacity=Math.max(0,1-since*1.7);
    this.avatar.visible=!first;
    this.firstHand.visible=first;
    this.avatar.position.set(p.x,0,p.z);this.avatar.rotation.y=yaw;
    this.body.rotation.z=.021*Math.sin(time*2);
    this.pail.visible=this.carried.visible=tool==='bucket'||view.bucket>0;
    this.fill.visible=this.fpFill.visible=view.bucket>0;
    this.spade.visible=this.handSpade.visible=tool==='dig';
    const dip=Math.sin(Math.PI*Math.min(1,since*2.6));
    this.spade.rotation.x=.85*dip;this.handSpade.rotation.x=-.52-.92*dip;
    this.pail.rotation.z=this.carried.rotation.z=.055*Math.sin(time*3)+dip;
    this.column.visible=!!view.source;
    if(view.source){
      const pt=view.grid.center(view.source);

      const age=view.tick+alpha-view.discovered!;
      const burst=Math.max(0,1-age/4);
      const local=view.pools.find(pool=>pool.source);
      const compact=local?.shape.cells.length===1&&local.door;
      const farWall=compact?offset(pt,sub(pt,compact.slot),.58):pt;
      this.column.position.set(farWall.x,0,farWall.z);
      this.plume.scale.x=this.plume.scale.z=compact?.38:1;
      this.spout.visible=!local;
      this.ripples.forEach((ring,n)=>{
        ring.visible=!!local?.volume;
        if(!local?.volume)return;
        const t=(time*.39+n/3)%1;
        ring.position.y=-.494+local.volume/(1000*local.shape.areaM2);
        ring.scale.set(.12+.62*t,.11+.55*t,.085);
      });
      const height=(compact?.31:local?.48:.81)+1.85*burst;
      this.plume.scale.y=height*(1+.07*Math.sin(time*5.3));
      this.plume.rotation.y=time*.65;
      this.particles.forEach((drop,n)=>{
        const t=(n*.721+time*.878)%1,r=(compact?.14:.42)*t;
        drop.position.set(Math.cos(n*1.9)*r,height*(1.14*4*t*(1-t)-.15),Math.sin(n*1.9)*r);
        drop.scale.set(.06,.118,.06);
      });
      this.sprites.forEach((s,n)=>{
        const t=(time*.45+n/6)%1;
        s.position.set(t*.35+.22*Math.sin(time+n),.21+1.38*t,.18*Math.cos(n));
        s.scale.setScalar(Math.sin(t*Math.PI)*.86);
      });
    }
    for(const [id,guest] of this.spirits)if(!view.guests.some(g=>g.id===id)){
      this.root.remove(guest);this.spirits.delete(id);
    }
    view.guests.forEach((g,index)=>{
      let spirit=this.spirits.get(g.id);
      if(!spirit){
        spirit=this.kit.model('moss');
        const halo=new T.Mesh(this.kit.ring,this.kit.material(variation(view.seed,g.id)%2?0xffc465:0xadebda));
        halo.rotation.x=Math.PI/2;halo.position.y=.576;halo.scale.setScalar(.24);spirit.add(halo);
        spirit.scale.setScalar(1.41);this.spirits.set(g.id,spirit);this.root.add(spirit);
      }
      const {position,yaw,y}=traveler(view,g,time,alpha,pier);
      const near=gap(position,view.grid.center(view.station))<.68;
      spirit.position.set(position.x+(near?index*.21:0),y,position.z);spirit.rotation.y=yaw;
    });
  }
  dispose(){
    clearInstances(this.body);clearInstances(this.spade);clearInstances(this.handSpade);clearInstances(this.spout);
    this.plume.traverse(m=>{if(m instanceof T.Mesh)m.geometry.dispose();});
    this.foam.dispose();this.jetMat.dispose();this.flash.dispose();this.vapor.map?.dispose();this.vapor.dispose();
  }
}
