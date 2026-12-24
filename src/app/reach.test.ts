import { expect, it } from 'vitest';
import { bucketId, createGameApp, sourceId, spring, square, starter } from './app';
import { interactionRangeM, laborReach, nearestBank, reachTo } from './reach';

it('accepts 2.50 metres, rejects 2.501 and rotates guidance with the camera', () => {
  const pose = { x:0, z:0, yaw:0 };
  expect(interactionRangeM).toBe(2.5);
  expect(reachTo(pose, {x:2.499,z:0}).allowed).toBe(true);
  expect(reachTo(pose, {x:1.5,z:-2}).allowed).toBe(true);
  expect(reachTo(pose, {x:2.501,z:0}).allowed).toBe(false);
  expect(reachTo(pose, {x:0,z:-3}).direction).toContain('前方');
  expect(reachTo({...pose,yaw:-Math.PI/2}, {x:3,z:0}).direction).toContain('前方');
});

it('projects onto the actual bank of a large concave pool instead of its centroid', () => {
  const vertices = [{x:0,z:0},{x:12,z:0},{x:12,z:10},{x:7,z:10},{x:7,z:3},{x:0,z:3}];
  expect(nearestBank({x:6,z:8}, vertices)).toEqual({x:7,z:8});
  expect(nearestBank({x:13,z:11}, vertices)).toEqual({x:12,z:10});
  expect(nearestBank({x:6,z:-2.5}, vertices)).toEqual({x:6,z:0});
});

it('checks the commanded tile, source or pool and leaves management commands alone', async () => {
  const app = await createGameApp();
  const created = app.simulation.createPool(square(starter), []);
  if (!created.ok) throw Error('pool');
  const poolId = created.value.id;
  const labor = [
    {type:'Dig', tile:spring, depthM:.25},
    {type:'FillBucket', bucketId, sourceId, maxL:20},
    {type:'Pour', bucketId, poolId, amountL:20},
    {type:'Clean', poolId, load:3},
    {type:'CreatePool', vertices:square(starter)},
    {type:'ConnectPipe', poolId, sourceId, tiles:[spring,starter]},
    {type:'PlaceDecoration', kind:'tree', tile:starter},
  ] as const;
  for (const command of labor) expect(laborReach(app,command)?.allowed).toBe(false);
  expect(laborReach(app,labor[1])?.distance).toBeCloseTo(7.844, 2);
  app.pose.x = 11.5;
  app.pose.z = 14;
  for (const command of labor) expect(laborReach(app,command)?.allowed).toBe(true);
  expect(laborReach(app, {type:'SetMode',mode:'build'})).toBeUndefined();
  expect(laborReach(app, {type:'Hire',roleId:'cleaner'})).toBeUndefined();
});
