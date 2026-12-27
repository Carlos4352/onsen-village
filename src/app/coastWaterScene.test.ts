import {expect,it} from 'vitest';
import {approach,CoastSession} from '../application/coastSession';
import {coastConfig} from '../content/load';
import {gap,mid} from '../domain/quadGrid';
import type {Tile} from '../domain/types';
import {defaultLens,horizontalFov} from '../ports/coastLens';
import {aim} from './coastField';
import {waterScene} from './coastWaterScene';

it('starts at a refilled well with one real bucket and two connected empty baths',()=>{
  const app=waterScene(coastConfig);
  const {view:v,position}=app;
  expect(v).toMatchObject({seed:1,tick:1,open:true,bucket:500,reserve:500,drawn:1012,spill:12});
  expect(gap(position,v.grid.center(v.source!))).toBeLessThan(app.reach);
  expect(v.pools).toMatchObject([
    {source:false,entry:'ladder',seats:2,volume:0,minimum:821,capacity:1366,status:'water'},
    {source:false,entry:'steps',seats:1,volume:0,minimum:429,capacity:714,status:'water'},
  ]);
  for(const pool of v.pools)expect(pool.route!.at(-1)).toEqual(pool.door!.dry);
  const replay=CoastSession.restore(coastConfig,app.save());
  expect(replay.position).toEqual(position);
  expect(replay.view).toEqual(v);
});

it('frames separate left and right pools with both landings facing the well',()=>{
  const {position,view:{grid,pools}}=waterScene(coastConfig);
  const [near,far]=pools.map(p=>grid.center(p.door!.water));
  expect(gap(position,near)).toBeCloseTo(3.64,2);
  expect(gap(position,far)).toBeCloseTo(5.83,2);
  const facing=aim(position,mid(near,far));
  const halfWidth=horizontalFov(defaultLens.fov,16/9)/2;
  for(const [index,pool] of pools.entries()){
    const {dry,water}=pool.door!;
    expect(gap(position,grid.center(dry))).toBeLessThan(gap(position,grid.center(water)));
    for(const point of pool.shape.cells.flatMap(tile=>grid.cell(tile).points)){
      const {yaw,pitch}=aim(position,point);
      const side=(yaw-facing.yaw)*(index===0?-1:1)*180/Math.PI;
      expect(side).toBeGreaterThan(3); // Keep a visible gap on both sides of the reticle.
      expect(side).toBeLessThan(halfWidth);
      expect(Math.abs(pitch-facing.pitch)*180/Math.PI).toBeLessThan(defaultLens.fov/2);
    }
  }
});

it.each([0,1])('walks to bath %i first, refills and delivers to the other without automatic pours',first=>{
  const app=waterScene(coastConfig);
  const spring=app.view.source!,targets=app.view.pools.map(p=>p.door!.water);
  function walkAndUse(tile:Tile) {
    const action={tool:'bucket' as const,tile};
    const before=app.view;
    expect(app.perform(action,true).ok).toBe(false);
    const path=approach(before,app.position,tile,app.reach);
    expect(path?.length).toBeGreaterThan(0);
    for(const p of path!)expect(app.move(p.x,p.z)).toBe(true);
    expect(app.view).toBe(before);
    expect(app.perform(action,true).ok).toBe(true);
  }
  walkAndUse(targets[first]);
  expect(app.view.pools.map(p=>p.volume)).toEqual(first===0?[500,0]:[0,500]);
  expect(app.view.bucket).toBe(0);
  walkAndUse(spring);
  expect(app.view.bucket).toBe(500);
  walkAndUse(targets[1-first]);
  expect(app.view.pools).toMatchObject([{volume:500,status:'water'},{volume:500,status:'ready'}]);
  // The first train can use only the smaller bath after one bucket per pool.
  while(app.view.tick<=coastConfig.coast.train.approach)app.step();
  expect(app.view.pools.map(p=>p.occupied)).toEqual([0,1]);
  walkAndUse(spring);
  walkAndUse(targets[1]);
  expect(app.view.pools.map(p=>p.volume)).toEqual([500,714]);
  expect(app.view.bucket).toBe(286);
});
