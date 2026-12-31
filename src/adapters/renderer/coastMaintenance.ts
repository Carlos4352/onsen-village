import * as T from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {gap} from '../../domain/quadGrid';
import {bathFootHeight} from '../../domain/coastWashFloor';
import {tangent,variation} from '../../domain/tilemap';
import type {CoastView} from '../../domain/coast';
import type {DirtPatch,MaintenanceView} from '../../domain/coastMaintenance';
import type {Vec2} from '../../domain/types';

type Plate=MaintenanceView['plate'];
type Pool=CoastView['pools'][number];
type Point=[number,number,number];

// Local +X runs along the lip, +Z into the bath. These fittings share the
// rigid one-metre entrance frame, never the sweep/stretch of adjacent stones.
const cedar=0xad6534,dark=0x65381e,brass=0xe9af58,bronze=0x93582d,indigo=0x2b4050,ivory=0xfff2c5;
const lacquer={open:0x187460,yellow:0xd39317,red:0xbd3424,closed:indigo};

function woodwork(){
  const pieces:T.BufferGeometry[]=[];
  function add(geometry:T.BufferGeometry,rgb:number,[x,y,z]:Point,rx=0,rz=0){
    const g=geometry.index?geometry.toNonIndexed():geometry;
    const colors=new Float32Array(g.attributes.position.count*3),c=new T.Color(rgb);
    for(let i=0;i<colors.length;i+=3)c.toArray(colors,i);
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    pieces.push(g.rotateX(rx).rotateZ(rz).translate(x,y,z));
  }
  const box=(rgb:number,center:Point,size:Point,rx=0,rz=0)=>add(new T.BoxGeometry(...size),rgb,center,rx,rz);
  const peg=(rgb:number,center:Point,r:number,h:number,rx=0,rz=0)=>
    add(new T.CylinderGeometry(r,r,h,8),rgb,center,rx,rz);
  return {add,box,peg,finish:()=>mergeGeometries(pieces)};
}

// Two engraved faces on a clipped cedar shingle. The silhouette of the mark
// distinguishes the four states even in shadow or without colour perception.
function flipSign(plate:Plate){
  const {add,box,finish}=woodwork();
  function panel(width:number,height:number,thickness:number,color:number){
    const x=width/2,y=height/2,r=.019;
    const path=new T.Shape();
    path.moveTo(-x+r,-y);
    for(const [a,b] of [[x-r,-y],[x,-y+r],[x,y-r],[x-r,y],[-x+r,y],[-x,y-r],[-x,-y+r]])path.lineTo(a,b);
    path.closePath();
    add(new T.ExtrudeGeometry(path,{depth:thickness,bevelEnabled:false}),color,[0,0,-thickness/2]);
  }
  panel(.184,.202,.035,cedar);
  panel(.154,.17,.042,lacquer[plate]);
  for(const side of [-1,1]){
    const z=.024*side;
    if(plate==='open')add(new T.TorusGeometry(.042,.009,4,14),ivory,[0,0,z]);
    if(plate==='closed')box(ivory,[0,0,z],[.109,.021,.007]);
    if(plate==='red')for(const angle of [-.78,.78])
      box(ivory,[0,0,z],[.129,.021,.007],0,angle);
    if(plate==='yellow'){
      box(dark,[0,.018,z],[.022,.076,.007]);
      box(dark,[0,-.044,z],[.023,.023,.007]);
    }
    for(const x of [-.053,.053])box(brass,[x,.071,z],[.009,.009,.007]);
  }
  return finish();
}

const postX=.46,postZ=-.135,signY=.424,valveX=-.433;
function fixtures(open:boolean,steps:boolean){
  const {add,box,peg,finish}=woodwork();
  // The sign stays outside the cedar handrail even at full swing.
  box(dark,[postX,.147,postZ],[.047,.294,.053]);
  peg(bronze,[postX,.036,postZ],.046,.061);
  for(const y of [.079,.26,.286])box(y===.26?indigo:brass,[postX,y,postZ],[.055,.015,.061]);
  box(dark,[postX,.287,postZ],[.228,.025,.042]);
  for(const d of [-1,1]){
    box(cedar,[postX+d*.104,.363,postZ],[.018,.166,.035]);
    peg(brass,[postX+d*.103,signY,postZ],.015,.026,0,Math.PI/2);
  }
  // Brass collar and a lifting handwheel. Opening the valve exposes the spindle.
  const z=-.083,h=open ? .182 : .114;
  peg(indigo,[valveX,.029,z],.063,.052);
  peg(brass,[valveX,.059,z],.055,.019);
  peg(bronze,[valveX,h/2,z],.016,h);
  add(new T.TorusGeometry(.05,.01,5,12),open?0x268b80:0xbe4326,[valveX,h,z],Math.PI/2);
  box(brass,[valveX,h,z],open?[.014,.014,.097]:[.097,.014,.014]);
  peg(brass,[valveX,h+.004,z],.017,.023);
  if(steps){
    // Four removable treads clear the fixed A06 noses. Hinge pins and tie
    // bands at the centre distinguish the folding ladder from the stone steps.
    for(const x of [-.276,.276]){
      box(cedar,[x,-.106,.269],[.037,.039,.787],.551);
      for(const end of [-1,1])box(dark,[x,-.156-end*.192,.265+end*.314],[.039,.089,.048]);
      box(indigo,[x,-.106,.269],[.042,.044,.087],.551);
      peg(brass,[x,-.106,.269],.019,.063,0,Math.PI/2);
    }
    for(let i=0;i<4;i++)box(0xe1a15c,[0,.071-i*.109,.032+i*.177],[.565,.03,.065]);
  }
  return finish();
}

// A small sRGB atlas for mineral islands. The two rows share the same
// contour. On the second pass the stone shows through swept gaps in it.
// Columns hold the normal, aimed and pressed outlines, so changing aim
// only touches UVs. No sprites floating above a wall or transparent stacks.
const pixels=160;
function mottling(x:number,y:number){
  const u=Math.floor(x),v=Math.floor(y);
  function value(a:number,b:number){
    const h=Math.imul(a+73,374761393)^Math.imul(b-27,668265263);
    return ((Math.imul(h^(h>>>13),1274126177)>>>8)&65535)/65535-.5;
  }
  const mix=(a:number,b:number,t:number)=>a+(b-a)*t*t*(3-2*t);
  return mix(mix(value(u,v),value(u+1,v),x-u),mix(value(u,v+1),value(u+1,v+1),x-u),y-v);
}
function mineralAtlas(){
  const width=3*pixels,height=2*pixels,rgba=new Uint8Array(width*height*4);
  const sin=Math.sin;
  for(let j=0;j<pixels;j++)for(let i=0;i<pixels;i++){
    const x=2*(i+.5)/pixels-1,y=2*(j+.5)/pixels-1;
    // Patches grow along a mineral band, breaking up at the edges.
    // The second row retains narrow deposits between the brush tracks.
    const grain=mottling(i,j),base=mottling(3*x,3*y),fine=mottling(25*x,17*y),damp=mottling(9*x,5*y);
    const radius=Math.hypot(x,y),bend=y+.18*base+.09*sin(5*x);
    const r=Math.hypot(x,1.38*bend)+.38*damp+.18*fine+.09*grain;
    const sweep=y-.30*x+.12*x*x+.012*sin(x*16+y)+.016*grain;
    const streak=sin(sweep*34+1.02)+.34*sin(sweep*126)+damp;
    const edge=r>.815&&r<.87&&grain>-.36;
    const spot=r<.76||(r<.94&&fine>.18&&grain>.07);
    const tone=Math.round(17*grain+32*base+21*damp+16*fine+4*streak);
    for(let row=0;row<2;row++){
      const full=row===0;
      const dirt=spot&&(full||streak>.2||fine>.36);
      const salt=dirt&&(r>.63||base+.65*fine+.4*grain>.38||Math.abs(bend+damp*.06+.1)<.02);
      const color=salt?(full?0xc7955f:0xe7cca6):full?0x915533:0xb79068;
      for(let col=0;col<3;col++){
        const at=4*((j+row*pixels)*width+i+col*pixels);
        const ring=col>0&&edge;
        const paint=ring?(col===1?0xffe188:0x9cfff0):color;
        const k=ring?0:tone;
        rgba[at]=Math.min(255,(paint>>16)+k);
        rgba[at+1]=Math.min(255,((paint>>8)&255)+k);
        rgba[at+2]=Math.max(0,Math.min(255,(paint&255)+k));
        rgba[at+3]=radius<=1&&(dirt||ring)?255:0;
      }
    }
  }
  const map=new T.DataTexture(rgba,width,height);
  map.colorSpace=T.SRGBColorSpace;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

// Build one strip collection for the pool. On walls use every arc sample
// supplied by the simulation, including the central sample of a bent corner.
function stains(seed:number,pool:string,patches:readonly DirtPatch[],material:T.MeshStandardMaterial){
  const positions:number[]=[],faces:number[]=[],uv:number[]=[];
  const ranges=patches.filter(p=>p.layers).map(p=>{
    const first=positions.length/3,row=p.layers>1?0:1,flip=variation(seed,pool+'/'+p.id);
    const count=p.wall?.length??2;
    for(let i=0;i<count;i++){
      const u=i/(count-1),s=p.wall?.[i],a=first+2*i;
      for(const side of [-1,1]){
        if(s)positions.push(s.x,p.y+side*p.halfHeight,s.z);
        else positions.push(p.point.x+(2*u-1)*p.halfWidth,p.y,p.point.z-side*p.halfHeight);
        uv.push((flip&1?1-u:u)/3,(row+((flip&2?-side:side)+1)/2)/2);
      }
      if(i)faces.push(a-2,a,a+1,a-2,a+1,a-1);
    }
    return {id:p.id,point:p.point,first,last:first+2*count,column:0};
  });
  const g=new T.BufferGeometry();
  const texcoords=new T.Float32BufferAttribute(uv,2);
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',texcoords);g.setIndex(faces);g.computeVertexNormals();
  const mesh=new T.Mesh(g,material);
  mesh.name='bath_stains';
  let near=false,flashUntil=0;
  function aim(time:number,id:number|undefined,pressing:boolean,position?:Vec2){
    const last=ranges.length===1&&!!position&&gap(position,ranges[0].point)<1.2;
    if(last&&!near)flashUntil=time+.68;
    near=last;
    for(const range of ranges){
      const column=id===range.id?(pressing?2:1):last&&time<flashUntil?1:0;
      if(column===range.column)continue;
      for(let n=range.first;n<range.last;n++)texcoords.setX(n,uv[2*n]+column/3);
      texcoords.needsUpdate=true;
      range.column=column;
    }
  }
  return {mesh,patches,aim};
}

type Bay={
  local:T.Group;
  plate:T.Mesh;
  stand:T.Mesh;
  swirl:T.Mesh;
  flipAt:number;
  marks?:ReturnType<typeof stains>;
};

/** All heights and work progress come from the snapshot. Fittings, flow
 * and mineral strips each share one material across the island. */
export class CoastMaintenance {
  readonly root=new T.Group();
  private readonly bays=new Map<string,Bay>();
  private readonly pieces=new Map<string,T.BufferGeometry>();
  private readonly timber=new T.MeshStandardMaterial({vertexColors:true,roughness:.73});
  private readonly foam=new T.MeshBasicMaterial({color:0xd4fff0});
  private readonly wake=[0,1].map(()=>{
    const mesh=new T.Mesh(this.piece('wake',()=>new T.RingGeometry(.963,1,40,1,0,4.85)),
      new T.MeshBasicMaterial({color:0xe8fffb,transparent:true,depthWrite:false}));
    mesh.name='bath_wake';mesh.rotation.x=-Math.PI/2;mesh.visible=false;
    return mesh;
  });
  private pigment?:T.MeshStandardMaterial;

  private piece(key:string,create:()=>T.BufferGeometry){
    let g=this.pieces.get(key);
    if(!g){g=create();this.pieces.set(key,g);}
    return g;
  }
  private entrance(pool:Pool,m:MaintenanceView,time:number){
    const door=pool.door!,axis=tangent(door),steps=pool.entry==='steps'&&m.stage==='dry';
    const face=this.piece(m.plate,()=>flipSign(m.plate));
    const fittings=this.piece('stand/'+m.drainOpen+'/'+steps,()=>fixtures(m.drainOpen,steps));
    let bay=this.bays.get(pool.id);
    if(!bay){
      const local=new T.Group(),plate=new T.Mesh(face,this.timber),stand=new T.Mesh(fittings,this.timber);
      const swirl=new T.Mesh(this.piece('eddy',()=>new T.RingGeometry(.047,.059,18,1,0,4.92)),this.foam);
      plate.name='bath_sign';stand.name='bath_fittings';swirl.name='bath_eddy';
      plate.position.set(postX,signY,postZ);
      plate.castShadow=stand.castShadow=plate.receiveShadow=stand.receiveShadow=true;
      local.add(stand,plate,swirl);
      this.root.add(local);
      bay={local,plate,stand,swirl,flipAt:-1};
      this.bays.set(pool.id,bay);
    }
    const {local,plate,stand,swirl}=bay;
    local.position.set(door.slot.x,pool.baseY,door.slot.z);
    local.rotation.y=Math.atan2(-axis.z,axis.x);
    if(plate.geometry!==face){plate.geometry=face;bay.flipAt=time;}
    // Tilt toward the dry approach so a standing player can read the sign.
    plate.rotation.x=.29+Math.PI*(T.MathUtils.smoothstep(time-bay.flipAt,0,.35)-1);
    stand.geometry=fittings;
    swirl.visible=m.drainOpen&&pool.volume>0;
    swirl.position.set(valveX,pool.surfaceY-pool.baseY+.009,.109);
    swirl.rotation.set(-Math.PI/2,0,time*6);
    swirl.scale.setScalar(.93+.09*Math.sin(time*5));
    return bay;
  }

  update(view:CoastView,time:number,hover?:number,pressing=false,position?:Vec2){
    for(const rim of this.wake)rim.visible=false;
    for(const [id,bay] of this.bays)if(!view.pools.some(p=>p.id===id&&p.maintenance&&p.door)){
      this.root.remove(bay.local);this.clearMarks(bay);this.bays.delete(id);
    }
    for(const pool of view.pools){
      const m=pool.maintenance;
      if(!m||!pool.door)continue;
      const bay=this.entrance(pool,m,time);
      if(position&&m.inside&&m.floor&&pool.volume>0){
        // The owner stands on the actual floor. Rings fade out on the step
        // where the soles come back out of the water.
        const depth=pool.surfaceY-bathFootHeight(m.floor,position,pool.baseY);
        if(depth>.015)this.wake.forEach((rim,i)=>{
          const phase=(time*.82+i*.5)%1,size=.138+.218*phase;
          if(!rim.parent)this.root.add(rim);
          rim.visible=true;rim.position.set(position.x,pool.surfaceY+.006,position.z);
          rim.rotation.z=time*.35+i*3.14;
          rim.scale.set(size,size*.95,1);
          rim.material.opacity=.68*Math.sin(phase*Math.PI)*Math.min(1,depth*9);
        });
      }
      if(bay.marks&&bay.marks.patches!==m.patches)this.clearMarks(bay);
      if(!m.remaining)continue;
      if(!bay.marks){
        this.pigment??=new T.MeshStandardMaterial({map:mineralAtlas(),alphaTest:.47,roughness:.91});
        bay.marks=stains(view.seed,pool.id,m.patches,this.pigment);
        this.root.add(bay.marks.mesh);
      }
      bay.marks.aim(time,m.inside?hover:undefined,pressing,m.inside?position:undefined);
    }
    for(const rim of this.wake)if(!rim.visible&&rim.parent)this.root.remove(rim);
  }
  private clearMarks(bay:Bay){
    if(!bay.marks)return;
    this.root.remove(bay.marks.mesh);
    bay.marks.mesh.geometry.dispose();
    bay.marks=undefined;
  }
  dispose(){
    for(const bay of this.bays.values())this.clearMarks(bay);
    this.bays.clear();this.root.clear();
    this.wake.forEach(r=>r.material.dispose());
    this.pieces.forEach(g=>g.dispose());this.pieces.clear();
    this.timber.dispose();this.foam.dispose();this.pigment?.map?.dispose();this.pigment?.dispose();
  }
}
