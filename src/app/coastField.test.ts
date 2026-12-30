import {approach} from '../application/coastSession';
import {waterScene} from './coastWaterScene';
import {expect,it} from 'vitest';
import {coastConfig} from '../content/load';
import {Coast,roadWork,type CoastTool} from '../domain/coast';
import {same} from '../domain/tilemap';
import type {Tile} from '../domain/types';
import {startMode,waypoint} from './coastField';

const source={i:69,j:0},remote={i:10,j:0};
function use(s:Coast,tool:CoastTool,tile:Tile,count=1){
  for(let i=0;i<count;i++)expect(s.act({tool,tile}).ok).toBe(true);
}
function open(){
  const s=new Coast(coastConfig,1);
  use(s,'dig',source,4);use(s,'build',source);
  return s;
}

it('潮见岛只用第一人称与俯视，旧越肩链接回到第一人称',()=>{
  expect(startMode(new URLSearchParams())).toBe('first');
  expect(startMode(new URLSearchParams('view=shoulder'))).toBe('first');
  expect(startMode(new URLSearchParams('view=shoulder&grid=1'))).toBe('map');
  expect(startMode(new URLSearchParams('view=map'))).toBe('map');
  expect(startMode(new URLSearchParams('dual=1'))).toBe('map');
});

it('directs trial digs only from visible clues, then stays on the rumbling cell',()=>{
  for(let seed=0;seed<16;seed++){
    const s=new Coast(coastConfig,seed);
    const at=s.grid.center(s.grid.station);
    for(let i=0;i<s.grid.survey.length;i++){
      const v=s.snapshot();
      const dest=waypoint(v,'dig',at)!;
      if(dest.label==='轰鸣处')break;
      const tile=s.grid.at(dest.point)!;
      expect(v.survey).toContainEqual(tile);
      expect(v.holes.some(h=>same(h,tile))).toBe(false);
      const hot=v.holes.filter(h=>h.hot);
      if(hot.length){
        expect(dest.label).toBe('热土邻格');
        expect(s.grid.adjacent(tile).some(q=>hot.some(h=>same(h,q)))).toBe(true);
      }
      use(s,'dig',tile);
    }
    const found=waypoint(s.snapshot(),'dig',at)!;
    expect(found.label).toBe('轰鸣处');
    use(s,'dig',s.grid.at(found.point)!,3);
    expect(s.snapshot().source).toEqual(s.grid.at(found.point));
  }
});

it('keeps the card, road dots and compass on the selected unfinished pool, then moves to the other pool',()=>{
  const s=open(),at=s.grid.center(s.grid.station);
  use(s,'dig',remote,2);use(s,'build',remote);
  const before=s.snapshot();
  expect(roadWork(before)!.pool.source).toBe(true);
  const plan=roadWork(before,remote)!;
  expect(plan.pool.source).toBe(false);
  expect(waypoint(before,'road',at,remote)?.point).toEqual(s.grid.center(plan.remaining[0]));
  for(const tile of plan.remaining)use(s,'road',tile);
  const after=s.snapshot();
  expect(after.pools.find(q=>q.id===plan.pool.id)?.route).toBeDefined();
  expect(roadWork(after,remote)?.pool.source).toBe(true);
  expect(waypoint(after,'road',at,remote)?.point).toEqual(s.grid.center(roadWork(after)!.remaining[0]));
});

it('guides the player to a blocked pinned landing and restores the road plan after backfilling',()=>{
  const s=open(),v=s.snapshot(),door=v.pools[0].door!;
  const side=s.grid.cell(source).sides.findIndex(t=>t&&same(t,door.dry));
  expect(s.act({tool:'entry',tile:source,side}).ok).toBe(true);
  use(s,'dig',door.dry);
  const blocked=s.snapshot(),at=s.grid.center(v.station);
  expect(roadWork(blocked)?.remaining).toEqual([]);
  expect(roadWork(blocked)?.clear).toEqual(door.dry);
  expect(waypoint(blocked,'road',at)).toEqual({label:'清理梯前',point:s.grid.center(door.dry)});
  use(s,'erase',door.dry);
  expect(waypoint(s.snapshot(),'road',at)?.label).toBe('待铺路');
  expect(roadWork(s.snapshot())?.remaining.at(-1)).toEqual(door.dry);
});

it('selects the aimed basin and its exact cell, retains it on the next trip and skips it once full',()=>{
  const app=waterScene(coastConfig);
  const {grid,pools:[left,right],source}=app.view;
  const wet=right.door!.water,at=app.position;
  const order=(hover?:Tile,delivery?:string)=>waypoint(app.view,'bucket',at,undefined,undefined,{hover,delivery});
  expect(order()?.poolId).toBe(left.id);
  expect(order(wet)).toEqual({label:'倒水 · 2 号提水池',point:grid.center(wet),poolId:right.id});
  for(const t of left.shape.cells){
    expect(order(t,right.id)).toMatchObject({point:grid.center(t),poolId:left.id});
  }
  const deliver=(tile:Tile)=>{
    const path=approach(app.view,app.position,tile,app.reach);
    expect(path?.every(p=>app.move(p.x,p.z))).toBe(true);
    expect(app.perform({tool:'bucket',tile},true).ok).toBe(true);
  };
  deliver(wet);
  expect(order(wet,right.id)).toEqual({label:'取水',point:grid.center(source!)});
  deliver(source!);
  expect(order(source!,right.id)?.poolId).toBe(right.id);
  deliver(wet);
  expect(order(wet,right.id)?.poolId).toBe(left.id);
  expect(order(undefined,'demolished')?.poolId).toBe(left.id);
});

it('aims at the hand-picked spring cell for a draw and stops sending road workers back to the station',()=>{
  const s=open();
  const extra={i:69,j:1};
  use(s,'dig',extra,2);use(s,'build',extra);
  const v=s.snapshot(),at=v.grid.center(v.station);
  expect(waypoint(v,'bucket',at,undefined,undefined,{hover:extra})?.point).toEqual(v.grid.center(extra));
  use(s,'dig',remote,2);use(s,'build',remote);
  use(s,'bucket',extra);
  expect(waypoint(s.snapshot(),'bucket',at,undefined,undefined,{hover:extra,leavingSpring:true})?.point).toEqual(v.grid.center(remote));
  expect(waypoint(s.snapshot(),'bucket',at,undefined,undefined,{hover:extra})?.point).toEqual(v.grid.center(extra));
  const connected=waterScene(coastConfig);
  expect(waypoint(connected.view,'road',connected.position)).toBeUndefined();
});
