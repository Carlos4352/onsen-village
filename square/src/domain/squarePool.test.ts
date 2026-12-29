import {expect,it} from 'vitest';
import {CoastSession} from '../application/coastSession';
import {coastConfig as config} from '../content/load';
import {constructionPreview,roadWork,type CoastAction,type CoastTool} from './coast';
import {entrances,fitBanks} from './quadFit';
import {gap,QuadGrid,wetCorner} from './quadGrid';
import {seatPath} from './coastHospitality';
import {squareHalves} from './squareRelief';
import {key,same} from './tilemap';
import type {Tile} from './types';

const t=(i:number,j:number)=>({i,j}),source=t(10,8);
const quad=(i:number,j:number)=>[t(i,j),t(i+1,j),t(i+1,j+1),t(i,j+1)];
const [nw,ne,se,sw]=quad(7,4),corner=t(11,9);
const cut=(tile:Tile,turn:number)=>({tool:'terrain',op:'cut',tile,turn} as const);
const level=(tile:Tile)=>({tool:'terrain',op:'level',tile,turn:0} as const);
function act(s:CoastSession,a:CoastAction){
  const result=s.perform(a);
  if(!result.ok)throw Error(JSON.stringify(a)+' '+result.error);
}
function use(s:CoastSession,tool:CoastTool,tile:Tile,n=1){
  for(let i=0;i<n;i++)act(s,{tool,tile});
}
function pool(cells=quad(7,4)){
  const s=new CoastSession(config,1);
  use(s,'dig',source,4);
  for(const tile of cells){
    if(!same(tile,source))use(s,'dig',tile,2);
    use(s,'build',tile);
  }
  return s;
}
function fill(){
  const s=pool(quad(10,8));
  for(let i=0;i<375;i++)s.step();
  return s;
}

it('replaces two shore segments by a single welded 45° edge on every rotation',()=>{
  const grid=new QuadGrid(1,config.coast.grid),cells=quad(7,4);
  cells.forEach((tile,index)=>{
    const turn=(index+2)%4,cut={...tile,turn};
    const result=grid.trace(cells,[cut]);
    if(!result.ok)throw Error(result.error);
    const shape=result.value,edges=shape.outer.edges;
    expect(edges).toHaveLength(7);expect(shape.outer.signedArea).toBe(7.875);
    expect(shape.perimeterM).toBeCloseTo(9+1.5*Math.SQRT2,10);
    expect(edges.every((e,n)=>e.end===edges[(n+1)%edges.length].start)).toBe(true);
    const diagonal=edges.filter(e=>same(e.water,tile));
    const [,start,end]=squareHalves(grid.cell(tile).points,turn)[0];
    expect(diagonal).toHaveLength(1);
    expect(diagonal[0]).toMatchObject({start,end,dry:t(-1,-1)});
    const doors=entrances(grid,shape);
    expect(doors).toHaveLength(6);expect(doors.some(e=>same(e.water,tile))).toBe(false);
    for(const door of doors){
      const pieces=fitBanks(shape,door);
      expect(pieces.filter(p=>p.part==='ladder')).toHaveLength(1);
      expect(pieces.every((p,n)=>gap(p.b.at,pieces[(n+1)%pieces.length].a.at)<1e-7)).toBe(true);
    }
  });
});

it('finds all full-tile seats from each legal landing across the 3×3 survey shapes',()=>{
  const grid=new QuadGrid(1,config.coast.grid);
  let corners=0,landings=0;
  for(let mask=1;mask<1<<grid.survey.length;mask++){
    const cells=grid.survey.filter((_,i)=>mask>>i&1),occupied=new Set(cells.map(key));
    if(!grid.trace(cells).ok)continue;
    for(const t of cells){
      const turn=wetCorner(grid.cell(t),occupied);
      if(turn<0)continue;
      const trace=grid.trace(cells,[{...t,turn}]);
      if(!trace.ok)continue;
      corners++;
      const p=trace.value;
      expect(p.areaM2).toBe(p.outer.signedArea+p.islands.reduce((sum,h)=>sum+h.signedArea,0));
      for(const door of entrances(grid,p)){
        landings++;
        const taken=new Set<string>();
        for(let i=0;i<cells.length-1;i++){
          const path=seatPath(grid,p,door.water,source,taken);
          if(!path.length||path.some(n=>same(n,t)))throw Error('Invalid water path on mask '+mask);
          taken.add(key(path.at(-1)!));
        }
        expect(taken.size).toBe(cells.length-1);
      }
    }
  }
  expect({corners,landings}).toEqual({corners:244,landings:2272});
});

it('reserves the whole tile, credits actual overflow and restores the exact pool on undo and replay',()=>{
  const s=fill(),old=s.view;
  expect(old.pools[0]).toMatchObject({seats:4,capacity:4500,volume:4500,cuts:[]});
  expect(s.terrainError(source,'cut',2)).toContain('泉眼');
  expect(s.terrainError(corner,'cut',1)).toContain('转 3 次');
  expect(s.terrainError(corner,'cut',0)).toBeUndefined();
  act(s,cut(corner,0));
  const v=s.view,p=v.pools[0];
  expect(v.revision).toBe(old.revision+1);expect(v.relief).toBe(old.relief);
  expect(p).toMatchObject({number:1,id:'bath-1',cuts:[{...corner,turn:0}],capacity:3937,
    minimum:2363,seats:3,volume:3937,shape:{areaM2:7.875}});
  expect(p.shape.cells).toHaveLength(4);expect(Object.isFrozen(p.cuts[0])).toBe(true);
  expect(v.spill).toBe(563);expect(v.drawn).toBe(v.reserve+v.spill+p.volume);
  expect(old.pools[0].cuts).toHaveLength(0);
  expect(s.perform(cut(corner,0)).ok).toBe(false);expect(s.perform({tool:'road',tile:corner}).ok).toBe(false);
  const reloaded=CoastSession.restore(config,JSON.parse(JSON.stringify(s.save())));
  expect(reloaded.view.pools[0]).toEqual(p);
  act(reloaded,level(corner));
  expect(reloaded.view.pools[0]).toMatchObject({cuts:[],capacity:4500,volume:3937,seats:4});
  expect(reloaded.view.spill).toBe(563);
  expect(reloaded.undoTerrain().ok).toBe(true);expect(reloaded.view.pools[0]).toEqual(p);
  expect(reloaded.undoTerrain().ok).toBe(true);expect(reloaded.view.pools[0]).toEqual(old.pools[0]);
  expect(reloaded.view.spill).toBe(0);
});

it('moves an automatic entrance, protects a fixed or irreplaceable entrance and blocks expansion until restored',()=>{
  const s=pool(),first=s.view.pools[0];
  expect(first.door?.water).toEqual(nw);
  const pinned=CoastSession.restore(config,s.save());
  act(pinned,{tool:'entry',tile:nw,side:0});
  expect(pinned.terrainError(nw,'cut',2)).toContain('固定梯口');
  const locked=CoastSession.restore(config,s.save());
  for(const e of first.candidates)if(!same(e.water,nw))use(locked,'lamp',e.dry);
  expect(locked.terrainError(nw,'cut',2)).toContain('给梯口让位');
  act(s,cut(nw,2));
  expect(s.view.pools[0].door?.water).toEqual(ne);
  expect(s.perform({tool:'entry',tile:nw,side:0}).ok).toBe(false);
  expect(s.perform({tool:'erase',tile:sw}).ok).toBe(false);
  const extension=t(9,4);
  use(s,'dig',extension,2);
  expect(constructionPreview(s.view,extension)).toBeUndefined();
  expect(s.perform({tool:'build',tile:extension}).ok).toBe(false);
  act(s,level(nw));use(s,'build',extension);
  expect(s.view.pools[0].shape.areaM2).toBe(11.25);
});

it('rejects cells without a convex corner, disconnected L arms, adjacent clips and diagonal pinches',()=>{
  const line=pool([nw,ne]);
  expect(line.terrainError(nw,'cut',2)).toContain('凸角');
  const elbow=pool([nw,ne,sw]);
  expect(elbow.terrainError(nw,'cut',2)).toContain('断开');
  const s=pool();act(s,cut(nw,2));
  expect(s.terrainError(se,'cut',0)).toContain('断开');
  expect(s.terrainError(ne,'cut',3)).toContain('相邻');
  const grid=s.view.grid;
  const ring=[nw,ne,t(9,4),t(9,5),t(9,6),t(8,6),t(7,6),sw];
  const trimmed=grid.trace(ring,[{...nw,turn:2}]);
  if(!trimmed.ok)throw Error(trimmed.error);
  expect(trimmed.value.islands[0].signedArea).toBe(-2.25);
  expect(trimmed.value.areaM2).toBe(16.875);
  const wide=pool([...ring,se]);
  act(wide,cut(nw,2));act(wide,cut(t(9,6),0));
  expect(wide.view.pools[0]).toMatchObject({seats:7,capacity:9000,shape:{areaM2:18}});
  expect(wide.view.pools[0].cuts.map(key)).toEqual(['7,4','9,6']);
});

it('routes paying guests only through full tiles and protects an active pool against edits and undo',()=>{
  const s=fill();
  for(const tile of roadWork(s.view)!.remaining)use(s,'road',tile);
  act(s,cut(corner,0));
  let active=false;
  for(let i=0;i<90;i++){
    s.step();
    const pool=s.view.pools[0];
    if(pool.busy&&!active){
      active=true;
      expect(s.terrainError(corner,'level',0)).toContain('灵客');
      expect(s.undoTerrain().ok).toBe(false);
    }
    expect(pool.occupied).toBeLessThanOrEqual(3);
    expect(s.view.guests.every(g=>g.steps.every(tile=>!same(tile,corner)))).toBe(true);
  }
  expect(active).toBe(true);expect(s.view.paid).toBeGreaterThan(0);
});
