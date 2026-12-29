import type {Quad} from './quadGrid';
import {key,variation} from './tilemap';
import type {Tile,Vec2} from './types';

export const squareSide=1.5;
export const squareColumns=20;
export const squareRows=18;

// Inclusive shoreline spans, working inland from the station. Seeded changes
// stay on the outer rim so the approach to the well and the passes stay open.
const shore=[
  [5,11],[3,13],[2,15],[1,17],[1,17],[1,18],[2,19],[2,19],[1,18],
  [0,17],[0,18],[0,19],[1,19],[2,19],[3,18],[5,18],[7,17],[9,14],
] as const;

export function squareIsland(seed:number,surveySize:number){
  const vertices:Vec2[]=[], ids=new Map<string,Tile>(), corners=new Map<string,number>();
  const vertex=(i:number,j:number)=>{
    const k=key({i,j});
    if(!corners.has(k))corners.set(k,vertices.push({x:i*squareSide,z:j*squareSide})-1);
    return corners.get(k)!;
  };
  const rim=(j:number)=>variation(seed,'square/rim/'+j)%2;
  shore.forEach(([left,right],j)=>{
    const first=left+([1,3,4,8,11,15].includes(j)?rim(j):0);
    const last=right-([2,5,7,12,13,16,17].includes(j)?rim(j):0);
    for(let i=first;i<=last;i++)ids.set(key({i,j}),{i,j});
  });
  const find=(i:number,j:number)=>ids.get(key({i,j}));
  const cells:Quad[]=Array.from(ids.values(),id=>{
    const {i,j}=id;
    const indices=[vertex(i,j),vertex(i+1,j),vertex(i+1,j+1),vertex(i,j+1)];
    return {id,indices,points:indices.map(v=>vertices[v]),
      sides:[find(i,j-1),find(i+1,j),find(i,j+1),find(i-1,j)],
      center:{x:(i+.5)*squareSide,z:(j+.5)*squareSide},area:squareSide**2};
  });
  const station=find(7,0)!;
  const distance=({i,j}:Tile)=>(i-10)**2+(j-7)**2;
  const survey=cells.filter(c=>!c.sides.includes(undefined))
    .sort((a,b)=>distance(a.id)-distance(b.id)).slice(0,surveySize).map(c=>c.id);
  if(survey.length!==surveySize)throw Error('探泉区过大');
  return {vertices,cells,station,survey};
}
