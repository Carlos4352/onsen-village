import { defineConfig } from '@playwright/test';

const site = process.env.ONSEN_TEST_URL;
export default defineConfig({
  testDir: './tests/browser',
  testMatch: '**/*.spec.ts',
  timeout: 240_000,
  workers: 1,
  use: {
    baseURL: site ?? 'http://127.0.0.1:4197/',
    headless: true,
    // 固定虚拟屏幕。响应式用例只改页面视口。
    contextOptions: { screen: { width: 1366, height: 768 } },
    viewport: { width: 1366, height: 768 },
    actionTimeout: 12000,
    navigationTimeout: 45000,
    channel: process.env.BROWSER_CHANNEL || undefined,
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
    screenshot: 'only-on-failure',
  },
  webServer: site ? undefined : {
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4197 --strictPort',
    url: 'http://127.0.0.1:4197/',
    reuseExistingServer: false,
    timeout: 60000,
  },
});
