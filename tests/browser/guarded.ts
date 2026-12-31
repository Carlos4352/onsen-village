import { test as base } from '@playwright/test';
import { assertBrowserIsolation, protectContext } from '../../scripts/browser-guard.mjs';

export { expect, type Page, type Response } from '@playwright/test';

// Override the context fixture, not just the default page. Popups, child
// frames, reloads and additional context.newPage() calls inherit the guard.
export const test = base.extend<{}, { background: void }>({
  background: [async ({ headless, launchOptions, connectOptions }, use) => {
    assertBrowserIsolation();
    if (!headless || launchOptions.headless === false || connectOptions) {
      throw Error('测试进程只允许启动本地无头浏览器');
    }
    await use();
  }, { scope: 'worker', auto: true }],
  context: async ({ context }, use) => {
    await protectContext(context);
    await use(context);
  },
});
