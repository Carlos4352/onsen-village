/** High-resolution source sampling. A hit always references a real high triangle. */
import {Vector3 as V} from 'three';

export const sub=(a,b)=>new V().subVectors(a,b);
export const cross=(a,b)=>new V().crossVectors(a,b);
export const mean=items=>items.reduce((sum,p)=>sum.add(p),new V()).divideScalar(items.length);
export const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));

function blend(a,b,c,s,t,r){
  const value=k=>a[k].clone().multiplyScalar(s).addScaledVector(b[k],t).addScaledVector(c[k],r);
  return {n:value('n').normalize(),c:value('c')};
}

// Rings share their longitude and arclength cage, including the flat end caps.
// Locate the original diagonal for each texel, without casting through a bent branch.
export function profileSampler(part,n,knots,m,first,last){
  const pts=part.points,rows=(pts.length-2)/n;
  return (u,v)=>{
    const h=1-v;
    if(h<first||h>last){
      // The triangular wedges in the low cap converge at different UV points.
      const d=h<first?h/first:(1-h)/(1-last);
      const mid=(Math.min(m-1,Math.floor(u*m))+.5)/m;
      u=clamp(mid+(u-mid)/Math.max(d,1e-8),0,1);
    }
    const x=clamp(u*n,0,n-1e-9),i=Math.floor(x),j=(i+1)%n,t=x-i;
    let k=0;
    while(k<rows&&h>knots[k+1])k++;
    const s=clamp((h-knots[k])/(knots[k+1]-knots[k]),0,1);
    if(k===0)return blend(pts.at(-2),pts[i],pts[j],1-s,s*(1-t),s*t);
    const a=pts[n*(k-1)+i],b=pts[n*(k-1)+j];
    if(k===rows)return blend(pts.at(-1),a,b,s,(1-s)*(1-t),(1-s)*t);
    const c=pts[n*k+i],d=pts[n*k+j];
    return t+s<=1?blend(a,b,c,1-t-s,t,s):blend(b,c,d,1-s,1-t,t+s-1);
  };
}

// Ray casting from a single interior point against the crown AND the authored
// leaves not retained as separate cards. Bins on a cube are only a broad phase.
// The most distant positive hit is the outermost surface, regardless of winding.
export function canopySampler(origin,parts){
  const side=16;
  const bins=Array.from({length:6*side*side},()=>[]);
  const cell=x=>clamp(Math.floor((x+1)*side*.5),0,side-1);
  const slot=(k,x,y)=>bins[(k*side+y)*side+x];
  const axes=['x','y','z'];
  for(const part of parts)for(const face of part.faces){
    const p=face.map(t=>sub(t.p,origin));
    const [a,b,c]=p;
    const sa=cross(b,c),sb=cross(c,a),sc=cross(a,b),det=a.dot(sa);
    if(Math.abs(det)<1e-14)continue;
    if(det<0){sa.negate();sb.negate();sc.negate();}
    const tri={face,sa,sb,sc,vol:Math.abs(det)};
    for(let k=0;k<6;k++){
      const sign=k<3?1:-1;
      const [z,x,y]=[0,1,2].map(i=>axes[(k+i)%3]);
      if(p.every(t=>t[z]*sign<=0)||[x,y].some(d=>p.every(t=>t[d]>t[z]*sign)||p.every(t=>t[d]<-t[z]*sign)))continue;
      const extent=d=>{
        if(p.some(t=>t[z]*sign<=0))return [0,side-1];
        const values=p.map(t=>cell(t[d]/(t[z]*sign)));
        return [Math.min(...values),Math.max(...values)];
      };
      const [l,r]=extent(x),[lo,hi]=extent(y);
      for(let u=l;u<=r;u++)for(let v=lo;v<=hi;v++)slot(k,u,v).push(tri);
    }
  }
  return (_u,_v,p)=>{
    const d=sub(p,origin);
    const k=Math.abs(d.x)>=Math.abs(d.y)&&Math.abs(d.x)>=Math.abs(d.z)?0:Math.abs(d.y)>=Math.abs(d.z)?1:2;
    const z=d[axes[k]],x=d[axes[(k+1)%3]],y=d[axes[(k+2)%3]];
    let depth=0,picked,s=0,t=0;
    for(const f of slot(k+(z<0?3:0),cell(x/Math.abs(z)),cell(y/Math.abs(z)))){
      const a=d.dot(f.sa);
      if(a< -1e-11)continue;
      const b=d.dot(f.sb);
      if(b< -1e-11)continue;
      const c=d.dot(f.sc);
      if(c< -1e-11)continue;
      const sum=a+b+c;
      if(sum>0&&depth*sum<f.vol){
        depth=f.vol/sum;picked=f.face;s=a/sum;t=b/sum;
      }
    }
    if(picked)return blend(picked[0],picked[1],picked[2],s,t,1-s-t);
    throw Error('树冠投射未命中闭合母件');
  };
}

// Orthographic high-poly projection. The depth test keeps a flower centre
// or petal in front of its leaf. A miss cuts the transparent part of the card.
export function flatSampler(parts,project){
  const tris=[];
  for(const part of parts)for(const face of part.faces){
    const [a,b,c]=face.map(v=>project(v.p)),s=sub(b,a),t=sub(c,a);
    const det=s.x*t.y-s.y*t.x;
    if(Math.abs(det)<1e-10)continue;
    tris.push({a,s,t,det,face});
  }
  return (x,y)=>{
    let depth=-Infinity,hit,s=0,t=0;
    for(const f of tris){
      const dx=x-f.a.x,dy=y-f.a.y;
      const u=(dx*f.t.y-dy*f.t.x)/f.det;
      if(u<0||u>1)continue;
      const v=(dy*f.s.x-dx*f.s.y)/f.det;
      if(v<0||u+v>1)continue;
      const z=f.a.z+u*f.s.z+v*f.t.z;
      if(z>depth){depth=z;hit=f.face;s=u;t=v;}
    }
    return hit?blend(hit[0],hit[1],hit[2],1-s-t,s,t):undefined;
  };
}
