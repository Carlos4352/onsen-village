import { GameSimulation } from '../application/simulation';
import { content, validateContent } from '../content/load';
import { minimumWaterL } from '../domain/scenario';
import type { GameCommand, GameCommandBus, HudViewModel, Tile, ViewModelPort } from '../ports/types';

export const spring = content.scenario.springTile;
export const starter = content.scenario.starterPool.tile;
const legacyStarter = { i: 10, j: 13 };
export const sourceId = 'spring_01';
export const bucketId = 'bucket_01';
export const initialPose = { x: 5, z: 15.8, yaw: -.56, pitch: -.13 };
export const square = ({ i, j }: Tile) => [
  { x: i, z: j }, { x: i + 1, z: j }, { x: i + 1, z: j + 1 }, { x: i, z: j + 1 },
];

type Entry = { tick: number; command: GameCommand };
export type SaveGame = {
  schemaVersion: 1;
  tick: number;
  actions: Entry[];
  pose: typeof initialPose;
  tool: string;
  starterTile?: Tile;
  selected?: string;
};
const commands = new Set(['SetMode','Dig','FillBucket','Pour','Clean','OpenFrontDesk','Hire','CreatePool','ConnectPipe','PlaceDecoration']);
const makeSimulation = () => new GameSimulation(content, {
  width: 20, depth: 18, springTile: spring, seed: content.scenario.reproducibleRun.seed,
});

/** Replay only accepted commands, preserving their order within each simulation minute. */
export class GameApp implements GameCommandBus, ViewModelPort {
  constructor(readonly starterTile: Tile = starter) {}
  readonly simulation = makeSimulation();
  readonly actions: Entry[] = [];
  readonly listeners = new Set<(vm: HudViewModel) => void>();
  pose = { ...initialPose };
  tool = 'dig';
  selected?: string;
  backend: 'webgpu' | 'webgl2' = 'webgl2';
  paused = false;
  get pool() { return this.selected ? this.simulation.getPool(this.selected) : undefined; }
  get bucketL() {
    const ledger = this.simulation.getWaterLedger();
    return ledger.bucketInputL - ledger.bucketOutputL;
  }
  get minimumL() {
    return minimumWaterL(this.pool?.areaM2 ?? content.scenario.starterPool.areaM2, content.balance);
  }
  getSnapshot(): HudViewModel {
    const sim = this.simulation, vm = sim.getSnapshot(), pool = this.pool;
    const detail = sim.economy.detailedSnapshot();
    return {
      ...vm, backend: this.backend, bucketL: this.bucketL, revenueMon: detail.lifetimeRevenueMon,
      springFlowLPerMinute: sim.waterSnapshot().springFlowLPerMinute,
      waterL: pool?.volumeL ?? 0, capacityL: pool?.capacityL ?? content.scenario.starterPool.volumeL,
      minimumL: this.minimumL, quality: pool?.quality ?? 100, solidWaste: pool?.solidWaste ?? 0,
      guestCount: sim.guestsSnapshot.filter(g => g.state === 'bathing').length,
      staffCount: detail.staff.filter(s => s.active).length,
    };
  }
  subscribe(listener: (vm: HudViewModel) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  notify() {
    if (!this.listeners.size) return;
    const vm = this.getSnapshot();
    for (const listener of this.listeners) listener(vm);
  }
  async dispatch(command: GameCommand) {
    if (this.paused && command.type !== 'SetMode') return { ok: false, error: 'NOT_READY' } as const;
    const tick = this.simulation.currentTick;
    const result = await this.simulation.dispatch(command);
    if (result.ok) {
      this.actions.push({ tick, command: structuredClone(command) });
      const pool = result.value.events.find(e => e.type === 'PoolCreated');
      if (pool) this.selected = pool.entityId;
      if ('poolId' in command) this.selected = command.poolId;
      this.notify();
    }
    return result;
  }
  step() {
    if (this.paused || this.getSnapshot().mode === 'ledger') return [];
    const events = this.simulation.step();
    this.notify();
    return events;
  }
  save(): SaveGame {
    return { schemaVersion: 1, tick: this.simulation.currentTick, actions: structuredClone(this.actions),
      pose: { ...this.pose }, tool: this.tool, selected: this.selected, starterTile: { ...this.starterTile } };
  }
  static async restore(data: SaveGame) {
    if (data?.schemaVersion !== 1 || !Number.isSafeInteger(data.tick) || data.tick < 0 || data.tick > 1_000_000 ||
        !Array.isArray(data.actions) || data.actions.length > 100_000 ||
        !data.pose || ![data.pose.x, data.pose.z, data.pose.yaw, data.pose.pitch].every(Number.isFinite) ||
        !['dig', 'bucket', 'brush', 'interact'].includes(data.tool)) throw Error('存档格式不正确');
    // Pre-layout journals already contain exact pool outlines and pipe tiles. Preserve unfinished digs too.
    const startedLegacyPool = data.actions.some(entry => entry?.command?.type === 'Dig' &&
      entry.command.tile?.i === legacyStarter.i && entry.command.tile?.j === legacyStarter.j);
    const tile = data.starterTile ?? (startedLegacyPool ? legacyStarter : starter);
    const app = new GameApp({ i: tile.i, j: tile.j });
    if (!Number.isInteger(tile.i) || !Number.isInteger(tile.j) || !app.simulation.terrain.contains(tile)) {
      throw Error('存档中的试浴池位置无效');
    }
    for (const { tick, command } of data.actions) {
      if (!Number.isInteger(tick) || tick < app.simulation.currentTick || tick > data.tick || !commands.has(command?.type) ||
          (command.type === 'SetMode' && !['build', 'ledger', 'firstPerson'].includes(command.mode)) ||
          (command.type === 'OpenFrontDesk' && typeof command.open !== 'boolean') ||
          (command.type === 'CreatePool' && (!Array.isArray(command.vertices) || command.vertices.length > 1024)))
        throw Error('存档中的时间或操作无效');
      while (app.simulation.currentTick < tick) app.simulation.step();
      if (!(await app.dispatch(command)).ok) throw Error('存档与当前规则不兼容');
    }
    while (app.simulation.currentTick < data.tick) app.simulation.step();
    app.pose = { ...data.pose };
    app.tool = data.tool;
    if (data.selected && app.simulation.getPool(data.selected)) app.selected = data.selected;
    return app;
  }
}
export async function createGameApp(saved?: SaveGame | null) {
  validateContent();
  return saved ? GameApp.restore(saved) : new GameApp();
}
