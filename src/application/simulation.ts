import type { BathSnapshot, CommandError, CommandReceipt, DomainEvent, EconomySnapshot, GameCommand, GameCommandBus, HudViewModel, PoolId, Result, Tile, Vec2, ViewModelPort } from '../ports/types';
import type { GameConfig, PoolSnapshot, WaterLedger, WaterSnapshot } from '../domain/types';
import { Terrain } from '../domain/terrain';
import { validatePoolPolygon, polygonArea } from '../domain/geometry';
import { addGuestUse, bathSnapshot, cleanBath, type BathState } from '../domain/bath';
import { Economy, type StaffRole } from '../domain/economy';
import { clamp, err, ok } from '../domain/types';

export type SimulationCommand = GameCommand
  | Readonly<{ type: 'ConnectPipe'; sourceId: string; poolId: PoolId; tiles: readonly Tile[] }>
  | Readonly<{ type: 'PlaceDecoration'; kind: 'island' | 'tree'; tile: Tile }>
  | Readonly<{ type: 'OpenFrontDesk'; open: boolean }>;
export interface SimulationOptions { width?: number; depth?: number; springTile?: Tile; frontDeskTile?: Tile; seed?: number }
type Source = { id: string; tile: Tile; flowLPerMinute: number; quality: number; temperatureC: number; discovered: boolean };
type Guest = { id: string; state: 'arriving' | 'bathing' | 'leaving'; arrivedAt: number; endsAt?: number; poolId?: string; comfort: number };
type Pipe = { sourceId: string; poolId: string; tiles: Tile[]; connected: boolean; hasPump: boolean; flowLPerMinute: number };
type Bucket = { id: string; volumeL: number; capacityL: number };
const event = (type: string, tick: number, entityId?: string, data: Record<string, unknown> = {}): DomainEvent => ({ type, tick, ...(entityId ? { entityId } : {}), data });

/** Deterministic application service. It owns no DOM, renderer or wall clock and consumes injected JSON data. */
export class GameSimulation implements GameCommandBus, ViewModelPort {
  readonly terrain: Terrain;
  readonly economy: Economy;
  readonly events: DomainEvent[] = [];
  private readonly pools = new Map<string, BathState>();
  private readonly sources: Source[];
  private readonly pipes: Pipe[] = [];
  private readonly buckets = new Map<string, Bucket>();
  private readonly guests: Guest[] = [];
  private readonly decorations: { kind: 'island' | 'tree'; tile: Tile }[] = [];
  private readonly listeners = new Set<(viewModel: HudViewModel) => void>();
  private readonly ledger: { -readonly [K in keyof Omit<WaterLedger, 'storedL'>]: number } = { springDrawL: 0, bucketInputL: 0, pipeInputL: 0, bucketOutputL: 0, evaporationL: 0, seepageL: 0, pipeLeakL: 0, spillL: 0, drainedL: 0 };
  private tick = 0;
  private mode: HudViewModel['mode'] = 'firstPerson';
  private frontDeskOpen = false;
  private openTick = 0;
  private nextGuest = 1;
  private nextPool = 1;
  private revision = 0;
  private quality = 100;
  private hint = '找出泉眼，逐铲挖出第一口池';
  constructor(readonly config: GameConfig, options: SimulationOptions = {}) {
    const b = config.balance, springTile = options.springTile ?? { i: 14, j: 12 };
    this.terrain = new Terrain({ width: options.width ?? 32, depth: options.depth ?? 32, tileSizeM: b.terrain.tileSizeM, surfaceHeightM: b.terrain.surfaceHeightM, bedrockHeightM: b.terrain.bedrockHeightM, digRateM3PerMinute: b.terrain.digRateM3PerMinute, springTile, springDepthM: b.spring.discoveryDepthM, detectRadiusTiles: b.spring.detectRadiusTiles });
    this.sources = [{ id: 'spring_01', tile: springTile, flowLPerMinute: b.spring.initialFlowLPerMinute, quality: b.spring.quality, temperatureC: b.spring.temperatureC, discovered: false }];
    const roles = config.staff.roles.map(r => ({ id: String(r.id), hireCostMon: Number(r.hireCostMon), wageMonPerMinute: Number(r.wageMonPerMinute), unlockRevenueMon: Number(r.unlockRevenueMon), cleanLoadPerMinute: Number(r.cleanLoadPerMinute ?? 0) })) as StaffRole[];
    this.economy = new Economy(b.simulation.openingCash, roles, b.progression.stages, b.economy.maxDebtMon);
    const bucket = config.items.items.find(i => i.id === 'bucket');
    const bucketCapacityL = Number(bucket?.capacityL ?? b.water.bucketCapacityL);
    this.buckets.set('bucket_01', { id: 'bucket_01', volumeL: 0, capacityL: bucketCapacityL });
  }
  async dispatch(command: GameCommand): Promise<Result<CommandReceipt, CommandError>> {
    const c = command as SimulationCommand, events: DomainEvent[] = [];
    switch (c.type) {
      case 'SetMode': this.mode = c.mode; break;
      case 'Dig': {
        const dug = this.dig(c.tile, c.depthM);
        if (!dug.ok) return err('INVALID_COMMAND');
        events.push(event('TileDug', this.tick, `${c.tile.i},${c.tile.j}`, { soilM3: dug.value.soilM3, heightM: dug.value.heightM }));
        if (dug.value.discoveredSpring) { this.sources[0]!.discovered = true; events.push(event('SpringDiscovered', this.tick, this.sources[0]!.id, { flowLPerMinute: this.sources[0]!.flowLPerMinute })); this.hint = '泉眼找到了：用木桶挑水，或铺管接入池中'; }
        break;
      }
      case 'CreatePool': {
        const result = this.createPool(c.vertices, []);
        if (!result.ok) return err(result.error === 'INSUFFICIENT_CASH' ? 'INSUFFICIENT_CASH' : 'INVALID_COMMAND');
        events.push(event('PoolCreated', this.tick, result.value.id, { areaM2: result.value.areaM2, capacityL: result.value.capacityL })); break;
      }
      case 'FillBucket': {
        const result = this.fillBucket(c.sourceId, c.bucketId, c.maxL);
        if (!result.ok) return err(result.error === 'NO_SOURCE' ? 'NOT_READY' : 'INVALID_COMMAND');
        events.push(event('BucketFilled', this.tick, c.bucketId, { filledL: result.value.filledL })); break;
      }
      case 'Pour': {
        const result = this.pour(c.bucketId, c.poolId, c.amountL);
        if (!result.ok) return err('NOT_FOUND');
        events.push(event('WaterPoured', this.tick, c.poolId, result.value)); break;
      }
      case 'Clean': {
        const result = this.clean(c.poolId, c.load);
        if (!result.ok) return err('NOT_FOUND');
        events.push(event('PoolCleaned', this.tick, c.poolId, result.value)); break;
      }
      case 'OpenFrontDesk':
        if (!this.setOpen(c.open)) return err('NOT_READY');
        events.push(event(c.open ? 'FrontDeskOpened' : 'FrontDeskClosed', this.tick)); break;
      case 'Hire': {
        const result = this.economy.hire(c.roleId);
        if (!result.ok) return err(result.error === 'INSUFFICIENT_CASH' ? 'INSUFFICIENT_CASH' : result.error === 'LOCKED' ? 'LOCKED' : 'NOT_FOUND');
        events.push(event('StaffHired', this.tick, result.value.staffId, { roleId: c.roleId })); break;
      }
      case 'ConnectPipe': {
        const result = this.connectPipe(c.sourceId, c.poolId, c.tiles);
        if (!result.ok) return err(result.error === 'INSUFFICIENT_CASH' ? 'INSUFFICIENT_CASH' : 'NOT_READY');
        events.push(event('PipeConnected', this.tick, c.poolId, result.value)); break;
      }
      case 'PlaceDecoration': {
        if (!this.terrain.contains(c.tile)) return err('INVALID_COMMAND');
        this.decorations.push({ kind: c.kind, tile: c.tile });
        events.push(event(c.kind === 'tree' ? 'TreePlaced' : 'IslandPlaced', this.tick, `${c.tile.i},${c.tile.j}`)); break;
      }
    }
    this.events.push(...events); this.revision++; this.notify(); return ok({ events });
  }
  createPool(vertices: readonly Vec2[], islands: readonly (readonly Vec2[])[]): Result<{ id: string; areaM2: number; capacityL: number }, 'SELF_INTERSECTION' | 'OUT_OF_BOUNDS' | 'TOO_NARROW' | 'ISLAND_OVERLAP' | 'INVALID_POLYGON' | 'INSUFFICIENT_CASH'> {
    const width = this.terrain.rules.width * this.terrain.rules.tileSizeM, depth = this.terrain.rules.depth * this.terrain.rules.tileSizeM;
    const invalid = validatePoolPolygon(vertices, islands, width, depth); if (invalid) return err(invalid);
    const areaM2 = polygonArea(vertices) - islands.reduce((sum, p) => sum + polygonArea(p), 0), depthM = Number(this.config.balance.water.poolTargetDepthM ?? 0.5);
    if (areaM2 <= 0) return err('INVALID_POLYGON');
    const id = `pool_${this.nextPool++}`;
    this.pools.set(id, { id, vertices: vertices.map(p => ({ ...p })), islands: islands.map(p => p.map(q => ({ ...q }))), areaM2, capacityL: areaM2 * depthM * 1000, volumeL: 0, dirtyLoad: 0, solidWaste: 0, quality: 100, lined: false, guestIds: [] });
    this.revision++; return ok({ id, areaM2, capacityL: areaM2 * depthM * 1000 });
  }
  dig(tile: Tile, depthM: number) {
    const result = this.terrain.dig(tile, depthM);
    if (result.ok && result.value.discoveredSpring) this.sources[0]!.discovered = true;
    return result;
  }
  fillBucket(sourceId: string, bucketId: string, maxL: number) {
    if (!Number.isFinite(maxL) || maxL <= 0) return err('INVALID_AMOUNT' as const);
    const source = this.sources.find(s => s.id === sourceId), bucket = this.buckets.get(bucketId);
    if (!source || !source.discovered) return err('NO_SOURCE' as const);
    if (!bucket) return err('INVALID_AMOUNT' as const);
    const filledL = Math.min(maxL, bucket.capacityL - bucket.volumeL);
    if (filledL <= 0) return err('INVALID_AMOUNT' as const);
    bucket.volumeL += filledL; this.ledger.springDrawL += filledL; this.ledger.bucketInputL += filledL; this.quality = source.quality; this.revision++;
    return ok({ filledL });
  }
  pour(bucketId: string, poolId: string, amountL: number) {
    const bucket = this.buckets.get(bucketId), pool = this.pools.get(poolId);
    if (!bucket) return err('NO_BUCKET' as const); if (!pool) return err('NO_POOL' as const);
    if (!Number.isFinite(amountL) || amountL <= 0) return err('INVALID_AMOUNT' as const);
    const sentL = Math.min(amountL, bucket.volumeL), acceptedL = Math.min(sentL, pool.capacityL - pool.volumeL), spilledL = sentL - acceptedL;
    bucket.volumeL -= sentL; pool.volumeL += acceptedL; this.ledger.bucketOutputL += sentL; this.ledger.spillL += spilledL;
    if (acceptedL > 0) pool.quality = clamp((pool.quality * (pool.volumeL - acceptedL) + this.quality * acceptedL) / pool.volumeL, 0, 100);
    this.revision++; return ok({ acceptedL, spilledL });
  }
  clean(poolId: string, load: number) { const pool = this.pools.get(poolId); if (!pool) return err('NO_POOL' as const); const result = cleanBath(pool, load); this.revision++; return result; }
  drain(poolId: string, maxL = this.config.balance.water.manualDrainLPerMinute) {
    const pool = this.pools.get(poolId); if (!pool) return err('NO_POOL' as const);
    if (!Number.isFinite(maxL) || maxL <= 0) return err('INVALID_AMOUNT' as const);
    const before = pool.volumeL, drainedL = Math.min(before, maxL), wasteRemoved = pool.dirtyLoad * this.config.balance.water.drainDirtyLoadRemovalFraction;
    pool.volumeL -= drainedL; pool.dirtyLoad -= wasteRemoved; if (drainedL >= before) pool.quality = this.config.balance.water.cleanWaterQuality;
    this.ledger.drainedL += drainedL; this.revision++; return ok({ drainedL, wasteRemoved });
  }
  linePool(poolId: string) {
    const pool = this.pools.get(poolId); if (!pool) return err('NO_POOL' as const); if (pool.lined) return ok({ alreadyLined: true });
    const item = this.config.items.items.find(i => i.id === 'liner'), cost = Number(item?.costMon ?? 0);
    const paid = this.economy.transact(-cost, 'pool_liner'); if (!paid.ok) return err('INSUFFICIENT_CASH' as const);
    pool.lined = true; this.revision++; return ok({ alreadyLined: false });
  }
  setOpen(open: boolean) { if (open && !this.canOpen()) return false; this.frontDeskOpen = open; if (open) this.openTick = this.tick; this.hint = open ? '营业中：灵客正在路上' : '闭店中：可自由施工与准备'; this.revision++; return true; }
  canOpen(): boolean { return [...this.pools.values()].some(p => p.volumeL >= p.areaM2 * this.config.balance.water.poolMinimumGuestDepthM * 1000 && p.quality >= this.config.balance.guests.minimumQuality); }
  connectPipe(sourceId: string, poolId: string, tiles: readonly Tile[]) {
    const source = this.sources.find(s => s.id === sourceId), pool = this.pools.get(poolId);
    if (!source?.discovered) return err('NO_SOURCE' as const); if (!pool) return err('NO_POOL' as const);
    if (tiles.length < 2 || !tiles.every(t => this.terrain.contains(t)) || tiles.some((t, i) => i > 0 && Math.abs(t.i - tiles[i - 1]!.i) + Math.abs(t.j - tiles[i - 1]!.j) !== 1)) return err('DISCONNECTED' as const);
    const cost = tiles.length * this.config.balance.network.pipeBuildCostMonPerTile + this.config.balance.network.pumpCostMon;
    if (this.economy.detailedSnapshot().cashMon < cost) return err('INSUFFICIENT_CASH' as const);
    this.economy.transact(-cost, 'pump_and_pipe');
    this.pipes.push({ sourceId, poolId, tiles: tiles.map(t => ({ ...t })), connected: true, hasPump: true, flowLPerMinute: Math.min(source.flowLPerMinute, this.config.balance.network.pumpFlowLPerMinute, this.config.balance.network.pipeMaxFlowLPerMinute) });
    this.revision++; return ok({ connected: true, flowLPerMinute: this.pipes.at(-1)!.flowLPerMinute });
  }
  placeDecoration(kind: 'island' | 'tree', tile: Tile) { if (!this.terrain.contains(tile)) return false; this.decorations.push({ kind, tile: { ...tile } }); this.revision++; return true; }
  step(): readonly DomainEvent[] {
    this.tick++;
    const report: DomainEvent[] = [];
    // Stable pipe insertion order, and capped by actual source, pump, pipe and pool capacity.
    for (const pipe of this.pipes) {
      const src = this.sources.find(s => s.id === pipe.sourceId), pool = this.pools.get(pipe.poolId);
      if (!src?.discovered || !pipe.connected || !pipe.hasPump || !pool) continue;
      const requested = Math.min(src.flowLPerMinute, pipe.flowLPerMinute, pipe.tiles.length > 0 ? this.config.balance.network.pipeMaxFlowLPerMinute : 0);
      const leak = requested * this.config.balance.network.pipeLeakFractionPerTilePerMinute * pipe.tiles.length;
      const incoming = Math.min(Math.max(0, requested - leak), Math.max(0, pool.capacityL - pool.volumeL));
      const spill = Math.max(0, requested - leak - incoming);
      pool.volumeL += incoming; this.ledger.springDrawL += requested; this.ledger.pipeInputL += incoming; this.ledger.pipeLeakL += leak; this.ledger.spillL += spill;
      pool.quality = incoming > 0 ? clamp((pool.quality * (pool.volumeL - incoming) + src.quality * incoming) / pool.volumeL, 0, 100) : pool.quality;
      if (incoming > 0) report.push(event('PipeWaterDelivered', this.tick, pool.id, { incomingL: incoming, leakL: leak, spillL: spill }));
    }
    for (const pool of this.pools.values()) {
      const seep = Math.min(pool.volumeL, pool.areaM2 * this.config.balance.terrain.wallLeakBaseLPerM2PerMinute * (pool.lined ? this.config.balance.terrain.linerLeakMultiplier : this.config.balance.terrain.unlinedLeakMultiplier));
      const evap = Math.min(pool.volumeL - seep, pool.areaM2 * this.config.balance.water.evaporationLPerM2PerMinute);
      pool.volumeL -= seep + evap; this.ledger.seepageL += seep; this.ledger.evaporationL += evap;
      if (this.frontDeskOpen && this.tick >= Math.max(this.config.balance.guests.firstOrderMinute, this.openTick + this.config.balance.guests.firstOrderMinute) && (this.tick - Math.max(this.config.balance.guests.firstOrderMinute, this.openTick + this.config.balance.guests.firstOrderMinute)) % this.config.balance.guests.arrivalIntervalMinutes === 0) this.arriveGuest(pool, report);
      for (const g of this.guests) if (g.state === 'bathing' && g.poolId === pool.id) addGuestUse(pool, g.id, 1, this.config.balance.water.contaminationPerGuestMinute);
      for (const g of this.guests) if (g.state === 'bathing' && g.poolId === pool.id && g.endsAt === this.tick) {
        g.state = 'leaving'; g.comfort = pool.quality; const paid = this.config.balance.guests.basePriceMon;
        this.economy.transact(paid, 'guest_service'); report.push(event('GuestServiceCompleted', this.tick, g.id, { poolId: pool.id, paidMon: paid, quality: pool.quality }));
        if ((Number(g.id.split('_').at(-1)) || 1) % 4 === 0) { pool.solidWaste += 1; report.push(event('SolidWasteCreated', this.tick, pool.id, { load: 1 })); }
      }
      if (pool.quality < this.config.balance.guests.minimumQuality || pool.dirtyLoad >= this.config.balance.guests.dirtyThreshold) this.hint = '池水变脏：暂停接客并使用清洁工具';
    }
    // A cleaner removes visible waste first, then suspended dirt; wages only advance while open.
    if (this.frontDeskOpen) {
      const active = this.economy.detailedSnapshot().staff.filter(s => s.active);
      for (const member of active) {
        const role = this.config.staff.roles.find(r => r.id === member.roleId);
        if (role?.id !== 'cleaner') continue;
        const target = [...this.pools.values()].find(p => p.solidWaste > 0 || p.dirtyLoad > 0);
        if (!target) continue;
        if (target.solidWaste > 0) { target.solidWaste--; report.push(event('SolidWasteRemoved', this.tick, target.id, { staffId: member.id })); }
        else cleanBath(target, Number(role.cleanLoadPerMinute ?? this.config.balance.staff.cleanerCleanLoadPerMinute));
      }
      this.economy.chargeWages(1);
    }
    this.events.push(...report); this.revision++; this.notify(); return report;
  }
  private arriveGuest(pool: BathState, events: DomainEvent[]) {
    if (this.guests.filter(g => g.state === 'arriving' || g.state === 'bathing').length >= this.config.balance.guests.maxQueue) return;
    const id = `guest_${String(this.nextGuest++).padStart(3, '0')}`;
    const guest: Guest = { id, state: 'arriving', arrivedAt: this.tick, comfort: pool.quality };
    events.push(event('GuestArrived', this.tick, id, { poolId: pool.id }));
    const minL = pool.areaM2 * this.config.balance.water.poolMinimumGuestDepthM * 1000;
    if (pool.volumeL >= minL && pool.quality >= this.config.balance.guests.minimumQuality && pool.dirtyLoad < this.config.balance.guests.dirtyThreshold) {
      guest.state = 'bathing'; guest.poolId = pool.id; guest.endsAt = this.tick + this.config.balance.guests.bathDurationMinutes; pool.guestIds.push(id);
      events.push(event('GuestServiceStarted', this.tick, id, { poolId: pool.id, endsAt: guest.endsAt }));
    } else events.push(event('GuestTurnedAway', this.tick, id, { reason: pool.volumeL < minL ? 'LOW_WATER' : 'DIRTY_WATER' }));
    this.guests.push(guest);
  }
  waterSnapshot(): WaterSnapshot {
    const pools: PoolSnapshot[] = [...this.pools.values()].map(p => ({ id: p.id, vertices: p.vertices, islands: p.islands, volumeL: p.volumeL, capacityL: p.capacityL, quality: p.quality }));
    return { schemaVersion: 1, pools, springFlowLPerMinute: this.sources[0]?.discovered ? this.sources[0].flowLPerMinute : 0, cumulativeSpillL: this.ledger.spillL };
  }
  poolSnapshot(poolId: string): BathSnapshot | undefined { const p = this.pools.get(poolId); return p ? bathSnapshot(p) : undefined; }
  economySnapshot(): EconomySnapshot { return this.economy.snapshot(); }
  getWaterLedger(): WaterLedger { return { springDrawL: this.ledger.springDrawL, bucketInputL: this.ledger.bucketInputL, pipeInputL: this.ledger.pipeInputL, bucketOutputL: this.ledger.bucketOutputL, evaporationL: this.ledger.evaporationL, seepageL: this.ledger.seepageL, pipeLeakL: this.ledger.pipeLeakL, spillL: this.ledger.spillL, drainedL: this.ledger.drainedL, storedL: [...this.pools.values()].reduce((n, p) => n + p.volumeL, 0) + [...this.buckets.values()].reduce((n, b) => n + b.volumeL, 0) }; }
  getPool(id: string) { const p = this.pools.get(id); return p ? { ...p, vertices: [...p.vertices], islands: [...p.islands], guestIds: [...p.guestIds] } : undefined; }
  getSnapshot(): HudViewModel {
    const pool = [...this.pools.values()][0]; return { tick: this.tick, mode: this.mode, cashMon: this.economy.detailedSnapshot().cashMon, waterL: pool?.volumeL ?? 0, quality: pool?.quality ?? 100, statusText: this.frontDeskOpen ? '营业中' : '闭店准备中', hintText: this.hint };
  }
  subscribe(listener: (viewModel: HudViewModel) => void) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  private notify() { const vm = this.getSnapshot(); for (const l of this.listeners) l(vm); }
  get currentTick() { return this.tick; }
  get guestsSnapshot() { return this.guests.map(g => ({ ...g })); }
  get decorationSnapshot() { return this.decorations.map(d => ({ kind: d.kind, tile: { ...d.tile } })); }
  automationReady(poolId: string): boolean { return this.pipes.some(p => p.poolId === poolId && p.connected && p.hasPump && p.flowLPerMinute > 0); }
  validateScenario(): readonly string[] {
    const issues: string[] = [];
    const scenarioMin = Number(this.config.scenario.firstOrder['requires'] && (this.config.scenario.firstOrder['requires'] as Record<string, unknown>)['poolVolumeL']);
    const liveMin = this.config.balance.water.poolMinimumGuestDepthM * 1000;
    if (Number.isFinite(scenarioMin) && scenarioMin !== liveMin) issues.push(`SCENARIO_POOL_THRESHOLD_CONFLICT:${scenarioMin}!=${liveMin}`);
    const expectedAutomation = this.config.scenario.firstAutomation['targetMinute'];
    const scenarioSteps = this.config.scenario.reproducibleRun['steps'];
    if (typeof expectedAutomation === 'number' && Array.isArray(scenarioSteps)) {
      const final = scenarioSteps.find((s: unknown) => typeof s === 'object' && s !== null && 'action' in s && String((s as { action: unknown }).action).includes('automatic refill')) as { atMinute?: number } | undefined;
      if (final && final.atMinute !== expectedAutomation) issues.push(`SCENARIO_AUTOMATION_MINUTE_CONFLICT:${expectedAutomation}!=${final.atMinute}`);
    }
    return issues;
  }
}
