import type {GardenPainter} from './painter';

type Point = readonly [number,number,number];

// Local leaf blades point outwards from a branch. Rotation about Z lifts the tip.
function leaf(d:GardenPainter,base:Point,angle:number,lift:number,length:number,width:number,color:number) {
  const reach=.43*length*Math.cos(lift);
  d.draw(d.kit.rock,color,base[0]+reach*Math.cos(angle),base[1]+.43*length*Math.sin(lift),
    base[2]-reach*Math.sin(angle),length,width*.36,width,angle,lift);
}

export function bamboo(d:GardenPainter) {
  // The joints follow the lean of each culm, including on the far side.
  const culms=[
    [-.12,-.08,-.11,.03,1.35,0x778f4c],
    [ .06,-.12, .04,-.03,1.71,0x5a7e47],
    [ .16, .08, .1, .04,1.15,0x819551],
    [-.05, .13,-.02, .07,1.57,0x688548],
  ] as const;
  culms.forEach(([x,z,dx,dz,h,color],i)=>{
    const at=(t:number):Point=>[x+dx*t,h*t,z+dz*t];
    d.beam(color,at(-.015),at(1),.055);
    d.beam(0xb7bf70,at(.996),at(1.01),.061);
    const crown=at(.988);
    const turn=i*2.21;
    leaf(d,crown,turn,.61,.165,.05,0x94b95b);
    leaf(d,crown,turn-.87,.18,.201,.067,0x618748);
    leaf(d,crown,turn+2.74,.36,.17,.06,0x779d47);
    for(let n=1;n<6;n++){
      const t=n/6;
      d.beam(0x435b30,at(t-.009),at(t+.006),.064);
      d.beam(0xabba64,at(t+.006),at(t+.012),.068);
      if(n<4)continue;
      const dir=2.31*i+2.7*n;
      const [u,y,v]=at(t);
      const tip:Point=[u+.135*Math.cos(dir),y+.16,v-.135*Math.sin(dir)];
      d.beam(0x617b3e,at(t),tip,.012);
      leaf(d,tip,dir-.84,.28,.19,.058,0x84a54d);
      leaf(d,tip,dir+.75,-.45,.22,.063,0x466c3c);
      leaf(d,tip,dir,-.23,.235,.058,0x5c8a4a);
      leaf(d,tip,dir+.28,.92,.18,.054,0x99b962);
    }
  });
  for(let i=0;i<6;i++)leaf(d,[.01,0,.03],i*2.4,.3+.12*(i%3),.36,.102,0x66833e);
}

export function pine(d:GardenPainter) {
  // Exposed roots, a bent trunk and staggered clouds of needles leaning seaward.
  const trunk:Point[]=[[-.1,-.03,0],[-.15,.39,.03],[.04,.78,-.02],[.01,1.12,-.05],[.22,1.45,.01]];
  for(let i=1;i<trunk.length;i++) {
    const thickness=.19-.031*i;
    d.beam(0x604735,trunk[i-1],trunk[i],thickness);
    d.draw(d.kit.rock,0x73513b,...trunk[i],thickness*1.13,thickness*1.3,thickness*1.05);
  }
  for(const [x,z] of [[-.31,.16],[.19,.12],[-.1,-.32]]) {
    d.beam(0x563f32,[x,-.01,z],[-.11,.135,.01],.076);
  }
  const boughs:[number,Point][]=[
    [1,[.26,.72,.19]],[2,[-.32,1,.1]],[2,[.24,1.09,-.26]],
    [3,[.36,1.31,.11]],[3,[-.16,1.43,-.16]],[4,[.21,1.59,0]],
  ];
  boughs.forEach(([joint,[x,y,z]],i)=>{
    const elbow:Point=[x*.87,y-.18,z*.87];
    d.beam(0x674633,trunk[joint],elbow,.062-i*.005);
    d.beam(0x614131,elbow,[x,y,z],.048);
    const angle=i*2.4;
    d.draw(d.kit.rock,0x214c40,x,y-.032,z,.53,.21,.42,angle);
    d.draw(d.kit.ball,0x32684d,x,y+.025,z,.45,.205,.38,angle);
    for(let n=0;n<3;n++){
      const a=angle+n*2.1;
      d.draw(d.kit.rock,n===0?0x6f9255:0x4e8052,
        x+.125*Math.cos(a),y+.088-n*.021,z+.102*Math.sin(a),.295,.168,.25,-a,.13);
    }
  });
}

export function hydrangea(d:GardenPainter) {
  for(let i=0;i<12;i++) {
    const a=i*2.4;
    const root:Point=[.065*Math.cos(a),.05+i*.009,-.065*Math.sin(a)];
    leaf(d,root,a,.28+.16*(i%4),.40,.238,[0x356d51,0x517e57,0x548845][i%3]);
  }
  for(let i=0;i<6;i++)leaf(d,[0,.01,0],i*2.4,.45,.32,.21,0x245842);
  const heads=[
    [-.21,.4,.055,0x617fba,0x98b7ee],
    [ .08,.51,-.15,0x765fa3,0xbeabe3],
    [ .15,.34,.17,0x537ebe,0x8bbadf],
  ] as const;
  for(const [x,y,z,shade,petal] of heads) {
    d.beam(0x406438,[0,-.012,0],[x,y,z],.025);
    d.draw(d.kit.ball,shade,x,y,z,.358,.31,.35);
    // Low florets around the rim, then an irregular crown of lighter petals.
    for(let i=0;i<14;i++) {
      const a=i*2.4,up=i/14;
      const r=.158*Math.sqrt(1-up*up);
      d.draw(d.kit.rock,i%4===0?0xd4d6f4:petal,x+r*Math.cos(a),y+.15*up,
        z-r*Math.sin(a),.116,.101,.123,a,.31*i);
    }
  }
}

export function rockery(d:GardenPainter) {
  // A tall monolith, a smaller bare shoulder and a foothold at their base.
  const stones=[
    [-.13,-.13,.49,.68,.42,.32,0x626365],
    [ .18, .025,.38,.4,.45,-.48,0x77716a],
    [-.15, .189,.435,.235,.35,.91,0x817c74],
  ] as const;
  for(const [x,z,w,h,depth,a,color] of stones) {
    d.draw(d.kit.stone,color,x,h*.421,z,w,h,depth,a);
  }
  // The moss follows one wet fissure down the face, broken up by tiny fern fronds.
  d.draw(d.kit.rock,0x627539,-.194,.591,-.141,.241,.116,.245,.25,.21);
  d.draw(d.kit.rock,0x809241,-.145,.615,-.11,.165,.065,.184,-.32);
  d.draw(d.kit.rock,0x657930,-.237,.543,-.043,.168,.104,.151,.16,.32);
  d.draw(d.kit.rock,0x728634,-.24,.459,-.002,.101,.173,.084,.1,-.27);
  d.draw(d.kit.rock,0x46592d,-.217,.347,.048,.064,.111,.039,0,-.14);
  for(let i=0;i<4;i++)leaf(d,[-.22,.613,-.14],i*1.62,.52+i*.26,.122,.051,
    i%2?0x65833c:0x97b347);
  d.draw(d.kit.rock,0x526634,-.032,.176,.168,.254,.097,.174,-.17,-.22);
  d.draw(d.kit.rock,0x759039,-.076,.214,.192,.189,.049,.132,.23,-.2);
  d.draw(d.kit.rock,0x5c7138,.324,.073,.106,.143,.133,.233,.11);
  for(let i=0;i<5;i++) {
    leaf(d,[.10,.025,.28],i*1.3,.49+i*.18,.22,.073,i%2?0x638447:0x89a355);
    d.draw(d.kit.stone,0x777069,i*.11-.16,.026,-.356+.012*i*i-.023*i,.11,.085,.12,i);
  }
}

export function basin(d:GardenPainter) {
  // A stone washbowl. The water disk belongs to the prop, independent of bath volume.
  d.draw(d.kit.stone,0x5b5853,.01,.095,.04,.73,.25,.65,-.11);
  d.draw(d.kit.bar,0x777670,0,.245,.04,.692,.208,.692);
  d.draw(d.kit.bar,0x416968,0,.356,.04,.54,.028,.54);
  d.draw(d.kit.bar,0x7fb6ae,0,.371,.04,.518,.008,.518);
  for(let n=0;n<8;n++) {
    const a=(n+.5)*Math.PI/4;
    d.box([0x96938a,0x888780,0x85857b][n%3],.284*Math.sin(a),.364,.04+.284*Math.cos(a),
      .256,.103,.099,a);
  }
  d.draw(d.kit.stone,0x64793e,-.19,.188,.28,.26,.12,.14,-.28);
  // The bound bamboo inlet and a dipper resting across the near rim.
  d.beam(0x958848,[.09,0,-.365],[.09,.762,-.365],.084);
  d.beam(0xd0ba75,[.09,.672,-.41],[.09,.631,-.059],.077);
  d.beam(0x6b562d,[.09,.634,-.073],[.09,.63,-.056],.048);
  for(const h of [.27,.62,.715])d.beam(0x56452c,[.09,h,-.365],[.09,h+.025,-.365],.096);
  d.beam(0xc8a267,[-.33,.437,.18],[.3,.437,.133],.025);
  d.draw(d.kit.bar,0xd5b57f,.158,.463,.144,.125,.079,.125);
  d.draw(d.kit.bar,0x8e693e,.158,.502,.144,.096,.006,.096);
}
