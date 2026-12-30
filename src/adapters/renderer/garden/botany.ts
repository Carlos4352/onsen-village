import {BufferGeometry,Color,Float32BufferAttribute,Vector3} from 'three/webgpu';
import {variation} from '../../../domain/tilemap';

type XYZ = readonly [number,number,number];
type Ring = [height:number,radius:number,hex:number,dx?:number,dz?:number];
const tau=Math.PI*2,turn=2.39996323;
const scatter=(k:number)=>variation(173,'leaf/'+k)/0x100000000;
const mix=(a:number,b:number,k:number)=>new Color(a).lerp(new Color(b),k).getHex();

// All surfaces share one opaque material. Folds and the tips of a spray have
// real silhouettes. A partial transfer from the crown normal keeps the group
// reading as one shape when an individual leaflet turns away from the sun.
class Flora {
  private p:number[]=[];
  private c:number[]=[];
  private index:number[]=[];
  private normals=new Map<number,Vector3>();
  point(x:number,y:number,z:number,tone:number,k=1) {
    const i=this.p.length/3;
    this.p.push(x,y,z);
    const col=new Color(tone).multiplyScalar(k);
    this.c.push(Math.min(1,col.r),Math.min(1,col.g),Math.min(1,col.b));
    return i;
  }
  finish(name:string) {
    const g=new BufferGeometry();
    g.name=name;
    g.setAttribute('position',new Float32BufferAttribute(this.p,3));
    g.setAttribute('color',new Float32BufferAttribute(this.c,3));
    g.setIndex(this.index);
    g.computeVertexNormals();
    const normal=g.getAttribute('normal'),v=new Vector3();
    for(const [i,n] of this.normals) {
      v.fromBufferAttribute(normal,i).lerp(n,.62).normalize();
      normal.setXYZ(i,v.x,v.y,v.z);
    }
    g.computeBoundingBox();return g;
  }
  // Closed profiles run from foot to cap. Ring offsets are in local metres.
  round([x,y,z]:XYZ,w:number,d:number,rows:Ring[],n:number,phase=0,ruffle=0) {
    const start=this.p.length/3;
    for(const [up,r,tone,dx=0,dz=0] of rows)for(let i=0;i<n;i++){
      const a=i*tau/n+phase,flute=.7*Math.sin(5*a+phase)+.3*Math.cos(3*a-phase);
      const s=r*(1+ruffle*flute);
      this.point(x+dx+w*s*Math.cos(a),y+up,z+dz+d*s*Math.sin(a),tone,1+.064*flute);
    }
    const end=start+n*(rows.length-1);
    const cap=([up,,tone,dx=0,dz=0]:Ring)=>this.point(x+dx,y+up,z+dz,tone);
    const lo=cap(rows[0]),hi=cap(rows.at(-1)!);
    for(let i=0;i<n;i++) {
      const j=(i+1)%n;
      this.index.push(lo,start+i,start+j,hi,end+j,end+i);
      for(let k=start;k<end;k+=n)this.index.push(k+i,k+n+i,k+j,k+j,k+n+i,k+n+j);
    }
  }
  // Creased leaves, thin enough for light through the gaps. The two halves
  // have different values even at grazing camera angles.
  blade([x,y,z]:XYZ,a:number,r:number,h:number,w:number,bend:number,dark:number,light:number,long=false) {
    const u=Math.cos(a),v=Math.sin(a);
    const point=(t:number,k:number,c:number,l=1)=>this.point(
      x+r*t*u-k*w*v,y+t*h+4*t*(1-t)*bend*(1-.32*Math.abs(k)),z+r*t*v+k*w*u,c,l);
    const root=point(0,0,dark);
    for(const [t,width] of long?[[.28,.71],[.54,1],[.82,.72],[.95,.34]]:[[.54,1]]){
      const color=mix(dark,light,t);
      const left=point(t,-width,color,.84),center=point(t,0,color,1.1),right=point(t,width,color);
      if(left===root+1)this.index.push(root,center,left,root,right,center);
      else this.index.push(left-3,center-3,left,left,center-3,center,center-3,right-3,center,center,right-3,right);
    }
    const tip=point(1,0,light);
    this.index.push(tip-3,tip-2,tip,tip-2,tip-1,tip);
  }
  // A single continuous three-lobed leaf or rosette. Frame tangent and
  // bitangent allow the same fan to sit on a vertical edge or a horizontal top.
  fan([x,y,z]:XYZ,az:number,elev:number,twist:number,size:number,base:number,tip:number,
    lobes:number,flower=false) {
    const n=new Vector3(Math.cos(az)*Math.cos(elev),Math.sin(elev),Math.sin(az)*Math.cos(elev));
    const t=new Vector3(-Math.sin(az),0,Math.cos(az));
    const b=new Vector3().crossVectors(n,t);
    const root=this.point(x,y,z,flower?base:mix(base,tip,.54)),count=lobes*5;
    const radii=flower?[.32,.81,1,.99,.79]:[.39,.81,1,.92,.76];
    for(let i=0;i<count;i++){
      const a=tau*i/count+twist,u=Math.cos(a),v=Math.sin(a);
      const r=size*radii[i%5]*(1+.06*Math.sin(a*2+twist));
      const lift=flower?.21*r:r*(.066*v-.082+.095*Math.cos(twist+1.9*u));
      const along=flower?1:.86;
      const c=mix(base,tip,flower?.73+.27*radii[i%5]:.62+.28*v+.09*radii[i%5]);
      const id=this.point(x+r*(t.x*u*along+b.x*v)+n.x*lift,y+r*b.y*v+n.y*lift,
        z+r*(t.z*u*along+b.z*v)+n.z*lift,c,.97+.091*u);
      if(!flower)this.normals.set(id,n);
      this.index.push(root,id,root+1+(i+1)%count);
    }
  }
}

type Palette=readonly [number,number,number,number,number];
const greens:Palette=[0x103c31,0x225332,0x397531,0x6baa37,0xade155];
const pine:Palette=[0x103a36,0x1f5236,0x347544,0x66a745,0x9ad454];
const rose:Palette=[0x723a4c,0xab485e,0xe47280,0xfc9e94,0xffcbaa];

// The inner mass hides back-facing holes. Leaves on the belt and crown
// alternate azimuth, with a few small blossoms following the outer surface.
function crown(f:Flora,center:XYZ,r:number,h:number,colors:Palette,k:number,flowers=false,compact=false){
  const [x,y,z]=center;
  const [dark,low,body,upper,lit]=colors;
  f.round(center,r,r*.93,[[-.79*h,.42,dark],[-.44*h,.86,low],[0,.98,body],
    [.56*h,.8,upper],[.91*h,.4,lit]],compact?9:13,k*turn,.093);
  const narrow=colors===pine,count=compact?12:narrow?40:55;
  for(let j=0;j<count;j++){
    const seed=k*107+j,a=j*turn+k*3.1;
    const u=(j+.5)/count,elev=Math.asin(-.56+1.56*u),spread=Math.cos(elev);
    const bulge=1.02+.132*scatter(seed+41)+.026*Math.sin(a*5+.62*k);
    const point:XYZ=[x+bulge*r*spread*Math.cos(a),y+h*bulge*Math.sin(elev),z+.93*r*bulge*spread*Math.sin(a)];
    const base=mix(dark,upper,.09+.71*u),tip=mix(low,lit,Math.min(1,.126+.743*u+.34*(scatter(seed)-.5)));
    const size=r*((compact?.278:.186)+.13*scatter(seed+509));
    const normal=elev+.17+(scatter(seed+105)-.5)*.48;
    f.fan(point,a,normal,2.3*scatter(seed+385),size,base,tip,compact||narrow?3:5);
    if(flowers&&(compact?j===7||j===10:j>14&&j%4===1)){
      const d=.057*r;
      f.fan([point[0]+d*spread*Math.cos(a),point[1]+d*Math.sin(elev),point[2]+d*spread*Math.sin(a)],
        a,elev,a*.7,size*.58,0xffaa3b,0xfff7e3,5,true);
    }
  }
}

function shrub(flush:boolean,compact:boolean){
  const f=new Flora(),palette=flush?rose:greens;
  f.round([0,0,0],.119,.126,[[0,1.47,0x593d2a],[.1,1.14,0x77502d],[.27,.84,0x96603a,.02,-.01],
    [.52,.73,0xb5834b,.031,.024],[.84,.54,0x865432,-.03,.02],[1.04,.39,0x623d30]],13,.42,.145);
  for(let i=0;i<5;i++){
    const a=i*turn,x=Math.cos(a)*.252,z=Math.sin(a)*.257,y=.879+.048*i;
    f.round([0,.41+.024*i,0],.065,.059,[[0,1,0x855331],[.196,.81,0x95673f,x*.72,z*.72],
      [.43,.52,0x693d2e,x,z]],7,i);
    crown(f,[x,y,z],.362+.031*scatter(11*i),.33+.054*scatter(i),palette,i,flush,compact);
  }
  crown(f,[.025,1.205,-.028],.486,.35,palette,6,flush,compact);
  return f.finish((flush?'C04_plum':'C05_shrub')+(compact?'_low':''));
}

// A compact, wind-bent tree keeps the original six branch tips and root
// offsets of the placeable pine. A cheaper tiered fir is used on distant hills.
function gardenPine() {
  const f=new Flora();
  f.round([0,0,0],.109,.096,[[-.04,1.49,0x533729,-.1],[.076,1.11,0x755033,-.11],
    [.34,.83,0x895c3c,-.15,.03],[.49,.74,0x9b6e41,-.104,.012],[.745,.68,0xa77546,.035,-.02],
    [1.12,.46,0x7d4c32,.01,-.05],[1.45,.28,0x62442e,.22,.01]],11,.8,.12);
  for(const [x,z] of [[-.31,.16],[.19,.12],[-.1,-.32]])
    f.round([x,-.04,z],.052,.059,[[0,1,0x543524],[.079,1.08,0x70482e,(-.12-x)*.53,-z*.53],
      [.18,.8,0x835634,-.12-x,-z]],7);
  const pads=[[.26,.72,.19],[-.32,1,.1],[.24,1.09,-.26],[.36,1.31,.11],[-.16,1.43,-.16],[.21,1.59,0]];
  for(const [i,[x,y,z]] of pads.entries()){
    const rootX=[-.134,-.003,.035,.02,.01,.104][i],r=.043-i*.003;
    f.round([rootX,y-.322,0],r,r,[[0,1,0x694430],[.145,.81,0x956033,x*.86-rootX,z*.84],[.33,.53,0x684432,x-rootX,z]],7);
    crown(f,[x,y,z],i===5?.32:.358,.152+.01*i,pine,10+i);
  }
  return f.finish('G01_pine');
}
function fir(){
  const f=new Flora();
  f.round([0,0,0],.064,.052,[[0,1.2,0x5d4231],[.42,.68,0x996443]],7);
  for(let i=0;i<4;i++){
    const r=.334-i*.052;
    f.round([.017*i,.269+.162*i,0],r,r,[[-.093,.49,pine[0]],[-.042,1,pine[1]],[.06,.86,pine[2]],
      [.153,.55,pine[3]],[.265,.133,pine[4]]],11,i*turn,.109);
  }
  return f.finish('C06_pine_far');
}

function hydrangea(){
  const f=new Flora();
  // The blue, lilac and periwinkle heads retain their local garden pivots.
  for(let i=0;i<20;i++){
    const a=i*turn,k=scatter(i),inner=i>10;
    f.blade([0,-.036+i*.006,0],a,inner?.305:.382+.105*k,inner?.248+.133*k:.048+.111*k,
      .093+.042*scatter(i+74),.063,0x124337,inner?0x72ab47:0x51913f,true);
  }
  const heads=[
    [-.21,.4,.055,0x375889,0x749ada,0xccedff],
    [ .08,.51,-.15,0x60478a,0xb892d5,0xffdfee],
    [ .15,.34,.17,0x345682,0x6b9cda,0xcaddee],
  ];
  for(const [i,[x,y,z,low,body,lit]] of heads.entries()){
    f.round([x,0,z],.014,.014,[[-.04,1,0x264832,-x*.78,-z*.78],[y,.77,0x619043]],6);
    // Smaller drooping leaves join each head to the shared rosette.
    for(let j=0;j<4;j++){
      const a=turn*j+.61*i;
      f.blade([x*.79,y*.52,z*.79],a,.176+.057*scatter(i*6+j),-.146,.082,.061,0x285739,0x65963f,true);
    }
    f.round([x,y,z],.168,.162,[[-.142,.59,low],[-.047,1,low],[.058,.94,body],[.141,.48,body]],10,i,.047);
    for(let j=0;j<31;j++){
      const a=j*turn+i*1.82,v=-.62+1.62*(j+.5)/31,d=Math.sqrt(1-v*v);
      const flower:XYZ=[x+.177*d*Math.cos(a),y+.156*v,z+.171*d*Math.sin(a)];
      const size=.052+.02*scatter(41*i+j),tip=mix(body,lit,Math.max(0,.47+.33*v+.34*(scatter(66*i+j)-.45)));
      f.fan(flower,a,Math.asin(v),a,size,mix(low,body,.41+.4*v),tip,4,true);
      const center:XYZ=[flower[0]+.006*d*Math.cos(a),flower[1]+.006*v,flower[2]+.006*d*Math.sin(a)];
      f.fan(center,a,Math.asin(v),a,.013,0xe3ae54,0xffefaf,3,true);
    }
  }
  return f.finish('G02_hydrangea');
}

function meadow(kind:'tuft'|'cream'|'gold'|'clover'){
  const f=new Flora();
  if(kind==='clover'){
    for(let j=0;j<3;j++){
      const a=turn*j;
      f.fan([.049*Math.cos(a),.014+.007*j,.049*Math.sin(a)],a,1.29,a,.049-j*.006,
        0x629a37,0xb6d550,3);
    }
    return f.finish('C14_clover');
  }
  for(let j=0;j<5;j++){
    const s=scatter(j*9);
    f.blade([0,0,0],j*turn,.046+s*.054,.018+.064*(1-s),.015+.005*s,.019,
      0x397434,j%2?0x93c13b:0xadd64e);
  }
  if(kind==='tuft')return f.finish('C01_grass_tuft');
  f.round([0,0,0],.004,.004,[[0,1,0x366232],[.065,.88,0x648432,.011],[.128,.77,0x8fa33a,.017]],5);
  const gold=kind==='gold';
  f.fan([.017,.124,0],.45,1.29,.1,.059,gold?0xed8826:0xffcb4a,gold?0xffe459:0xfffce1,5,true);
  f.round([.017,.125,0],.019,.019,[[0,1,0xd88014],[.012,.73,0xffbf23],[.015,.45,0xffef69]],6);
  return f.finish(gold?'C03_blossom_gold':'C02_blossom');
}

function islet(){
  const f=new Flora();
  f.round([0,0,0],1,.83,[[-.66,.79,0x305453],[-.36,1,0x436459],[-.12,.98,0x747059],
    [.041,.92,0x9b7449],[.075,.958,0x396c38],[.129,.95,0x619437],[.192,.78,0x69ad46],
    [.2,.33,0x427735]],21,.45,.103);
  for(let i=0;i<28;i++){
    const a=tau*i/28+.12*scatter(i),r=.87+.048*Math.sin(5*a+.45);
    if(i%5<3)for(let j=0;j<4;j++){
      const t=a+j*.062,reach=r+.066*scatter(i*6+j);
      f.fan([reach*Math.cos(t),.172-.021*j,.83*reach*Math.sin(t)],t,.65-.139*j,turn*i,
        .081+scatter(i+j)*.048,0x386d2e,0x80c246,4);
    }
  }
  return f.finish('C07_islet');
}
// Rounded plant cushion and a continuous stone lip at the existing washbowl
// pivot. The inward run of the profile models a recess behind the lip.
function cushion(){
  const f=new Flora();
  f.round([0,0,0],.49,.47,[[-.48,.54,0x658570],[-.21,.97,0xa0b971],[.19,1,0xd1ee80],
    [.425,.69,0xf2fc99],[.48,.39,0xf7fcbd]],15,1,.098);
  return f.finish('Moss');
}
function rim(){
  const f=new Flora();
  f.round([0,0,0],.353,.353,[[.139,.78,0x514d4d],[.19,.94,0x70645b],[.28,.975,0x857766],
    [.367,1,0x968973],[.409,.944,0xc0ad8c],[.421,.833,0xd6c5a6],[.399,.742,0x958a74],
    [.359,.707,0x506d66],[.315,.658,0x345455]],16,.21,.016);
  return f.finish('BasinRim');
}
function scoop(){
  const f=new Flora();
  f.round([0,0,0],.063,.063,[[-.041,.83,0x8f5a34],[-.036,.972,0xc49049],[.031,1,0xd5954e],
    [.039,.95,0xf7c570],[.039,.819,0xffdb91],[.031,.786,0xb27635],[-.019,.713,0x754224]],13,0,.014);
  return f.finish('BambooCup');
}
function poolDisk(){
  const f=new Flora();
  f.round([0,0,0],.262,.262,[[-.036,1,0x20564c],[-.005,1,0x326759],[0,.93,0x41877b],
    [0,.72,0x5bb7a8],[0,.4,0x83d6bf]],32);
  return f.finish('BasinWater');
}
function blade(long:boolean) {
  const f=new Flora();
  f.blade([0,0,0],0,1,0,.5,.133,0x97c5a4,0xfcffb6,long);
  return f.finish(long?'BambooLeaf':'FernTip');
}

export type Plant='tuft'|'cream'|'gold'|'clover'|'plum'|'laurel'|'plumLow'|'laurelLow'|'fir'|'islet'|'pine'|'hydrangea'|'lance'|'fern'|'moss'|'rim'|'disk'|'scoop';
export function botanicalMesh(id:Plant) {
  switch(id){
    case 'plum':case 'laurel':return shrub(id==='plum',false);
    case 'plumLow':case 'laurelLow':return shrub(id==='plumLow',true);
    case 'fir':return fir();
    case 'pine':return gardenPine();
    case 'islet':return islet();
    case 'hydrangea':return hydrangea();
    case 'moss':return cushion();
    case 'rim':return rim();
    case 'disk':return poolDisk();
    case 'scoop':return scoop();
    case 'lance':case 'fern':return blade(id==='lance');
    default:return meadow(id);
  }
}
