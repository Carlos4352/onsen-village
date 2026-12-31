import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const init = readFileSync(new URL('./pointer-guard.js', import.meta.url), 'utf8');
const background = fileURLToPath(new URL('./test-background.py', import.meta.url));

export function checkOptions(args, env) {
  const unsafe = args.find(arg => /^(-c|--(?:config|headed|debug|ui|pause-on-error))/.test(arg));
  const remote = ['PWDEBUG', 'PW_TEST_REUSE_CONTEXT', 'PW_TEST_CONNECT_WS_ENDPOINT',
    'PW_TEST_CONNECT_HEADERS', 'PW_TEST_CONNECT_EXPOSE_NETWORK']
    .find(key => env[key]);
  if (unsafe || remote) throw Error('后台验收只支持本地无头模式，禁止 ' + (unsafe || remote));
}

export function assertBrowserIsolation() {
  checkOptions(process.argv.slice(2), process.env);
  if (process.platform !== 'win32') return;
  // Check the inherited desktop in a child of the actual runner. An environment
  // flag copied to a terminal on the input desktop is not proof of isolation.
  if (!process.env.BOR_TEST_SESSION) throw Error('请通过 python -X utf8 scripts/test-background.py 运行后台验收');
  execFileSync(process.env.BOR_TEST_PYTHON || 'python.exe', ['-X', 'utf8', background, '--verify'],
    { windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] });
}

export function browserOptions() {
  assertBrowserIsolation();
  const channel = process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined);
  const shell = channel === 'headless-shell';
  return {
    headless: true,
    channel: shell ? undefined : channel,
    args: ['--enable-unsafe-swiftshader', ...(shell ? ['--use-angle=swiftshader', '--enable-unsafe-webgpu'] : [])],
  };
}

// Called before handing a fresh context to a spec, an offline check or a capture.
// A failed init script can be silent in Playwright, so verify its effects too.
export async function protectContext(context) {
  if (context.pages().length) throw Error('页面已打开，拒绝事后安装指针保护');
  await context.addInitScript({ content: init });
  const probe = await context.newPage();
  try {
    const safe = await probe.evaluate(async () => {
      const guard = window.__ORCA_POINTER_GUARD__;
      if (guard?.mode !== 'simulated' || !guard.intact()) return false;
      const fixed = (object, key) => {
        const d = Object.getOwnPropertyDescriptor(object, key);
        return d?.writable === false && !d.configurable;
      };
      if (!['moveTo', 'moveBy', 'resizeTo', 'resizeBy', 'focus'].every(key => fixed(window, key)) ||
          !fixed(Element.prototype, 'requestPointerLock') || !fixed(Document.prototype, 'exitPointerLock') ||
          ('requestFullscreen' in Element.prototype && !fixed(Element.prototype, 'requestFullscreen'))) return false;
      const canvas = document.body.appendChild(document.createElement('canvas'));
      // An inherited simulator can dispatch events on the next task. Wait for
      // the lock event before asking for release so both states are observable.
      const events = [];
      let signal;
      const changed = () => {
        events.push(document.pointerLockElement);
        signal?.();
      };
      const transition = async run => {
        const observed = new Promise(resolve => { signal = resolve; });
        const timeout = setTimeout(signal, 2000);
        try { await run(); await observed; }
        finally { clearTimeout(timeout); }
      };
      document.addEventListener('pointerlockchange', changed);
      try {
        await transition(() => canvas.requestPointerLock());
        if (!guard.intact() || document.pointerLockElement !== canvas || events.length !== 1 || events[0] !== canvas) return false;
        await transition(() => document.exitPointerLock());
        return guard.intact() && document.pointerLockElement === null && events.length === 2 && events[1] === null;
      } finally {
        document.removeEventListener('pointerlockchange', changed);
        guard.release?.();
        canvas.remove();
      }
    });
    if (!safe) throw Error('空白页模拟指针锁自检失败，未打开测试页面');
  } finally {
    await probe.close();
  }
}

// Standalone tools use the same launch policy and context setup as Playwright Test.
export async function launchBrowser(extraArgs = []) {
  const options = browserOptions();
  const { chromium } = await import('@playwright/test');
  if (process.env.CHROME_PATH) {
    options.executablePath = process.env.CHROME_PATH;
    delete options.channel;
  }
  return chromium.launch({ ...options, args: [...options.args, ...extraArgs] });
}

export async function guardedPage(browser, options = {}) {
  const context = await browser.newContext({ screen: { width: 1366, height: 768 }, ...options });
  try {
    await protectContext(context);
    return await context.newPage();
  } catch (error) {
    await context.close();
    throw error;
  }
}
