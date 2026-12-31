import {crossing,gap,offset,sideStarts,sub,type GridCell} from '../../../domain/quadGrid';
import type {RockView} from '../../../domain/springDiscovery/field';
import type {Vec2} from '../../../domain/types';
import {block,chip,density,mineral,pixels,saturate,sequence,stride,type Chip,type Clay} from './soilClay';

type Footprint={x:number;z:number;radius:number};
type Spot=Footprint&{amount:number};
const spot=(p:Vec2,r:number,amount=1):Spot=>({x:p.x*density,z:p.z*density,radius:r*density,amount});
const along=(p:Vec2,v:Vec2,t:number)=>offset(p,sub(v,p),t);

/** 土中水痕只到已知共边的 M 点。偏移在共边处收敛，另一侧未开也能先画这一半。 */
function channel(wet:Spot[],start:Vec2,end:Vec2,broken:boolean,rng:()=>number){
  const d=gap(start,end),n=Math.max(4,Math.ceil(d/.018));
  const normal={x:(start.z-end.z)/d,z:(end.x-start.x)/d};
  const wave=(rng()-.5)*.14,phase=rng()*Math.PI*2;
  const fork=rng()<.64,side=rng()>.5?1:-1;
  const skip=broken?Math.min(.225,d*.55):0;
  for(let i=0;i<=n;i++){
    const t=i/n;
    if(d*t<skip)continue;
    const bend=Math.sin(Math.PI*t)**2*(wave+.024*Math.sin(phase+t*8))*Math.min(1,d*1.7);
    const p=offset(along(start,end,t),normal,bend);
    const r=.078+.021*Math.sin(phase+t*7)+.009*Math.cos(t*21)+.011*(rng()-.5);
    wet.push(spot(p,r));
    // 透水较快的泥粒在边缘留下浅晕。偶尔分出短水绺，在同一段内合流。
    if(rng()<.35)wet.push(spot(offset(p,normal,r*(rng()-.5)*1.68),.023+.035*rng(),.32+.32*rng()));
    if(fork&&t>.09&&t<.87){
      const a=Math.sin((t-.09)/.78*Math.PI);
      wet.push(spot(offset(p,normal,side*.084*a),.017+.014*rng(),.45+.21*rng()));
    }
  }
}

/** 两侧水路在格内绕过缓弯，圆弧两端沿原来的入射方向相切。 */
function turn(wet:Spot[],center:Vec2,ends:Vec2[]){
  const reach=Math.min(.31,...ends.map(e=>gap(e,center)*.62));
  const [a,b]=ends.map(e=>along(center,e,reach/gap(e,center)));
  const n=Math.ceil(2*reach/.016);
  for(let i=0;i<=n;i++){
    const t=i/n;
    wet.push(spot(along(along(a,center,t),along(center,b,t),t),.079+.014*Math.sin(t*9)));
  }
  return [a,b];
}

/** 墙根的白色碎岩由疏到密，槽口两旁各留一股。 */
function outcrop(chips:Chip[],start:Vec2,end:Vec2,groove:boolean,rng:()=>number){
  const d=gap(start,end),dx=(end.x-start.x)/d,dz=(end.z-start.z)/d;
  for(let i=0;i<44;i++){
    const t=rng()**1.55,back=.042+t*Math.min(.36,d*.55);
    const w=(groove ? .056 : 0)+rng()*(.13+.065*(1-t));
    const side=(i%2?1:-1)*w;
    const width=i<10 ? .048+rng()*.055 : .012+rng()**1.5*.041;
    chips.push(chip(end.x-back*dx-side*dz,end.z-back*dz+side*dx,width,rng,true));
  }
}

function brush(target:Float32Array,s:Spot,clay:Clay,warm=false){
  const x=s.x-clay.left-.5,z=s.z-clay.top-.5,r=s.radius;
  if(x+r<0||z+r<0||x-r>=stride||z-r>=stride)return;
  const minX=Math.max(0,Math.ceil(x-r)),maxX=Math.min(stride-1,Math.floor(x+r));
  const minZ=Math.max(0,Math.ceil(z-r)),maxZ=Math.min(stride-1,Math.floor(z+r));
  const radius2=r*r;
  for(let j=minZ;j<=maxZ;j++)for(let k=minX;k<=maxX;k++){
    const i=j*stride+k,falloff=1-((k-x)**2+(j-z)**2)/radius2;
    if(falloff>0)target[i]=Math.max(target[i],warm?saturate(falloff*1.62):falloff*falloff*s.amount);
  }
}

export interface SoilBounds {x0:number;z0:number;x1:number;z1:number}
export function extent(rocks:readonly {bounds:SoilBounds}[]){
  const x0=Math.min(...rocks.map(r=>r.bounds.x0)),z0=Math.min(...rocks.map(r=>r.bounds.z0));
  const x1=Math.max(...rocks.map(r=>r.bounds.x1)),z1=Math.max(...rocks.map(r=>r.bounds.z1));
  return {columns:x1-x0+1,rows:z1-z0+1};
}

export class SoilMarks {
  readonly wet:Spot[]=[];
  readonly warm:Spot[]=[];
  readonly chips:Chip[]=[];
  readonly bounds:SoilBounds;
  private readonly core:string;
  private readonly coreBounds:SoilBounds;
  private readonly diagonals:SoilBounds;
  private readonly bands:{key:string;bounds:SoilBounds}[]=[];
  constructor(q:GridCell,r:RockView,seed:number,bed?:ReadonlySet<number>){
    const {center,points}=q;
    const to=(id:number)=>crossing(q,q.sides.findIndex(t=>t?.i===id));
    const ends=r.grooves.map(to);
    const starts=ends.length===2&&!r.broken?turn(this.wet,center,ends):[];
    r.grooves.forEach((id,i)=>channel(this.wet,starts[i]??center,ends[i],r.broken,sequence(r.id,id,seed)));
    if(r.vent)this.wet.push(spot(center,.155));
    for(const id of r.edges){
      const chips:Chip[]=[];
      outcrop(chips,center,to(id),r.grooves.includes(id),sequence(r.id,id,seed^0xda56));
      this.bands.push({key:'/'+r.id+'>'+id,bounds:boundsOf(chips)});
      this.chips.push(...chips);
    }
    // 外缘只有一段断续的浅色矿屑。沿真实弧角向内退，不画完整的格线。
    if(bed)q.sides.forEach((other,i)=>{
      if(other&&bed.has(other.i))return;
      const rng=sequence(r.id,i,seed^0x7d31),chips:Chip[]=[];
      const a=points[i],b=points[(i+1)%points.length];
      const count=Math.ceil(gap(a,b)*24);
      const pause=.23+rng()*.54;
      for(let n=0;n<count;n++){
        const t=(n+rng())/count;
        if(Math.abs(t-pause)<.085||rng()<.15)continue;
        const edge=along(a,b,t),p=along(edge,center,Math.min(.42,(.095+rng()*.082)/gap(edge,center)));
        chips.push(chip(p.x,p.z,.03+.035*rng(),rng,true));
      }
      if(chips.length){
        this.bands.push({key:'/rim'+r.id+'-'+i,bounds:boundsOf(chips)});
        this.chips.push(...chips);
      }
    });
    this.core=r.warm||r.grooves.length||r.vent?[r.id,+r.warm,+r.vent,+r.broken,...r.grooves].join('.'):'';
    if(r.warm){
      const span=Math.sqrt(q.area);
      this.warm.push(spot(center,.57*span));
      for(const i of sideStarts(q))this.warm.push(spot(along(center,crossing(q,i),.52),.4*span));
    }
    // 留足圆角侵入和纹理过滤的余量。块标识用世界位置，不能用揭土次序。
    this.coreBounds=boundsOf([...this.warm,...this.wet]);
    // 斜长地块的包围盒常含大片草地，沿两条对角线再排掉不会露出的块。
    const diag=points.map(v=>(v.x+v.z)*density/block),across=points.map(v=>(v.x-v.z)*density/block);
    const pad=1+Math.SQRT2*.17*density/block;
    this.diagonals={x0:Math.min(...diag)-pad,x1:Math.max(...diag)+pad,
      z0:Math.min(...across)-pad,z1:Math.max(...across)+pad};
    this.bounds=cellBounds(points,[...this.warm,...this.wet,...this.chips]);
  }

  // 揭开邻格只会移走对应墙脚的碎石，不应触发原来整片的重绘。
  pageKey(x:number,z:number){
    const c=this.coreBounds;
    let key=x>=c.x0&&x<=c.x1&&z>=c.z0&&z<=c.z1?this.core:'';
    for(const band of this.bands){
      const b=band.bounds;
      if(x>=b.x0&&x<=b.x1&&z>=b.z0&&z<=b.z1)key+=band.key;
    }
    if(key)return key;
    const d=this.diagonals,u=x+z+1,v=x-z;
    if(u>=d.x0&&u<=d.x1&&v>=d.z0&&v<=d.z1)return '';
  }
}

export function cellBounds(points:readonly Vec2[],marks:Footprint[]=[]){
  const xs=points.map(p=>p.x),zs=points.map(p=>p.z);
  return boundsOf(marks,(Math.min(...xs)-.17)*density,(Math.min(...zs)-.17)*density,
    (Math.max(...xs)+.17)*density,(Math.max(...zs)+.17)*density);
}

function boundsOf(spots:Footprint[],x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity){
  for(const {x,z,radius} of spots){
    x0=Math.min(x0,x-radius-2);z0=Math.min(z0,z-radius-2);
    x1=Math.max(x1,x+radius+2);z1=Math.max(z1,z+radius+2);
  }
  return {x0:Math.floor(x0/block),z0:Math.floor(z0/block),x1:Math.floor(x1/block),z1:Math.floor(z1/block)};
}

export class SoilLayers {
  readonly wet=new Float32Array(pixels);
  readonly warm=new Float32Array(pixels);
  readonly height=new Float32Array(pixels);
  readonly chalk=new Uint8Array(pixels);
  readonly pigment=new Uint8Array(pixels);
  paint(clay:Clay,marks:SoilMarks[]){
    this.wet.fill(0);this.warm.fill(0);
    this.height.set(clay.height);this.chalk.set(clay.chalk);this.pigment.set(clay.pigment);
    for(const m of marks){
      for(const s of m.warm)brush(this.warm,s,clay,true);
      for(const s of m.wet)brush(this.wet,s,clay);
      for(const s of m.chips)mineral(s,clay.left,clay.top,this.height,this.chalk,this.pigment);
    }
    if(!marks.some(m=>m.wet.length))return;
    // 使水痕略凹，表面张力压低细颗粒感。
    for(let i=0;i<pixels;i++)if(this.wet[i]){
      const w=this.wet[i];
      const rim=1+saturate(1.35-w*1.8);
      this.wet[i]=saturate(w+w*(1-w)*rim*clay.fleck[i]/54);
      this.height[i]=this.height[i]*(1-.29*this.wet[i])-.32*this.wet[i];
    }
  }
}
