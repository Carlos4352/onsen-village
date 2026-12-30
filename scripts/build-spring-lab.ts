import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

// Use the playable development page as the only entry. A detached copy
// must not need the dev server, models or the player's game storage.
const root = fileURLToPath(new URL('../', import.meta.url));
export async function springLabPage(): Promise<string> {
  const out = await build({
    root: join(root, 'src/app/springLab'),
    configFile: false,
    publicDir: false,
    base: './',
    logLevel: 'error',
    build: {
      write: false,
      cssCodeSplit: false,
      modulePreload: false,
      assetsInlineLimit: () => true,
      rollupOptions: {output: {inlineDynamicImports: true}},
    },
  });
  if (!('output' in out)) throw Error('探泉试玩需要单一入口');
  const page = out.output.find(f => f.fileName === 'index.html');
  const js = out.output.find(f => f.type === 'chunk' && f.isEntry);
  const css = out.output.find(f => f.fileName.endsWith('.css'));
  if (out.output.length !== 3 || page?.type !== 'asset' || js?.type !== 'chunk'
      || js.imports.length || js.dynamicImports.length || css?.type !== 'asset') {
    throw Error('探泉试玩存在未内嵌的文件');
  }
  const html = page.source.toString()
    .replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/, (tag, path) =>
      path === './'+js.fileName ? '<script type="module">'+js.code.replace(/<\/script/gi, '<\\/script')+'</script>' : tag)
    .replace(/<link\b[^>]*\bhref="([^"]+\.css)"[^>]*>/, (tag, path) =>
      path === './'+css.fileName ? '<style>'+css.source.toString().replace(/<\/style/gi, '<\\/style')+'</style>' : tag);
  if (!html.includes('<style>') || !html.includes('<script type="module">')
      || /<(script|link)\b[^>]*(src|href)=/.test(html)) throw Error('离线试玩仍需外部资源');
  return html;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const folder = join(root, '本地交付');
  await mkdir(folder, {recursive: true});
  const file = join(folder, '围岩探泉.html');
  const html = await springLabPage();
  await writeFile(file, html);
  console.log(file, Buffer.byteLength(html), '字节');
}
