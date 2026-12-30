import {expect, it} from 'vitest';
import {workshopScene, trialPlaces, trialStartPoint as start} from '../app/workshopScene';
import {gap, offset, sub} from '../domain/quadGrid';
import {key} from '../domain/tilemap';
import type {Vec2} from '../domain/types';
import {approach} from './coastSession';
import {WorkshopFloor, type Place} from './workshopFloor';

const side = (p: Place, d: number) => offset(p, {x: Math.sin(p.yaw), z: Math.cos(p.yaw)}, d);
const aim = (at: Vec2, p: Place) => Math.atan2(p.x - at.x, at.z - p.z);

it('工位只从近处正面操作。走路不能进桌底，也不能一步跨过桌子', () => {
  const app = workshopScene();
  const floor = new WorkshopFloor(app, trialPlaces);
  for (const p of trialPlaces) {
    const front = side(p, 1.6), back = side(p, -1.6);
    expect(app.move(start.x, start.z)).toBe(true);
    expect(floor.facing(aim(start, p))).toBeUndefined();
    expect(app.move(front.x, front.z)).toBe(true);
    expect(floor.facing(aim(front, p))).toBe(p.id);
    expect(floor.facing(aim(front, p) + Math.PI)).not.toBe(p.id);
    expect(floor.move(p.x, p.z)).toBe(false);
    expect(floor.move(back.x, back.z)).toBe(false);
    expect(app.position).toEqual(front);
    expect(app.move(back.x, back.z)).toBe(true);
    expect(floor.facing(aim(back, p))).not.toBe(p.id);
  }
});

it('起点能直走到四处。从每处前后绕行都能走到任意工位的操作侧', () => {
  const app = workshopScene();
  const floor = new WorkshopFloor(app, trialPlaces);
  const starts = [start, ...trialPlaces.flatMap(p => [side(p, 1.6), side(p, -1.6)])];
  for (const from of starts) for (const place of trialPlaces) {
    expect(app.move(from.x, from.z)).toBe(true);
    const path = floor.path(place.id);
    expect(path).toBeDefined();
    if (from === start) expect(path).toHaveLength(1);
    for (const point of path!) {
      const a = app.position, steps = Math.ceil(gap(a, point) / .11);
      for (let n = 1; n <= steps; n++) {
        const next = offset(a, sub(point, a), n / steps);
        if (!floor.move(next.x, next.z)) throw Error('助行被挡住 · ' + place.id);
      }
    }
    expect(floor.facing(aim(app.position, place))).toBe(place.id);
  }
});

it('占格只影响本次助行，不改海岛或其他会话', () => {
  const app = workshopScene();
  const {grid} = app.view, tile = grid.at(trialPlaces[1])!;
  const original = approach(app.view, start, tile, 0);
  expect(original?.at(-1)).toEqual(grid.center(tile));
  expect(approach(app.view, start, tile, 0, new Set([key(tile)]))).toBeUndefined();
  expect(approach(app.view, start, tile, 0)).toEqual(original);
  expect(new WorkshopFloor(app, []).path('tea')).toBeUndefined();
});

it('四个工位与原路和摊前支路都不重叠', () => {
  const app=workshopScene(), floor=new WorkshopFloor(app,trialPlaces)
  for(const tile of app.view.roads){
    const here=app.view.grid.center(tile)
    expect(app.move(here.x,here.z)).toBe(true)
    expect(floor.move(here.x,here.z),key(tile)).toBe(true)
  }
})
