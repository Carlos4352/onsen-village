import { describe, expect, it } from 'vitest';
import { polygonArea, validatePoolPolygon } from './geometry';

describe('pool geometry', () => {
  it('accepts freeform rings and subtracts islands from usable area', () => {
    const ring = [{ x: 1, z: 1 }, { x: 3, z: 1 }, { x: 2.5, z: 2 }, { x: 1, z: 2 }];
    expect(validatePoolPolygon(ring, [[{ x: 1.5, z: 1.3 }, { x: 1.8, z: 1.3 }, { x: 1.8, z: 1.6 }, { x: 1.5, z: 1.6 }]], 8, 8)).toBeUndefined();
    expect(polygonArea(ring)).toBeCloseTo(1.75);
  });
  it('rejects self intersections and points outside the level', () => {
    expect(validatePoolPolygon([{ x: 1, z: 1 }, { x: 3, z: 3 }, { x: 1, z: 3 }, { x: 3, z: 1 }], [], 8, 8)).toBe('SELF_INTERSECTION');
    expect(validatePoolPolygon([{ x: -1, z: 1 }, { x: 2, z: 1 }, { x: 2, z: 2 }], [], 8, 8)).toBe('OUT_OF_BOUNDS');
  });
});
