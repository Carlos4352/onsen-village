import type {GardenPainter} from './painter';

type Point = readonly [number,number,number];

// Local leaf blades point outwards from a branch. Rotation about Z lifts the tip.
function leaf(d:GardenPainter,base:Point,angle:number,lift:number,length:number,width:number,color:number) {
  d.draw(d.kit.foliage(width>.05?'lance':'fern'),color,...base,length,length,width,angle,lift);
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
  d.draw(d.kit.foliage('pine'),0xffffff,0,0,0);
}

export function hydrangea(d:GardenPainter) {
  d.draw(d.kit.foliage('hydrangea'),0xffffff,0,0,0);
}

export function rockery(d:GardenPainter) {
  // A tall monolith, a smaller bare shoulder and a foothold at their base.
  const stones=[
    [-.13,-.13,.49,.68,.42,.32,0x7b7969],
    [ .18, .025,.38,.4,.45,-.48,0x99917e],
    [-.15, .189,.435,.235,.35,.91,0xa69e8b],
  ] as const;
  for(const [x,z,w,h,depth,a,color] of stones) {
    d.draw(d.kit.stone,color,x,h*.421,z,w,h,depth,a);
  }
  // The moss follows one wet fissure down the face, broken up by tiny fern fronds.
  const moss=d.kit.foliage('moss');
  d.draw(moss,0x739637,-.194,.591,-.141,.241,.116,.245,.25,.21);
  d.draw(moss,0x809241,-.145,.615,-.11,.165,.065,.184,-.32);
  d.draw(moss,0x657930,-.237,.543,-.043,.168,.104,.151,.16,.32);
  d.draw(moss,0x728634,-.24,.459,-.002,.101,.173,.084,.1,-.27);
  d.draw(moss,0x46592d,-.217,.347,.048,.064,.111,.039,0,-.14);
  for(let i=0;i<4;i++)leaf(d,[-.22,.613,-.14],i*1.62,.52+i*.26,.122,.051,
    i%2?0x65833c:0x97b347);
  d.draw(moss,0x526634,-.032,.176,.168,.254,.097,.174,-.17,-.22);
  d.draw(moss,0x759039,-.076,.214,.192,.189,.049,.132,.23,-.2);
  d.draw(moss,0x5c7138,.324,.073,.106,.143,.133,.233,.11);
  for(let i=0;i<5;i++) {
    leaf(d,[.10,.025,.28],i*1.3,.49+i*.18,.22,.073,i%2?0x638447:0x89a355);
    d.draw(d.kit.stone,0x777069,i*.11-.16,.026,-.356+.012*i*i-.023*i,.11,.085,.12,i);
  }
}

export function basin(d:GardenPainter) {
  // A stone washbowl. The water disk belongs to the prop, independent of bath volume.
  d.draw(d.kit.stone,0x5b5853,.01,.095,.04,.73,.25,.65,-.11);
  d.draw(d.kit.foliage('rim'),0xffffff,0,0,.04);
  d.draw(d.kit.foliage('disk'),0xffffff,0,.372,.04);
  d.draw(d.kit.ring,0xb9ead0,.09,.374,-.055,.127,.127,.16,.2,0,Math.PI/2);
  d.draw(d.kit.ring,0x94dfc4,.09,.374,-.055,.206,.206,.196,.2,0,Math.PI/2);
  d.draw(d.kit.foliage('moss'),0x849c43,-.19,.188,.28,.26,.12,.14,-.28);
  // The bound bamboo inlet and a dipper resting across the near rim.
  d.beam(0x9d9943,[.09,-.04,-.365],[.09,.762,-.365],.084);
  d.beam(0xd0ba75,[.09,.672,-.41],[.09,.631,-.059],.077);
  d.beam(0x6b562d,[.09,.634,-.073],[.09,.63,-.056],.048);
  for(const h of [.27,.62,.715])d.beam(0x56452c,[.09,h,-.365],[.09,h+.025,-.365],.096);
  d.beam(0xc8a267,[-.33,.437,.18],[.3,.437,.133],.025);
  d.draw(d.kit.foliage('scoop'),0xffffff,.158,.463,.144);
  for(let i=0;i<6;i++)leaf(d,[-.24,.175,.262],i*.88,.47+i*.12,.113+.016*i,.05,
    i%2?0x83b951:0x96c562);
}
