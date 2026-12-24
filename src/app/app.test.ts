import { expect, it } from 'vitest';
import { createGameApp, GameApp, spring } from './app';
import { frameFor } from './frame';
import { nextAction } from './guide';

it('replays a real first order, keeps the bucket, and rejects invalid saves', async () => {
  const app = await createGameApp();
  for (let i=0; i<40; i++) {
    const action = nextAction(app).command!;
    expect((await app.dispatch(action)).ok).toBe(true);
    if (i === 3) expect(app.simulation.terrain.heightAt(spring)).toBe(-1);
  }
  expect(app.getSnapshot().statusText).toBe('营业中');
  expect(app.pool?.volumeL).toBe(320);
  for (let i=0; i<26; i++) app.step();
  expect(app.getSnapshot().revenueMon).toBe(18);
  expect(app.pool!.dirtyLoad).toBeGreaterThan(0);
  const save = JSON.parse(JSON.stringify(app.save()));
  const restored = await GameApp.restore(save);
  expect(frameFor(restored)).toEqual(frameFor(app));
  expect(restored.getSnapshot()).toEqual(app.getSnapshot());
  expect((await restored.dispatch(nextAction(restored).command!)).ok).toBe(true);
  expect(restored.pool!.dirtyLoad).toBe(0);
  for (let i = 0; i < 24; i++) restored.step();
  expect(restored.getSnapshot().revenueMon).toBe(72);
  expect(restored.pool!.solidWaste).toBe(1);
  for (let count=0; count<3 && nextAction(restored).command?.type === 'Clean'; count++) {
    const previous = restored.pool!.dirtyLoad;
    await restored.dispatch(nextAction(restored).command!);
    expect(restored.pool!.dirtyLoad).toBeLessThan(previous);
  }
  for (const type of ['Hire','ConnectPipe']) {
    const command = nextAction(restored).command!;
    expect(command.type).toBe(type);
    expect((await restored.dispatch(command)).ok).toBe(true);
  }
  restored.step();
  expect(restored.simulation.getWaterLedger().pipeInputL).toBeGreaterThan(0);
  expect(restored.pool!.solidWaste).toBe(0);
  expect(restored.getSnapshot().staffCount).toBe(1);
  const resumed = await GameApp.restore(restored.save());
  expect(frameFor(resumed)).toEqual(frameFor(restored));
  expect(resumed.getSnapshot()).toEqual(restored.getSnapshot());
  await expect(GameApp.restore({ ...save, tick: -1 })).rejects.toThrow();
  await expect(GameApp.restore({ ...save, actions: [{ tick: 0, command: { type: 'Bogus' } }] })).rejects.toThrow();
});

it('keeps rejected commands out of the journal and freezes time in ledger mode', async () => {
  const app = await createGameApp();
  expect((await app.dispatch({ type: 'OpenFrontDesk', open: true })).ok).toBe(false);
  expect(app.save().actions).toHaveLength(0);
  await app.dispatch({ type: 'SetMode', mode: 'ledger' });
  app.step();
  expect(app.simulation.currentTick).toBe(0);
});
