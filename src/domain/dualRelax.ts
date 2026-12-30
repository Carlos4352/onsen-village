import type {Vec2} from './types';

type Point={x:number;z:number};
const points=(n:number)=>Array.from({length:n},()=>({x:0,z:0}));
const reset=(p:Point)=>{p.x=0;p.z=0;};

// Gradient of the cosine error at a corner. The caller distributes the
// result to the endpoints that define the two arms.
function angle(u:number,v:number,s:number,t:number,target:number,weight:number){
  const a=u*u+v*v,b=s*s+t*t,d=u*s+v*t,scale=1/Math.sqrt(a*b);
  const w=weight*(d*scale-target)*scale;
  return {x:w*(s-d*u/a),z:w*(t-d*v/a),dx:w*(u-d*s/b),dz:w*(v-d*t/b)};
}

// On a four-way fan the opposite face shares only the pole. Either winding
// of the four centres works for the angle test below.
function fourWayFans(faces:number[][],count:number,boundary:Set<number>){
  const fans=Array.from({length:count},():number[]=>[]);
  faces.forEach((q,i)=>q.forEach(v=>fans[v].push(i)));
  return fans.filter((fan,v)=>{
    if(boundary.has(v)||fan.length!==4)return false;
    const first=faces[fan[0]];
    const opposite=fan.findIndex(i=>faces[i].every(a=>a===v||!first.includes(a)));
    if(opposite<1)throw Error('四格交点缺少相对面');
    [fan[2],fan[opposite]]=[fan[opposite],fan[2]];
    return true;
  });
}

// A pole can require an acute corner. Only intervene if *all four*
// corners are skewed, nudging the least constrained angle towards 90°.
const shearLimit=Math.sin(10*Math.PI/180);
function reduceShear(p:Point[],delta:Point[],quads:number[][],weight:number){
  for(const q of quads){
    let nearest=0,smallest=1;
    for(let k=0;k<4;k++){
      const a=p[q[k]],b=p[q[(k+1)%4]],d=p[q[(k+3)%4]];
      const u=b.x-a.x,v=b.z-a.z,s=d.x-a.x,t=d.z-a.z;
      const deviation=(u*s+v*t)**2/((u*u+v*v)*(s*s+t*t));
      if(deviation<smallest){smallest=deviation;nearest=k;}
      if(smallest<=shearLimit*shearLimit)break;
    }
    if(smallest<=shearLimit*shearLimit)continue;
    const a=q[nearest],b=q[(nearest+1)%4],d=q[(nearest+3)%4];
    const u=p[b].x-p[a].x,v=p[b].z-p[a].z,s=p[d].x-p[a].x,t=p[d].z-p[a].z;
    const f=angle(u,v,s,t,Math.sign(u*s+v*t)*shearLimit,weight);
    delta[b].x-=f.x;delta[b].z-=f.z;delta[d].x-=f.dx;delta[d].z-=f.dz;
    delta[a].x+=f.x+f.dx;delta[a].z+=f.z+f.dz;
  }
}

/**
 * The dual side between two quad centres C,D must pass through the exact
 * midpoint M of the primal edge AB. Minimise the perpendicular distance
 * from M to CD. Unknowns are the shared primal vertices and one offset
 * from the four-corner mean per quad. A centre is shared by all four fans.
 * This runs only during generation, before any cell IDs become editable.
 */
export function relaxDual(vertices:Vec2[],faces:number[][],pitch:number,rounds:number){
  const p=vertices.map(v=>({...v})),count=p.length,n=faces.length;
  const boundary=new Set<number>(),fixed=new Set<number>(),valence=new Uint8Array(count);
  const open=new Map<number,{i:number;a:number;b:number}>();
  const links:{i:number;j:number;a:number;b:number}[]=[];
  faces.forEach((q,i)=>q.forEach((a,k)=>{
    valence[a]++;
    const b=q[(k+1)%4],id=Math.min(a,b)*count+Math.max(a,b);
    const other=open.get(id);
    if(other){links.push({...other,j:i});open.delete(id);}
    else open.set(id,{i,a,b});
  }));
  for(const {a,b} of open.values()){
    boundary.add(a);boundary.add(b);
    if(p[a].z===0&&p[b].z===0){fixed.add(a);fixed.add(b);}
  }
  const next=new Map(Array.from(open.values(),e=>[e.a,e.b]));
  const rim=Array.from(open.values(),({a,b})=>[a,b,next.get(b)!]);
  // The angle at C in a k-sided parcel is π - 2π/k (60° for a triangle,
  // 108° for a pentagon). The angle at the primal pole P is 2π/k.
  const targets=p.map((_,i)=>boundary.has(i)||valence[i]===4?0:-Math.cos(2*Math.PI/valence[i]));
  const dualQuads=fourWayFans(faces,count,boundary);
  const c=points(n),offset=points(n),dp=points(count),dc=points(n),speed=points(count),drift=points(n);
  function centres(){
    for(let i=0;i<n;i++){
      const q=faces[i],a=p[q[0]],b=p[q[1]],d=p[q[2]],e=p[q[3]];
      c[i].x=(a.x+b.x+d.x+e.x)/4+offset[i].x;
      c[i].z=(a.z+b.z+d.z+e.z)/4+offset[i].z;
    }
  }
  centres();
  // The first phase protects the shape of both grids. Then let the shared
  // edge constraint converge, without pulling the bend back in each pass.
  const factor=(pitch/2.62)**2;
  for(let pass=0;pass<rounds;pass++){
    const shape=Math.max(0,1-pass/64),momentum=.84*Math.min(1,pass/32);
    const guard=Math.max(0,Math.min(1,(rounds-pass-80)/32));
    dp.forEach(reset);dc.forEach(reset);
    if(guard){
      reduceShear(p,dp,faces,.07*factor*guard);
      reduceShear(c,dc,dualQuads,.07*factor*guard);
    }
    for(const {i,j,a,b} of links){
      const u=c[j].x-c[i].x,v=c[j].z-c[i].z;
      const mx=(p[a].x+p[b].x)/2-c[i].x,mz=(p[a].z+p[b].z)/2-c[i].z;
      const t=(u*mx+v*mz)/(u*u+v*v);
      const x=mx-t*u,z=mz-t*v;
      dc[i].x+=(1-t)*x;dc[i].z+=(1-t)*z;dc[j].x+=t*x;dc[j].z+=t*z;
      dp[a].x-=x/2;dp[a].z-=z/2;dp[b].x-=x/2;dp[b].z-=z/2;
    }
    for(let i=0;i<n;i++){
      const q=faces[i];
      for(let k=0;k<4;k++){
        const a=q[k],b=q[(k+1)%4],d=q[(k+3)%4];
        const u=p[b].x-p[a].x,v=p[b].z-p[a].z,l=Math.sqrt(u*u+v*v);
        // Resist extreme edge lengths without forcing a regular lattice.
        const pull=.4*(l-Math.max(.27*pitch,Math.min(.665*pitch,l)))/l;
        dp[a].x+=u*pull;dp[a].z+=v*pull;dp[b].x-=u*pull;dp[b].z-=v*pull;
        if(!shape)continue;
        const s=p[d].x-p[a].x,t=p[d].z-p[a].z;
        const main=angle(u,v,s,t,0,.055*factor*shape);
        dp[b].x-=main.x;dp[b].z-=main.z;dp[d].x-=main.dx;dp[d].z-=main.dz;
        dp[a].x+=main.x+main.dx;dp[a].z+=main.z+main.dz;
        const x=p[a].x-c[i].x,z=p[a].z-c[i].z;
        const dual=angle(x+u/2,z+v/2,x+s/2,z+t/2,targets[a],.07*factor*shape);
        dp[b].x-=dual.x/2;dp[b].z-=dual.z/2;dp[d].x-=dual.dx/2;dp[d].z-=dual.dz/2;
        dp[a].x-=(dual.x+dual.dx)/2;dp[a].z-=(dual.z+dual.dz)/2;
        dc[i].x+=dual.x+dual.dx;dc[i].z+=dual.z+dual.dz;
      }
      // C is the mean plus a local offset. Share its force equally.
      const move=dc[i],o=offset[i],v=drift[i];
      for(const a of q){dp[a].x+=move.x/4;dp[a].z+=move.z/4;}
      v.x=momentum*v.x+.46*(move.x-.005*shape*o.x);
      v.z=momentum*v.z+.46*(move.z-.005*shape*o.z);
      o.x+=v.x;o.z+=v.z;
    }
    // Limit the inward turn at a clipped fan, and the obtuse corners of
    // its host quads. Release both constraints for the final alignment.
    const limitTurn=(a:number,b:number,d:number,limit:number,weight:number)=>{
      const x=p[b].x-p[a].x,z=p[b].z-p[a].z,u=p[d].x-p[b].x,v=p[d].z-p[b].z;
      const det=x*v-z*u;
      if(det>=0&&(limit<=0||det>=x*u+z*v))return;
      const turn=Math.atan2(det,x*u+z*v);
      if(turn>=limit)return;
      const aa=x*x+z*z,dd=u*u+v*v;
      const ax=-z/aa,az=x/aa,dx=-v/dd,dz=u/dd,bx=-ax-dx,bz=-az-dz;
      const f=guard*weight*(limit-turn)/(ax*ax+az*az+dx*dx+dz*dz+bx*bx+bz*bz);
      dp[a].x+=f*ax;dp[a].z+=f*az;dp[b].x+=f*bx;dp[b].z+=f*bz;dp[d].x+=f*dx;dp[d].z+=f*dz;
    };
    if(guard){
      for(const [a,b,d] of rim)limitTurn(a,b,d,-Math.PI/10,.52);
      for(const q of faces)for(let j=0;j<4;j++)limitTurn(q[j],q[(j+1)%4],q[(j+2)%4],42*Math.PI/180,.46);
    }
    for(let i=0;i<count;i++){
      if(fixed.has(i))continue;
      const v=speed[i],a=p[i],origin=vertices[i];
      v.x=momentum*v.x+.46*(.7*dp[i].x-.02*shape*(a.x-origin.x));
      v.z=momentum*v.z+.46*(.7*dp[i].z-.02*shape*(a.z-origin.z));
      a.x+=v.x;a.z=Math.max(.015*pitch,a.z+v.z);
    }
    // The four edge midpoints form a parallelogram. Keeping C inside its
    // inner 64% prevents any of the four corner sectors from folding.
    for(let i=0;i<n;i++){
      const q=faces[i],a=p[q[0]],b=p[q[1]],d=p[q[2]],e=p[q[3]],o=offset[i];
      const x=(d.x-a.x)/4,z=(d.z-a.z)/4,u=(e.x-b.x)/4,v=(e.z-b.z)/4;
      const det=x*v-z*u,r=(o.x*v-o.z*u)/det,s=(o.z*x-o.x*z)/det;
      if(Math.abs(r)<=.64&&Math.abs(s)<=.64)continue;
      const h=Math.max(-.64,Math.min(.64,r)),k=Math.max(-.64,Math.min(.64,s));
      const nx=x*h+u*k,nz=z*h+v*k;
      drift[i].x+=nx-o.x;drift[i].z+=nz-o.z;
      o.x=nx;o.z=nz;
    }
    centres();
  }
  // Reject an invalid solution globally. Never patch just one side of a seam.
  for(let i=0;i<n;i++){
    const q=faces[i];
    for(let k=0;k<4;k++){
      const a=p[q[k]],b=p[q[(k+1)%4]],d=p[q[(k+3)%4]];
      const u=b.x-a.x,v=b.z-a.z;
      if(!(u*(d.z-a.z)-v*(d.x-a.x)>pitch*pitch*.012&&
           u*(c[i].z-a.z)-v*(c[i].x-a.x)>pitch*pitch*.004))return;
    }
  }
  p.forEach((v,i)=>vertices[i]=v);
  return c;
}
