import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const coast = new URL('./public/assets/coast/', import.meta.url);
const files = readdirSync(coast).filter(file => file.endsWith('-lod1.glb'));
const versions = Object.fromEntries(files.map(file => [
  file, createHash('sha256').update(readFileSync(new URL(file, coast))).digest('hex').slice(0, 12),
]));

export default defineConfig({
  base: './',
  define: { __COAST_GLB_VERSIONS__: JSON.stringify(versions) },
  plugins: [{
    name: 'coast-model-versions',
    // A model can be replaced in place during a running art preview.
    configureServer(server) {
      server.watcher.on('change', file => {
        if (files.some(name => fileURLToPath(new URL(name, coast)) === file)) void server.restart();
      });
    },
  }],
  server: { host: '127.0.0.1' },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'tests/**/*.test.ts'] },
});
