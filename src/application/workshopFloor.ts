import {cross, dot, gap, offset, sub} from '../domain/quadGrid';
import {key} from '../domain/tilemap';
import type {Vec2} from '../domain/types';
import type {Station} from '../domain/workshop';
import {approach, walkable, type CoastSession} from './coastSession';

export type Place = {id: Station; x: number; z: number; yaw: number};
const front = (p: Place) => ({x: Math.sin(p.yaw), z: Math.cos(p.yaw)});

// 把地格四角转到桌面坐标系。只要投影范围与桌脚重叠，就把这格留给工位。
function occupied(points: readonly Vec2[], p: Place) {
  const n = front(p), corners = points.map(v => sub(v, p));
  const x = corners.map(v => cross(v, n)), z = corners.map(v => dot(v, n));
  const w = p.id === 'garden' ? 1.25 : .8, d = p.id === 'garden' ? .55 : .5;
  return Math.min(...x) < w && Math.max(...x) > -w && Math.min(...z) < d && Math.max(...z) > -d;
}

export class WorkshopFloor {
  private readonly reserved = new Set<string>();
  private readonly edges: [Vec2, Vec2][] = [];
  private readonly allowed: ReturnType<typeof walkable>;

  constructor(private app: CoastSession, private layout: readonly Place[]) {
    for (const q of app.view.grid.cells) {
      if (layout.some(p => occupied(q.points, p))) this.reserved.add(key(q.id));
    }
    this.allowed = walkable(app.view, this.reserved);
    for (const q of app.view.grid.cells) if (this.allowed(q.id)) {
      if (!q.sides.some(this.allowed)) { this.reserved.add(key(q.id)); continue; }
      q.sides.forEach((t, i) => {
        if (!this.allowed(t)) this.edges.push([q.points[i], q.points[(i + 1) % 4]]);
      });
    }
  }

  // 共边左侧为可走地面。检查整段是否穿出边界，避免不同步长漏过桌角。
  private clear(to: Vec2) {
    if (!this.allowed(this.app.view.grid.at(to))) return false;
    const from = this.app.position, line = sub(to, from);
    return !this.edges.some(([a, b]) => {
      const edge = sub(b, a);
      return cross(edge, sub(from, a)) >= 0 && cross(edge, sub(to, a)) < 0 &&
        cross(line, sub(a, from)) * cross(line, sub(b, from)) <= 0;
    });
  }

  move(x: number, z: number) {
    return this.clear({x, z}) && this.app.move(x, z);
  }

  path(id: Station): Vec2[] | undefined {
    const place = this.layout.find(p => p.id === id);
    if (!place) return;
    const stand = offset(place, front(place), 1.6);
    if (this.clear(stand)) return [stand];
    const {view, position} = this.app, goal = view.grid.at(stand);
    if (!goal || !this.allowed(goal)) return;
    const path = approach(view, position, goal, 0, this.reserved);
    if (path) return [...path, stand];
  }

  facing(yaw: number): Station | undefined {
    if (!this.allowed(this.app.view.grid.at(this.app.position))) return;
    const gaze = {x: Math.sin(yaw), z: -Math.cos(yaw)};
    let closest: Station | undefined, score = .75;
    for (const p of this.layout) {
      const d = sub(this.app.position, p), r = gap(this.app.position, p);
      if (!r || r > this.app.reach || dot(d, front(p)) < .65 * r) continue;
      const alignment = -dot(d, gaze) / r;
      if (alignment > score) { closest = p.id; score = alignment; }
    }
    return closest;
  }
}
