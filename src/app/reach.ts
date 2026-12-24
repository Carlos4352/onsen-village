import { content } from '../content/load';
import type { GameCommand, Tile, Vec2 } from '../ports/types';
import { spring, type GameApp } from './app';

export const interactionRangeM = content.balance.player.interactionRangeM;
type Pose = Vec2 & { readonly yaw: number };
const center = ({i, j}: Tile) => ({x: i + .5, z: j + .5});
const directions = ['↑ 前方 W', '↗ 右前 WD', '→ 右侧 D', '↘ 右后 SD', '↓ 后方 S', '↙ 左后 SA', '← 左侧 A', '↖ 左前 WA'];

/** Project onto actual shore segments, including short sides and concave corners. */
export function nearestBank(from: Vec2, vertices: readonly Vec2[]) {
  let nearest: Vec2 | undefined, best = Infinity;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i], b = vertices[(i + 1) % vertices.length];
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((from.x - a.x)*dx + (from.z - a.z)*dz) / (dx*dx + dz*dz || 1)));
    const point = {x: a.x + t*dx, z: a.z + t*dz};
    const distance = Math.hypot(from.x - point.x, from.z - point.z);
    if (distance < best) { nearest = point; best = distance; }
  }
  return nearest;
}

export function reachTo(pose: Pose, target: Vec2, previousDirection?: string) {
  const dx = target.x - pose.x, dz = target.z - pose.z;
  const distance = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, -dz) + pose.yaw;
  // A small overlap between adjacent sectors keeps the cue from flickering between W and WA.
  const previous = directions.indexOf(previousDirection ?? '');
  const keepPrevious = previous >= 0 && Math.cos(angle - previous * Math.PI / 4) >= Math.cos(Math.PI / 6);
  const direction = directions[keepPrevious ? previous : (Math.round(angle * 4 / Math.PI) % 8 + 8) % 8];
  return {target, distance, direction, allowed: distance <= interactionRangeM + 1e-9};
}

/** Live labor is checked once at the runtime boundary. Historic saves replay accepted commands. */
export function laborReach(app: GameApp, command?: GameCommand, previousDirection?: string) {
  if (!command) return;
  let point: Vec2 | undefined;
  switch (command.type) {
    case 'Dig':
    case 'PlaceDecoration': point = center(command.tile); break;
    case 'FillBucket': point = center(spring); break;
    case 'CreatePool': point = nearestBank(app.pose, command.vertices); break;
    case 'Clean':
    case 'Pour':
    case 'ConnectPipe': {
      const pool = app.simulation.getPool(command.poolId);
      if (pool) point = nearestBank(app.pose, pool.vertices);
      break;
    }
    default: return;
  }
  return point && reachTo(app.pose, point, previousDirection);
}
