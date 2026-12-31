import type { Tile } from '../ports/types';
import type { Result } from '../ports/types';
import { ok, err, type TerrainSnapshot } from './types';

export type TerrainError = 'OUT_OF_BOUNDS' | 'BEDROCK' | 'INVALID_DEPTH' | 'NO_SOIL';
export interface TerrainRules { width: number; depth: number; tileSizeM: number; surfaceHeightM: number; bedrockHeightM: number; digRateM3PerMinute: number; springTile?: Tile; springDepthM: number; detectRadiusTiles: number }
export interface DigReport { soilM3: number; discoveredSpring: boolean; heightM: number }

/** Mutable domain aggregate; callers receive copied, serializable snapshots only. */
export class Terrain {
  private readonly heights: number[];
  private readonly found = new Set<number>();
  private revision = 0;
  constructor(readonly rules: TerrainRules) { this.heights = Array(rules.width * rules.depth).fill(rules.surfaceHeightM); }
  /** One-row dual grids use append-only parcel IDs. No existing cell is reindexed. */
  extend(width:number){
    if(this.rules.depth!==1||width<=this.rules.width||!Number.isSafeInteger(width))throw Error('扩建地格数量无效');
    this.heights.push(...Array<number>(width-this.rules.width).fill(this.rules.surfaceHeightM));
    this.rules.width=width;this.revision++;
  }
  private index(t: Tile): number { return t.j * this.rules.width + t.i; }
  contains(t: Tile): boolean { return Number.isInteger(t.i) && Number.isInteger(t.j) && t.i >= 0 && t.j >= 0 && t.i < this.rules.width && t.j < this.rules.depth; }
  heightAt(t: Tile): number | undefined { return this.contains(t) ? this.heights[this.index(t)] : undefined; }
  dig(tile: Tile, depthM: number): Result<DigReport, TerrainError> {
    if (!this.contains(tile)) return err('OUT_OF_BOUNDS');
    if (!Number.isFinite(depthM) || depthM <= 0) return err('INVALID_DEPTH');
    const idx = this.index(tile), old = this.heights[idx]!, next = old - Math.min(depthM, this.rules.digRateM3PerMinute);
    if (next < this.rules.bedrockHeightM - 1e-9) return err('BEDROCK');
    this.heights[idx] = next; this.revision++;
    // A survey supplies its own identification and opening commands.
    // With no automatic target even a bedrock cut is only an excavation.
    const target = this.rules.springTile;
    const discoveredSpring = !!target && Math.hypot(tile.i-target.i,tile.j-target.j) <= this.rules.detectRadiusTiles
      && next <= this.rules.springDepthM && !this.found.has(idx);
    if (discoveredSpring) this.found.add(idx);
    return ok({ soilM3: (old - next) * this.rules.tileSizeM ** 2, discoveredSpring, heightM: next });
  }
  restore(tile: Tile, volumeM3: number): Result<{ restoredM3: number }, TerrainError> {
    if (!this.contains(tile)) return err('OUT_OF_BOUNDS');
    if (!Number.isFinite(volumeM3) || volumeM3 <= 0) return err('NO_SOIL');
    const idx = this.index(tile), old = this.heights[idx]!, max = this.rules.surfaceHeightM, delta = Math.min(volumeM3 / this.rules.tileSizeM ** 2, max - old);
    if (delta <= 0) return err('NO_SOIL');
    this.heights[idx] = old + delta; this.revision++;
    return ok({ restoredM3: delta * this.rules.tileSizeM ** 2 });
  }
  snapshot(): TerrainSnapshot { const heights = [...this.heights]; return { schemaVersion: 1, width: this.rules.width, height: this.rules.depth, depth: this.rules.depth, tileSizeM: this.rules.tileSizeM, heights, elevationsM: [...heights], revision: this.revision }; }
  discoveredSpringTiles(): readonly Tile[] { return [...this.found].map(i => ({ i: i % this.rules.width, j: Math.floor(i / this.rules.width) })); }
}
