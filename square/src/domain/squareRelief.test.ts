import {it,expect} from 'vitest';
import {approach,CoastSession,squareKey} from '../application/coastSession';
import {coastConfig as config} from '../content/load';
import {constructionPreview,roadStroke,roadWork,type CoastAction,type CoastTool} from './coast';
import {polygonArea} from './geometry';
import {QuadGrid} from './quadGrid';
import {SquareRelief,cutPath,cutSpan,type TerrainOp} from './squareRelief';
import {key,same} from './tilemap';
import type {Tile} from './types';

const t=(i:number,j:number)=>({i,j}),source=t(10,8);
const point=({i,j}:Tile,u:number,v:number)=>({x:(i+u)*1.5,z:(j+v)*1.5});
const session=()=>new CoastSession(config,1);
const earth=(tile:Tile,op:TerrainOp='raise',turn=0)=>({tool:'terrain',tile,op,turn} as const);
function perform(s:CoastSession,a:CoastAction){
  const result=s.perform(a);
  if(!result.ok)throw Error(JSON.stringify(a)+' '+result.error);
}
function use(s:CoastSession,tool:CoastTool,tile:Tile,n=1){
  for(let k=0;k<n;k++)perform(s,{tool,tile});
}
function warp(s:CoastSession,tile:Tile){
  return CoastSession.restore(config,{...s.save(),position:s.view.grid.center(tile)});
}

it('keeps the island welded, sloping passes connected and survey flat across map seeds',()=>{
  const sizes=new Set<number>();
  for(let seed=0;seed<32;seed++){
    const grid=new QuadGrid(seed,config.coast.grid),r=new SquareRelief(grid);
    sizes.add(grid.cells.length);
    expect(grid.square).toBe(true);
    expect(grid.station).toEqual(t(7,0));expect(grid.survey).toHaveLength(9);
    expect([...grid.survey,grid.station].every(id=>r.get(id).kind==='flat'&&r.height(id)===0)).toBe(true);
    expect(grid.at({x:.2,z:.2})).toBeUndefined();
    const trace=grid.trace(grid.cells.map(q=>q.id));
    expect(trace.ok&&trace.value.outer.signedArea).toBe(grid.cells.length*2.25);
    const queue=[grid.station],seen=new Set(queue.map(key));
    for(const a of queue)for(const b of grid.adjacent(a)){
      if(!seen.has(key(b))&&r.canCross(a,b)){seen.add(key(b));queue.push(b);}
    }
    expect(grid.cells.filter(q=>r.get(q.id).kind!=='cut'&&!seen.has(key(q.id)))).toEqual([]);
    // Both halves of each cliff need an entrance from an actual walkable shelf.
    const cuts=grid.cells.filter(q=>r.get(q.id).kind==='cut');
    expect(cuts.every(({id})=>r.faces(id).every(face=>{
      const c=face.reduce((p,a)=>({x:p.x+a.x/3,z:p.z+a.z/3}),{x:0,z:0});
      return grid.adjacent(id).some(n=>seen.has(key(n))&&r.canStep(id,n,c,grid.center(n)));
    }))).toBe(true);
    expect(grid.cells.every(q=>grid.at(q.center)===q.id&&q.area===2.25&&
      q.sides.every((b,i)=>!b||grid.cell(b).indices[(i+3)%4]===q.indices[i]))).toBe(true);
  }
  expect(sizes.size).toBeGreaterThan(1);
  const {grid,dualTiles,survey,source:secret}=session().view;
  expect(grid.cells).toHaveLength(271);expect(dualTiles).toHaveLength(grid.vertices.length);
  expect(secret).toBeUndefined();expect(survey).toContainEqual(source);
  expect(grid.cell(source).sides).toEqual([t(10,7),t(11,8),t(10,9),t(9,8)]);
});

it('cuts a raised shelf downwards, fills half of a low tile and keeps real triangular heights',()=>{
  const {relief:r,grid}=session().view,low=t(7,4),top=t(13,15);
  expect(r!.get(top)).toEqual({kind:'flat',level:2,turn:0});
  for(let turn=0;turn<4;turn++){
    for(const [id,base] of [[low,0],[top,1]] as const){
      const cut=r!.preview(id,'cut',turn)!;
      expect(cut.get(id)).toEqual({kind:'cut',level:base,turn});
      expect(cut.height(id,grid.cell(id).points[turn])).toBe((base+1)*.8);
      expect(cut.height(id,grid.cell(id).points[(turn+2)%4])).toBe(base*.8);
      const [high,lower]=cut.faces(id);
      expect([polygonArea(high),polygonArea(lower)]).toEqual([1.125,1.125]);
      expect(high.every(p=>p.y===(base+1)*.8)&&lower.every(p=>p.y===base*.8)).toBe(true);
      expect(cut.preview(id,'cut',(turn+1)%4)!.get(id).level).toBe(base);
      expect(cut.preview(id,'level',0)!.get(id)).toEqual({kind:'flat',level:base,turn:0});
    }
    const slope=r!.preview(low,'ramp',turn)!;
    expect(slope.height(low)).toBe(.4);
    expect(slope.faces(low)[0].map(p=>p.y)).toEqual([0,1,2,3].map(i=>i===turn||i===(turn+1)%4 ? .8 : 0));
  }
  for(const chain of [[t(3,7),t(4,8),t(5,9)],[t(7,12),t(6,13),t(5,14)]]){
    const edges=chain.map(id=>r!.faces(id)[0].slice(1));
    for(let n=1;n<edges.length;n++)expect(edges[n].some(p=>edges[n-1].some(q=>p.x===q.x&&p.z===q.z&&p.y===q.y))).toBe(true);
  }
  expect(r!.get(low)).toEqual({kind:'flat',turn:0,level:0});
});

it('walks on either half from the matching rim without climbing a diagonal wall or sidestepping a ramp',()=>{
  const s=session(),id=t(3,7),lo=point(id,.8,.2),hi=point(id,.2,.8);
  const low=warp(s,t(3,6)),high=warp(s,t(2,7));
  expect(low.move(lo.x,lo.z)).toBe(true);expect(low.move(hi.x,hi.z)).toBe(false);
  expect(high.move(hi.x,hi.z)).toBe(true);expect(high.move(lo.x,lo.z)).toBe(false);
  expect(high.reachError({tool:'dig',tile:t(3,6)},true)).toBeTruthy();
  expect(low.reachError({tool:'dig',tile:t(3,6)},true)).toBeUndefined();
  const ramp=t(5,10),{grid}=s.view;
  const walker=warp(s,t(6,10)),move=(tile:Tile)=>walker.move(grid.center(tile).x,grid.center(tile).z);
  expect(move(t(4,10))).toBe(false);expect(move(ramp)).toBe(true);
  expect(move(t(5,11))).toBe(false);expect(move(t(4,10))).toBe(true);
  expect(move(t(4,9))).toBe(true);expect(move(t(5,9))).toBe(true);expect(move(t(6,9))).toBe(false);
});

it('shares edit validation with previews, guards the last way home and replays undo without mixing v3 saves',()=>{
  const s=session(),v=s.view,cell=t(7,3);
  for(const a of [earth(v.station),earth(t(6,0)),earth(v.survey[0]),earth(cell,'lower'),earth(cell,'level'),
      earth(cell,'cut',4),earth(cell,'bad' as TerrainOp),earth(t(0,0))]){
    const reason=s.terrainError(a.tile,a.op,a.turn);
    expect(reason).toBeTruthy();expect(s.perform(a)).toEqual({ok:false,error:reason});
  }
  expect(s.save().actions).toHaveLength(0);
  perform(s,earth(cell));s.step();perform(s,earth(cell));perform(s,earth(cell));
  expect(s.terrainError(cell,'raise',0)).toBeTruthy();
  expect(v.relief!.height(cell)).toBe(0);
  perform(s,earth(cell,'cut',3));expect(s.canUndoTerrain).toBe(true);s.step();
  expect(squareKey).toBe('bor-onsen-square-v1');
  const save=JSON.parse(JSON.stringify(s.save())),restored=CoastSession.restore(config,save);
  expect(restored.view.relief!.get(cell)).toEqual({kind:'cut',level:2,turn:3});
  expect(restored.undoTerrain().ok).toBe(true);expect(restored.view.relief!.get(cell).level).toBe(3);
  expect(restored.undoTerrain().ok).toBe(true);expect(restored.view.relief!.get(cell).level).toBe(2);
  expect(restored.view.tick).toBe(2);
  use(restored,'dig',cell);
  expect(restored.canUndoTerrain).toBe(false);expect(restored.undoTerrain().ok).toBe(false);
  expect(restored.terrainError(cell,'lower',0)).toBeTruthy();
  expect(()=>CoastSession.restore(config,{...save,version:3})).toThrow();
  expect(()=>CoastSession.restore(config,{...save,layout:undefined})).toThrow();
  const brink=warp(session(),t(5,0));
  perform(brink,earth(t(5,1)));
  expect(brink.terrainError(t(6,0),'raise',0)).toContain('车站');
  const platform=warp(session(),v.station);
  perform(platform,earth(t(6,0)));perform(platform,earth(t(8,0)));
  expect(platform.terrainError(t(7,1),'raise',0)).toContain('车站');
});

it('discovers the spring, builds a 2.25 square metre pool and receives its first paying guest',()=>{
  const s=session();
  use(s,'dig',source,4);expect(s.view.source).toEqual(source);
  expect(s.terrainError(source,'raise',0)).toBeTruthy();
  expect(s.terrainError(t(9,7),'raise',0)).toBeUndefined();
  use(s,'build',source);
  expect(s.view.pools[0]).toMatchObject({capacity:1125,minimum:675,status:'road'});
  const path=roadWork(s.view)!.remaining;
  expect(path).toHaveLength(10);expect(path.at(-1)).toEqual(t(10,7));
  for(const tile of path)use(s,'road',tile);
  for(let i=0;i<76;i++)s.step();
  expect(s.view.receipts[0]).toMatchObject({amount:21,tick:76});
  expect(CoastSession.restore(config,s.save()).view.receipts).toEqual(s.view.receipts);
});

it('separates unequal pools and routes marker, bucket, road masks and guests along the same ramp',()=>{
  const s=session(),high=t(7,4),low=t(8,4),landing=t(6,4),ramp=t(5,4),cliff=t(6,3);
  use(s,'dig',source,4);
  perform(s,earth(high));use(s,'dig',high,2);use(s,'build',high);
  expect(s.view.pools[0].candidates).toHaveLength(0);
  expect(s.perform({tool:'entry',tile:high,side:1}).ok).toBe(false);
  expect(constructionPreview(s.view,low)?.previous).toBe(0);
  use(s,'dig',low,2);use(s,'build',low);
  expect(s.view.pools).toHaveLength(2);
  perform(s,earth(landing));perform(s,earth(ramp,'ramp',1));
  const v=s.view,r=v.relief!;
  expect(v.pools[0].door?.dry).toEqual(landing);expect(s.terrainError(landing,'lower',0)).toBeTruthy();
  expect(warp(s,t(7,3)).reachError({tool:'bucket',tile:high})).toBeTruthy();
  for(const tile of [ramp,t(3,7)]){
    expect(s.perform({tool:'dig',tile}).ok).toBe(false);expect(s.decorationError(tile)).toBeTruthy();
  }
  expect(s.perform({tool:'road',tile:t(3,7)}).ok).toBe(false);
  const path=roadWork(v)!.remaining;
  expect(path.slice(-2)).toEqual([ramp,landing]);
  expect(roadStroke(v,v.station,landing)).toEqual([v.station,...path]);
  expect(roadStroke(v,cliff,landing)).toEqual([]);
  for(const tile of path)use(s,'road',tile);
  const mask=(tile:Tile)=>s.view.roads.find(q=>same(q,tile))!.mask;
  expect(mask(cliff)&4).toBe(0);expect(mask(t(5,3))&4).toBe(0);
  expect(mask(ramp)).toBe(10);expect(mask(landing)).toBe(10);
  expect(s.terrainError(ramp,'level',0)).toBeTruthy();
  const route=s.view.pools[0].route!;
  expect(route.every((q,i)=>!i||r.canCross(route[i-1],q))).toBe(true);
  for(const target of [source,high,source,high]){
    const walk=approach(s.view,s.position,target,s.reach)!;
    if(target===high)expect(walk.some(p=>same(v.grid.at(p)!,ramp))).toBe(true);
    for(const p of walk)expect(s.move(p.x,p.z)).toBe(true);
    use(s,'bucket',target);s.step();
  }
  expect(s.view.pools.map(p=>p.surfaceY)).toEqual([0,-.5]);
  expect(s.view.bucket).toBe(15);
  for(let i=0;i<100;i++)s.step();
  expect(s.view.receipts[0].poolId).toBe(s.view.pools[0].id);
});

it('joins diagonal strokes in both directions and keeps the high and low shoulders continuous',()=>{
  const r=session().view.relief!;
  for(let turn=0;turn<4;turn++)for(const span of [-2,2]){
    const from=t(8,3),line=cutPath(from,turn,span);
    expect(cutSpan(from,line.at(-1)!,turn)).toBe(span);
    const plan=r.diagonal(from,turn,span);
    if(!plan.ok)throw Error(plan.error);
    const {tiles,relief}=plan.value;
    expect(tiles.length).toBe(5);
    expect(new Set(tiles.map(key)).size).toBe(5);
    for(const [n,cell] of line.entries()){
      expect(relief.get(cell)).toEqual({kind:'cut',turn,level:0});
      if(!n)continue;
      const prior=line[n-1];
      for(const junction of [t(prior.i,cell.j),t(cell.i,prior.j)]){
        const expected=(turn===1||turn===2)===(junction.i===Math.max(prior.i,cell.i))?1:0;
        expect(relief.get(junction)).toEqual({kind:'flat',turn:0,level:expected});
      }
    }
    const inverse=relief.diagonal(line.at(-1)!,turn,-span);
    expect(inverse.ok).toBe(false);
  }
});

it('applies a long cut atomically and undoes the whole gesture after a save',()=>{
  const app=session(),original=app.view.relief!,before=app.view.revision;
  const stroke={tool:'terrain',op:'cut',tile:t(7,3),turn:3,span:2} as const;
  const plan=app.diagonalPlan(stroke.tile,stroke.turn,stroke.span);
  if(!plan.ok)throw Error(plan.error);
  expect(app.perform(stroke).ok).toBe(true);
  expect(app.view.revision).toBe(before+1);
  expect(app.save().actions.map(r=>r.action)).toEqual([stroke]);
  const copy=CoastSession.restore(config,app.save());
  for(const tile of plan.value.tiles)expect(copy.view.relief!.get(tile)).toEqual(plan.value.relief.get(tile));
  expect(copy.undoTerrain().ok).toBe(true);
  for(const tile of plan.value.tiles)expect(copy.view.relief!.get(tile)).toEqual(original.get(tile));
  expect(copy.save().actions).toEqual([]);
  // An obstruction on a connecting flat must reject the whole command.
  expect(app.undoTerrain().ok).toBe(true);
  expect(app.perform({tool:'dig',tile:t(7,4)}).ok).toBe(true);
  const saved=app.save();
  expect(app.perform(stroke)).toMatchObject({ok:false,error:'请先回填挖坑'});
  expect(app.save()).toEqual(saved);
  expect(app.view.relief!.get(t(7,3))).toEqual(original.get(t(7,3)));
  for(const span of [0,1.1,NaN,Infinity,99,-99])expect(app.perform({...stroke,span}).ok).toBe(false);
  expect(app.perform({...stroke,op:'raise'}).ok).toBe(false);
  expect(app.perform({...stroke,tile:t(8,5)}).ok).toBe(false);
  expect(app.perform({...stroke,tile:t(6,0)}).ok).toBe(false);
  expect(app.save()).toEqual(saved);
});
