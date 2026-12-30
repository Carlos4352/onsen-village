import type { Vec2 } from '../ports/types';

export type PolygonError = 'SELF_INTERSECTION' | 'OUT_OF_BOUNDS' | 'TOO_NARROW' | 'ISLAND_OVERLAP' | 'INVALID_POLYGON';
const EPS = 1e-9;
const cross = (a: Vec2, b: Vec2, c: Vec2) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
const onSegment = (a: Vec2, b: Vec2, p: Vec2) => Math.abs(cross(a, b, p)) < EPS && p.x >= Math.min(a.x, b.x) - EPS && p.x <= Math.max(a.x, b.x) + EPS && p.z >= Math.min(a.z, b.z) - EPS && p.z <= Math.max(a.z, b.z) + EPS;
export function intersects(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const abC = cross(a, b, c), abD = cross(a, b, d), cdA = cross(c, d, a), cdB = cross(c, d, b);
  return ((abC > EPS && abD < -EPS) || (abC < -EPS && abD > EPS)) && ((cdA > EPS && cdB < -EPS) || (cdA < -EPS && cdB > EPS)) || onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b);
}
export function polygonArea(vertices: readonly Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < vertices.length; i++) { const a = vertices[i]!, b = vertices[(i + 1) % vertices.length]!; sum += a.x * b.z - b.x * a.z; }
  return Math.abs(sum) / 2;
}
export function pointInPolygon(p: Vec2, vertices: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const a = vertices[i]!, b = vertices[j]!;
    if (onSegment(a, b, p)) return true;
    if ((a.z > p.z) !== (b.z > p.z) && p.x < (b.x - a.x) * (p.z - a.z) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}
export function validatePoolPolygon(vertices: readonly Vec2[], islands: readonly (readonly Vec2[])[], widthM: number, depthM: number): PolygonError | undefined {
  if (vertices.length < 3 || vertices.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.z))) return 'INVALID_POLYGON';
  if (vertices.some(p => p.x < 0 || p.z < 0 || p.x > widthM || p.z > depthM)) return 'OUT_OF_BOUNDS';
  for (let i = 0; i < vertices.length; i++) for (let j = i + 1; j < vertices.length; j++) {
    if (j === i || j === i + 1 || (i === 0 && j === vertices.length - 1)) continue;
    if (intersects(vertices[i]!, vertices[(i + 1) % vertices.length]!, vertices[j]!, vertices[(j + 1) % vertices.length]!)) return 'SELF_INTERSECTION';
  }
  if (polygonArea(vertices) < 1) return 'INVALID_POLYGON';
  if (vertices.some((p, i) => Math.hypot(p.x - vertices[(i + 1) % vertices.length]!.x, p.z - vertices[(i + 1) % vertices.length]!.z) < 0.25)) return 'TOO_NARROW';
  for (const island of islands) {
    if (island.length < 3 || island.some(p => !pointInPolygon(p, vertices))) return 'ISLAND_OVERLAP';
    for (let i = 0; i < island.length; i++) {
      const a = island[i]!, b = island[(i + 1) % island.length]!;
      if (!pointInPolygon({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, vertices)) return 'ISLAND_OVERLAP';
      for (let j = i + 1; j < island.length; j++) {
        if (j === i + 1 || (i === 0 && j === island.length - 1)) continue;
        if (intersects(a, b, island[j]!, island[(j + 1) % island.length]!)) return 'ISLAND_OVERLAP';
      }
    }
  }
  return undefined;
}
