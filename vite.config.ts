import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { coastModels, commitId, offlinePage } from './scripts/distribution.ts';

const root = fileURLToPath(new URL('./', import.meta.url));
const models = coastModels(root);
const versions = Object.fromEntries(models.map(({ file, version }) => [file, version]));

export default defineConfig({
  base: './',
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
    async generateBundle() {
      const commit = commitId(root);
      const emit = (fileName: string, source: string | Buffer) => this.emitFile({ type: 'asset', fileName, source });
      emit('开始游戏.html', readFileSync(new URL('./开始游戏.html', import.meta.url)));
      emit('version.json', JSON.stringify({ commit, models: versions }, null, 2) + '\n');
      emit('onsen.html', await offlinePage(root, commit, models));
    },
  }],
  server: { host: '127.0.0.1' },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'tests/**/*.test.ts'] },
});
