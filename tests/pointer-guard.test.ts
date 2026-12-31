import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { checkOptions, protectContext } from '../scripts/browser-guard.mjs';

describe('后台浏览器入口', () => {
  it.each(['--headed', '--ui', '--ui-host=localhost', '--debug', '-c', '--config=other.ts'])(
    '拒绝 %s', arg => {
      expect(() => checkOptions([arg], {})).toThrow('本地无头');
    });
  it.each(['PWDEBUG', 'PW_TEST_CONNECT_WS_ENDPOINT', 'PW_TEST_CONNECT_HEADERS', 'PW_TEST_CONNECT_EXPOSE_NETWORK', 'PW_TEST_REUSE_CONTEXT'])(
    '拒绝 %s', key => {
      expect(() => checkOptions([], { [key]: '1' })).toThrow(key);
    });

  it.runIf(process.platform === 'win32')('直接启动或伪造会话都无法通过桌面校验', () => {
    for (const session of ['', 'BORtest-' + '0'.repeat(32)]) {
      const result = spawnSync(process.execPath, ['--input-type=module', '-e',
        "import { assertBrowserIsolation } from './scripts/browser-guard.mjs'; assertBrowserIsolation()"], {
        env: { ...process.env, BOR_TEST_SESSION: session, PYTHONIOENCODING: 'utf-8' },
        windowsHide: true, encoding: 'utf8',
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(session ? '后台桌面校验失败' : 'scripts/test-background.py');
    }
  });

  it('模拟锁定和释放从不调用宿主提供的原生接口', async () => {
    // A fake DOM makes even an accidental call to the original API observable
    // without connecting to a browser or a physical mouse.
    const native = vi.fn();
    class Document extends EventTarget {
      get pointerLockElement(): unknown { return native(); }
      exitPointerLock() { native(); }
    }
    const document = new Document();
    class Element {
      ownerDocument = document;
      isConnected = true;
      requestPointerLock() { native(); }
    }
    const window = new EventTarget();
    runInNewContext(readFileSync('scripts/pointer-guard.js', 'utf8'), {
      window, document, Element, Document, Event, queueMicrotask,
      MutationObserver: class { observe() {} },
    });
    const canvas = new Element();
    await canvas.requestPointerLock();
    expect(document.pointerLockElement).toBe(canvas);
    document.exitPointerLock();
    expect(document.pointerLockElement).toBeNull();
    expect(native).not.toHaveBeenCalled();
  });

  it('空白页验证失败时关掉探针，不继续打开业务页', async () => {
    const close = vi.fn();
    const context = {
      pages: () => [], addInitScript: vi.fn(),
      newPage: vi.fn(async () => ({ evaluate: async () => false, close })),
    };
    await expect(protectContext(context as unknown as Parameters<typeof protectContext>[0]))
      .rejects.toThrow('空白页模拟指针锁自检失败');
    expect(context.addInitScript).toHaveBeenCalledBefore(context.newPage);
    expect(context.newPage).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledOnce();
  });

  it('宿主已安装异步模拟器时，保留模拟器并补齐窗口保护，逐次核验锁定和释放', async () => {
    let locked: unknown = null;
    const native = vi.fn(), remove = vi.fn(), close = vi.fn();
    class Document extends EventTarget {
      body = { appendChild: (el: Element) => el };
      createElement() { return new Element(); }
      get pointerLockElement() { return locked; }
    }
    const document = new Document();
    const observed: unknown[] = [];
    const change = (next: unknown) => {
      locked = next;
      setTimeout(() => {
        observed.push(locked);
        document.dispatchEvent(new Event('pointerlockchange'));
      }, 0);
    };
    class Element {
      remove = remove;
      requestFullscreen() { native(); }
    }
    Object.defineProperty(Element.prototype, 'requestPointerLock', { value() { change(this); } });
    Object.defineProperty(Document.prototype, 'exitPointerLock', { value() { change(null); } });
    const guard = { mode: 'simulated', intact: () => true, release: vi.fn() };
    const window = { __ORCA_POINTER_GUARD__: guard, focus: native };
    const env = { window, document, Document, Element, setTimeout, clearTimeout, DOMException };
    const context = {
      pages: () => [],
      addInitScript: ({ content }: { content: string }) => runInNewContext(content, env),
      newPage: async () => ({
        evaluate: (fn: () => Promise<boolean>) => runInNewContext('(' + fn.toString() + ')()', env),
        close,
      }),
    };
    await protectContext(context as unknown as Parameters<typeof protectContext>[0]);
    expect(window.__ORCA_POINTER_GUARD__).toBe(guard);
    expect(observed).toEqual([expect.any(Element), null]);
    window.focus();
    await expect(new Element().requestFullscreen()).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(native).not.toHaveBeenCalled();
    expect(guard.release).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });

  it('已有页面时不允许补装保护', async () => {
    const context = { pages: () => [{}] };
    await expect(protectContext(context as unknown as Parameters<typeof protectContext>[0]))
      .rejects.toThrow('页面已打开');
  });

  it('全部浏览器用例和独立验收工具都走公共入口', () => {
    const read = (file: string) => readFileSync(file, 'utf8');
    expect(JSON.parse(read('package.json')).scripts['test:e2e']).toContain('scripts/test-browser.mjs');
    for (const name of readdirSync('tests/browser', { recursive: true, encoding: 'utf8' })) {
      if (name.endsWith('.spec.ts')) {
        expect(read(join('tests/browser', name)), name).toMatch(/from ['"].*\/guarded['"]/);
      }
    }
    for (const root of ['scripts', 'docs', 'tests']) {
      for (const name of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
        if (!/\.[cm]?[jt]s$/.test(name) || (root === 'scripts' && name === 'browser-guard.mjs')) continue;
        expect(read(join(root, name)), name).not.toMatch(
          /\b(?:chromium|firefox|webkit)\.(?:launch|connect)\w*\s*\(|\bbrowser\.new(?:Page|Context)\s*\(/);
      }
    }
  });
});
