import { crossing, type GridCell, type IslandGrid } from '../../domain/quadGrid';
import type { Vec2 } from '../../domain/types';

export type Point = {x: number; y: number};
export const at = (p: Point) => p.x.toFixed(2)+' '+p.y.toFixed(2);
export const distance = (a: Point, b: Point) => Math.hypot(a.x-b.x, a.y-b.y);
export function mix(a: Point, b: Point, amount: number): Point {
  return {x: a.x+(b.x-a.x)*amount, y: a.y+(b.y-a.y)*amount};
}

/** Preserve the clear straight sections that distinguish a corner from a bend. */
export function edgePath(points: readonly Point[], radius: number, closed = true) {
  if (!points.length) return '';
  let d = '';
  for (const [i, p] of points.entries()) {
    if (!closed && (i === 0 || i === points.length-1)) {
      d += (i ? 'L' : 'M')+at(p);
      continue;
    }
    const prev = points[(i-1+points.length)%points.length];
    const next = points[(i+1)%points.length];
    const cut = (to: Point) => mix(p, to, Math.min(.43, radius / Math.max(.01,distance(p,to))));
    d += (i ? 'L' : 'M')+at(cut(prev))+'Q'+at(p)+' '+at(cut(next));
  }
  return d+(closed ? 'Z' : '');
}

/** Surface outlines can be disconnected or touch diagonally after a refill.
 * Follow exposed half-edges. At a pinch, close each parcel on its own side.
 * No gameplay connectivity or island ID arithmetic is inferred here. */
function outlines(cells: readonly GridCell[]) {
  type Edge = {start: number; end: number; point: Vec2; cell: GridCell};
  const ids = new Set(cells.map(q => q.id.i));
  const from = new Map<number, Edge[]>(), edges = new Set<Edge>();
  for (const cell of cells) cell.sides.forEach((tile,i) => {
    if (tile && ids.has(tile.i)) return;
    const start = cell.indices[i], end = cell.indices[(i+1)%cell.indices.length];
    const edge = {start, end, point: cell.points[i], cell};
    edges.add(edge);
    if (!from.has(start)) from.set(start, []);
    from.get(start)!.push(edge);
  });
  const loops: Vec2[][] = [];
  for (const first of edges) {
    const ring: Vec2[] = [];
    let edge = first;
    while (edges.delete(edge)) {
      ring.push(edge.point);
      const options = from.get(edge.end)!;
      edge = options.find(e => e.cell === edge.cell) ?? options[0];
      if (edge === first) break;
    }
    loops.push(ring);
  }
  return loops;
}

export class FieldMap {
  readonly scale: number;
  readonly unit: number;
  private readonly focus: Vec2;
  private readonly center: Point;
  constructor(readonly grid: IslandGrid, readonly width: number, readonly height: number,
              frame: readonly number[], readonly overview: boolean) {
    const points = frame.flatMap(id => grid.cell({i:id, j:0}).points);
    const xs = points.map(p=>p.x), zs = points.map(p=>p.z);
    const x1 = Math.min(...xs), x2 = Math.max(...xs), z1 = Math.min(...zs), z2 = Math.max(...zs);
    this.focus = frame.length===1 ? this.cell(frame[0]).center : {x: (x1+x2)/2, z: (z1+z2)/2};
    // Keep room for steam and the bottom caption even on a phone.
    const caption = width < 520 ? 68 : 66;
    this.center = {x: width/2, y: (height-caption)/2+(frame.length===1?24:12)};
    this.scale = Math.min((width*.89)/(x2-x1+.48), ((height-caption)*.91)/((z2-z1)*.86+.56));
    this.unit = Math.min(1.6, Math.max(.65, this.scale/120));
  }
  screen = (p: Vec2): Point => ({
    x: this.center.x+(p.x-this.focus.x)*this.scale,
    y: this.center.y+(this.focus.z-p.z)*this.scale*.86,
  });
  pick(p: Point) {
    return this.grid.at({x:this.focus.x+(p.x-this.center.x)/this.scale,
      z:this.focus.z-(p.y-this.center.y)/(this.scale*.86)});
  }
  cell(id: number) { return this.grid.cell({i:id, j:0}); }
  site(id: number) { return this.screen(this.cell(id).center); }
  joint(id: number, neighbor: number) {
    const q = this.cell(id);
    const i = q.sides.findIndex(side => side?.i === neighbor);
    if (i < 0) throw Error('岩层线索必须沿真实共边绘制');
    return this.screen(crossing(q, i));
  }
  region(ids: readonly number[], radius = 15) {
    return outlines(ids.map(id => this.cell(id))).map(points =>
      edgePath(points.map(this.screen), radius*this.unit)).join('');
  }
  tile(id: number) {
    return edgePath(this.cell(id).points.map(this.screen), 10*this.unit);
  }
  /** Scale caps by the nearest segment, so a small triangle does not
   * obscure a groove or a neighbouring white seam. */
  radius(id: number) {
    const p = this.site(id), points = this.cell(id).points.map(this.screen);
    return Math.min(...points.map((a,i) => {
      const b = points[(i+1)%points.length];
      const t = ((p.x-a.x)*(b.x-a.x)+(p.y-a.y)*(b.y-a.y)) / Math.max(.01,distance(a,b)**2);
      return distance(p,mix(a,b,Math.max(0,Math.min(1,t))));
    }));
  }
}
