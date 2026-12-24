export type Tile = Readonly<{ i: number; j: number }>;
export type Vec2 = Readonly<{ x: number; z: number }>;
export type PoolId = string;
export type Tick = number;
export type Result<T, E extends string> = { ok: true; value: T } | { ok: false; error: E };
export type Event = Readonly<{ type: string; tick: Tick; entityId?: string; data: Readonly<Record<string, unknown>> }>;
export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E extends string>(error: E): Result<never, E> => ({ ok: false, error });
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const finitePositive = (v: number): boolean => Number.isFinite(v) && v > 0;

export interface BalanceConfig {
  schemaVersion: number;
  simulation: { tickMinutes: number; openingCash: number; startingInventory: { bucket: number } };
  terrain: { tileSizeM: number; surfaceHeightM: number; bedrockHeightM: number; digRateM3PerMinute: number; wallLeakBaseLPerM2PerMinute: number; linerLeakMultiplier: number; unlinedLeakMultiplier: number };
  spring: { detectRadiusTiles: number; discoveryDepthM: number; initialFlowLPerMinute: number; quality: number; temperatureC: number };
  water: { bucketCapacityL: number; poolMinimumGuestDepthM: number; evaporationLPerM2PerMinute: number; cleanWaterQuality: number; contaminationPerGuestMinute: number; manualDrainLPerMinute: number; drainDirtyLoadRemovalFraction: number };
  network: { pipeMaxFlowLPerMinute: number; pipeBuildCostMonPerTile: number; pipeLeakFractionPerTilePerMinute: number; pumpCostMon: number; pumpFlowLPerMinute: number };
  guests: { firstOrderMinute: number; arrivalIntervalMinutes: number; maxQueue: number; basePriceMon: number; bathDurationMinutes: number; minimumQuality: number; dirtyThreshold: number; serviceRatingMinimum: number; paymentOnCompletion: boolean };
  staff: { unlockMinuteByRevenue: number; hireCostMon: number; wageMonPerMinute: number; cleanerCleanLoadPerMinute: number; workerCarryCapacityL: number };
  economy: { maxDebtMon: number };
  progression: { stages: readonly { id: string; cashGateMon: number }[] };
}
export interface ItemConfig { schemaVersion: number; items: readonly Readonly<Record<string, unknown>>[] }
export interface StaffConfig { schemaVersion: number; roles: readonly Readonly<Record<string, unknown>>[] }
export interface ScenarioConfig { schemaVersion: number; firstOrder: Readonly<Record<string, unknown>>; starterPool: Readonly<Record<string, unknown>>; firstAutomation: Readonly<Record<string, unknown>>; reproducibleRun: Readonly<Record<string, unknown>> }
export interface GameConfig { balance: BalanceConfig; items: ItemConfig; staff: StaffConfig; scenario: ScenarioConfig }

export interface TerrainSnapshot { schemaVersion: 1; width: number; depth: number; tileSizeM: number; heights: readonly number[]; discoveredSpringTiles: readonly Tile[]; revision: number }
export interface PoolSnapshot { id: PoolId; vertices: readonly Vec2[]; islands: readonly (readonly Vec2[])[]; areaM2: number; capacityL: number; volumeL: number; dirtyLoad: number; quality: number; lined: boolean }
export interface WaterSnapshot { schemaVersion: 1; pools: readonly PoolSnapshot[]; sources: readonly Readonly<{ id: string; tile: Tile; flowLPerMinute: number; quality: number; temperatureC: number; discovered: boolean }>[]; pipes: readonly Readonly<{ sourceId: string; poolId: string; tiles: readonly Tile[]; connected: boolean; flowLPerMinute: number }>[]; buckets: readonly Readonly<{ id: string; volumeL: number; capacityL: number }>[]; ledger: Readonly<Record<string, number>>; revision: number }
export interface BathSnapshot { schemaVersion: 1; poolId: PoolId; volumeL: number; capacityL: number; dirtyLoad: number; quality: number; guestIds: readonly string[] }
export interface EconomySnapshot { schemaVersion: 1; cashMon: number; lifetimeRevenueMon: number; expensesMon: number; unlocked: readonly string[]; staff: readonly Readonly<{ id: string; roleId: string; active: boolean }>[] }
