/** Retopology of the six garden masters. All anchors/radii come from the GLBs. */
import {strict as assert} from 'node:assert';
import {Ray,Vector3 as V} from 'three';
import {canopySampler,profileSampler,flatSampler,mean,cross,sub} from './trees-project.mjs';

const list=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
class Patch {
  verts=[];
  faces=[];
  constructor(w,h,sample,mask=false){
    this.width=w;this.height=h;this.sample=sample;this.mask=mask;
  }
  vertex(p,u,v,n=new V()){return this.verts.push({p,u,v,n})-1;}
  face(a,b,c){this.faces.push([a,b,c]);}
}

// Resample longitude on every retained profile ring. Vertices split for UV0
// on the back seam share their normal. Each end cap has one UV wedge per side.
function lathe(part,n,m,rows,{scale=1,sample,base=true,tip=true}={}){
  const {points}=part,size=(points.length-2)/n;
  assert(Number.isInteger(size)&&size>=2);
  const rings=list(size,k=>points.slice(k*n,k*n+n).map(v=>v.p));
  const poles=[points.at(-2).p,points.at(-1).p];
  const sections=[Array(n).fill(poles[0]),...rings,Array(n).fill(poles[1])];
  const knots=[0];
  for(let i=1;i<sections.length;i++){
    const distance=sections[i].reduce((s,p,j)=>s+p.distanceTo(sections[i-1][j]),0)/n;
    knots.push(knots.at(-1)+distance);
  }
  const height=knots.at(-1);
  for(let i=0;i<knots.length;i++)knots[i]/=height;
  const perimeters=rings.map(r=>r.reduce((s,p,j)=>s+p.distanceTo(r[(j+1)%n]),0));
  const width=Math.max(...perimeters)*.89;
  const v0=knots[rows[0]+1],v1=knots[rows.at(-1)+1];
  const patch=new Patch(width,height,sample??profileSampler(part,n,knots,m,v0,v1));
  const belts=rows.map((row,k)=>{
    const src=rings[row],center=mean(src),seam=new V();
    const factor=scale*(1+Math.min(.17,.56*(1/Math.cos(Math.PI/m)-1/Math.cos(Math.PI/n))));
    return list(m+1,i=>{
      // Stagger the crown belts so a single long edge cannot flatten the silhouette.
      // Radial transfer uses positions, so a stagger does not rotate the source leaves.
      const f=((i%m)+(sample?k*.48:0))*n/m,j=Math.floor(f);
      const p=src[j%n].clone().lerp(src[(j+1)%n],f-j).sub(center).multiplyScalar(factor).add(center);
      return patch.vertex(p,i/m,1-knots[row+1],i===0||i===m?seam:new V());
    });
  });
  const bottom=new V(),top=new V();
  for(let i=0;i<m;i++){
    if(base)patch.face(patch.vertex(poles[0].clone(),(i+.5)/m,1,bottom),belts[0][i],belts[0][i+1]);
    if(tip)patch.face(patch.vertex(poles[1].clone(),(i+.5)/m,0,top),belts.at(-1)[i+1],belts.at(-1)[i]);
    for(let k=1;k<belts.length;k++){
      const a=belts[k-1],b=belts[k];
      patch.face(a[i],b[i],a[i+1]);
      patch.face(a[i+1],b[i],b[i+1]);
    }
  }
  return patch;
}

function card(parts){
  const root=parts[0].points[0],n=root.n;
  const t=sub(parts[0].points[2].p,root.p);
  t.addScaledVector(n,-n.dot(t)).normalize();
  const b=cross(n,t).normalize();
  const local=p=>{
    const d=sub(p,root.p);
    return new V(t.dot(d),b.dot(d),n.dot(d));
  };
  const coords=parts.flatMap(part=>part.points.map(v=>local(v.p)));
  const min=new V(Infinity,Infinity,Infinity),max=min.clone().negate();
  for(const p of coords){min.min(p);max.max(p);}
  const w=max.x-min.x,h=max.y-min.y;
  const project=p=>{
    const q=local(p);
    return new V((q.x-min.x)/w,(q.y-min.y)/h,q.z);
  };
  const depth=mean(coords).z;
  const patch=new Patch(w*1.26,h*1.26,flatSampler(parts,project),true);
  for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
    const p=root.p.clone().addScaledVector(t,min.x+w*u).addScaledVector(b,min.y+h*v).addScaledVector(n,depth);
    patch.vertex(p,u,v);
  }
  patch.face(0,1,2);patch.face(0,2,3);
  return patch;
}

// A bent six-triangle blade retains the lifted profile of the rosette.
// Its midrib, the folded edges and exact cutout are transferred from 16 faces.
function blade(part){
  const s=part.points,base=s[0].p,tip=s.at(-1).p;
  const axis=sub(tip,base).setY(0),reach=axis.length();
  axis.normalize();
  const across=new V(-axis.z,0,axis.x);
  const width=sub(s[6].p,s[4].p).length()/2;
  const project=p=>{
    const d=sub(p,base);
    return new V(d.dot(across)/(2.1*width)+.5,d.dot(axis)/reach,p.y);
  };
  const patch=new Patch(width*2.1,base.distanceTo(tip),flatSampler([part],project),true);
  const first=patch.vertex(base.clone(),.5,0);
  for(const [u,j] of [[.265,2],[.54,5],[.86,8]]){
    const center=base.clone().addScaledVector(axis,reach*u);
    const y=s[j].p.y*.58+s[j-1].p.y*.42;
    center.y=y+(u-[.28,.54,.82][(j-2)/3])*(tip.y-base.y);
    for(const k of [-1,1])patch.vertex(center.clone().addScaledVector(across,1.05*width*k),k<0?0:1,u);
  }
  const last=patch.vertex(tip.clone(),.5,1);
  patch.face(first,2,1);
  for(const j of [1,3]){
    patch.face(j,j+1,j+2);patch.face(j+1,j+3,j+2);
  }
  patch.face(5,6,last);
  return patch;
}

function headInfo(body,n){
  const pts=body.points;
  const center=mean(pts.slice(2*n,3*n).map(v=>v.p));
  const radius=new V();
  for(const {p} of pts)radius.max(new V(Math.abs(p.x-center.x),Math.abs(p.y-center.y),Math.abs(p.z-center.z)));
  return {body,center,radius};
}

// Choose sprays on the outer contour, spreading them in different directions.
// The rest are ray-projected onto the crown. Each source spray is used once.
function treeCanopies(heads,budget,patches,pine){
  const candidates=[];
  for(const head of heads){
    for(const parts of head.sprays){
      const root=parts[0].points[0].p,d=sub(root,head.center).divide(head.radius);
      const clearance=Math.min(...heads.filter(h=>h!==head).map(h=>sub(root,h.center).divide(h.radius).length()));
      const importance=Math.min(1.21,clearance)*1.15+d.length()*.63+(parts.length-1)*.18
        +(d.y<-.22?.105:0)+(d.y>.77?.055:0);
      candidates.push({parts,head,importance,root,space:1});
    }
  }
  for(let i=0;i<budget;i++){
    candidates.sort((a,b)=>(b.importance+.45*b.space)-(a.importance+.45*a.space));
    const {parts,head,root}=candidates.shift();
    head.sprays.splice(head.sprays.indexOf(parts),1);
    (head.cards??=[]).push(card(parts));
    for(const k of candidates)k.space=Math.min(k.space,k.root.distanceTo(root)/.175);
  }
  for(const {body,center,sprays,cards} of heads){
    const sample=canopySampler(center,[body,...sprays.flat()]);
    const core=lathe(body,13,7,[1,2,3],{scale:1.071,sample});
    for(const v of core.verts)v.p.y=center.y+(pine?1.22:1.14)*(v.p.y-center.y);
    patches.push(core);
    for(const sheet of cards??[]){
      const anchor=mean(sheet.verts.map(v=>v.p));
      const ray=new Ray(center),point=new V(),dir=sub(anchor,center).normalize();
      // Anchor the leaf to the low surface using the centre and eight interior rays.
      const offsets=[0,.5,-.5];
      const delta=[];
      for(const u of offsets)for(const v of offsets){
        const p=anchor.clone().addScaledVector(sub(sheet.verts[1].p,sheet.verts[0].p),u*.58)
          .addScaledVector(sub(sheet.verts[3].p,sheet.verts[0].p),v*.58);
        ray.direction.copy(sub(p,center)).normalize();
        for(const f of core.faces){
          const [a,b,c]=f.map(i=>core.verts[i].p);
          if(!ray.intersectTriangle(a,b,c,false,point))continue;
          delta.push(sub(point,p).dot(ray.direction));
          break;
        }
      }
      delta.sort((a,b)=>b-a);
      assert.equal(delta.length,9);
      const shift=Math.min(.019,delta[1]+.01);
      for(const v of sheet.verts)v.p.addScaledVector(dir,shift);
      patches.push(sheet);
    }
  }
}

export function topology(master){
  const {id,parts}=master;
  let cursor=0;
  function take(n){
    const part=parts[cursor++];
    assert.equal(part?.points.length,n,id+' · 请检查原件分件顺序 '+cursor);
    return part;
  }
  const patches=[];
  const add=(n,rows,m,keep,options)=>patches.push(lathe(take(rows*n+2),n,m,keep,options));
  if(id==='C06'){
    add(7,2,5,[0,1]);
    for(let i=0;i<4;i++)add(11,5,11,i<3?[0,1,2]:[0,1,2,3,4]);
  }else if(id==='C07'){
    add(21,8,21,[0,1,2,3,4,5,6]);
    while(cursor<parts.length)patches.push(card([take(21)]));
  }else if(id==='G02'){
    for(let i=0;i<20;i++)patches.push(blade(take(14)));
    for(let i=0;i<3;i++){
      add(6,2,3,[0,1]);
      for(let j=0;j<4;j++)patches.push(blade(take(14)));
      add(10,4,7,[0,1,2],{scale:1.015});
      for(let j=0;j<31;j++)patches.push(card([take(21),take(16)]));
    }
  }else{
    const pine=id==='G01',heads=[];
    if(pine){
      add(11,7,6,[0,1,2,3,4,6],{tip:false});
      for(let i=0;i<3;i++)add(7,3,4,[0,2],{base:false,tip:false});
    }else add(13,6,7,[0,1,2,3,5]);
    for(let k=0;k<6;k++){
      if(pine||k<5)add(7,3,3,!pine||k>=4?[0,2]:[0,1,2],{base:false,tip:false});
      const head=headInfo(take(67),13);
      head.sprays=list(pine?40:55,i=>{
        const spray=[take(pine?16:26)];
        if(id==='C04'&&i>14&&i%4===1)spray.push(take(26));
        return spray;
      });
      heads.push(head);
    }
    treeCanopies(heads,pine?74:92,patches,pine);
  }
  assert.equal(cursor,parts.length);
  for(const p of patches){
    for(const v of p.verts)v.p.clamp(master.min,master.max);
  }
  return patches;
}
