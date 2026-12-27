import {BufferGeometry,Float32BufferAttribute} from 'three/webgpu';
import type {GardenPainter} from './painter';

const cedar=0x995732,heartwood=0x603526,brass=0xd8a353,ink=0x39343b,linen=0xffe6af;

export function bench(d:GardenPainter) {
  // Trestle feet spread slightly beyond the frame. Keep a gap between the slats.
  for(const x of [-.32,.32]){
    for(const side of [-1,1]){
      const z=side*.143;
      d.box(heartwood,x,.176,z,.085,.376,.069,0,0,-side*.15);
      d.box(0x463630,x,.039,z+side*.02,.093,.073,.079,0,0,-side*.15);
    }
    d.box(cedar,x,.343,0,.094,.075,.431);
    d.box(heartwood,x,.157,0,.061,.055,.27);
    d.draw(d.kit.bar,brass,x,.344,.22,.025,.013,.025,0,0,Math.PI/2);
  }
  d.box(0x794224,0,.157,0,.72,.054,.054);
  for(const side of [-1,1]) d.box(heartwood,0,.316,side*.133,.733,.082,.05);
  [0xc18246,0xd29557,0xb87540].forEach((tone,i)=>{
    const z=(i-1)*.144;
    d.box(tone,0,.402,z,.984,.053,.136);
    // End grain
    for(const x of [-.49,.49]) d.box(0x9f5a32,x,.402,z,.009,.048,.128);
  });
  // An indigo bath towel folded over a cream one.
  d.box(0xf6e6c2,.22,.45,-.032,.263,.044,.209,-.14);
  d.box(0x366779,.22,.487,-.032,.251,.037,.202,-.14);
  for(const x of [.135,.151])d.box(0xa2c6bd,x,.507,-.043,.008,.004,.201,-.14);
}

export function fence(d:GardenPainter) {
  const {bar}=d.kit;
  for(const x of [-.438,.438]){
    d.draw(bar,0x835631,x,.422,0,.103,.894,.103);
    d.draw(bar,0x4d3829,x,.112,0,.114,.27,.114);
    d.draw(bar,0x513b28,x,.861,0,.117,.056,.117);
    d.draw(bar,0xd3ac66,x,.891,0,.077,.008,.077);
  }
  for(let i=-3;i<=3;i++){
    const x=i*.108,h=[.71,.771,.744,.794,.751,.764,.712][i+3];
    d.draw(bar,[0xad873e,0x9d8a47,0xc1984e][(i+3)%3],x,.095+h/2,0,.073,h,.073);
    d.draw(bar,0x735636,x,.094+h,0,.042,.006,.042);
    d.draw(bar,0xd8b369,x,.351+(i%3)*.038,0,.081,.022,.081);
  }
  for(const y of [.208,.638]){
    d.beam(0xdca655,[-.505,y,.068],[.505,y,.068],.06);
    for(const x of [-.438,0,.438]){
      d.beam(ink,[x-.043,y-.052,.102],[x+.043,y+.052,.102],.019);
      d.beam(ink,[x-.043,y+.052,.103],[x+.043,y-.052,.103],.019);
      d.draw(bar,0x473626,x,y,-.003,x===0?.085:.118,.086,x===0?.085:.118);
    }
  }
}

function footing(d:GardenPainter,x:number) {
  d.draw(d.kit.stone,0x746855,x,.065,0,.389,.173,.361,.73);
  d.draw(d.kit.bar,ink,x,.139,0,.127,.167,.127);
  d.draw(d.kit.bar,brass,x,.211,0,.134,.022,.134);
}

export function lantern(d:GardenPainter) {
  const {bar,ball}=d.kit;
  const x=.115;
  footing(d,-.21);
  d.box(heartwood,-.21,.797,0,.078,1.218,.078);
  d.box(cedar,-.068,1.302,0,.534,.068,.079);
  d.beam(cedar,[-.21,1.068,0],[.013,1.302,0],.052);
  d.box(ink,-.21,1.408,0,.104,.06,.104);
  for(const y of [1.23,1.362])d.box(brass,-.21,y,0,.087,.026,.087);
  d.draw(bar,ink,x,1.207,0,.022,.156,.022);
  // Stepped paper bellows between ribbed lacquer collars.
  for(let i=-5;i<=5;i++){
    const width=.377*Math.sqrt(1-(i/6.15)**2);
    d.draw(bar,Math.abs(i)<3?0xffd17a:0xf5a447,x,.89+i*.038,0,width,.043,width,.17);
    d.draw(bar,0xc25e30,x,.89+i*.038,0,width+.006,.006,width+.006,.17);
  }
  for(const side of [-1,1]){
    d.draw(bar,0x633728,x,.89+side*.221,0,.208,.045,.208);
    d.draw(bar,brass,x,.89+side*.243,0,.126,.018,.126);
  }
  d.draw(ball,0xbd3827,x,.604,0,.062,.083,.062);
  d.draw(d.kit.cone,0xae2e23,x,.515,0,.074,.151,.074);
  d.draw(bar,brass,x,.558,0,.042,.012,.042);
}

export function banner(d:GardenPainter) {
  const {bar,ring}=d.kit;
  footing(d,-.273);
  d.draw(bar,cedar,-.273,.93,0,.056,1.576,.056);
  d.draw(d.kit.ball,brass,-.273,1.746,0,.084,.12,.084);
  d.beam(heartwood,[-.374,1.625,0],[.41,1.625,0],.05);
  d.draw(bar,ink,-.273,1.626,0,.076,.096,.076);
  for(const x of [-.158,.055,.286])d.box(linen,x,1.586,0,.038,.115,.027);
  // Split indigo cloth, stitched hem, a steam seal on both faces.
  for(const x of [-.078,.19]){
    const h=x<0?.967:.911;
    d.box(x<0?0x205163:0x21586a,x,1.546-h*.5,0,.26,h,.025);
    d.box(0xb84a36,x,1.569-h,0,.26,.05,.028);
    d.box(linen,x,1.61-h,0,.26,.015,.029);
  }
  for(const y of [.76,1.14,1.486])d.box(linen,-.243,y,0,.102,.032,.019);
  for(const s of [-1,1]){
    const z=s*.015;
    d.draw(ring,linen,.055,.966,z,.325,.088,.3);
    for(const x of [-.04,.055,.15]){
      const height=x===.055?.301:.25;
      const bend=[.01,-.014,-.008,.017,.02,0];
      for(let i=1;i<bend.length;i++){
        const dx=bend[i]-bend[i-1],dy=height/5;
        d.box(linen,x+(bend[i]+bend[i-1])*.5,1.032+dy*(i-.5),z,
          .022,Math.hypot(dx,dy)+.005,.006,0,-Math.atan2(dx,dy));
      }
    }
  }
}

const ribCount=16;
const sector=Math.PI*2/ribCount;
// One folded and scalloped paper segment per kit. All umbrellas share this buffer.
const papers=new WeakMap<GardenPainter['kit'],BufferGeometry>();
function umbrellaPaper(kit:GardenPainter['kit']){
  const cached=papers.get(kit);
  if(cached)return cached;
  const vertices:number[]=[],indices:number[]=[];
  for(const [radius,h] of [[.031,.29],[.231,.228],[.526,.076],[.538,.045]]){
    for(let n=0;n<=4;n++){
      const angle=sector*n/4;
      const sag=Math.sin(Math.PI*n/4)*radius;
      vertices.push(radius*Math.sin(angle),h-sag*.037,radius*Math.cos(angle));
    }
  }
  for(let row=0;row<3;row++)for(let n=0;n<4;n++) {
    const a=row*5+n;
    // Back-face normals keep the underside lit when walking underneath.
    indices.push(a,a+5,a+1,a+1,a+5,a+6);
  }
  const offset=vertices.length/3;
  const shape=new BufferGeometry();
  shape.setAttribute('position',new Float32BufferAttribute([...vertices,...vertices],3));
  shape.setIndex([...indices,...indices.slice().reverse().map(i=>i+offset)]);
  shape.computeVertexNormals();
  papers.set(kit,shape);
  const release=()=>{
    papers.delete(kit);
    shape.dispose();
    kit.shade.removeEventListener('dispose',release);
  };
  kit.shade.addEventListener('dispose',release);
  return shape;
}

export function parasol(d:GardenPainter) {
  const {bar}=d.kit;
  const paper=umbrellaPaper(d.kit);
  const y=1.474;
  footing(d,0);
  d.draw(bar,0x873c24,0,.95,0,.055,1.68,.055);
  d.draw(bar,ink,0,y-.123,0,.091,.101,.091);
  d.draw(bar,0x4a2a22,0,y+.291,0,.144,.062,.144);
  d.draw(bar,brass,0,y+.343,0,.072,.066,.072);
  for(let i=0;i<ribCount;i++){
    const a=sector*i,s=Math.sin(a),c=Math.cos(a);
    d.draw(paper,i%2?0xd23c2b:0xbb2c22,0,y,0,1,1,1,a);
    d.beam(0xf3aa57,[.23*s,y+.228,.23*c],[.541*s,y+.072,.541*c],.009);
    d.beam(0x762b1f,[.54*s,y+.05,.54*c],[.54*Math.sin(a+sector),y+.05,.54*Math.cos(a+sector)],.014);
    if(i%2===0)d.beam(cedar,[0,y-.125,0],[.343*s,y+.156,.343*c],.016);
    if(i%4===0){
      d.draw(bar,brass,.536*s,y+.038,.536*c,.024,.054,.024);
      d.draw(d.kit.cone,0xaf2426,.536*s,y-.044,.536*c,.041,.111,.041);
    }
  }
}
