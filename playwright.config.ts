import { defineConfig } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserOptions } from './scripts/browser-guard.mjs';

const launchOptions = browserOptions();
// Saving a report must never open a desktop browser, even on failure.
process.env.PLAYWRIGHT_HTML_OPEN = 'never';
// Refuse an unguarded spec before Playwright can launch a browser.
const directory = fileURLToPath(new URL('./tests/browser/', import.meta.url));
for (const name of readdirSync(directory, { recursive: true, encoding: 'utf8' })) {
  if (!name.endsWith('.ts') || name === 'guarded.ts') continue;
  const code = readFileSync(join(directory, name), 'utf8');
  const missing = name.endsWith('.spec.ts') && !/from\s+['"](?:\.\.?\/)+guarded['"]/.test(code);
  const direct = /['"](?:@playwright\/test|playwright(?:-core)?(?:\/test)?)['"]|\.newContext\s*\(|\bbrowser\.newPage\s*\(/;
  if (missing || direct.test(code)) {
    throw Error(name + ' 必须从 guarded 导入 test，并使用受保护的 page 或 context');
  }
}
const site = process.env.ONSEN_TEST_URL;
export default defineConfig({
  testDir: './tests/browser',
  testMatch: '**/*.spec.ts',
  timeout: 240_000,
  workers: 1,
  use: {
    baseURL: site ?? 'http://127.0.0.1:4197/',
    headless: true,
    // 默认虚拟尺寸。响应式用例只改目标页面的视口。
    contextOptions: { screen: { width: 1366, height: 768 } },
    viewport: { width: 1366, height: 768 },
    actionTimeout: 12000,
    navigationTimeout: 45000,
    channel: launchOptions.channel,
    launchOptions,
    screenshot: 'only-on-failure',
  },
  webServer: site ? undefined : {
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4197 --strictPort',
    url: 'http://127.0.0.1:4197/',
    reuseExistingServer: false,
    timeout: 60000,
  },
});
