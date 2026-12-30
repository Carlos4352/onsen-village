import {cross,dot,gap,sub,type QuadGrid} from './quadGrid';
import type {DualCell} from './dualGrid';
import type {Vec2} from './types';

function angleAt(a:Vec2,b:Vec2,c:Vec2){
  const cosine=dot(sub(a,b),sub(c,b))/(gap(a,b)*gap(c,b));
  return Math.acos(Math.max(-1,Math.min(1,cosine)))*180/Math.PI;
}

/** Metrics are diagnostics, never occupancy or gameplay rules. */
export function quadQuality(grid:QuadGrid){
  const valence=grid.vertices.map(()=>0),boundary=new Set<number>();
  for(const q of grid.cells){
    q.indices.forEach(v=>valence[v]++);
    q.sides.forEach((s,i)=>{if(!s){boundary.add(q.indices[i]);boundary.add(q.indices[(i+1)%4]);}});
  }
  const poles=valence.flatMap((degree,vertex)=>!boundary.has(vertex)&&degree!==4?[{vertex,degree}]:[]);
  let error=0,diamonds=0,poleError=0,poleCorners=0,maxAspect=0,minAngle=180,maxAngle=0;
  for(const q of grid.cells){
    let smallestError=90;
    const lengths=q.points.map((a,i)=>gap(a,q.points[(i+1)%4]));
    maxAspect=Math.max(maxAspect,Math.max(...lengths)/Math.min(...lengths));
    for(let i=0;i<4;i++){
      const a=q.points[i],b=q.points[(i+1)%4],c=q.points[(i+3)%4];
      const angle=angleAt(b,a,c);
      const deviation=Math.abs(90-angle);error+=deviation;smallestError=Math.min(smallestError,deviation);
      if(valence[q.indices[i]]>4&&!boundary.has(q.indices[i])){poleError+=deviation;poleCorners++;}
      minAngle=Math.min(minAngle,angle);maxAngle=Math.max(maxAngle,angle);
    }
    // A single acute corner at a pole is unavoidable. Count only faces
    // where even the corner closest to a right angle is off by over 14°.
    diamonds+=Number(smallestError>14);
  }
  return {cells:grid.cells.length,poles,six:poles.filter(p=>p.degree>=6).length,five:poles.filter(p=>p.degree===5).length,
    meanAngleError:error/(grid.cells.length*4),diamonds,poleError,poleCorners,maxAspect,minAngle,maxAngle};
}

/** Count a shared C–M–C side only once. Its inward angle on one side
 * equals its outward angle on the other. A shore bend at P is separate. */
export function dualQuality(cells:readonly DualCell[]){
  const seen=new Set<DualCell['center']>();
  let angleSum=0,maxBend=0,maxDepth=0,overDegree=0,maxShore=0,reflexCentres=0;
  let fourSided=0,diamonds=0;
  for(const cell of cells){
    const p=cell.points,n=p.length;
    // Compare the centre-to-centre chords independently of the bend at M.
    // The shore is clipped, and triangles and pentagons have other targets.
    if(!cell.boundary&&cell.sectors.length===4){
      const c=cell.sectors.map(s=>s.points[2]);
      fourSided++;
      if(c.every((b,i)=>Math.abs(90-angleAt(c[(i+3)%4],b,c[(i+1)%4]))>14))diamonds++;
    }
    for(let i=0;i<n;i++){
      const a=p[(i+n-1)%n],b=p[i],d=p[(i+1)%n],u=sub(b,a),v=sub(d,b);
      const turn=Math.atan2(cross(u,v),dot(u,v))*180/Math.PI;
      if(cell.boundary&&(i===0||i===1||i===n-1)){
        maxShore=Math.max(maxShore,-turn);continue;
      }
      if(i%2!==Number(cell.boundary)){
        if(turn< -1e-7)reflexCentres++;
        continue;
      }
      if(seen.has(b))continue;
      seen.add(b);
      const bend=Math.abs(turn);
      angleSum+=bend;overDegree+=Number(bend>1);maxBend=Math.max(maxBend,bend);
      maxDepth=Math.max(maxDepth,Math.abs(cross(u,v))/gap(a,d));
    }
  }
  return {sides:seen.size,angleSum,maxBend,maxDepth,overDegree,maxShore,reflexCentres,fourSided,diamonds};
}
