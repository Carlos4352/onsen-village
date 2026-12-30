import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import type { ViteDevServer } from 'vite';
import { defineConfig } from 'vitest/config';
import { coastModels, commitId, offlinePage, packagedLauncher, webEntry } from './scripts/distribution.ts';
import { springLabPage } from './scripts/build-spring-lab.ts';

const root = fileURLToPath(new URL('./', import.meta.url));
const models = coastModels(root);
const versions = Object.fromEntries(models.map(({ file, version }) => [file, version]));

// Keep bookmarks working without serving the archived island's HTML entry.
function redirectArchivedEntry({ middlewares }: Pick<ViteDevServer, 'middlewares'>) {
  middlewares.use((request, response, next) => {
    const archived = request.url?.match(/^\/square(?:\.html|\/(?:index\.html)?)?(\?.*)?$/i);
    if (!archived) return next();
    response.writeHead(302, { Location: '/' + (archived[1] ?? '') }).end();
  });
}

export default defineConfig({
  base: './',
  optimizeDeps: { entries: ['index.html'] },
  define: { __COAST_GLB_SOURCES__: JSON.stringify(versions) },
  plugins: [{
    name: 'onsen-entry-redirect',
    configureServer: redirectArchivedEntry,
    configurePreviewServer: redirectArchivedEntry,
  }, {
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
      emit('spring.html',await springLabPage());
      emit('version.json', JSON.stringify({ commit, models: versions }, null, 2) + '\n');
      emit('onsen.html', await offlinePage(root, commit, models));
    },
  }],
  server: { host: '127.0.0.1', watch: { ignored: ['**/square/**'] } },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    // Three.js imports in each worker compete with the 100-island geometry sweep.
    // Bound concurrency while preserving the test's full coverage and timeout.
    maxWorkers: Math.max(1, Math.min(4, availableParallelism()-1)),
  },
});
