import {expect,it} from 'vitest';
import type {BufferGeometry} from 'three';
import {Coast} from '../src/domain/coast';
import {coastConfig} from '../src/content/load';
import {DualGrid} from '../src/domain/dualGrid';
import {coastGrid} from '../src/domain/dualIsland';
import {cross,gap,sub} from '../src/domain/quadGrid';
import {entrances,fitBanks} from '../src/domain/quadFit';
import {mapSweep,turnSegments} from '../src/domain/quadCage';
import {key} from '../src/domain/tilemap';
import {DualGroundTemplate} from '../src/adapters/renderer/coastDual';
import {groundSource} from './coastTile';

const rules={...coastConfig.coast.grid,quality:'pole-aware-v1' as const};
const config={...coastConfig,coast:{...coastConfig.coast,grid:rules}};

function topArea(mesh:BufferGeometry){
  const p=mesh.getAttribute('position'),idx=mesh.index!;
  const at=(i:number)=>({x:p.getX(idx.getX(i)),z:p.getZ(idx.getX(i))});
  let area=0;
  for(let i=0;i<idx.count;i+=3){
    const a=at(i),b=at(i+1),c=at(i+2),face=cross(sub(c,a),sub(b,a));
    if(!(face>1e-10))throw Error('角区三角面翻转或退化 '+i/3);
    area+=face*.5;
  }
  return area;
}

it('uses both half-edges of the actual ground asset and welds all samples around a five-way excavation',()=>{
  const grid=coastGrid(1,rules),surface=new DualGrid(grid,'junctions');
  const source=groundSource(),kit=new DualGroundTemplate(source);
  source.dispose();
  const site=grid.cells[43];
  expect(site.fan!.sectors).toHaveLength(5);
  const build=(dug:Set<string>,previous?:BufferGeometry)=>{
    const tiles=surface.resolve(t=>dug.has(key(t))?'dug':'land');
    const paint=new Map(grid.cells.map(({id})=>[key(id),dug.has(key(id))?
      {height:-.75,color:0x956041,tint:1}:{height:-.04,color:0x829e51,tint:1}]));
    return kit.build(tiles,paint,previous,1);
  };
  const area=grid.cells.reduce((sum,q)=>sum+q.area,0);
  const mesh=build(new Set()),original=mesh.getAttribute('position').array.slice();
  try{
    expect(topArea(mesh)).toBeCloseTo(area,3);
    for(const q of grid.cells)q.sides.forEach((s,i)=>{
      if(!s||s.i<q.id.i)return;
      const j=grid.cell(s).points.indexOf(q.points[(i+1)%q.points.length]);
      const a=kit.edge(mesh,q.id,i),b=kit.edge(mesh,s,j).reverse();
      if(a.length!==7||b.length!==7)throw Error('每条对偶半边需有 7 个采样点');
      for(const name of ['position','normal','tangent','color','uv1']){
        const data=mesh.getAttribute(name),stride=data.itemSize;
        for(let k=0;k<a.length;k++)for(let c=0;c<stride;c++){
          const delta=data.array[stride*a[k].id+c]-data.array[stride*b[k].id+c];
          if(!(Math.abs(delta)<1e-7))throw Error('对偶共边不连续 '+name+' '+delta);
        }
      }
    });
    const dug=new Set([key(site.id)]);
    expect(build(dug,mesh)).toBe(mesh);
    expect(topArea(mesh)).toBeCloseTo(area,3);
    for(let i=0;i<site.points.length;i++){
      const edge=kit.edge(mesh,site.id,i),next=kit.edge(mesh,site.id,(i+1)%site.points.length);
      expect(edge.at(-1)!.x).toBe(next[0].x);
      expect(edge.at(-1)!.z).toBe(next[0].z);
      for(const p of edge)expect(mesh.getAttribute('position').getY(p.id)).toBe(-.75);
    }
    for(const t of grid.adjacent(site.id))dug.add(key(t));
    expect(topArea(build(dug,mesh))).toBeCloseTo(area,3);
    build(new Set(),mesh);
    expect(mesh.getAttribute('position').array.every((x,i)=>x===original[i])).toBe(true);
  }finally{mesh.dispose();}
});

it('maps every sector of one parcel to the same excavation, occupancy guard and decoration',()=>{
  const game=new Coast(config,1),first=game.snapshot(),grid=first.grid;
  const site=grid.cells[43],neighbors=grid.adjacent(site.id);
  const hits=site.fan!.sectors.map(s=>grid.at(s.points.reduce((sum,p)=>
    ({x:sum.x+p.x/4,z:sum.z+p.z/4}),{x:0,z:0}))!);
  expect(hits).toEqual(Array(5).fill(site.id));
  expect(neighbors).toHaveLength(5);
  expect(game.act({tool:'dig',tile:hits[0]}).ok).toBe(true);
  const dug=game.snapshot();
  expect(dug.dualTiles.filter((t,i)=>t!==first.dualTiles[i]).map(t=>t.vertex)).toEqual([43]);
  expect(dug.dualTiles[43].dugMask).toBe(31);
  expect(dug.groundTiles.filter((t,i)=>t!==first.groundTiles[i])).toHaveLength(5);
  for(const tile of hits.slice(1))expect(game.act({tool:'dig',tile}).ok).toBe(true);
  expect(game.snapshot().holes).toHaveLength(1);
  expect(game.snapshot().holes[0]).toMatchObject({...site.id,height:-1.25});
  expect(game.act({tool:'erase',tile:hits[3]}).ok).toBe(true);
  expect(game.snapshot().holes).toHaveLength(0);
  for(const tile of grid.survey){
    for(let i=0;i<4;i++)game.act({tool:'dig',tile});
    if(game.snapshot().source)break;
    game.act({tool:'erase',tile});
  }
  expect(game.act({tool:'lamp',tile:hits[1],decoration:'rockery'}).ok).toBe(true);
  for(const tile of hits){
    expect(game.act({tool:'dig',tile}).ok).toBe(false);
    expect(game.act({tool:'lamp',tile}).ok).toBe(false);
    expect(game.act({tool:'road',tile}).ok).toBe(false);
  }
  expect(game.snapshot().lamps).toHaveLength(1);
  expect(game.act({tool:'dig',tile:neighbors[0]}).ok).toBe(true);
});

it('closes the dual shoreline and preserves rigid ladder width across connected survey subsets',()=>{
  const depths=[-.33,-.30,-.16,-.025,0,.015,.025];
  let runs=0,bends=0;
  for(let seed=0;seed<5;seed++){
    const grid=coastGrid(seed,rules),cases=grid.cells.map(q=>grid.trace([q.id]));
    if(seed===1)for(let mask=1;mask<1<<grid.survey.length;mask++){
      cases.push(grid.trace(grid.survey.filter((_,i)=>mask&(1<<i))));
    }
    for(const shape of cases){
      if(!shape.ok)continue;
      for(const door of [undefined,...entrances(grid,shape.value)]){
        const pieces=fitBanks(shape.value,door);
        let ladders=0;
        for(const p of pieces){
          const next=pieces.find(other=>gap(other.a.at,p.b.at)<1e-6);
          if(!next||gap(next.a.across,p.b.across)>1e-6)throw Error('岸件接缝未闭合');
          if(p.part==='ladder'){
            ladders++;
            if(Math.abs(gap(p.a.at,p.b.at)-1)>1e-9)throw Error('木梯变宽或收窄');
          }
          if(!p.corner)continue;
          bends++;
          let prev=depths.map(z=>mapSweep(p,0,z));
          for(let i=1;i<=turnSegments;i++){
            const row=depths.map(z=>mapSweep(p,i/turnSegments,z));
            for(let j=1;j<row.length;j++){
              const a=prev[j-1],b=prev[j],c=row[j-1],d=row[j];
              if(!(cross(sub(c,a),sub(b,a))>0&&cross(sub(d,b),sub(d,c))>0))throw Error('岸件转角翻面');
            }
            prev=row;
          }
        }
        if(ladders!==Number(!!door))throw Error('岸件入口丢失或重复');
        runs++;
      }
    }
  }
  expect(runs).toBeGreaterThan(5000);
  expect(bends).toBeGreaterThan(30000);
});
