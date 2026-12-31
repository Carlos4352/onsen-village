import { expect, test, type Page } from './guarded';

declare global {
  interface Window {
    readonly __ORCA_POINTER_GUARD__?: { mode: string; intact(): boolean };
  }
}

async function lock(page: Page) {
  await page.evaluate(async () => {
    const guard = window.__ORCA_POINTER_GUARD__;
    if (guard?.mode !== 'simulated' || !guard.intact()) throw Error('未安装模拟指针锁');
    const target = document.body.appendChild(document.createElement('canvas'));
    await target.requestPointerLock({ unadjustedMovement: true });
    if (document.pointerLockElement !== target) throw Error('模拟锁定未生效');
  });
}

test('模拟指针锁随 Escape、失焦、移除目标和页面退出释放', async ({ page }) => {
  for (const reason of ['Escape', 'blur', 'remove', 'pagehide']) {
    await lock(page);
    if (reason === 'Escape') await page.keyboard.press('Escape');
    else await page.evaluate(event => {
      if (event === 'remove') document.pointerLockElement?.remove();
      else window.dispatchEvent(new Event(event));
    }, reason);
    expect(await page.evaluate(() => document.pointerLockElement === null)).toBe(true);
  }
  expect(await page.evaluate(() => {
    const request = Object.getOwnPropertyDescriptor(Element.prototype, 'requestPointerLock');
    return [request?.writable, request?.configurable, window.__ORCA_POINTER_GUARD__?.intact()];
  })).toEqual([false, false, true]);
});

test('保护先于页面脚本执行，覆盖刷新、子框架和同一上下文中的新页', async ({ page, context }) => {
  const html = '<body><script>document.body.id = window.__ORCA_POINTER_GUARD__?.intact() ? "safe" : "unsafe"</script>';
  await page.goto('data:text/html,' + encodeURIComponent(html));
  await expect(page.locator('body')).toHaveId('safe');
  await lock(page);
  await page.reload();
  await expect(page.locator('body')).toHaveId('safe');
  expect(await page.evaluate(() => document.pointerLockElement === null)).toBe(true);
  await page.evaluate(srcdoc => {
    const child = document.createElement('iframe');
    child.srcdoc = srcdoc;
    document.body.appendChild(child);
  }, html);
  await expect(page.frameLocator('iframe').locator('body')).toHaveId('safe');
  const other = await context.newPage();
  await lock(other);
  expect(await page.evaluate(() => document.pointerLockElement === null)).toBe(true);
  await other.close();
});

test('只改变指定页的虚拟视口，页面不能搬动、缩放窗口或请求全屏', async ({ page, context }) => {
  const reference = await context.newPage();
  await page.setViewportSize({ width: 823, height: 513 });
  expect(await page.evaluate(async () => {
    const guard = window.__ORCA_POINTER_GUARD__;
    if (guard?.mode !== 'simulated' || !guard.intact()) throw Error('未安装窗口保护');
    const blocked = ['moveTo', 'moveBy', 'resizeTo', 'resizeBy', 'focus'].every(key =>
      Object.getOwnPropertyDescriptor(window, key)?.writable === false);
    const fullscreen = Object.getOwnPropertyDescriptor(Element.prototype, 'requestFullscreen');
    return [innerWidth, innerHeight, blocked, fullscreen?.writable];
  })).toEqual([823, 513, true, false]);
  expect(await reference.evaluate(() => [innerWidth, innerHeight, screen.width, screen.height]))
    .toEqual([1366, 768, 1366, 768]);
  await reference.close();
});
