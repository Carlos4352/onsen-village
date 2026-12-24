import type { BathSnapshot, PoolId, Result } from '../ports/types';
import { clamp, err, ok } from './types';

export interface BathState { id: PoolId; vertices: readonly Readonly<{ x: number; z: number }>[]; islands: readonly (readonly Readonly<{ x: number; z: number }>[])[]; areaM2: number; capacityL: number; volumeL: number; dirtyLoad: number; solidWaste: number; quality: number; lined: boolean; guestIds: string[] }
export type BathError = 'NO_POOL' | 'INVALID_AMOUNT';
export function cleanBath(pool: BathState | undefined, load: number): Result<{ removedLoad: number; quality: number }, BathError> {
  if (!pool) return err('NO_POOL');
  if (!Number.isFinite(load) || load < 0) return err('INVALID_AMOUNT');
  const removedLoad = Math.min(pool.dirtyLoad, load);
  pool.dirtyLoad -= removedLoad;
  if (load > 0 && pool.solidWaste > 0) pool.solidWaste = Math.max(0, pool.solidWaste - Math.floor(load));
  // Cleaning removes suspended waste; quality recovers proportionally, never above source quality cap.
  pool.quality = clamp(pool.quality + removedLoad, 0, 100);
  return ok({ removedLoad, quality: pool.quality });
}
export function addGuestUse(pool: BathState, guestId: string, minutes: number, contaminationPerGuestMinute: number): void {
  if (!Number.isFinite(minutes) || minutes <= 0) return;
  pool.dirtyLoad += minutes * contaminationPerGuestMinute;
  pool.quality = clamp(pool.quality - minutes * contaminationPerGuestMinute, 0, 100);
  if (!pool.guestIds.includes(guestId)) pool.guestIds.push(guestId);
}
export function bathSnapshot(pool: BathState): BathSnapshot {
  return { schemaVersion: 1, poolId: pool.id, waterL: pool.volumeL, capacityL: pool.capacityL, quality: pool.quality, wasteLoad: pool.dirtyLoad };
}
