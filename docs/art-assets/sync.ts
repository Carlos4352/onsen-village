import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { catalog } from './catalog.ts'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../../', import.meta.url))
const { markdown, errors, pending } = catalog(root)
const check = process.argv.includes('--check')
// 通过 Vite 读取游戏 TS 模块，沿用实际选件规则。仅中间件模式，不监听端口。
const vite = await createServer({ root, configFile: false, optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null } })
try {
  const corners = await vite.ssrLoadModule('/docs/art-assets/corners.ts')
  const outputs = new Map<string, string>([['README.md', markdown], ['corner-table.md', corners.cornerMarkdown()]])
  for (const [name, content] of outputs) {
    const output = new URL(name, import.meta.url)
    const current = existsSync(output) ? readFileSync(output, 'utf8').replaceAll('\r\n', '\n') : ''
    if (current === content) continue
    if (check) errors.push(name + ' 已过期')
    else if (errors.length === pending.length) {
      writeFileSync(output, content)
      console.log('已更新 docs/art-assets/' + name)
    }
  }
} finally { await vite.close() }
if (errors.length) {
  console.error(errors.join('\n') + '\n请核对 entries.ts 后运行 node --experimental-strip-types docs/art-assets/sync.ts')
  process.exitCode = 1
} else console.log('美术资产索引与仓库一致。')
