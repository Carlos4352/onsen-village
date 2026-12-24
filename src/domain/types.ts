import type { Result, Tile, Vec2 } from '../ports/types';
export type { Tile, Vec2, PoolId, Tick, DomainEvent as Event, BathSnapshot } from '../ports/types';
export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E extends string>(error: E): Result<never, E> => ({ ok: false, error });
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export interface BalanceConfig {
  schemaVersion: number;
  simulation: { tickMinutes: number; openingCash: number; startingInventory: { bucket: number } };
  terrain: { tileSizeM: number; surfaceHeightM: number; bedrockHeightM: number; digRateM3PerMinute: number; wallLeakBaseLPerM2PerMinute: number; linerLeakMultiplier: number; unlinedLeakMultiplier: number };
  spring: { detectRadiusTiles: number; discoveryDepthM: number; initialFlowLPerMinute: number; quality: number; temperatureC: number };
  water: { bucketCapacityL: number; poolTargetDepthM: number; poolMinimumGuestDepthM: number; evaporationLPerM2PerMinute: number; cleanWaterQuality: number; contaminationPerGuestMinute: number; manualDrainLPerMinute: number; drainDirtyLoadRemovalFraction: number };
  network: { pipeMaxFlowLPerMinute: number; pipeBuildCostMonPerTile: number; pipeLeakFractionPerTilePerMinute: number; pumpCostMon: number; pumpFlowLPerMinute: number };
  guests: { firstOrderMinute: number; arrivalIntervalMinutes: number; maxQueue: number; basePriceMon: number; bathDurationMinutes: number; minimumQuality: number; dirtyThreshold: number; serviceRatingMinimum: number; paymentOnCompletion: boolean };
  staff: { unlockMinuteByRevenue: number; hireCostMon: number; wageMonPerMinute: number; cleanerSkillLoadPerMinute: number; cleanerCleanLoadPerMinute: number; workerCarryCapacityL: number };
  economy: { maxDebtMon: number };
  progression: { stages: readonly { id: string; cashGateMon: number }[] };
}
export interface ItemConfig { schemaVersion: number; items: readonly Readonly<Record<string, unknown>>[] }
export interface StaffConfig { schemaVersion: number; roles: readonly Readonly<Record<string, unknown>>[] }
export interface ScenarioConfig { schemaVersion: number; firstOrder: Readonly<Record<string, unknown>>; starterPool: Readonly<Record<string, unknown>>; firstAutomation: Readonly<Record<string, unknown>>; reproducibleRun: Readonly<Record<string, unknown>> }
export interface GameConfig { balance: BalanceConfig; items: ItemConfig; staff: StaffConfig; scenario: ScenarioConfig }

export interface TerrainRules { width: number; depth: number; tileSizeM: number; surfaceHeightM: number; bedrockHeightM: number; digRateM3PerMinute: number; springTile: Tile; springDepthM: number; detectRadiusTiles: number }
export interface DigReport { soilM3: number; discoveredSpring: boolean; heightM: number }
export interface PoolGeometry { vertices: readonly Vec2[]; islands: readonly (readonly Vec2[])[]; areaM2: number; capacityL: number }
export interface TerrainSnapshot { schemaVersion: 1; width: number; height: number; depth: number; tileSizeM: number; heights: readonly number[]; elevationsM: readonly number[]; revision: number }
export interface PoolSnapshot { id: string; vertices: readonly Vec2[]; islands: readonly (readonly Vec2[])[]; volumeL: number; capacityL: number; quality: number }
export interface WaterSnapshot { schemaVersion: 1; pools: readonly PoolSnapshot[]; springFlowLPerMinute: number; cumulativeSpillL: number }
export type WaterLedger = Readonly<{ springDrawL: number; bucketInputL: number; pipeInputL: number; bucketOutputL: number; evaporationL: number; seepageL: number; pipeLeakL: number; spillL: number; drainedL: number; storedL: number }>;
