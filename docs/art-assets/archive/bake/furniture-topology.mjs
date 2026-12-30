// Retopology goes by silhouette and structural role. Each patch has its own
// high-poly projection group. Numbers address the connected shells of the
// original, unchanged archive GLBs. No authored colors or bumps are supplied.
import {Euler,Quaternion} from 'three'
import {vec} from './furniture-source.mjs'

const tau=2*Math.PI
const up=vec(0,1,0)
const seq=(a,b)=>Array.from({length:b-a+1},(_,i)=>i+a)
const radial=i=>vec(Math.sin(i),0,Math.cos(i))
const vertex=(p,n,u,v,ray=n)=>({p,n:n.clone().normalize(),u,v,ray:ray.clone().normalize()})
const normalized=x=>Array.isArray(x)?x:[x]
const mean=a=>a.reduce((n,p)=>n.add(p),vec()).divideScalar(a.length)

export function retopology(id,high) {
  const expected={G06:30,G07:34,G08:49,G09:51,G10:39}
  if(high.parts.length!==expected[id])throw Error(id+' 源件结构改变，请重新校准分组')
  const charts=[]
  function chart(ids,w,h,weight=1) {
    const tris=[]
    const spec={ids:normalized(ids),w:w*weight,h:h*weight,tris}
    charts.push(spec)
    return {
      tri:(a,b,c)=>tris.push([a,b,c]),
      quad:(a,b,c,d)=>tris.push([a,b,c],[a,c,d])
    }
  }
  const center=i=>high.parts[i].center.clone()
  const size=i=>high.parts[i].size.clone()
  // A broad hard fold is a UV seam. Weighted corner normals avoid splitting
  // either triangle along the diagonal of a plank, plate or hanging cloth.
  function box(ids,p,d,rx=0,ry=0,detail=1) {
    ids=normalized(ids)
    p=p??center(ids[0]);d=d??size(ids[0])
    const rot=new Euler(rx,ry,0,'YXZ')
    const axes=[vec(1),vec(0,1),vec(0,0,1)].map(v=>v.applyEuler(rot))
    for(let i=0;i<3;i++)for(const sign of [-1,1]){
      const j=(i+1)%3,k=(i+2)%3,face=axes[i].clone().multiplyScalar(sign)
      const a=axes[j],b=axes[k].clone().multiplyScalar(sign)
      const w=d.getComponent(j),h=d.getComponent(k)
      const c=p.clone().addScaledVector(face,d.getComponent(i)*.5)
      const patch=chart(ids,w,h,detail)
      const v=(x,y)=>vertex(c.clone().addScaledVector(a,x*w/2).addScaledVector(b,y*h/2),
        face.clone().addScaledVector(a,x*.137).addScaledVector(b,y*.137),(1+x)/2,(1+y)/2,face)
      patch.quad(v(-1,-1),v(1,-1),v(1,1),v(-1,1))
    }
  }
  // End faces have a UV island and axial projection independent of the barrel.
  function cap(ids,ring,axis,top,detail=1){
    const c=mean(ring),r=Math.max(...ring.map(p=>p.distanceTo(c)))
    const x=ring[0].clone().sub(c).projectOnPlane(axis).normalize()
    const y=vec().crossVectors(axis,x)
    const n=axis.clone().multiplyScalar(top?1:-1)
    const chartEnd=chart(ids,r*2,r*2,detail)
    const v=ring.map(p=>{
      const e=p.clone().sub(c)
      return vertex(p,n.clone().addScaledVector(e.clone().projectOnPlane(axis).normalize(),.114),.5+e.dot(x)/(2*r),.5+e.dot(y)/(2*r),n)
    })
    for(let i=1;i<v.length-1;i++)chartEnd.tri(v[0],v[top?i:i+1],v[top?i+1:i])
  }
  function strip(ids,rings,norms,rays,detail=1) {
    const sides=rings[0].length
    const widths=rings.map(r=>r.reduce((w,p,j)=>w+p.distanceTo(r[(j+1)%sides]),0))
    const h=[0]
    for(let k=1;k<rings.length;k++)h[k]=h[k-1]+rings[k].reduce((s,p,j)=>s+p.distanceTo(rings[k-1][j]),0)/sides
    const split=Math.max(...widths)>1.8&&sides%4===0?4:1
    const count=sides/split
    for(let group=0;group<split;group++){
      const patch=chart(ids,Math.max(...widths)/split,h.at(-1),detail)
      const v=(k,i)=>{
        const j=(group*count+i)%sides
        return vertex(rings[k][j],norms[k][j],i/count,h[k]/h.at(-1),rays[k][j])
      }
      for(let k=0;k<rings.length-1;k++)for(let i=0;i<count;i++)patch.quad(v(k,i),v(k,i+1),v(k+1,i+1),v(k+1,i))
    }
  }
  // Profile points are [height, radius]. The normal follows the profile,
  // while the projection cage stays radial to pick up bands and paper ribs.
  function lathe(ids,origin,profile,sides,options={}){
    const {axis=up,angle=0,detail=1,caps=true}=options
    const q=new Quaternion().setFromUnitVectors(up,axis)
    const spoke=seq(0,sides-1).map(i=>radial(angle+tau*i/sides).applyQuaternion(q))
    const rings=profile.map(([h,r])=>spoke.map(s=>origin.clone().addScaledVector(s,r).addScaledVector(axis,h)))
    const normals=profile.map((_,i)=>{
      const a=profile[Math.max(0,i-1)],b=profile[Math.min(profile.length-1,i+1)]
      const slope=(a[1]-b[1])/(b[0]-a[0])
      const rim=i===0?-.09:i===profile.length-1?.09:0
      return spoke.map(s=>s.clone().addScaledVector(axis,slope+rim).normalize())
    })
    strip(ids,rings,normals,options.followProfile?normals:rings.map(()=>spoke),detail)
    if(caps){
      cap(ids,rings[0],axis,false,detail)
      cap(ids,rings.at(-1),axis,true,detail)
    }
  }
  const post=(ids,x,b,t,r,n=6,detail=1,z=0)=>lathe(ids,vec(x,0,z),[[b,r],[t,r]],n,{detail})
  function rod(ids,from,to,r,n=5,detail=1){
    const delta=vec(...to).sub(vec(...from)),length=delta.length()
    lathe(ids,vec(...from),[[0,r],[length,r]],n,{axis:delta.normalize(),detail})
  }
  function stone(x){
    // Keep the irregular basalt outline. Retain 3 of the source's 5 rings
    // and triangulate the caps without stamping a generic cylinder in its place.
    const sorted=[]
    for(const t of high.parts[0].triangles)for(const v of t.v)sorted[v.index]=v.p
    const rings=[0,1,3].map(j=>{
      const r=sorted.slice(j*8,j*8+8)
      return r.sort((a,b)=>Math.atan2(a.x-x,a.z)-Math.atan2(b.x-x,b.z))
    })
    const dirs=rings.map(row=>row.map(p=>vec(p.x-x,0,p.z).normalize()))
    const normals=dirs.map((r,k)=>r.map(d=>d.clone().addScaledVector(up,[-.34,.1,1.03][k]).normalize()))
    strip(0,rings,normals,dirs)
    cap(0,rings[0],up,false)
    cap(0,rings.at(-1),up,true)
    post([1,2],x,.0555,.2225,.065,id==='G07'?5:6)
  }
  if(id==='G06'){
    for(const [index,x] of [[0,-.32],[6,.32]]){
      for(const side of [-1,1]){
        const i=index+(side===1?2:0)
        box([i,i+1],vec(x,.176,side*.143),vec(.087,.376,.072),-side*.15)
      }
      box([index+4,x<0?28:29])
      box(index+5)
    }
    for(const i of [12,13,14])box(i)
    for(const i of [15,18,21])box([i,i+1,i+2],center(i),vec(.989,.053,.136))
    box([24,25,26,27],vec(.22,.4685,-.032),vec(.259,.081,.206),0,-.14,1.38)
  }
  if(id==='G07'){
    stone(0)
    post(3,0,.11,1.79,.0275,5)
    post(4,0,1.3005,1.4015,.0455,5)
    lathe([5,6],vec(),[[1.734,.072],[1.79,.072],[1.805,.036],[1.85,.036]],4)
    const ribs=[7,11,12,13,14,16,17,18,19,21,22,23,24,26,27,28]
    const sectors=16
    // The opaque canopy is a physically closed shell, with separate radial
    // charts for the two faces. Exterior brass ribs project only onto the top.
    const turn=i=>radial(tau*i/sectors)
    const top=[[0,1.775],[.231,1.698],[.529,1.547]]
    const under=[[0,1.761],[.538,1.519]]
    const edge=(i,r,h)=>turn(i).multiplyScalar(r).addScaledVector(up,h-(i%1!==0?.020:0))
    const side=(profile,upper)=>{
      const patch=chart(upper?[29,...ribs]:29,1.076,1.076,upper?1.18:.9)
      const y=vec(0,upper?1:-1,0)
      const v=(j,i)=>{
        const [r,h]=profile[j],axis=turn(i)
        const n=y.clone().addScaledVector(axis,j===0?0:upper?[.29,.41,.54][j]:-.454)
        const p=edge(i,r,h)
        return vertex(p,n,.5+p.x/1.076,.5+p.z/1.076,y)
      }
      for(let j=0;j<profile.length-1;j++)for(let i=0;i<sectors;i++){
        const a=v(j,i),b=v(j+1,i),c=v(j+1,i+1),d=v(j,i+1)
        if(!upper){const mid=v(1,i+.5);patch.tri(a,c,mid);patch.tri(a,mid,b)}
        else if(!j)patch.tri(a,b,c)
        else if(upper)patch.quad(a,b,c,d)
        else patch.quad(a,d,c,b)
      }
    }
    side(top,true);side(under,false)
    // One shared low point in both the underside and each scalloped hem.
    // Separate quarter strips keep texel density high on this long narrow band.
    for(let q=0;q<4;q++){
      const patch=chart([8,29],.843,.048,1.1)
      const v=(i,topEdge)=>{
        const radial=turn(i)
        const p=edge(i,...(topEdge?top.at(-1):under.at(-1)))
        return vertex(p,radial.clone().addScaledVector(up,.26),i/4-q,(p.y-1.499)/.048,radial)
      }
      for(let i=q*4;i<q*4+4;i++){
        const a=v(i,false),b=v(i+.5,false),c=v(i+1,false),d=v(i+1,true),e=v(i,true)
        patch.tri(a,b,e);patch.tri(b,d,e);patch.tri(b,c,d)
      }
    }
    for(let i=0;i<8;i++){
      const r=turn(i*2)
      rod(9,[0,1.349,0],[r.x*.343,1.63,r.z*.343],.009,3,.84)
    }
    for(let k=0;k<4;k++){
      const r=turn(k*4)
      lathe([10+5*k,30+k],vec(.536*r.x,0,.536*r.z),[[1.3745,.0204],[1.478,.006],[1.539,.012]],4)
    }
  }
  if(id==='G08'){
    for(const [i,x] of [[0,-.438],[4,.438]]){
      lathe([...seq(i,i+3),...(i===0?[32,42]:[38,48])],vec(x,0,0),
        [[-.025,.057],[.247,.055],[.837,.052],[.895,.058]],6)
    }
    for(let i=0;i<7;i++){
      const k=8+i*3
      post([k,k+1,k+2,...(i===3?[35,45]:[])],(i-3)*.108,.095,high.parts[k+1].bounds.max.y,.037,6)
    }
    for(const [k,y] of [[29,.208],[39,.638]]){
      rod(k,[-.505,y,.068],[.505,y,.068],.0305,5)
      for(let i=0;i<3;i++){
        const x=(i-1)*.438
        rod(k+1+i*3,[x-.043,y-.052,.102],[x+.043,y+.052,.102],.0102,3,1.16)
        rod(k+2+i*3,[x-.043,y+.052,.103],[x+.043,y-.052,.103],.0102,3,1.16)
      }
    }
  }
  if(id==='G09'){
    stone(-.273)
    post(3,-.273,.142,1.718,.028,7)
    rod(4,[-.374,1.625,0],[.41,1.625,0],.025,6)
    post(5,-.273,1.578,1.674,.038)
    lathe(6,vec(-.273,0,0),[[1.687,.011],[1.722,.039],[1.768,.039],[1.806,.011]],6)
    for(const i of [7,8,9,16,17,18])box(i)
    for(const i of [10,13]){
      const symbols=[...seq(19,23),...seq(29,38),...seq(44,50)]
      box([i,i+1,i+2,...symbols],center(i),size(i),0,0,1.16)
    }
    // One steam stroke crosses the actual gap between the two cloth panels.
    // Give it real thickness on both sides so the stitched line survives.
    for(const side of [-1,1]){
      const ids=side>0?seq(39,43):seq(24,28)
      const bend=[.01,-.014,-.008,.017,.02,0]
      const cols=seq(0,5).map(i=>[.055+bend[i],1.032+.301*i/5])
      const path=cols.map(([x,y],i)=>{
        const [xa,ya]=cols[Math.max(i-1,0)],[xb,yb]=cols[Math.min(i+1,5)]
        const dx=xb-xa,dy=yb-ya,w=vec(dy,-dx,0).normalize()
        const flat=vec(0,0,side)
        return [1,-1,-1,1].map((sign,j)=>{
          const face=j<2?1:-1
          const point=vec(x,y,.015*side).addScaledVector(w,sign*.011*side).addScaledVector(flat,face*.003)
          return point
        })
      })
      // Across the local +Y sweep the ring winding is +Z -> +X -> -Z.
      const rings=path.map(r=>r.slice().reverse())
      const dirs=rings.map(row=>row.map(p=>p.clone().sub(mean(row)).normalize()))
      const soft=rings.map((row,i)=>row.map((p,j)=>vec(dirs[i][j].x*.14,dirs[i][j].y*.14,dirs[i][j].z).normalize()))
      strip(ids,rings,soft,soft,1.55)
      cap(ids,rings[0],up,false,1.3)
      cap(ids,rings.at(-1),up,true,1.3)
    }
  }
  if(id==='G10'){
    stone(-.21)
    box([32,35,36]);box(33);box(34)
    rod(3,[-.21,1.068,0],[.013,1.302,0],.0265,5)
    post(4,.115,1.129,1.285,.011,4)
    lathe(seq(5,26),vec(.115,0,0),[[.6785,.107],[.739,.145],[.814,.177],[.89,.19],
      [.966,.177],[1.041,.145],[1.1015,.107]],8,{angle:.17,detail:1.48,followProfile:true})
    for(const side of [-1,1]){
      const low=side<0
      lathe(low?[27,28]:[29,30],vec(.115,0,0),low?
        [[.638,.063],[.649,.104],[.6915,.104]]:[[1.0885,.104],[1.131,.104],[1.142,.063]],8)
    }
    lathe([31,37,38],vec(.115,0,0),[[.4395,.037],[.573,.01],[.604,.031],[.645,.008]],5)
  }
  return charts
}
