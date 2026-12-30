import {variation} from './tilemap';

type Face=number[];
interface Candidate {a:number;b:number;u:number;v:number}
const edge=(a:number,b:number)=>Math.min(a,b)+'/'+Math.max(a,b);
const edges=(f:Face)=>f.map((a,i)=>({a,b:f[(i+1)%f.length]}));

// Pairing two triangles removes their shared edge, lowering the valence at
// both endpoints by one. Aim for two or fewer faces on an open shoreline.
const cost=(degree:number)=>degree>=6?1000*(degree-5)**2:(degree-4)**2;

function choose(candidates:Candidate[],degree:number[],boundary:Set<number>,seed:number,poleAware:boolean) {
  let best:{chosen:Candidate[];used:Set<number>;score:number}|undefined;
  for(let attempt=0;attempt<(poleAware?8:1);attempt++){
    const prefix=poleAware?'pole-pair/'+attempt+'/':'pair/';
    const order=candidates.map(c=>({...c,rank:variation(seed,prefix+edge(c.u,c.v))}))
      .sort((x,y)=>x.rank-y.rank||x.a-y.a||x.b-y.b);
    const current=degree.slice(),used=new Set<number>(),chosen:Candidate[]=[];
    const weight=(v:number,d:number)=>boundary.has(v)?Math.max(d-2,0)**2:cost(d);
    const gain=(v:number)=>weight(v,current[v])-weight(v,current[v]-1);
    // Marginal gains can only decrease. Scan the few distinct priorities
    // from largest to smallest, breaking ties in seeded order. A final
    // negative gain is allowed to leave no two unpaired neighbours.
    let priority=poleAware?Infinity:0;
    while(priority!==-Infinity){
      let next=-Infinity;
      for(const c of order){
        if(used.has(c.a)||used.has(c.b))continue;
        const benefit=poleAware?gain(c.u)+gain(c.v):0;
        if(benefit<priority){next=Math.max(next,benefit);continue;}
        chosen.push(c);used.add(c.a);used.add(c.b);
        current[c.u]--;current[c.v]--;
      }
      priority=next;
    }
    // Each unmatched triangle becomes one three-way junction at subdivision.
    const score=current.reduce((s,d,v)=>s+weight(v,d),0)-chosen.length*.2;
    if(!best||score<best.score)best={chosen,used,score};
  }
  return best!;
}

/** Seeded maximal matching. Geometry stays untouched until subdivision. */
export function pairTriangles(triangles:Face[],vertexCount:number,seed:number,poleAware:boolean){
  const owners=new Map<string,{face:number;u:number;v:number}>(),boundary=new Set<number>();
  const candidates:Candidate[]=[],degree=Array<number>(vertexCount).fill(0);
  triangles.forEach((f,face)=>{
    for(const v of f)degree[v]++;
    for(const {a:u,b:v} of edges(f)){
      const k=edge(u,v),other=owners.get(k);
      if(other){candidates.push({a:other.face,b:face,u,v});owners.delete(k);}
      else owners.set(k,{face,u,v});
    }
  });
  for(const {u,v} of owners.values()){boundary.add(u);boundary.add(v);}
  const {chosen,used}=choose(candidates,degree,boundary,seed,poleAware);
  const parents=chosen.map(({a,b})=>{
    const all=[...edges(triangles[a]),...edges(triangles[b])];
    const rim=all.filter(e=>!all.some(r=>r.a===e.b&&r.b===e.a));
    const loop=[rim[0].a];
    while(loop.length<4)loop.push(rim.find(e=>e.a===loop.at(-1))!.b);
    return loop;
  });
  triangles.forEach((f,n)=>{if(!used.has(n))parents.push(f);});
  return {parents,pairs:chosen.length};
}
