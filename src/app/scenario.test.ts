import { expect, it } from 'vitest';
import { content, validateContent } from '../content/load';
import { bucketId, GameApp, sourceId, spring, square, starter } from './app';
import { frameFor, poolFocus, routeTo } from './frame';
import { nextAction } from './guide';
import { interactionRangeM, laborReach, nearestBank } from './reach';

const scenario = content.scenario;
async function act(app: GameApp, type: string) {
  const command = nextAction(app).command!;
  expect(command.type).toBe(type);
  expect((await app.dispatch(command)).ok).toBe(true);
}
async function prepare(app: GameApp) {
  for (let i = 0; i < 6; i++) await act(app, 'Dig');
  await act(app, 'CreatePool');
  for (let i = 0; i < scenario.starterPool.recommendedBuckets; i++) {
    await act(app, 'FillBucket');
    await act(app, 'Pour');
  }
}

it('leaves a 0.5 m walking gap even at the nearest bank and permits custom pools closer to the spring', async () => {
  const app = new GameApp();
  const source = { x: spring.i + .5, z: spring.j + .5 };
  const bank = nearestBank(source, square(starter))!;
  const separation = Math.hypot(source.x - bank.x, source.z - bank.z);
  expect(separation - 2 * interactionRangeM).toBeCloseTo(.5);
  await prepare(app);
  const fill = { type: 'FillBucket', bucketId, sourceId, maxL: 20 } as const;
  const pour = { type: 'Pour', poolId: app.pool!.id, bucketId, amountL: 20 } as const;
  app.pose.x = source.x;
  app.pose.z = source.z - interactionRangeM;
  expect(laborReach(app, fill)?.allowed).toBe(true);
  expect(laborReach(app, pour)?.allowed).toBe(false);
  app.pose.z = bank.z + interactionRangeM;
  expect(laborReach(app, fill)?.allowed).toBe(false);
  expect(laborReach(app, pour)?.allowed).toBe(true);
  const custom = app.simulation.createPool(square({ i: spring.i - 2, j: spring.j }), []);
  if (!custom.ok) throw Error(custom.error);
  app.pose.z = source.z;
  expect(laborReach(app, fill)?.allowed).toBe(true);
  expect(laborReach(app, { ...pour, poolId: custom.value.id })?.allowed).toBe(true);
});

it('replays every opening-relative scenario step, including cash and the first actual delivery', async () => {
  expect(validateContent).not.toThrow();
  const app = new GameApp();
  // An arbitrary preparation duration must not shift any opening-relative expectation.
  for (let i = 0; i < 37; i++) app.step();
  await prepare(app);
  const { firstOrder, reproducibleRun, firstAutomation } = scenario;
  const opening = app.simulation.currentTick;
  expect(app.minimumL).toBe(firstOrder.requires.poolVolumeL);
  expect(app.pool?.volumeL).toBe(320);
  const paidAt: number[] = [];
  for (const step of reproducibleRun.steps) {
    while (app.simulation.currentTick < opening + step.atMinute) {
      const events = app.step();
      for (const e of events) if (e.type === 'GuestServiceCompleted') paidAt.push(e.tick - opening);
    }
    expect(app.simulation.currentTick).toBe(opening + step.atMinute);
    switch (step.action) {
      case 'open':
        await act(app, 'OpenFrontDesk');
        break;
      case 'firstArrival':
        expect(app.simulation.guestsSnapshot[0]).toMatchObject({ id: firstOrder.guestId, state: 'bathing', arrivedAt: opening + step.atMinute });
        expect(frameFor(app).guests[0].bathPosition).toEqual({ x: starter.i + .5, z: starter.j + .5 });
        break;
      case 'payment':
        expect(paidAt.at(-1)).toBe(step.atMinute);
        expect(app.getSnapshot().revenueMon).toBe(step.revenueMon);
        if (step.revenueMon! < firstAutomation.unlockRevenueMon) {
          expect((await app.dispatch({ type: 'Hire', roleId: 'cleaner' })).ok).toBe(false);
          await act(app, 'Clean');
        }
        break;
      case 'cleanHireAndConnect': {
        expect(app.pool?.solidWaste).toBe(1);
        await act(app, 'Clean');
        await act(app, 'Hire');
        expect(app.getSnapshot().cashMon).toBe(222);
        const path = routeTo(starter);
        expect(path).toHaveLength(firstAutomation.recommendedPurchase.pipesTiles);
        expect(path[0]).toEqual(spring);
        expect(path.at(-1)).toEqual(starter);
        await act(app, 'ConnectPipe');
        expect(frameFor(app).water.pipes[0].tiles).toEqual(path);
        expect(app.simulation.getWaterLedger().pipeInputL).toBe(0);
        expect(app.getSnapshot().cashMon).toBe(reproducibleRun.expected.cashAfterInstallationMon);
        break;
      }
      case 'firstDelivery':
        expect(app.simulation.events.find(e => e.type === 'PipeWaterDelivered')?.tick).toBe(opening + step.atMinute);
        expect(app.simulation.getWaterLedger().pipeInputL).toBeCloseTo(11.916);
        expect(app.getSnapshot().cashMon).toBeCloseTo(105.88);
        break;
      default: throw Error('未回放的剧本步骤 ' + step.action);
    }
  }
  expect(paidAt).toEqual([26, 34, 42, 50]);
  expect(frameFor(await GameApp.restore(app.save()))).toEqual(frameFor(app));
});

it('resumes a partially dug v1 starter and replays its old three-tile pipe at the original price', async () => {
  const oldTile = { i: 10, j: 13 };
  const original = new GameApp(oldTile);
  for (let i = 0; i < 5; i++) await act(original, 'Dig');
  const oldSave = original.save();
  delete oldSave.starterTile;
  const partial = await GameApp.restore(oldSave);
  expect(nextAction(partial).destination).toEqual(oldTile);
  await act(partial, 'Dig');
  await act(partial, 'CreatePool');
  expect(partial.pool?.vertices).toEqual(square(oldTile));
  const previous = new GameApp(oldTile);
  await prepare(previous);
  await act(previous, 'OpenFrontDesk');
  for (let i = 0; i < 50; i++) previous.step();
  while (nextAction(previous).command?.type === 'Clean') await act(previous, 'Clean');
  await act(previous, 'Hire');
  await act(previous, 'ConnectPipe');
  expect(previous.getSnapshot().cashMon).toBe(138);
  previous.step();
  const saved = previous.save();
  delete saved.starterTile;
  const restored = await GameApp.restore(saved);
  expect(restored.getSnapshot()).toEqual(previous.getSnapshot());
  expect(frameFor(restored)).toEqual(frameFor(previous));
  expect(frameFor(restored).water.pipes[0].tiles).toHaveLength(3);
  expect(frameFor(restored).guests.find(g => g.state === 'bathing')?.bathPosition).toEqual({ x: oldTile.i + .5, z: oldTile.j + .5 });
  expect(restored.simulation.getWaterLedger().pipeInputL).toBeCloseTo(11.964);
});

it('targets open water for a concave custom bath with an island', () => {
  const vertices = [{x:0,z:0},{x:8,z:0},{x:8,z:8},{x:6,z:8},{x:6,z:2},{x:3,z:2},{x:3,z:8},{x:0,z:8}];
  const islands = [[{x:1,z:3},{x:2,z:3},{x:2,z:5},{x:1,z:5}]];
  expect(poolFocus({vertices, islands})).toEqual({x:7,z:4});
});
