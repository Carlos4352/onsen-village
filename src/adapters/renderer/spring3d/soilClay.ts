// 以世界像素为坐标。每块外加一像素，用同一高度场在相邻块的交界处求切线法线。
export const density=128,block=64,stride=block+2,pixels=stride*stride;
export const saturate=(v:number)=>v<=0?0:v>=1?1:v;
const smooth=(v:number)=>v*v*(3-2*v);
function hash(x:number,z:number,seed:number){
  let n=Math.imul(x,0x1f123bb5)^Math.imul(z,0x54d9c575)^seed;
  n=Math.imul(n^(n>>>15),0x2c1b3c6d);
  n=Math.imul(n^(n>>>12),0x297a2d39);
  return ((n^(n>>>15))>>>0)/4294967296;
}
export function sequence(x:number,z:number,seed:number){
  let i=0;
  return ()=>hash(x,z,seed+(++i));
}

/** 连续的土纹在块内复用相邻噪点，按世界位置取样，避免每个像素重复算四角。 */
class Noise {
  private readonly samples:Float64Array;
  private readonly left:number;
  private readonly top:number;
  private readonly width:number;
  constructor(x:number,z:number,dx:number,dz:number,seed:number){
    this.left=Math.floor(x-dx);this.top=Math.floor(z-dz);
    this.width=Math.floor(x+dx)-this.left+2;
    const rows=Math.floor(z+dz)-this.top+2;
    const data=this.samples=new Float64Array(rows*this.width);
    for(let j=0,k=0;j<rows;j++)for(let i=0;i<this.width;i++)data[k++]=hash(this.left+i,this.top+j,seed);
  }
  at(x:number,z:number){
    const i=Math.floor(x),j=Math.floor(z),u=smooth(x-i),v=smooth(z-j);
    const p=i-this.left+(j-this.top)*this.width,q=p+this.width,s=this.samples;
    const a=s[p],b=s[p+1],c=s[q],d=s[q+1];
    return a+u*(b-a)+v*((c-a)+u*(d-c+a-b))-.5;
  }
}

export interface Chip {
  x:number;z:number;radius:number;aspect:number;cos:number;sin:number;skew:number;tint:number;
}

/** 碎片为有偏斜的短切面，尺寸按最长边的米数给出。 */
export function chip(x:number,z:number,width:number,rng:()=>number,edge=false):Chip{
  const angle=rng()*Math.PI*2;
  const tint=Math.floor(edge?90+36*rng():28+96*rng());
  return {x:x*density,z:z*density,radius:width*.5*density,aspect:1/(.36+.5*rng()),
    cos:Math.cos(angle),sin:Math.sin(angle),skew:rng()*.38-.19,tint:tint+(rng()<.48?128:0)};
}

export function mineral(shard:Chip,left:number,top:number,height:Float32Array,chalk:Uint8Array,pigment:Uint8Array){
  const {radius:r,aspect,cos,sin,skew,tint}=shard;
  const cx=shard.x-left-.5,cz=shard.z-top-.5;
  if(cx+r< -1||cz+r< -1||cx-r>stride||cz-r>stride)return;
  const x0=Math.max(0,Math.ceil(cx-r-1)),x1=Math.min(stride-1,Math.floor(cx+r+1));
  const z0=Math.max(0,Math.ceil(cz-r-1)),z1=Math.min(stride-1,Math.floor(cz+r+1));
  for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
    const u=(x-cx)*cos+(z-cz)*sin,v=((z-cz)*cos-(x-cx)*sin)*aspect;
    const a=Math.abs(u),b=Math.abs(v);
    const d=Math.max(a+v*.11,b+u*skew,.66*u+.81*v,-.86*u-.55*v,.91*u-.6*v);
    const cover=saturate((r-d)*1.45/aspect+.5);
    if(!cover)continue;
    const i=z*stride+x;
    if(255*cover>=chalk[i]){
      chalk[i]=Math.round(255*cover);
      pigment[i]=tint;
    }
    // 碎屑半埋在土里，仅靠高度差压出棱面，底色不含方向光。
    height[i]=Math.max(height[i],cover*(.112*r+.155*(r-d)));
  }
}

function scatter(bx:number,bz:number,seed:number){
  const random=sequence(bx,bz,seed^0xba31);
  const stones:Chip[]=[];
  const x=()=>(bx+random())*block/density,z=()=>(bz+random())*block/density;
  for(let i=0;i<19;i++)stones.push(chip(x(),z(),.014+random()*.025,random));
  // 每半米见几枚半埋的大碎石，小片在其周围成簇，避免整格白点均匀铺满。
  for(let i=0;i<3;i++)stones.push(chip(x(),z(),.045+random()**1.6*.064,random));
  for(let i=0,n=random()<.6?2:1;i<n;i++){
    const cx=x(),cz=z(),angle=random()*Math.PI,dx=Math.cos(angle),dz=Math.sin(angle);
    const count=9+Math.floor(random()*12);
    for(let n=0;n<count;n++){
      const u=(random()-.5)*.33,v=(random()-.5)*.15;
      stones.push(chip(cx+u*dx-v*dz,cz+u*dz+v*dx,.018+random()**1.6*.054,random));
    }
  }
  return stones;
}

export class Clay {
  readonly height=new Float32Array(pixels);
  readonly tone=new Int8Array(pixels);
  readonly fleck=new Int8Array(pixels);
  readonly pigment=new Uint8Array(pixels);
  readonly seam=new Uint8Array(pixels);
  readonly chalk=new Uint8Array(pixels);
  readonly left:number;
  readonly top:number;
  constructor(bx:number,bz:number,seed:number){
    this.left=bx*block-1;this.top=bz*block-1;
    const half=stride/(2*density),cx=this.left/density+half,cz=this.top/density+half;
    const lane=cz+cx*.26,swing=half*1.26+(.22+.085)*.5;
    const earthField=new Noise(cx*1.6,cz*1.6,half*1.6,half*1.6,seed);
    const swirlField=new Noise(cx*4.3,cz*4.3,half*4.3,half*4.3,seed+1);
    const streamField=new Noise(cx*4.5,lane*20,half*4.5,swing*20,seed+2);
    const fineField=new Noise(cx*13,lane*49,half*13,swing*49,seed+3);
    const stainField=new Noise(cx*12,cz*11,half*12+.5,half*11+.5,seed+5);
    for(let j=0,i=0;j<stride;j++)for(let k=0;k<stride;k++,i++){
      const x=(this.left+k+.5)/density,z=(this.top+j+.5)/density;
      const earth=earthField.at(x*1.6,z*1.6);
      const swirl=swirlField.at(x*4.3,z*4.3);
      const bend=z+.26*x+.22*earth+.085*swirl;
      const stream=streamField.at(x*4.5,bend*20);
      const fine=fineField.at(x*13,bend*49);
      const grit=hash(this.left+k,this.top+j,seed+4)-.5;
      const stain=stainField.at(x*12+swirl,z*11+earth);
      this.tone[i]=Math.round(30*earth+20*swirl+14*stream+9*fine+9*grit+16*stain);
      this.fleck[i]=Math.round(70*stain+98*fine+52*grit);
      // 金色细纹只在局部沉积带内间断出现，与泥纹同向。
      this.seam[i]=255*saturate((.125-Math.abs(fine+.28*stream))*9)*saturate(2.5*stream+.18);
      this.height[i]=earth*.72+swirl*.32+stream*.21+fine*.13+grit*.086;
    }
    // 跨块的碎片从同一处长出，两边均按世界坐标裁切。
    for(let z=bz-1;z<=bz+1;z++)for(let x=bx-1;x<=bx+1;x++){
      for(const s of scatter(x,z,seed))mineral(s,this.left,this.top,this.height,this.chalk,this.pigment);
    }
  }
}
