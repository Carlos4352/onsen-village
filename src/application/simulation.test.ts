import { describe, expect, it } from 'vitest';
import balance from '../../data/balance.json';
import items from '../../data/items.json';
import scenario from '../../data/scenario.json';
import staff from '../../data/staff.json';
import { GameSimulation } from './simulation';
import type { GameConfig } from '../domain/types';

const cfg: GameConfig = { balance, items, scenario, staff };
function readyGame() {
  const game = new GameSimulation(cfg);
  for (let i = 0; i < 4; i++) game.dig(scenario.springTile, 0.25);
  const created = game.createPool([{ x: 2, z: 2 }, { x: 3, z: 2 }, { x: 3, z: 3 }, { x: 2, z: 3 }], []);
  if (!created.ok) throw new Error(created.error);
  for (let i = 0; i < 16; i++) {
    game.fillBucket('spring_01', 'bucket_01', 20);
    game.pour('bucket_01', created.value.id, 20);
  }
  return { game, poolId: created.value.id };
}

describe('deterministic onsen loop', () => {
  it('discovers the spring by repeated shovel strokes and preserves bucket/pool water accounting', () => {
    const { game, poolId } = readyGame();
    expect(game.terrain.discoveredSpringTiles()).toEqual([scenario.springTile]);
    expect(game.getPool(poolId)?.volumeL).toBeCloseTo(320);
    const ledger = game.getWaterLedger();
    expect(ledger.springDrawL).toBeCloseTo(320);
    expect(ledger.storedL + ledger.spillL).toBeCloseTo(ledger.springDrawL);
  });
  it('blocks below 300L and delivers the first customer at tick 18, paying at tick 26', async () => {
    const game = new GameSimulation(cfg);
    for (let i = 0; i < 4; i++) game.dig(scenario.springTile, 0.25);
    const created = game.createPool([{ x: 2, z: 2 }, { x: 3, z: 2 }, { x: 3, z: 3 }, { x: 2, z: 3 }], []);
    if (!created.ok) throw new Error(created.error);
    for (let i = 0; i < 14; i++) { game.fillBucket('spring_01', 'bucket_01', 20); game.pour('bucket_01', created.value.id, 20); }
    expect(game.setOpen(true)).toBe(false);
    game.fillBucket('spring_01', 'bucket_01', 20);
    game.pour('bucket_01', created.value.id, 20);
    expect(game.getPool(created.value.id)?.volumeL).toBe(300);
    expect(game.canOpen()).toBe(true);
    // The first arrival also checks depth. Give it a reserve against seepage.
    game.fillBucket('spring_01', 'bucket_01', 20);
    game.pour('bucket_01', created.value.id, 20);
    expect(game.setOpen(true)).toBe(true);
    for (let i = 1; i <= 25; i++) game.step();
    expect(game.guestsSnapshot.some(g => g.id === 'guest_001' && g.arrivedAt === 18)).toBe(true);
    expect(game.economySnapshot().cumulativeRevenueMon).toBe(0);
    const completed = game.step();
    expect(completed.some(e => e.type === 'GuestServiceCompleted' && e.tick === 26)).toBe(true);
    expect(game.economySnapshot().cumulativeRevenueMon).toBe(18);
  });
  it('shows guest dirt and keeps manual cleaning and draining available for recovery', () => {
    const { game, poolId } = readyGame();
    expect(game.setOpen(true)).toBe(true);
    for (let i = 0; i < 19; i++) game.step();
    expect(game.getPool(poolId)?.dirtyLoad).toBeGreaterThan(0);
    expect(game.clean(poolId, 3).ok).toBe(true);
    expect(game.getPool(poolId)?.dirtyLoad).toBe(0);
    expect(game.getPool(poolId)?.volumeL).toBeGreaterThan(0);
    const drained = game.drain(poolId, 40);
    expect(drained.ok && drained.value.drainedL).toBe(40);
    expect(game.getWaterLedger().drainedL).toBe(40);
  });
  it('accounts for evaporation and seepage and records overflow without creating water', () => {
    const { game } = readyGame();
    game.step();
    let ledger = game.getWaterLedger();
    expect(ledger.storedL + ledger.spillL + ledger.seepageL + ledger.evaporationL).toBeCloseTo(ledger.springDrawL);
    const full = new GameSimulation(cfg);
    for (let i = 0; i < 4; i++) full.dig(scenario.springTile, 0.25);
    const pool = full.createPool([{ x: 2, z: 2 }, { x: 3, z: 2 }, { x: 3, z: 3 }, { x: 2, z: 3 }], []);
    if (!pool.ok) throw new Error(pool.error);
    for (let i = 0; i < 26; i++) { full.fillBucket('spring_01', 'bucket_01', 20); full.pour('bucket_01', pool.value.id, 20); }
    ledger = full.getWaterLedger();
    expect(ledger.spillL).toBe(20);
    expect(ledger.storedL + ledger.spillL).toBe(ledger.springDrawL);
  });
  it('accepts the shipped scenario and verifies the first pipe automation path', () => {
    const { game, poolId } = readyGame();
    expect(game.validateScenario()).toEqual([]);
    const connection = game.connectPipe('spring_01', poolId, [scenario.springTile, { i: 12, j: 12 }, { i: 12, j: 11 }]);
    expect(connection.ok).toBe(true);
    if (!connection.ok) return;
    expect(game.automationReady(poolId)).toBe(true);
    const before = game.getPool(poolId)!.volumeL;
    game.step();
    expect(game.getPool(poolId)!.volumeL).toBeGreaterThan(before);
    expect(game.getWaterLedger().pipeInputL).toBeGreaterThan(0);
  });
  it('reports drift in water, time, route and fees even if copied scenario values agree with each other', () => {
    const stale = structuredClone(cfg);
    stale.scenario.firstOrder.requires.poolVolumeL -= 50;
    stale.scenario.firstAutomation.targetMinute += 22;
    stale.scenario.reproducibleRun.expected.firstAutomationMinute += 24;
    stale.scenario.reproducibleRun.steps.at(-1)!.atMinute += 24;
    stale.scenario.starterPool.tile.j = stale.scenario.springTile.j - 2;
    stale.scenario.firstAutomation.recommendedPurchase.totalMon += 8;
    const issues = new GameSimulation(stale).validateScenario().join(' ');
    for (const key of ['poolVolumeL', 'targetMinute', 'firstAutomationMinute', 'steps.firstDelivery',
      'starterPool.tile', 'purchase.pipesTiles', 'purchase.totalMon']) expect(issues).toContain(key);
  });
  it('unlocks a cleaner from JSON revenue and pays for manual service completions', () => {
    const { game, poolId } = readyGame();
    expect(game.setOpen(true)).toBe(true);
    for (let i = 0; i < 50; i++) game.step();
    expect(game.economySnapshot().cumulativeRevenueMon).toBe(72);
    expect(game.economy.hire('cleaner').ok).toBe(true);
    const solidBefore = game.getPool(poolId)!.solidWaste;
    game.step();
    expect(game.getPool(poolId)!.solidWaste).toBeLessThan(solidBefore);
    const dirtyBefore = game.getPool(poolId)!.dirtyLoad;
    game.step();
    expect(game.getPool(poolId)!.dirtyLoad).toBeLessThan(dirtyBefore);
    expect(game.economySnapshot().cashMon).toBeGreaterThan(0);
  });
});
