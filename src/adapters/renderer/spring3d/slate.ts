import * as T from 'three/webgpu';
import type {RockView} from '../../../domain/springDiscovery/types';
import {pointInPolygon} from '../../../domain/geometry';
import {gap} from '../../../domain/quadGrid';
import {variation} from '../../../domain/tilemap';
import {clearance,pin,stoneNoise} from './rock';
import {Shapes,shift} from './shapes';
import {imprintUV,type SlateRelief} from './slateRelief';

type V=T.Vector3;

// Three different fracture patterns on the same sedimentary bed. The long
// straight cuts provide the silhouette even with the material entirely flat.
const fractures=[
  [[-.954,-.199],[-.853,-.351],[-.509,-.446],[.081,-.494],[.461,-.514],
    [.589,-.411],[.697,-.391],[.869,-.24],[.949,-.066],[.904,.108],
    [.513,.38],[.344,.473],[-.246,.479],[-.602,.41],[-.87,.21]],
  [[-.92,-.294],[-.807,-.387],[-.398,-.499],[.132,-.57],[.328,-.492],
    [.83,-.237],[.911,-.137],[.816,.165],[.709,.459],[.367,.508],
    [.193,.472],[-.156,.571],[-.529,.555],[-.707,.354],[-.932,.16]],
  [[-.914,-.317],[-.803,-.476],[-.316,-.571],[-.171,-.504],[-.087,-.487],
    [.369,-.511],[.852,-.325],[.944,-.183],[.869,.215],[.589,.511],
    [.299,.601],[-.024,.523],[-.407,.53],[-.591,.448],[-.743,.231],[-.709,.084],[-.916,-.046]],
];

function slab(s:Shapes,root:T.Group,material:T.Material,r:number,seated:T.Matrix4,lift:T.Matrix4,
  plane:(x:number,z:number)=>V,rand:()=>number,profile:number){
  const bottom:V[]=[],edge:V[]=[],face:V[]=[];
  const soil:number[]=[],dust:number[]=[];
  const skew=(rand()-.5)*.214,short=.91+.109*rand();
  const outline=fractures[profile];
  const fracture=Math.floor(rand()*outline.length);
  for(const [i,[u,v]] of outline.entries()){
    const size=Math.min(.954+rand()*.061,1.02/Math.hypot(u+v*skew,v*short));
    const x=(u+v*skew)*size,z=v*size*short;
    const pos=(scale:number,h:number)=>new T.Vector3(x*r*scale,h,z*r*scale);
    const split=(i+outline.length-fracture)%outline.length;
    const bevel=split===0 ? .762 : .843+.091*rand();
    const top=plane(x*bevel,z*bevel);
    const dirty=rand();
    bottom.push(pos(1.024+.048*rand(),-.009));
    // The shoulder sometimes falls into the soil. No horizontal seam or
    // continuous dark strip around the base, only intermittent exposed faces.
    edge.push(pos(.94+.051*rand(),top.y*(.21+.41*rand())-.003));
    face.push(top);
    soil.push(dirty>.37?0xb3825c:0xa97955);
    dust.push(dirty>.65?0x9a876d:dirty>.26?0x857e74:0x797f80);
  }
  // Keep one buried support at the hinge even on asymmetric fragments.
  const hinge=new T.Vector3(Math.min(...bottom.map(v=>v.x))+.004,0,0);
  lift.setPosition(hinge.clone().sub(hinge.clone().applyMatrix4(lift)));
  const pose=seated.clone().multiply(lift);
  const topTint=0x808b8d;
  s.transform(pose,()=>{
    for(let i=0;i<bottom.length;i++){
      const j=(i+1)%bottom.length;
      const split=(i+outline.length-fracture)%outline.length;
      const a=bottom[i],b=edge[i],c=face[i],d=face[j],e=edge[j],f=bottom[j];
      s.tri(new T.Vector3(0,-.009,0),a,f,0x736153);
      if((split===0||split===5)&&Math.min(b.y,e.y)>.007){
        // One lens of split slate tapers into the shoulder at both ends.
        const lo=b.clone().lerp(e,.38);
        lo.x*=1.047;lo.z*=1.047;
        const hi=shift(lo,-lo.x*.017,.008,-lo.z*.017);
        s.tri(a,b,lo,soil[i],dust[i],0x706c65);
        s.tri(f,a,lo,soil[j],soil[i],0x888073);
        s.tri(e,f,lo,dust[j],soil[j],0x706c65);
        s.tri(b,hi,lo,0x969c91);s.tri(lo,hi,e,0x969c91);
        s.tri(b,c,hi,dust[i],topTint,0x778082);
        s.tri(c,d,hi,topTint,topTint,0x727b7f);
        s.tri(d,e,hi,topTint,dust[j],0x69737a);
      }else{
        s.tri(a,b,e,soil[i],dust[i],dust[j]);s.tri(a,e,f,soil[i],dust[j],soil[j]);
        s.tri(b,c,d,dust[i],topTint,topTint);s.tri(b,d,e,dust[i],topTint,dust[j]);
      }
    }
  });

  // The upper face has its own tangent basis. The movement of the slab carries
  // both that basis and its local UVs, including the tilt after the first pry.
  const top=[plane(0,0),...face];
  const geometry=new T.BufferGeometry();
  // Transform before quantising, exactly like the adjacent batch. Otherwise
  // an extra Float32 round trip can leave a hairline seam along the hinge.
  geometry.setAttribute('position',new T.Float32BufferAttribute(
    top.flatMap(v=>v.clone().applyMatrix4(pose).toArray()),3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(top.flatMap(v=>imprintUV(v.x/r,v.z/r)),2));
  const warm=rand();
  geometry.setAttribute('color',new T.Float32BufferAttribute(
    top.flatMap(()=>[.91+.12*warm,.94+rand()*.05,1.025-warm*.145]),3));
  geometry.setIndex(face.flatMap((_,i)=>[0,(i+1)%face.length+1,i+1]));
  geometry.computeVertexNormals();geometry.computeTangents();
  const mesh=new T.Mesh(geometry,material);
  mesh.receiveShadow=true;
  root.add(mesh);
  return {edge:bottom,fracture,pose,hinge};
}

function fragments(s:Shapes,edge:V[],fracture:number,r:number,rand:()=>number){
  const count=2+Math.floor(rand()*5);
  const loose:{at:V;a:number}[]=[];
  for(let i=0;i<count;i++){
    const a=r*(.036+.082*rand()**2);
    for(let trial=0;trial<14;trial++){
      const n=(fracture+Math.floor(rand()*(trial<7?3:edge.length)))%edge.length;
      const at=edge[n].clone().lerp(edge[(n+1)%edge.length],rand()).setY(0);
      const ochre=i===0||i===3;
      at.setLength(at.length()+a+r*(ochre ? .014 : .068+rand()*.145));
      if(at.length()+a>1.116*r||pointInPolygon(at,edge)||clearance(at,edge)<a+.002)continue;
      if(loose.some(t=>gap(at,t.at)<a+t.a))continue;
      loose.push({at,a});
      const angle=rand()*Math.PI;
      s.stack(at,[[-.009,a,0x765945],[.002,a,ochre?0xac7956:0x797571],
        [a*.39,.73*a,ochre?0xc0966f:0x89928c]],4+i%3,v=>{
        const x=v.x-at.x,z=(v.z-at.z)*.54;
        v.x=at.x+x*Math.cos(angle)-z*Math.sin(angle);
        v.z=at.z+x*Math.sin(angle)+z*Math.cos(angle);
      });
      break;
    }
  }
}

function crystal(s:Shapes,at:V,r:number){
  for(const [x,z,h] of [[-.091,.102,.55],[.028,-.077,.71],[.157,.059,.376]]){
    const foot=shift(at,x*r,-.017,z*r);
    const height=.105+h*.165;
    s.stack(foot,[[0,.142*r,0x763326],[height*.18,.163*r,0x893c29],
      [height*.81,.125*r,0xba4c2e],[height,.024*r,0xe28d61]],5,
      v=>{v.x+=(v.y-foot.y)*x*2.2;v.z+=(v.y-foot.y)*z*2.5;});
  }
}

export function cover(s:Shapes,root:T.Group,relief:SlateRelief,seed:number,rock:RockView,
  p:V,r:number,strokes:number,marked:boolean,excluded:boolean){
  const rand=stoneNoise(seed,rock.id,'slate');
  const seated=new T.Matrix4().makeRotationY(rand()*Math.PI*2).setPosition(p);
  const angle=strokes===2 ? .57 : strokes===1 ? .139 : 0;
  const lift=new T.Matrix4().makeRotationZ(angle);
  const slope=(rand()<.5?-1:1)*(.026+.016*rand()),dip=(rand()-.5)*.042;
  const plane=(x:number,z:number)=>new T.Vector3(r*x,.052+slope*x+dip*z,r*z);
  const profile=('松竹石'.indexOf(rock.cap!)+variation(seed,'slate/fracture'))%fractures.length;
  const {edge,fracture,pose,hinge}=slab(s,root,relief.get(rock.cap!),r,seated,lift,plane,rand,profile);

  // These small fractures stay in the earth as the slab tilts.
  s.transform(seated,()=>{
    fragments(s,edge,fracture,r,rand);
    if(strokes===1){
      // The inward tip meets the tilted underside, never the upper surface.
      const wedge=(.783*r-hinge.x)*Math.tan(angle)-.009/Math.cos(angle);
      s.stack(new T.Vector3(.873*r,0,.079*r),
        [[-.005,.192*r,0x624e3c],[.61*wedge,.165*r,0x906c4c],[wedge,.09*r,0xb59773]],6);
    }
    if(marked)pin(s,new T.Vector3(-.258*r,-.012,-.843*r));
  });
  s.transform(pose,()=>{
    if(rock.crystal)crystal(s,plane(.442,.083),r);
    if(excluded){
      // Crossed twigs are a player mark, separate from the fossil impression.
      for(const d of [-1,1]){
        const lift=d>0 ? .009 : .025;
        s.bar(shift(plane(-.31,.241+.124*d),0,lift,0),shift(plane(.209,.241-.124*d),0,lift,0),
          .011,0x956a4a,.008,6);
      }
    }
  });
  return {
    spout:plane(-.51,.083).applyMatrix4(pose),
    gap:new T.Vector3(.611*r,.012,0).applyMatrix4(seated),
  };
}
