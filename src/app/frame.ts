import type { RenderFrame } from '../adapters/renderer';
import type { GameApp } from './app';
import { bucketId, sourceId, spring } from './app';
import { content } from '../content/load';
import type { Tile, Vec2 } from '../ports/types';
import { pointInPolygon } from '../domain/geometry';

/** Aim at water even when the vertex average lies in a concavity or on an island. */
export function poolFocus(pool: {vertices: readonly Vec2[]; islands: readonly (readonly Vec2[])[]}) {
  const zs = pool.vertices.map(p => p.z);
  const z = (Math.min(...zs) + Math.max(...zs)) / 2;
  const crossings: number[] = [];
  for (const loop of [pool.vertices, ...pool.islands]) {
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i], b = loop[(i + 1) % loop.length];
      if ((a.z > z) !== (b.z > z)) crossings.push(a.x + (z - a.z) * (b.x - a.x) / (b.z - a.z));
    }
  }
  crossings.sort((a, b) => a - b);
  let point = pool.vertices[0], width = 0;
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    const span = crossings[i + 1] - crossings[i];
    if (span > width) { width = span; point = { x: crossings[i] + span / 2, z }; }
  }
  return point;
}

export function poolAt(app: GameApp, point: Vec2) {
  return app.simulation.waterSnapshot().pools.find(({ id }) => {
    const pool = app.simulation.getPool(id);
    return pool && pointInPolygon(point, pool.vertices) && !pool.islands.some(hole => pointInPolygon(point, hole));
  })?.id;
}

export function routeTo(target: Tile) {
  const tile = { ...spring }, tiles = [{ ...tile }];
  while (tile.i !== target.i) {
    tile.i += Math.sign(target.i - tile.i);
    tiles.push({ ...tile });
  }
  while (tile.j !== target.j) {
    tile.j += Math.sign(target.j - tile.j);
    tiles.push({ ...tile });
  }
  return tiles;
}

export function frameFor(app: GameApp): RenderFrame {
  const sim = app.simulation, terrain = sim.terrain.snapshot(), water = sim.waterSnapshot();
  const pools = water.pools.map(({ id }) => sim.getPool(id)!);
  const pipes = app.actions.flatMap(({ command: c }) => c.type === 'ConnectPipe' ? [{
    sourceId: c.sourceId, poolId: c.poolId, tiles: c.tiles, connected: sim.automationReady(c.poolId),
    flowLPerMinute: content.balance.network.pipeMaxFlowLPerMinute,
  }] : []);
  const frame = {
    terrain,
    water: {
      ...water, pools, pipes, revision: sim.currentTick + app.actions.length,
      sources: [{ id: sourceId, tile: spring, discovered: water.springFlowLPerMinute > 0,
        flowLPerMinute: water.springFlowLPerMinute, quality: content.balance.spring.quality,
        temperatureC: content.balance.spring.temperatureC }],
      buckets: [{ id: bucketId, volumeL: app.bucketL, capacityL: content.balance.water.bucketCapacityL }],
      ledger: sim.getWaterLedger(),
    },
    baths: pools.map(p => ({ schemaVersion: 1 as const, poolId: p.id, ...p, waterL: p.volumeL, wasteLoad: p.dirtyLoad })),
    guests: sim.guestsSnapshot.filter(g => g.state !== 'leaving' || g.endsAt === sim.currentTick).map(guest => {
      const bath = guest.state === 'bathing' && pools.find(p => p.id === guest.poolId);
      return bath ? { ...guest, bathPosition: poolFocus(bath) } : guest;
    }),
    decorations: sim.decorationSnapshot, tick: sim.currentTick,
  };
  return frame;
}
