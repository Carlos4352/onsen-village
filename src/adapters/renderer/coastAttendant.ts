import * as T from 'three/webgpu';
import {Batch,CoastAssets,clearInstances} from './coastAssets';
import type {CoastTool,CoastView} from '../../domain/coast';
import type {Vec2} from '../../domain/types';

// The grip is the origin and the working end points up. One static batch travels
// between the actor and the camera hand. Switching tools releases its instances.
function makeTool(kit:CoastAssets,root:T.Group,tool:CoastTool){
  const b=new Batch(kit);
  let tufts:T.Group|undefined;
  const metal=0x637683,edge=0xcbd9d4,wood=0xb77a46,cord=0x804028;
  if(tool==='entry'){
    // A sample of the timber ladder.
    for(const x of [-.09,.09]){
      b.draw(kit.bar,wood,x,.142,0,.042,.53,.042);
      b.draw(kit.bar,cord,x,.367,0,.05,.044,.05);
    }
    for(const y of [-.025,.142,.31])b.box(0xe0a669,0,y,0,.227,.034,.047);
  }else{
    const length=tool==='dig'?.8:.55;
    b.draw(kit.bar,wood,0,.098,0,.046,length,.046);
    for(const y of [-.089,.094])b.draw(kit.bar,cord,0,y,0,.052,.029,.052);
    switch(tool){
      case 'dig':
        b.draw(kit.bar,cord,0,-.27,0,.05,.2,.05,0,Math.PI/2);
        b.draw(kit.bar,metal,0,.456,0,.066,.158,.066);
        b.box(metal,0,.555,0,.224,.192,.042);
        b.draw(kit.rock,metal,0,.639,0,.24,.171,.052);
        b.box(edge,0,.473,0,.242,.027,.053);
        b.box(edge,0,.555,0,.027,.155,.055);
        break;
      case 'build':
        b.draw(kit.bar,metal,0,.319,0,.041,.135,.041);
        b.box(metal,0,.432,0,.165,.208,.019,0,0,.13);
        b.box(edge,0,.534,.014,.165,.024,.021,0,0,.13);
        break;
      case 'road':
        b.draw(kit.bar,cord,0,.319,0,.155,.307,.155,0,Math.PI/2);
        for(const x of [-.122,.122])b.draw(kit.bar,metal,x,.319,0,.163,.04,.163,0,Math.PI/2);
        break;
      case 'erase':
        b.box(metal,0,.335,0,.193,.082,.067);
        for(const x of [-1,1])b.draw(kit.cone,edge,x*.157,.299,0,.087,.204,.067,0,-x*1.97);
        break;
      case 'lamp':
        b.draw(kit.bar,cord,0,.292,0,.145,.036,.145);
        b.draw(kit.ball,0xffb84d,0,.405,0,.195,.239,.195);
        b.draw(kit.bar,cord,0,.514,0,.138,.029,.138);
        b.draw(kit.ring,metal,0,.565,0,.136,.136,.239);
        break;
      case 'brush':{
        // Keep the binding and cedar head rigid. Only the straw beyond
        // the binding yields when the working end is pressed into a stain.
        b.draw(kit.bar,0x99562b,0,.282,0,.064,.058,.064);
        b.box(wood,0,.337,0,.257,.06,.111);
        b.box(0x76422c,0,.366,0,.25,.012,.103);
        for(const x of [-.108,.108])b.box(0xd49c51,x,.337,0,.018,.064,.114);
        tufts=new T.Group();tufts.name='brush_tufts';tufts.position.y=.369;
        const straw=new Batch(kit);
        for(let i=-3;i<=3;i++)for(const row of [-1,1]){
          const h=.092+.005*Math.cos(i*3+row);
          straw.draw(kit.bar,(i+row)%3?0xe3bd73:0xf4da96,i*.035,h*.5,row*.024,.034,h,.048,0,-i*.029,row*.07);
        }
        straw.build(tufts);root.add(tufts);
        break;
      }
    }
  }
  b.build(root);
  return tufts;
}

// The feet define y=0. Keep the model's eyes at the neutral first-person
// height even when the player experiments with other camera heights.
export function buildAttendant(kit:CoastAssets,root:T.Group) {
  const body=new Batch(kit);
  const coat=0x27455f,hem=0x1d334c,cord=0xb4432e,stitch=0xe5ad58;
  // Split trousers, puttees and wooden sandals below an indigo work coat.
  for(const side of [-1,1]){
    const x=.118*side;
    body.draw(kit.bar,0x30364b,x,.416,0,.186,.474,.182);
    body.draw(kit.bar,0x42556a,x,.202,0,.151,.226,.154);
    for(const y of [.141,.265])body.draw(kit.bar,0xcba575,x,y,0,.155,.021,.158);
    body.box(0x523325,x,.024,.037,.156,.048,.249);
    body.draw(kit.rock,0x875333,x,.083,.037,.185,.142,.267);
    body.draw(kit.bar,coat,.268*side,1.003,0,.185,.46,.214,0,side*.18);
    body.draw(kit.bar,hem,.304*side,.814,0,.19,.081,.222,0,side*.18);
    body.draw(kit.bar,cord,.309*side,.789,0,.193,.023,.226,0,side*.18);
    body.draw(kit.ball,0xe4a46f,.316*side,.728,.041,.123,.159,.149);
  }
  body.draw(kit.cone,coat,0,.993,0,.573,.96,.449);
  body.draw(kit.bar,hem,0,.538,0,.565,.058,.447);
  body.draw(kit.bar,coat,0,1.004,0,.464,.449,.373);
  body.draw(kit.bar,0xe4a46f,0,1.245,0,.197,.145,.195);
  body.draw(kit.bar,hem,0,1.225,0,.353,.091,.332);
  for(const side of [-1,1]){
    body.box(0xe5c18d,.058*side,1.145,.181,.049,.227,.031,0,-side*.55);
    body.box(0xd2a768,.124*side,1.087,-.155,.03,.201,.027,0,-side*.25);
    body.box(cord,.034*side,.776,-.19,.061,.196,.025,0,side*.19);
  }
  body.draw(kit.bar,cord,0,.891,0,.485,.117,.397);
  body.draw(kit.bar,stitch,0,.886,0,.493,.019,.404);
  body.draw(kit.ball,0x973628,0,.887,-.194,.156,.103,.084);
  body.draw(kit.ball,0xe3ac74,0,1.469,.042,.409,.412,.382);
  body.draw(kit.ball,0x33262a,0,1.504,-.041,.439,.392,.397);
  for(const side of [-1,1]){
    body.draw(kit.ball,0x261d20,.073*side,1.48,.221,.03,.041,.034);
    body.draw(kit.ball,0x33262a,.173*side,1.493,.076,.076,.185,.129);
  }
  // Woven brim, three concentric seams and a lacquered button.
  body.draw(kit.cone,0x8b572f,0,1.66,0,.799,.241,.799);
  body.draw(kit.cone,0xe5aa4a,0,1.674,0,.802,.237,.802);
  body.draw(kit.cone,0xffda81,0,1.723,0,.47,.141,.47);
  body.draw(kit.bar,cord,0,1.774,0,.111,.052,.111);
  for(let n=0;n<3;n++){
    const width=.851-n*.218;
    body.draw(kit.ring,n===0?0x864527:0xc78839,0,1.553+n*.059,0,width,width,.30,0,0,Math.PI/2);
  }
  body.build(root);
}

// Conservative bounds in the attendant's local space, in metres. Keep the
// body visible when just a tool crosses the sight. The hand is at (-.316,.728,.041).
function capsule(a:[number,number,number],b:[number,number,number],radius:number){
  const start=new T.Vector3(...a),end=new T.Vector3(...b);
  return (ray:T.Ray)=>T.MathUtils.smoothstep(Math.sqrt(ray.distanceSqToSegment(start,end)),radius,radius+.08);
}
const torso=capsule([0,.18,0],[0,1.22,0],.29);
const hat=capsule([0,1.45,0],[0,1.61,0],.405);
const sleeve=capsule([-.31,.735,.039],[-.27,1.03,0],.123);
const shoulderRest=new T.Euler(1.16,0,-.24,'YXZ');
const grip:[number,number,number]=[-.316,.728,.041];
const alongHandle=(length:number)=>new T.Vector3(0,length,0).applyEuler(shoulderRest)
  .add(new T.Vector3(...grip)).toArray();
const blade=capsule(grip,alongHandle(.645),.154);
const pickaxe=capsule(grip,alongHandle(.645),.215);
const shaft=capsule(grip,alongHandle(-.33),.071);
const vessel=capsule([-.316,.4,.041],[-.316,.524,.041],.195);
const bow=capsule([-.316,.509,.041],[-.316,.728,.041],.13);
function shoulderOpacity(ray:T.Ray,tool:CoastTool|null){
  const coat=Math.min(torso(ray),hat(ray),sleeve(ray));
  const hand=tool===null?0:tool==='bucket'?Math.min(vessel(ray),bow(ray)):Math.min(shaft(ray),tool==='erase'?pickaxe(ray):blade(ray));
  return {coat,tool:Math.min(hand,coat)};
}

export interface AttendantPose {
  position:Vec2;
  groundY?:number;
  yaw:number;
  first:boolean;
  time:number;
  sinceAction:number;
  pressing?:boolean;
  shoulderPitch?:number;
  shoulderCamera?:T.PerspectiveCamera;
}

/** Owns the world model and the separate hand attached to the field camera.
 * Water and tool identity come from the session. Poses never alter a command. */
export class CoastAttendant {
  readonly firstHand=new T.Group();
  readonly avatar=new T.Group();
  private readonly body=new T.Group();
  private readonly pail=new T.Group();
  private readonly carried=new T.Group();
  private readonly pailGrip=new T.Group();
  private readonly wrist=new T.Group();
  private readonly closeCoat:T.MeshStandardMaterial;
  private readonly closeTool:T.MeshStandardMaterial;
  private readonly pailPaint:T.Material[]=[];
  private readonly sight=new T.Ray();
  private readonly inverse=new T.Matrix4();
  private readonly implement=new T.Group();
  private tufts?:T.Group;
  private activeTool?:CoastTool|null;
  private readonly fill:T.Mesh;
  private readonly fpFill:T.Mesh;
  constructor(private kit:CoastAssets) {
    buildAttendant(kit,this.body);this.avatar.add(this.body);
    // Fade only the local copies. Shared GLB materials and the first-person
    // hand must be unchanged on returning to first person.
    this.closeCoat=kit.shade.clone();
    this.closeCoat.transparent=true;
    this.closeTool=this.closeCoat.clone();
    this.body.traverse(o=>{if(o instanceof T.InstancedMesh)o.material=this.closeCoat;});
    const pail=kit.model('pail'),vessel=new T.Group();
    this.fill=new T.Mesh(kit.bar,kit.material(0x66e8e8));
    this.fill.scale.set(.306,.011,.306);this.fill.position.y=.28;
    // In world space the hand holds the bow. The close-up grips its near
    // end. Both bucket bodies and their water rotate around the hand.
    vessel.add(pail,this.fill);vessel.position.set(-.093,-.517,0);
    this.pail.add(vessel);this.pail.position.set(...grip);
    this.fpFill=this.fill.clone();
    this.carried.add(pail.clone(),this.fpFill);
    const paint=(source:T.Material)=>{
      const m=source.clone();m.transparent=true;this.pailPaint.push(m);
      return m;
    };
    this.pail.traverse(o=>{
      if(o instanceof T.Mesh)o.material=Array.isArray(o.material)?o.material.map(paint):paint(o.material);
    });
    this.pail.scale.setScalar(.8);this.carried.scale.copy(this.pail.scale);
    this.carried.rotation.y=Math.PI/2;
    this.carried.position.set(0,-.258,-.149);
    this.pailGrip.position.set(.26,-.241,-.509);
    this.pailGrip.add(this.carried);
    this.firstHand.add(this.wrist);this.wrist.add(this.pailGrip);
    this.body.add(this.pail,this.implement);
    const hand=new Batch(kit);
    hand.draw(kit.bar,0x294358,.302,-.367,-.377,.129,.291,.145,0,.213,-.784);
    hand.draw(kit.bar,0xce6336,.283,-.288,-.453,.135,.039,.146,0,.213,-.784);
    hand.draw(kit.ball,0xeab078,.264,-.241,-.509,.129,.134,.139);
    hand.draw(kit.ball,0xeab078,.231,-.218,-.496,.069,.079,.075);
    for(let n=0;n<3;n++){
      hand.draw(kit.ball,0xe5a168,.233+n*.024,-.249,-.461,.034,.076,.052,0,-.38);
    }
    hand.build(this.wrist);
  }
  update(view:Pick<CoastView,'bucket'|'bucketCapacity'>,tool:CoastTool|null,pose:AttendantPose){
    const {position:p,yaw,first,time,sinceAction:since,shoulderPitch,shoulderCamera}=pose;
    const close=T.MathUtils.smoothstep(-(shoulderPitch??0),1.06,1.31);
    this.firstHand.visible=first&&tool!==null;
    this.avatar.position.set(p.x,pose.groundY??0,p.z);this.avatar.rotation.y=yaw;
    this.body.rotation.z=.021*Math.sin(time*2);
    let coat=1,held=1;
    if(shoulderCamera){
      this.body.updateWorldMatrix(true,false);
      this.sight.origin.copy(shoulderCamera.position);
      shoulderCamera.getWorldDirection(this.sight.direction);
      this.sight.applyMatrix4(this.inverse.copy(this.body.matrixWorld).invert());
      const opacity=shoulderOpacity(this.sight,tool);
      coat=opacity.coat;held=opacity.tool;
    }
    this.closeCoat.opacity=coat;this.closeTool.opacity=held;
    this.avatar.visible=!first&&coat>0;
    this.implement.visible=tool!==null&&held>0;
    for(const m of this.pailPaint)m.opacity=held;
    this.pail.visible=tool==='bucket'&&held>0;
    this.pailGrip.visible=tool==='bucket';
    this.fill.visible=this.fpFill.visible=view.bucket>0;
    const level=view.bucket/view.bucketCapacity;
    this.fill.position.y=this.fpFill.position.y=.041+level*.239;
    const width=.25+.056*level;
    this.fill.scale.set(width,.011,width);
    this.fpFill.scale.copy(this.fill.scale);
    const dip=Math.sin(Math.PI*Math.min(1,since*2.6));
    if(this.activeTool!==tool){
      this.activeTool=tool;
      this.wrist.position.set(tool==='bucket'?.066:0,tool==='bucket'?-.016:0,0);
      clearInstances(this.implement);
      this.tufts=undefined;
      if(tool!==null&&tool!=='bucket'){
        this.tufts=makeTool(this.kit,this.implement,tool);
        this.implement.traverse(o=>{if(o instanceof T.InstancedMesh)o.material=this.closeTool;});
      }
    }
    const hand=first?this.firstHand:this.body;
    if(this.implement.parent!==hand)hand.add(this.implement);
    const pressure=pose.pressing?1:dip;
    if(this.tufts){
      this.tufts.rotation.z=pressure*(.39+.09*Math.sin(time*14));
      this.tufts.scale.y=1-.2*pressure;
      // Carry the grip with the wrist. At full pressure the near edge of the
      // bristles touches the stain just below the centre of the sight.
      this.wrist.position.x=first?pressure*(-.075+.016*Math.sin(time*14)):0;
    }
    if(first){
      this.implement.position.set(.258+(this.tufts?this.wrist.position.x:0),-.241,-.521);
      this.implement.rotation.set(-.73-(this.tufts ? .23*pressure : .956*dip),0,
        this.tufts?-.114+.49*pressure:-.114,'YXZ');
      this.implement.scale.setScalar(.826);
    }else{
      this.implement.position.set(...grip);
      // Cant the blade inward while leaving the wooden handle visible.
      const overShoulder=shoulderPitch!==undefined;
      this.implement.rotation.set((overShoulder?shoulderRest.x:1.29)+.71*dip+close*.23,0,
        overShoulder?shoulderRest.z:.385,'YXZ');
      this.implement.scale.setScalar(.944);
    }
    const swing=.042*Math.sin(time*3);
    this.pailGrip.rotation.z=swing-dip*.74;
    this.pail.rotation.z=swing-.06-close*.19-dip*.68;
  }
  dispose(){
    clearInstances(this.implement);clearInstances(this.body);clearInstances(this.firstHand);
    this.pailPaint.forEach(m=>m.dispose());this.closeTool.dispose();this.closeCoat.dispose();
  }
}
