// Read only the public domain snapshots. No DOM, GL renderer or save storage.
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const raw = process.argv.slice(2);
if (raw.some(arg => !/^\d{1,10}$/.test(arg) || Number(arg) > 0xffffffff)) {
  throw Error('地图编号应为 0 到 4294967295 的整数');
}
const seeds = raw.length ? raw.map(Number) : [1, 7, 42];
const vite = await createServer({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  configFile: false, appType: 'custom', logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
const id = t => t.i + ',' + t.j;

async function inspect(prefix, name) {
  const { CoastSession } = await vite.ssrLoadModule(prefix + '/src/application/coastSession.ts');
  const { coastConfig } = await vite.ssrLoadModule(prefix + '/src/content/load.ts');
  for (const seed of seeds) {
    const session = new CoastSession(coastConfig, seed);
    const { grid, survey, dualTiles, relief } = session.view;
    const start = grid.at(session.position);
    const row = {
      地图: name, 编号: seed, 主格: grid.cells.length, 对偶格: dualTiles.length,
      站台: id(grid.station), 出生: id(start), 探泉区: survey.length,
    };
    if (relief) {
      const shapes = { flat: 0, ramp: 0, cut: 0 };
      for (const { id: tile } of grid.cells) shapes[relief.get(tile).kind]++;
      // Geometric reachability via full edges only. This is not guest routing.
      const queue = [grid.station], seen = new Set([id(grid.station)]);
      for (const tile of queue) {
        for (const next of grid.adjacent(tile)) {
          if (seen.has(id(next)) || !relief.canCross(tile, next)) continue;
          seen.add(id(next));
          queue.push(next);
        }
      }
      Object.assign(row, {
        平地: shapes.flat, 坡道: shapes.ramp, 斜切: shapes.cut,
        站台共边可达: seen.size, 可达探泉格: survey.filter(t => seen.has(id(t))).length,
      });
      if (seed === 1) {
        const { squareRows, squareColumns } = await vite.ssrLoadModule(prefix + '/src/domain/squareIsland.ts');
        const marks = new Set(survey.map(id));
        const symbol = t => {
          if (!grid.contains(t)) return ' ';
          if (id(t) === id(grid.station)) return 'S';
          if (id(t) === id(start)) return 'P';
          if (marks.has(id(t))) return '?';
          const f = relief.get(t);
          if (f.kind === 'ramp') return '^>v<'[f.turn];
          if (f.kind === 'cut') return f.turn % 2 ? '\\' : '/';
          return String(f.level);
        };
        console.log('叠翠岛 1 号 · 列 i 向右，行 j 向下，方向按世界坐标');
        console.log('   ' + Array.from({ length: squareColumns }, (_, i) => i % 10).join(''));
        for (let j = 0; j < squareRows; j++) {
          console.log(String(j).padStart(2) + ' ' +
            Array.from({ length: squareColumns }, (_, i) => symbol({ i, j })).join(''));
        }
      }
    }
    console.log(JSON.stringify(row));
  }
}
try {
  await inspect('', '潮见岛');
  await inspect('/square', '叠翠岛');
} finally {
  await vite.close();
}
