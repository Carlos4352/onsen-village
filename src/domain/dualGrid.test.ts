import {expect,it} from 'vitest';
import {DualGrid,type DualState} from './dualGrid';
import {QuadGrid} from './quadGrid';
import {polygonArea} from './geometry';
import {key,same} from './tilemap';
import {Coast} from './coast';
import {coastConfig as config} from '../content/load';

it('covers every face and the clipped hexagon with welded positive sectors for multiple seeds',()=>{
  const valences=new Set<number>();
  for(const seed of [0,1,2,7,42,0xffffffff]){
    const grid=new QuadGrid(seed,config.coast.grid),dual=new DualGrid(grid);
    expect(dual.cells).toHaveLength(grid.vertices.length);
    expect(new DualGrid(grid).cells).toEqual(dual.cells);
    let area=0;
    for(const cell of dual.cells){
      if(!cell.boundary)valences.add(cell.sectors.length);
      expect(cell.center).toBe(grid.vertices[cell.vertex]);
      const sectorsArea=cell.sectors.reduce((sum,s)=>sum+polygonArea(s.points),0);
      expect(polygonArea(cell.points)).toBeCloseTo(sectorsArea,9);
      expect(cell.points[0]).not.toBe(cell.points.at(-1));
      area+=polygonArea(cell.points);
      cell.sectors.forEach((s,i)=>{
        expect(polygonArea(s.points)).toBeGreaterThan(0);
        expect(s.points[0]).toBe(cell.center);
        const q=grid.cell(s.tile);
        expect(q.indices[s.corner]).toBe(cell.vertex);
        if(i+1<cell.sectors.length||!cell.boundary)
          expect(s.points[3]).toBe(cell.sectors[(i+1)%cell.sectors.length].points[1]);
      });
      if(cell.boundary){
        expect(cell.points[0]).toBe(cell.center);
        const first=cell.sectors[0],last=cell.sectors.at(-1)!;
        expect(grid.cell(first.tile).sides[first.corner]).toBeUndefined();
        expect(grid.cell(last.tile).sides[(last.corner+3)%4]).toBeUndefined();
      }
    }
    expect(area).toBeCloseTo(grid.cells.reduce((n,q)=>n+q.area,0),8);
    for(const q of grid.cells){
      const around=dual.around(q.id);
      expect(around.map(c=>c.vertex)).toEqual(q.indices);
      const sectors=around.map(c=>c.sectors.find(s=>same(s.tile,q.id))!);
      expect(sectors.reduce((n,s)=>n+polygonArea(s.points),0)).toBeCloseTo(q.area,10);
      sectors.forEach((s,i)=>expect(s.points[1]).toBe(sectors[(i+1)%4].points[3]));
    }
  }
  for(const n of [3,4,5,6])expect(valences.has(n)).toBe(true);
});

it('resolves every occupancy mask using cyclic interior and open boundary adjacency',()=>{
  // Seed 7 contains all three open fan sizes and a six-way interior junction.
  const grid=new QuadGrid(7,config.coast.grid),dual=new DualGrid(grid);
  const samples=new Map<string,typeof dual.cells[number]>();
  for(const c of dual.cells)samples.set(`${c.boundary}/${c.sectors.length}`,c);
  expect(samples.has('false/6')).toBe(true);
  for(const cell of samples.values()){
    const n=cell.sectors.length;
    for(let mask=0;mask<2**n;mask++){
      const wet=new Set(cell.sectors.filter((_,i)=>mask&(1<<i)).map(s=>key(s.tile)));
      const tile=dual.resolve(t=>wet.has(key(t))?'pool':'land')[cell.vertex];
      expect(tile.poolMask).toBe(mask);
      expect(tile.states).toEqual(cell.sectors.map(s=>wet.has(key(s.tile))?'pool':'land'));
      const bits=tile.states.map(s=>s==='pool'),count=wet.size;
      const starts=bits.filter((w,i)=>w&&!(i?bits[i-1]:!cell.boundary&&bits[n-1])).length;
      const expected=!count?'grass':!cell.boundary&&count===n?'water':
        starts>1?'split':count===1?'tip':!cell.boundary&&count===n-1?'inlet':'bank';
      expect(tile.kind).toBe(expected);
      if(cell.boundary)expect(tile.kind).not.toBe('water');
    }
  }
  for(const [state,expected] of [['land','grass'],['dug','earth'],['road','road']] as const){
    const tiles=dual.resolve(()=>state);
    expect(tiles.every(t=>t.kind===expected)).toBe(true);
    expect(Object.isFrozen(tiles)).toBe(true);
  }
  const interior=dual.cells.find(c=>!c.boundary&&c.sectors.length===4)!;
  const states:DualState[]=['land','road','dug','land'];
  const byId=new Map(interior.sectors.map((s,i)=>[key(s.tile),states[i]]));
  const resolved=dual.resolve(t=>byId.get(key(t))??'land')[interior.vertex];
  expect(resolved.kind).toBe('earth');expect(resolved.dugMask).toBe(4);expect(resolved.roadMask).toBe(2);
  expect(()=>dual.around({i:-1,j:-1})).toThrow();
});

it('updates actual construction states and reuses snapshots across ticks without revealing the spring',()=>{
  const coast=new Coast(config,1),first=coast.snapshot();
  expect(first.source).toBeUndefined();
  expect(first.dualTiles.every(c=>c.states.every(s=>s==='land'||s==='road'))).toBe(true);
  coast.step();expect(coast.snapshot().dualTiles).toBe(first.dualTiles);
  const source={i:10,j:2};
  expect(coast.act({tool:'dig',tile:source}).ok).toBe(true);
  const dug=coast.snapshot().dualTiles;
  expect(dug).not.toBe(first.dualTiles);
  const grid=coast.grid;
  expect(dug.filter((t,i)=>t!==first.dualTiles[i]).map(t=>t.vertex).sort())
    .toEqual([...grid.cell(source).indices].sort());
  const stateAt=(tiles:typeof dug,t:typeof source)=>tiles[grid.cell(t).indices[0]].sectors
    .map((s,i)=>({s,state:tiles[grid.cell(t).indices[0]].states[i]})).find(x=>same(x.s.tile,t))!.state;
  expect(stateAt(dug,source)).toBe('dug');
  for(let i=0;i<3;i++)expect(coast.act({tool:'dig',tile:source}).ok).toBe(true);
  expect(coast.act({tool:'build',tile:source}).ok).toBe(true);
  const pool=coast.snapshot().dualTiles;
  expect(stateAt(pool,source)).toBe('pool');
  coast.step();expect(coast.snapshot().dualTiles).toBe(pool);
  expect(coast.act({tool:'erase',tile:source}).ok).toBe(true);
  expect(stateAt(coast.snapshot().dualTiles,source)).toBe('dug');
  const road=grid.adjacent(grid.station).find(t=>!same(t,source))!;
  expect(coast.act({tool:'road',tile:road}).ok).toBe(true);
  expect(stateAt(coast.snapshot().dualTiles,road)).toBe('road');
  expect(coast.act({tool:'erase',tile:road}).ok).toBe(true);
  expect(stateAt(coast.snapshot().dualTiles,road)).toBe('land');
  const beforeLamp=coast.snapshot().dualTiles;
  expect(coast.act({tool:'lamp',tile:road}).ok).toBe(true);
  expect(coast.snapshot().dualTiles).toBe(beforeLamp);
  expect(coast.act({tool:'service'}).ok).toBe(true);
  coast.step();expect(coast.snapshot().dualTiles).toBe(beforeLamp);
  expect(coast.snapshot().dualTiles[0].points).toBe(first.dualTiles[0].points);
});

it('incremental junction selection matches full construction across batches and no-op edits',()=>{
  const grid=new QuadGrid(1,config.coast.grid),dual=new DualGrid(grid);
  const states=new Map<string,DualState>();
  const read=(t:{i:number;j:number})=>states.get(key(t))??'land';
  const start=dual.resolve(read);
  let current=start;
  for(let pass=0;pass<8;pass++){
    const edits=grid.cells.filter((_,n)=>(n+pass)%3!==0).map(c=>c.id);
    for(const [n,t] of edits.entries())states.set(key(t),(['dug','pool','road','land'] as const)[(n+pass)%4]);
    const reads:string[]=[];
    current=dual.update(current,[...edits,...edits],t=>{reads.push(key(t));return read(t);});
    expect(reads.length).toBe(edits.length);
    expect(current).toEqual(dual.resolve(read));
    expect(dual.update(current,edits,read)).toBe(current);
    expect(start.every(t=>t.kind==='grass')).toBe(true);
  }
  const other=new DualGrid(grid);
  expect(()=>other.update(current,[grid.station],read)).toThrow('不匹配');
});
