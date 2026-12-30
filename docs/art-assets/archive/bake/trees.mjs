/**
 * Retopologise, unwrap, transfer and embed the six island garden models.
 * node docs/art-assets/archive/bake/trees.mjs [C04 C05 C06 C07 G01 G02]
 */
import {strict as assert} from 'node:assert';
import {Vector3 as V} from 'three';
import {ids,master,png,write} from './trees-io.mjs';
import {topology} from './trees-mesh.mjs';
import {sub,cross,clamp} from './trees-project.mjs';

const margin=6;
function layout(patches,size){
  const sorted=[...patches].sort((a,b)=>Math.max(b.width,b.height)-Math.max(a.width,a.height));
  function fit(scale){
    const skyline=new Int32Array(size);
    for(const p of sorted){
      const w=Math.max(8,Math.ceil(p.width*scale)),h=Math.max(8,Math.ceil(p.height*scale));
      const width=w+2*margin;
      let floor=size,pos=0;
      for(let x=0;x+width<=size;x++){
        let top=0;
        for(let i=x;i<x+width;i++){
          top=Math.max(top,skyline[i]);
          if(top>=floor){x=i;break;}
        }
        if(top<floor){floor=top;pos=x;}
        if(!floor)break;
      }
      if(floor+h+2*margin>size)return false;
      skyline.fill(floor+h+2*margin,pos,pos+width);
      p.rect={x:pos+margin,y:floor+margin,w,h};
    }
    return true;
  }
  let lo=0,hi=4096;
  for(let i=0;i<20;i++){
    const mid=(lo+hi)/2;
    if(fit(mid))lo=mid;else hi=mid;
  }
  assert(fit(lo));
  for(const p of patches){
    const {x,y,w,h}=p.rect;
    for(const v of p.verts){
      v.x=x+v.u*(w-1);v.y=y+v.v*(h-1);
      v.u=(v.x+.5)/size;v.v=(v.y+.5)/size;
    }
  }
}

function frame(patch){
  for(const v of patch.verts)v.t=new V();
  for(const face of patch.faces){
    const [a,b,c]=face.map(i=>patch.verts[i]);
    const e=sub(b.p,a.p),f=sub(c.p,a.p),normal=cross(e,f);
    const du=b.u-a.u,dv=b.v-a.v,su=c.u-a.u,sv=c.v-a.v,det=du*sv-su*dv;
    assert(normal.lengthSq()>1e-18&&Math.abs(det)>1e-12,'三角形或 UV 退化');
    const t=e.clone().multiplyScalar(sv).addScaledVector(f,-dv).divideScalar(det).normalize();
    // Use the UV determinant before smoothing the tangent. Long, bent
    // branches can otherwise flip the averaged bitangent near a cap.
    const sign=Math.sign(det);
    for(const v of [a,b,c]){
      assert(!v.sign||v.sign===sign,'同一顶点存在相反的 UV 手性');
      v.sign=sign;
      v.n.add(normal);
      v.t.add(t);
    }
  }
  for(const v of patch.verts)v.n.normalize();
  for(const v of patch.verts){
    v.t.addScaledVector(v.n,-v.t.dot(v.n)).normalize();
    assert(v.n.lengthSq()>.99&&v.t.lengthSq()>.99,'局部切线框架异常');
  }
  for(const f of patch.faces)assert(f.every(i=>patch.verts[i].sign===patch.verts[f[0]].sign),'面内切线奇偶不一致');
}

const srgb=c=>Math.round(255*clamp(c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055,0,1));
const encode=c=>Math.round(127.5*(1+clamp(c,-1,1)));

function paint(patches,res){
  const base=Buffer.alloc(4*res*res),normal=Buffer.alloc(3*res*res);
  const state=new Int8Array(res*res); // 0 = chart gutter, 1 = real cutout, 2 = source hit
  const single=[[0,0]],quad=[[-.25,-.25],[.25,-.25],[-.25,.25],[.25,.25]];
  let hits=0,maskPixels=0,angularError=0,negative=0,signal=0;
  for(const patch of patches){
    const {x:ox,y:oy,w,h}=patch.rect;
    for(const face of patch.faces){
      const [a,b,c]=face.map(i=>patch.verts[i]);
      const left=Math.ceil(Math.min(a.x,b.x,c.x)),right=Math.floor(Math.max(a.x,b.x,c.x));
      const top=Math.ceil(Math.min(a.y,b.y,c.y)),bottom=Math.floor(Math.max(a.y,b.y,c.y));
      const ux=b.x-a.x,uy=b.y-a.y,vx=c.x-a.x,vy=c.y-a.y,det=ux*vy-uy*vx;
      for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        const us=((x-a.x)*vy-(y-a.y)*vx)/det,vs=((y-a.y)*ux-(x-a.x)*uy)/det;
        if(us< -1e-8||vs< -1e-8||us+vs>1+1e-8)continue;
        const k=res*y+x;
        if(state[k])continue;
        const interp=key=>a[key].clone().multiplyScalar(1-us-vs).addScaledVector(b[key],us).addScaledVector(c[key],vs);
        const smooth=interp('n').normalize(),t=interp('t');
        t.addScaledVector(smooth,-smooth.dot(t)).normalize();
        const bit=cross(smooth,t).multiplyScalar(a.sign),p=interp('p');
        const samples=patch.mask?quad:single,colour=new V(),n=new V();
        let count=0;
        for(const [dx,dy] of samples){
          const s=patch.sample((x+dx-ox)/(w-1),(y+dy-oy)/(h-1),p);
          if(!s)continue;
          colour.add(s.c);n.add(s.n);count++;
        }
        if(!count){state[k]=1;maskPixels++;continue;}
        hits++;
        state[k]=2;
        colour.divideScalar(count);
        n.normalize();
        const x1=t.dot(n),y1=bit.dot(n),z1=smooth.dot(n);
        if(z1<0)negative++;
        signal+=x1*x1+y1*y1;
        base[4*k]=srgb(colour.x);
        base[4*k+1]=srgb(colour.y);
        base[4*k+2]=srgb(colour.z);
        base[4*k+3]=Math.round(255*count/samples.length);
        // GLB UV0 uses the PNG's top-left origin. B = N × T * tangent.w.
        // Use +B directly in green, without a DirectX channel inversion.
        normal[3*k]=encode(x1);
        normal[3*k+1]=encode(y1);
        normal[3*k+2]=encode(z1);
        const decoded=t.clone().multiplyScalar(normal[3*k]/127.5-1)
          .addScaledVector(bit,normal[3*k+1]/127.5-1)
          .addScaledVector(smooth,normal[3*k+2]/127.5-1).normalize();
        angularError+=Math.acos(clamp(decoded.dot(n),-1,1));
      }
    }
  }
  // Extend both RGB and normals through gutters, without filling alpha holes.
  // Keep unused normal texels neutral. Never bleed between neighbouring charts.
  const queue=new Int32Array(res*res),distance=new Uint8Array(res*res);
  let start=0,end=0;
  for(let k=0;k<state.length;k++){
    if(state[k]===2)queue[end++]=k;
    else{normal[3*k]=128;normal[3*k+1]=128;normal[3*k+2]=255;}
  }
  while(start<end){
    const k=queue[start++];
    if(distance[k]>=margin)continue;
    for(const j of [k-1,k+1,k-res,k+res]){
      if(j<0||j>=state.length||state[j]===2||distance[j])continue;
      if(Math.abs(k%res-j%res)>1)continue;
      queue[end++]=j;distance[j]=distance[k]+1;
      for(let i=0;i<3;i++){normal[j*3+i]=normal[k*3+i];base[j*4+i]=base[k*4+i];}
      if(!state[j])base[j*4+3]=base[k*4+3];
    }
  }
  const stats={resolution:res,charts:patches.length,cutoutCharts:patches.filter(p=>p.mask).length,
    paintedTexels:hits,cutoutTexels:maskPixels,rmsTangentXY:Math.sqrt(signal/hits),
    averageNormalDecodeErrorDegrees:angularError*180/Math.PI/hits,backFacingTexels:negative};
  return {stats,textures:{base:png(base,res,4),normal:png(normal,res,3)}};
}

const selected=process.argv.slice(2);
for(const id of selected.length?selected:ids){
  assert(ids.includes(id));
  const src=master(id);
  const patches=topology(src);
  const res=id==='C06'?512:1024;
  layout(patches,res);
  for(const patch of patches)frame(patch);
  const {textures,stats}=paint(patches,res);
  const result=write(src,patches,textures,stats);
  console.log(JSON.stringify(result));
}
