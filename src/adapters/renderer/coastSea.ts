import * as T from 'three/webgpu';
import {Batch,CoastAssets,clearInstances} from './coastAssets';
import type {CoastView} from '../../domain/coast';
import {mid,sub,dot,type IslandGrid} from '../../domain/quadGrid';
import {coastRing,tideY} from './duoShore';
import {variation} from '../../domain/tilemap';

export const railZ=-2.05;

function timberDeck(batch:Batch,x:number,width:number){
  const timber=[0x965e38,0xab724f,0xbc8051];
  for(let j=0;j<8;j++)batch.box(timber[j%3],x,.014,-.094-j*.174,width,.1,.159);
}

// Keep both rows clear of the lamp arms, the central gangway and the
// reception counter. The coastline can recede immediately beside the pier.
export function platformPlace(pier:number,column:number,boarding:boolean){
  return {x:pier-1.61-column*.78,z:boarding?-1.07:-.32};
}

export class GuestPlatform {
  readonly root=new T.Group();
  private columns=0;
  constructor(private readonly kit:CoastAssets){}
  update(pier:number,v:Pick<CoastView,'guests'|'queueLimit'|'source'|'mail'>){
    this.root.visible=!!v.source||!!v.guests.length;
    if(!this.root.visible)return;
    this.root.position.x=pier;
    let waiting=0,boarding=0;
    for(const g of v.guests){
      if(g.stage==='waiting')waiting++;
      if(g.stage==='boarding')boarding++;
    }
    // Letter guests do not consume the ordinary queue allowance. Several
    // batches can also return together before the next train departs.
    const columns=Math.max(v.queueLimit+(v.mail?1:0),waiting,boarding);
    if(this.columns===columns)return;
    this.columns=columns;
    clearInstances(this.root);
    const left=platformPlace(0,columns-1,false).x-.43,right=-.735;
    const width=right-left,count=Math.ceil(width/1.5),batch=new Batch(this.kit);
    timberDeck(batch,(left+right)/2,width);
    for(const z of [-.137,-1.317]){
      batch.box(0x75442c,(left+right)/2,-.08,z,width-.03,.13,.14);
      for(let i=0;i<=count;i++)batch.draw(this.kit.bar,0x70432e,left+.16+i*(width-.32)/count,-.25,z,.162,.52,.162);
    }
    batch.build(this.root);
  }
  dispose(){clearInstances(this.root);}
}

// Clip out the actual island. Projecting rings from the centre would fold
// across an inlet and paint water over deep, otherwise dry excavations.
function shoreline(grid:IslandGrid){
  const traced=grid.trace(grid.cells.map(q=>q.id));
  if(!traced.ok)throw Error('海岛外环不连续');
  const ring=coastRing(grid,traced.value.outer.vertices);
  const sides=ring.map((a,i)=>{
    const v=sub(ring[(i+1)%ring.length],a);
    return {a,v,invLength2:1/dot(v,v)};
  });
  function distance(x:number,z:number){
    let best=Infinity;
    for(const {a,v,invLength2} of sides){
      const dx=x-a.x,dz=z-a.z;
      const t=Math.min(1,Math.max(0,(dx*v.x+dz*v.z)*invLength2));
      best=Math.min(best,(dx-t*v.x)**2+(dz-t*v.z)**2);
    }
    return Math.sqrt(best);
  }
  return {ring,distance};
}

function ocean(grid:IslandGrid,coast:ReturnType<typeof shoreline>) {
  const outer=new T.Shape([[-120,-120],[grid.width+120,-120],[grid.width+120,grid.depth+120],[-120,grid.depth+120]]
    .map(([x,z])=>new T.Vector2(x,-z)));
  outer.holes.push(new T.Path(coast.ring.map(p=>new T.Vector2(p.x,-p.z))));
  const geometry=new T.ShapeGeometry(outer).rotateX(-Math.PI/2).translate(0,tideY,0);
  // Bake the distance ramp once per island. No per-frame coastline queries.
  const size=192,pad=12,w=grid.width+2*pad,d=grid.depth+2*pad;
  const bands=[0,.45,1.4,3.1,6.4,pad];
  const palette=[0x6bbfb2,0x52b0a9,0x42959b,0x347d8a,0x316b79,0x345d73].map(c=>new T.Color(c));
  const pixels=new Uint8Array(size*size*4),color=new T.Color();
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const distance=Math.min(pad,coast.distance((x+.5)*w/size-pad,(z+.5)*d/size-pad));
    let i=1;
    while(distance>bands[i])i++;
    color.lerpColors(palette[i-1],palette[i],(distance-bands[i-1])/(bands[i]-bands[i-1]));
    const start=(z*size+x)*4;
    pixels[start]=Math.round(color.r*255);pixels[start+1]=Math.round(color.g*255);
    pixels[start+2]=Math.round(color.b*255);pixels[start+3]=255;
  }
  const map=new T.DataTexture(pixels,size,size);
  map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true;
  const position=geometry.getAttribute('position'),uv=geometry.getAttribute('uv');
  for(let n=0;n<position.count;n++)uv.setXY(n,(position.getX(n)+pad)/w,(position.getZ(n)+pad)/d);
  return new T.Mesh(geometry,new T.MeshBasicMaterial({map}));
}
export class Scenery {
  readonly root=new T.Group();
  private readonly instances=new T.Group();
  private readonly water:ReturnType<typeof ocean>;
  readonly train:T.Mesh;
  readonly extension:T.Mesh;
  readonly stationX:number;
  private readonly travel:number;
  constructor(kit:CoastAssets,grid:IslandGrid,low:boolean,reception=false){
    const base=new Batch(kit),w=grid.width,d=grid.depth;
    const at=grid.cell(grid.station),count=at.points.length,k=at.sides.findIndex((n,i)=>!n&&at.points[i].z===0&&at.points[(i+1)%count].z===0);
    const pier=this.stationX=mid(at.points[k],at.points[(k+1)%count]).x;
    const random=(n:number)=>variation(2119,'island'+n)/4294967296;
    const coast=shoreline(grid);
    this.water=ocean(grid,coast);
    this.root.add(this.water,this.instances);
    for(let i=0;i<(low?430:850);i++){
      const x=-10+random(i*5)*(w+20),z=-7+random(i*5+1)*(d+14);
      if(!grid.at({x,z})&&coast.distance(x,z)>.34){
        const col=[0x5faca8,0x8cd7c9,0x93d2c1,0x426f7b][i%4];
        base.box(col,x,-.365,z,.06+random(i*5+2)*.55,.006,.014+random(i*5+3)*.025);
      }
    }
    const shrub=(x:number,y:number,z:number,s:number,plum=false)=>{
      base.model(plum?'c04':'c05',x,y,z,x+z,s,s,s);
    };
    const pine=(x:number,y:number,z:number,s:number)=>{
      base.model('c06',x,y,z,z,s,s,s);
    };
    // Keep all offshore props separate from the playable tiles. No sea-facing
    // tile variants or strings of pebbles along the buildable boundary.
    const offshore=(x:number,z:number,r:number)=>{
      const direction=x>w/2?1:-1;
      while(grid.at({x,z})||coast.distance(x,z)<r+.45)x+=direction*.35;
      return x;
    };
    const islets=[[w*.08,d*.25,1.6],[w*.2,d*.1,1.45],[w*.82,2.75,1.72],[w*.95,d*.55,1.4],
      [w*.18,d*.92,1.3],[w*.92,d*.95,1.7],[-2.5,d*.68,1.7],[w+3,d*.38,1.25]];
    for(const [i,[origin,z,r]] of islets.entries()){
      const x=offshore(origin,z,r);
      base.model('c07',x,0,z,i,r,1,r);
      if(i===2)shrub(x+1.03,.1,z-.56,.94,true);
      else if(i%3===1)pine(x,.18,z,1.9);
      else shrub(x,.18,z,r*.97,i%2===0);
      for(let j=0;j<6;j++){
        const a=2.4*j;
        base.draw(kit.stone,j%2?0x6a725f:0x776d5b,x+r*.91*Math.cos(a),-.2,z+r*.73*Math.sin(a),.71,.75,.64,j);
      }
    }
    for(let i=0;i<23;i++) {
      const a=i*.856,r=Math.hypot(w,d)*.53+4+random(46+i)*12;
      const x=w/2+Math.cos(a)*r,z=d/2+Math.sin(a)*r,h=1+random(210+i)*5.6;
      if(z<-.2&&z>-4)continue;
      base.draw(kit.rock,0x3f6560,x,-1.4,z,6,h*1.55,5.4,i);
      base.draw(kit.rock,0x50786a,x,h*.33-1.3,z,4.5,h*.86,4.4,i*.7);
      if(!low||i%2===0)pine(x,h*.57-1.33,z,1.55);
    }
    // Timber arrival pier and paired rails. The train is intentionally a single box.
    // Size all three from the same span so a wide island never exposes
    // unsupported rail or a disappearing carriage in the zoomed-out view.
    // At minimum zoom a centred 21:9 viewport spans 1.66 island depths
    // on either side. Account for the off-centre pier and half a carriage.
    this.travel=Math.ceil(Math.max(19,Math.abs(pier-w*.5)+d*1.7+4.3));
    const halfTrack=this.travel+3;
    for(const z of [railZ-.31,railZ+.31]){
      base.box(0x43454b,pier,-.12,z,2*halfTrack,.155,.16);
      base.box(0xe7c788,pier,-.019,z,2*halfTrack,.038,.08);
    }
    for(let i=0;i<4*halfTrack;i++){
      const x=pier-halfTrack+.25+i*.5;
      base.box(0x54372c,x,-.24,railZ,.22,.12,1.14);
      if(i%3===0)base.draw(kit.bar,0x533b2a,x,-.375,railZ,.26,.45,.26);
    }
    timberDeck(base,pier,1.46);
    for(const x of [pier-.655,pier+.655])for(const z of [-.09,-1.32]){
      base.draw(kit.bar,0x815338,x,-.069,z,.163,1,.163);
      base.draw(kit.bar,0xe8b465,x,.424,z,.17,.075,.17);
    }
    base.model('lamp',pier-.64,.08,-.34,Math.PI,.68,.68,.68);
    base.model('lamp',pier+.64,.08,-.34,0,.68,.68,.68);
    if(reception){
      // Extend the timber landing sideways. The bay stays clear of the
      // carriage, the guest lane and every tile the player can excavate.
      const x=pier+2.29,z=-.727;
      timberDeck(base,x,3.11);
      for(const side of [-1,1]){
        base.box(0x75442c,x,-.08,z+side*.59,3.08,.13,.14);
        for(const col of [-1,0,1])base.draw(kit.bar,0x70432e,x+col*1.38,-.25,z+side*.59,.162,.52,.162);
      }
      base.model('desk',x,.064,z,0,.66,.66,.66);
    }else{
      const [,pz,r]=islets[2],px=offshore(islets[2][0],pz,r)-.36;
      base.box(0x51392e,px,-.1,pz,2.85,.23,2.2,-.35);
      base.model('desk',px,.01,pz,-.35,.66,.66,.66);
    }
    base.build(this.instances);
    const metal=kit.material(0x783a2e),lacquer=kit.material(0xc8462a),roof=kit.material(0x31424c);
    this.train=new T.Mesh(new T.BoxGeometry(4.1,1.02,.94),[metal,metal,roof,roof,lacquer,lacquer]);
    this.extension=new T.Mesh(this.train.geometry,this.train.material);
    this.extension.scale.x=.5;this.extension.position.x=-3.13;
    this.extension.visible=false;this.train.add(this.extension);
    this.train.position.set(pier,.514,railZ);this.root.add(this.train);
  }
  setTrain(offset:number) {
    this.train.visible=Math.abs(offset)<1;
    const reach=19+(this.travel-19)*offset*offset;
    this.train.position.x=this.stationX+offset*reach;
  }
  dispose(){
    this.water.material.map?.dispose();this.water.material.dispose();this.water.geometry.dispose();this.train.geometry.dispose();clearInstances(this.instances);
  }
}
