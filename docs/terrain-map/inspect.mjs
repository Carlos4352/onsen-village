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

try {
  const { CoastSession } = await vite.ssrLoadModule('/src/application/coastSession.ts');
  const { terraceConfig } = await vite.ssrLoadModule('/src/content/load.ts');
  for (const seed of seeds) {
    const session = new CoastSession(terraceConfig, seed);
    const { grid, survey, dualTiles, elevations } = session.view;
    const start = grid.at(session.position);
    console.log(JSON.stringify({
      地图: '潮见岛', 编号: seed, 主格: grid.primal.cells.length, 对偶格: dualTiles.length,
      站台: id(grid.station), 出生: id(start), 探泉区: survey.length,
      最低米: Math.min(...elevations), 最高米: Math.max(...elevations),
      高度层数: new Set(elevations).size, 高地格数: elevations.filter(y=>y>0).length,
    }));
  }
} finally {
  await vite.close();
}
