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
  const { coastConfig } = await vite.ssrLoadModule('/src/content/load.ts');
  for (const seed of seeds) {
    const gridConfig = { ...coastConfig.coast.grid, quality: 'pole-aware-v1' };
    const session = new CoastSession({ ...coastConfig, coast: { ...coastConfig.coast, grid: gridConfig } }, seed);
    const { grid, survey, dualTiles } = session.view;
    const start = grid.at(session.position);
    console.log(JSON.stringify({
      地图: '潮见岛', 编号: seed, 主格: grid.primal.cells.length, 对偶格: dualTiles.length,
      站台: id(grid.station), 出生: id(start), 探泉区: survey.length,
    }));
  }
} finally {
  await vite.close();
}
