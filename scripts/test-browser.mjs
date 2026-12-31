// Shared CLI for npm, the Windows desktop helper and standalone checks.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertBrowserIsolation, checkOptions } from './browser-guard.mjs';

const args = process.argv.slice(2);
const root = fileURLToPath(new URL('../', import.meta.url));
const tools = {
  '--album': 'docs/gameplay/workshop-3d/check.mjs',
  '--capture': 'docs/art-assets/archive/capture.mjs',
  '--trees': 'docs/art-assets/archive/bake/trees-check.mjs',
  '--props': 'docs/art-assets/archive/bake/props_review.mjs',
  '--furniture': 'docs/art-assets/archive/bake/furniture-preview.mjs',
};

function run(exe, command) {
  const result = spawnSync(exe, command, { cwd: root, stdio: 'inherit', windowsHide: true });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

checkOptions(args, process.env);
if (process.platform === 'win32' && !process.env.BOR_TEST_SESSION) {
  run('python.exe', ['-X', 'utf8', 'scripts/test-background.py', ...args]);
} else {
  assertBrowserIsolation();
  const task = Object.hasOwn(tools, args[0]) ? [tools[args[0]], ...args.slice(1)]
    : ['node_modules/@playwright/test/cli.js', 'test', '--reporter=line', ...args];
  run(process.execPath, task);
}
