import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { coastModels, commitId, offlinePage, packagedLauncher, squarePage, webEntry } from './scripts/distribution.ts';

const root = fileURLToPath(new URL('./', import.meta.url));
const models = coastModels(root);
const versions = Object.fromEntries(models.map(({ file, version }) => [file, version]));

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: { coast: join(root, 'index.html'), square: join(root, 'square/index.html') },
    },
  },
  define: { __COAST_GLB_SOURCES__: JSON.stringify(versions) },
  plugins: [{
    name: 'coast-model-versions',
    // A model can be replaced in place during a running art preview.
    configureServer(server) {
      server.watcher.on('change', file => {
        if (models.some(model => model.path === file)) void server.restart();
      });
    },
  }, {
    name: 'onsen-distribution',
    apply: 'build',
    transformIndexHtml: webEntry,
    async generateBundle() {
      const commit = commitId(root);
      const emit = (fileName: string, source: string | Buffer) => this.emitFile({ type: 'asset', fileName, source });
      emit('开始游戏.html', packagedLauncher(root));
      emit('version.json', JSON.stringify({ commit, models: versions }, null, 2) + '\n');
      const page=await offlinePage(root, commit, models);
      emit('onsen.html', page);
      emit('square.html', squarePage(page));
    },
  }],
  server: { host: '127.0.0.1' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts', 'square/src/**/*.test.ts', 'square/tests/**/*.test.ts'],
    // Three.js imports in each worker compete with the 100-island geometry sweep.
    // Bound concurrency while preserving the test's full coverage and timeout.
    maxWorkers: Math.max(1, Math.min(4, availableParallelism()-1)),
  },
});
