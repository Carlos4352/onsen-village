import * as T from 'three/webgpu';

const g=9.81,up=new T.Vector3(0,1,0);
const tau=Math.PI*2,train=13,impacts=6,bubbles=19;
const nominalHeight=.6,nominalFlow=32,maxScale=1.4;
const hues=[0x81e5ed,0xb1f4fd,0xa6f2ee,0x77e9e3,0xd3faf6,0x8feae6,0xadeeed];
const fract=(x:number)=>x-Math.floor(x);
type Vent={height:number;width:number}|{id:number;radius:number;foam:T.Material};

// Thin broken crescents. Keep the same topology as an impact grows; let its
// two edges meet to fade the mark without translucent overlapping disks.
const steps=18;
function ripple(material:T.Material,range:number){
  const n=impacts*(steps+1)*2;
  const pos=new T.BufferAttribute(new Float32Array(n*3),3).setUsage(T.DynamicDrawUsage);
  const normals=new T.BufferAttribute(new Float32Array(n*3),3);
  const colors=new T.BufferAttribute(new Float32Array(n*3),3);
  const indices:number[]=[];
  const tint=new T.Color(0xa7e5dc);
  for(let i=0;i<n;i+=2){
    normals.setY(i,1);normals.setY(i+1,1);
    colors.setXYZ(i,tint.r,tint.g,tint.b);colors.setXYZ(i+1,tint.r,tint.g,tint.b);
    const j=i/2%(steps+1);
    if(j!==steps&&j!==10&&j!==16)indices.push(i,i+2,i+1,i+2,i+3,i+1);
  }
  const geo=new T.BufferGeometry().setIndex(indices);
  geo.setAttribute('position',pos);geo.setAttribute('normal',normals);geo.setAttribute('color',colors);
  geo.boundingSphere=new T.Sphere(new T.Vector3(0,.003,0),range);
  return new T.Mesh(geo,material);
}

// Taper the trail. Transform the smooth normals with the same radius function
// so the specular reflection stays continuous across the longitude seam.
function droplet(){
  const geo=new T.SphereGeometry(1,6,4);
  const {position:p,normal}=geo.attributes;
  const tint=new T.BufferAttribute(new Float32Array(p.count*4),4);
  const n=new T.Vector3();
  for(let i=0;i<p.count;i++){
    // Stagger the rings to keep a rounded silhouette with six sides.
    const y=p.getY(i),width=.915+.395*y;
    const {x,z}=n.fromBufferAttribute(p,i).applyAxisAngle(up,.74*y);
    const f=(1+y)/2;
    tint.setXYZW(i,.82+.18*f,.95+.05*f,1,.18+.82*Math.sqrt(f));
    p.setXYZ(i,x*width,y,z*width);
    n.set(x,y*width-.395*(1-y*y),z).normalize();
    normal.setXYZ(i,n.x,n.y,n.z);
  }
  geo.setAttribute('color',tint);
  return geo;
}

/** A clue uses the exposed crack's measured position. A live spring follows the
 * simulation's liquid surface. Particles are presentation only, in local metres. */
export class Jet {
  readonly root=new T.Group();
  private readonly floorY:number;
  private readonly range:number;
  private readonly seed:number;
  private readonly drops:T.InstancedMesh;
  private readonly rings?:T.Mesh;
  private readonly position=new T.Vector3();
  private readonly scale=new T.Vector3();
  private readonly rotation=new T.Quaternion();
  private readonly matrix=new T.Matrix4();
  private readonly streams:number;
  private readonly sprays:number;
  private readonly airborne:number;
  private height=0;
  private width=0;

  constructor(at:T.Vector3,material:T.Material,vent:Vent){
    this.root.position.copy(at);
    this.floorY=at.y;
    const source='id' in vent;
    this.seed=at.x*3.71+at.z*1.53+(source?vent.id:0);
    this.range=source?Math.min(.52,vent.radius):vent.width*2.25;
    this.streams=source?hues.length:3;
    this.sprays=source?54:10;
    const body=this.streams*train;
    this.airborne=body+this.sprays;
    if(source){
      this.rings=ripple(vent.foam,this.range);
      this.root.add(this.rings);
    }else{
      this.height=vent.height;this.width=vent.width;
      this.root.visible=this.height>0&&this.width>0;
    }
    const count=this.airborne+(source?impacts+bubbles:0);
    this.drops=new T.InstancedMesh(droplet(),material,count);
    // A stable conservative bound keeps off-screen springs culled. A single
    // frame's instance transforms miss the future crest and the far splashes.
    const h=source ? nominalHeight*maxScale : vent.height;
    this.drops.boundingSphere=new T.Sphere(new T.Vector3(0,h*.5,0),Math.hypot(this.range,h*.8));
    this.drops.renderOrder=2;
    this.drops.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const tint=new T.Color();
    for(let i=0;i<this.drops.count;i++){
      const color=i<body?hues[Math.floor(i/train)]
        :i<this.airborne?(i%3?0xc8ffff:0x94e7f0):0xd5fbf4;
      this.drops.setColorAt(i,tint.setHex(color));
    }
    this.root.add(this.drops);
  }

  level(surfaceY:number,flowLPerMinute:number){
    this.root.visible=flowLPerMinute>0&&this.range>0&&Number.isFinite(surfaceY);
    if(!this.root.visible)return;
    this.root.position.y=Math.max(this.floorY,surfaceY);
    if(this.rings)this.rings.visible=surfaceY>this.floorY+.001;
    const force=Math.min(maxScale,Math.sqrt(flowLPerMinute/nominalFlow));
    this.height=nominalHeight*force;
    this.width=Math.min(.14*force,.4*this.range);
  }

  private bead(i:number,x:number,y:number,z:number,r:number,length:number){
    this.position.set(x,y,z);
    this.scale.set(r,length,r);
    this.drops.setMatrixAt(i,this.matrix.compose(this.position,this.rotation,this.scale));
  }

  private impact(i:number,age:number,life:number,a:number,reach:number,range:number){
    const attr=this.rings!.geometry.attributes.position;
    const x=reach*Math.cos(a),z=reach*Math.sin(a);
    // A small rebound and the ripple start at the same touchdown position.
    const bounce=Math.sqrt(2*g*this.height*.06);
    const u=Math.min(1,age*g/(2*bounce));
    const size=this.width*(.032+.009*(i%3))*Math.max(.001,1-u*u);
    const d=range*.12*u;
    this.rotation.identity();
    this.bead(this.airborne+i,x+d*Math.cos(a+1),bounce*age*(1-u),z+d*Math.sin(a+1),size,1.42*size);
    const f=Math.min(1,age/Math.min(life,.36));
    const r=range*(.029+.19*f),width=range*.019*(1-f*f);
    for(let j=0;j<=steps;j++){
      const angle=a+tau*j/steps,dx=Math.cos(angle),dz=Math.sin(angle);
      const w=width*Math.min(1,j/2,(steps-j)/2,Math.abs(j-10.5)/2);
      const k=(i*(steps+1)+j)*2;
      attr.setXYZ(k,x+dx*r,.003,z+dz*r);
      attr.setXYZ(k+1,x+dx*(r+w),.003,z+dz*(r+w));
    }
  }

  tick(time:number){
    if(!this.root.visible)return;
    const width=this.width,range=Math.min(this.range,3*width);
    let i=0;
    // Stagger the launches. Nearby beads overlap at the throat, then separate
    // as the jet fans out. The launch direction stays fixed throughout a flight.
    for(let k=0;k<this.streams+this.sprays;k++){
      const core=k<this.streams;
      const angle=this.seed+k*2.4;
      const variation=.5+.5*Math.sin(k*4.61+this.seed);
      const apex=this.height*(core?1-.132*k:.08+.92*variation);
      const reach=range*(core ? .47+.052*k : .49+.25*fract(k*.731));
      const count=core?train:1,phase=fract(.618*k+this.seed);
      for(let j=0;j<count;j++){
        const spray=fract(i*.2873);
        // Keep the central stream staggered forever, including at time zero.
        const h=core&&k!==0?apex*(1-.34*spray):apex;
        const speed=Math.sqrt(2*g*h),life=2*speed/g;
        const u=fract(time/life+phase+j/count);
        const launch=time-u*life;
        const sway=core ? .71 : 2.1;
        const a=angle+sway*Math.sin(launch*5+angle)+(core?(spray-.5)*1.17:0);
        const dx=Math.cos(a),dz=Math.sin(a);
        const vy=speed*(1-2*u);
        this.rotation.setFromUnitVectors(up,this.position.set(dx*reach/life,vy,dz*reach/life).normalize());
        const fleck=.02+.046*fract(i*.381);
        const r=width*(this.rings?1:1.43)*(core?(.114-.007*k)*(1-u)**3+fleck:fleck);
        const length=core?r+.249*h*Math.abs(1-2*u)*(1-u)**1.6:r*(1+1.21*Math.abs(vy));
        this.bead(i++,dx*reach*u,4*h*u*(1-u),dz*reach*u,r,length);
        // Only large detached splashes leave a mark. Reconstruct the previous
        // landing from its own launch, even after a skipped frame.
        if(!core&&this.rings?.visible&&k-this.streams<impacts){
          this.impact(k-this.streams,u*life,life,angle+sway*Math.sin((launch-life)*5+angle),reach,range);
        }
      }
    }
    if(this.rings?.visible){
      this.rings.geometry.attributes.position.needsUpdate=true;
      i+=impacts;
      for(let j=0;j<bubbles;j++){
        const f=fract(time*1.32+j*.618),a=this.seed+j*2.4;
        const d=width*(.07+.79*f)*(.7+.57*fract(j*.427));
        const r=width*(.071+.118*fract(j*.723))*Math.max(.001,Math.sin(Math.PI*f));
        this.rotation.setFromAxisAngle(up,a);
        this.bead(i++,d*Math.cos(a),.14*r,d*Math.sin(a),r,.5*r);
      }
    }
    this.drops.count=i;
    this.drops.instanceMatrix.needsUpdate=true;
  }
}
