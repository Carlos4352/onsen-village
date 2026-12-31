import * as T from 'three/webgpu';
import {pointInPolygon} from '../../../domain/geometry';
import {dot,gap,offset,sub} from '../../../domain/quadGrid';
import {variation} from '../../../domain/tilemap';
import type {Vec2} from '../../../domain/types';
import {radial,Shapes,shift} from './shapes';

type V=T.Vector3;

// Keep decoration independent of the puzzle generator and of the order of excavation.
export function stoneNoise(seed:number,id:number,part:string){
  const key=variation(seed,'spring/stone/'+id+'/'+part);
  let i=0;
  return ()=>variation(key,String(i++))/0x100000000;
}

export function clearance(center:Vec2,rim:readonly Vec2[]){
  return Math.min(...rim.map((a,i)=>{
    const v=sub(rim[(i+1)%rim.length],a);
    const t=Math.min(1,Math.max(0,dot(sub(center,a),v)/(dot(v,v)||1)));
    return gap(center,offset(a,v,t));
  }));
}

// Cut the actual facets with a thin vein. All three pieces meet on the
// same surface. A decal would float where the face changes direction.
function split(poly:V[],normal:V,level:number){
  const low:V[]=[],high:V[]=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length];
    const u=normal.dot(a)-level,v=normal.dot(b)-level;
    (u<0?low:high).push(a);
    if((u<0)!==(v<0)){
      const edge=a.clone().lerp(b,u/(u-v));
      low.push(edge);high.push(edge);
    }
  }
  return [low,high];
}

function mineral(s:Shapes,vertices:T.BufferAttribute|T.InterleavedBufferAttribute,p:V,r:number,vein:boolean,rand:()=>number,ground:number,grain=false){
  const rotation=new T.Quaternion().setFromEuler(new T.Euler(rand()*3,rand()*6,rand()*3));
  const size=new T.Vector3(r,(.65+.28*rand())*r,(.64+.31*rand())*r);
  const swatches=[0x99583d,0xab724d,0xb97a53,0xa86643,0xc58b60,0x93634c,0xbd7954];
  const color=rand();
  const tint=grain?[0xa99b82,0xb29c81,0x998e7d][Math.floor(color*3)]:swatches[Math.floor(color*swatches.length)];
  const axis=new T.Vector3(rand()-.5,.28,rand()-.5).normalize();
  const cut=axis.dot(p)+r*.26,thickness=r*(.041+.072*rand());
  const contact=new T.Vector3(.053,1,-.069);
  const buried=contact.dot(p)+ground-p.y+r*(.126+.082*color);
  const face=(poly:V[],color:number)=>{
    for(let j=2;j<poly.length;j++)s.tri(poly[0],poly[j-1],poly[j],color);
  };
  for(let i=0;i<vertices.count;i+=3){
    const triangle=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(vertices,i+j)
      .applyQuaternion(rotation).multiply(size).add(p));
    const [foot,exposed]=split(triangle,contact,buried);
    face(foot,grain?0x786755:0x775445);
    if(!vein){face(exposed,tint);continue;}
    const [bottom,rest]=split(exposed,axis,cut);
    const [seam,top]=split(rest,axis,cut+thickness);
    face(bottom,tint);face(seam,color>.55?0xdac59c:0xd5ae88);face(top,tint);
  }
}

/** Two unequal pockets of iron-stained gravel and a scattering of loose grains.
 * Reject a full footprint at a sharp corner, even when its centre is on grass. */
export function hotStone(s:Shapes,p:V,rim:readonly Vec2[],seed:number,id:number){
  const rand=stoneNoise(seed,id,'gravel');
  const size=Math.min(1,clearance(p,rim)/.35);
  const angle=rand()*Math.PI*2;
  const dense=radial(p,.109*size,0,angle),sparse=radial(p,.235*size,0,angle+2.67);
  const placed:{at:V;r:number}[]=[];
  const facets=new T.IcosahedronGeometry(1,0);
  const count=14+Math.floor(rand()*5);
  for(let i=0;i<count;i++){
    const r=size*(i===0 ? .108 : i===1 ? .079 : i===2 ? .065 : .023+.034*rand());
    const anchor=i===1||i>=9&&i<13?sparse:dense;
    for(let attempt=0;attempt<48;attempt++){
      const loose=i>=13||attempt>=18;
      const distance=loose ? .49*rand() : (i<2 ? .028 : .225)*Math.sqrt(rand());
      const at=radial(loose?p:anchor,distance*size,-r*(.1+.18*rand()),rand()*Math.PI*2);
      if(!pointInPolygon(at,rim)||clearance(at,rim)<r+.009)continue;
      if(placed.some(other=>gap(at,other.at)<.94*(r+other.r)))continue;
      placed.push({at,r});
      mineral(s,facets.getAttribute('position'),at,r,i===0||i===2||i===7,rand,p.y);
      break;
    }
  }
  for(let i=0;i<5;i++){
    const r=size*(.011+.014*rand());
    for(let attempt=0;attempt<16;attempt++){
      const at=radial(p,(.045+.215*rand())*size,-r*.14,rand()*Math.PI*2);
      if(!pointInPolygon(at,rim)||clearance(at,rim)<r+.009)continue;
      if(placed.some(o=>gap(at,o.at)<.92*(r+o.r)))continue;
      placed.push({at,r});
      mineral(s,facets.getAttribute('position'),at,r,false,rand,p.y,true);
      break;
    }
  }
  facets.dispose();
}

/** Only a player's manual action leaves a stake. */
export function pin(s:Shapes,p:V,probe=false){
  const top=shift(p,-.025,.39,.014);
  s.bar(p,top,.015,0x976344,.011,7);
  s.bar(shift(top,0,-.016,0),top,.014,0xdeb78c,.013,7);
  const dye=probe?0xcb8c41:0xb64930;
  const a=shift(top,0,-.046,0);
  s.bar(shift(a,0,-.015,0),shift(a,0,.016,0),.016,dye);
  const b=shift(a,-.067,-.01,.061),c=shift(a,-.148,-.07,.019);
  s.quad(a,b,shift(b,0,-.048,0),shift(a,0,-.04,0),dye);
  s.quad(b,c,shift(c,.019,-.04,0),shift(b,0,-.048,0),dye);
}
