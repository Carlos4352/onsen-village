import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { cp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, posix } from 'node:path'
import { expect, it } from 'vitest'
import { catalog } from '../docs/art-assets/catalog.ts'
import { entries, icons } from '../docs/art-assets/entries.ts'

it('agent 指引和美术索引指向同一份制作规范，规范引用的图例和文件均可用', () => {
  const standard = 'docs/art-assets/standard.md'
  for (const source of ['AGENTS.md', 'AI_WORKFLOW.md', 'docs/art-direction.md', 'docs/art-assets/README.md']) {
    const link = posix.relative(posix.dirname(source), standard)
    expect(readFileSync(source, 'utf8'), source).toContain(`](${link})`)
  }
  const text = readFileSync(standard, 'utf8')
  for (const [, href] of text.matchAll(/\]\(([^)]+)\)/g)) {
    const file = href.split('#')[0]
    if (!file || /^\w+:/.test(file)) continue
    expect(existsSync(join(posix.dirname(standard), file)), href).toBe(true)
  }
})

it('美术资产均已登记，索引与源码、模型文件一致', () => {
  const { markdown, errors } = catalog(process.cwd())
  const hint = '核对 docs/art-assets/entries.ts 后运行 node --experimental-strip-types docs/art-assets/sync.ts'
  expect(errors, hint).toEqual([])
  expect(readFileSync('docs/art-assets/README.md', 'utf8').replaceAll('\r\n', '\n'), hint).toBe(markdown)
})

it('制作目录只登记海岛与工坊，兼容入口代码单独核对', () => {
  const books = entries.filter(e => e.localSet && e.file?.endsWith('.blend'))
  expect(books.map(e => e.file?.split('/').pop()?.slice(0, 2))).toEqual(['00', '01', '02', '03', '04', '05'])
  expect(entries.some(e => e.mode === '旧版经营' || e.id === 'edition.classic')).toBe(false)
  expect(entries.some(e => e.id === 'visitor' || e.id === 'light')).toBe(false)
  const runtime = entries.flatMap(e => e.model ? [e.model] : [])
  expect(runtime).toHaveLength(29)
  expect(runtime.filter(id => /^g\d+$/.test(id)).sort()).toEqual(
    Array.from({ length: 10 }, (_, i) => 'g' + String(i + 1).padStart(2, '0')))
  expect(runtime).not.toContain('lamp_high')
  expect(runtime).not.toContain('desk_high')
})

// Node 22.24 on this Windows worktree aborts the worker during recursive
// cpSync. Await each fixture copy so the same files and assertions run.
it('新文件和内联图标进入待登记区，不能自动视为已接入', async () => {
  const root = mkdtempSync(join(tmpdir(), 'onsen-art-'))
  try {
    for (const path of ['src', '开始游戏.html', 'art-source', 'public', 'docs/3d-asset-list.md', 'docs/gameplay/workshop-3d'])
      await cp(path, join(root, path), { recursive: true })
    writeFileSync(join(root, 'src/adapters/renderer/water.wgsl'), '')
    writeFileSync(join(root, 'src/adapters/renderer/coastSea.ts'), "\nimport 'three/tsl'\n", { flag: 'a' })
    writeFileSync(join(root, 'public/assets/coast/fern-lod1.glb'), '')
    const path = join(root, icons)
    writeFileSync(path, readFileSync(path, 'utf8').replace(/const icons\s*=\s*\{/, "const icons={fern:'M0 0',"))
    rmSync(join(root, 'src/ui/hud.ts'))
    const { markdown, pending, errors } = catalog(root)
    expect(errors).toContain('兼容入口缺少 src/ui/hud.ts')
    expect(pending).toEqual(expect.arrayContaining(['icons fern', 'src/adapters/renderer/water.wgsl',
      '内联 Shader src/adapters/renderer/coastSea.ts',
      'public/assets/coast/fern-lod1.glb']))
    expect(markdown).toContain('## 待登记')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

it('叠翠岛保留旧编号和历史位置，启动页只登记潮见岛小景为已接入', () => {
  const paused = entries.filter(e => e.id.startsWith('terrace_') || e.id === 'ui.square-launch')
  expect(paused).toHaveLength(13)
  for (const e of paused) {
    expect(e.status).toBe('暂缓')
    expect(e.origin).toContain('f0392cb:')
    expect(e.file).toBeUndefined()
    expect(e.refs).toBeUndefined()
  }
  expect(entries.find(e => e.id === 'ui.coast-launch')?.status).toBe('已接入')
})

it('拒绝重复编号、过期的代码定位与缺失的文件', () => {
  const bad = { ...entries[0], file: 'public/missing.glb', model: undefined,
    refs: [['src/app/main.ts', 'missingSymbol'] as [string, string]] }
  const { errors } = catalog(process.cwd(), [...entries, bad])
  expect(errors.join('\n')).toMatch(/重复 ID[\s\S]*缺少文件[\s\S]*引用失效/)
})

it('公开检出要求运行模型与烘焙链完整，离线模型库一旦安装就整组核对', async () => {
  const root = mkdtempSync(join(tmpdir(), 'onsen-art-offline-'))
  try {
    for (const path of ['src', '开始游戏.html', 'public', 'docs/3d-asset-list.md', 'docs/gameplay/workshop-3d', 'art-source/workshop', 'art-source/ground-template.blend',
      'art-source/lamp-high.glb', 'art-source/desk-high.glb',
      'art-source/quad_template.py', 'art-source/duo-corner.mjs', 'art-source/bake-tiles.mjs', 'art-source/tile-glb.mjs', 'art-source/tile-materials.mjs'])
      await cp(path, join(root, path), { recursive: true })
    // 单独检出主工程和保留旧方格版目录时，都应得到同一份索引。
    const clean = catalog(root)
    expect(clean.errors).toEqual([])
    expect(clean.markdown).toContain(encodeURI('开始游戏.html') + '#L')
    expect(clean.markdown).toBe(readFileSync('docs/art-assets/README.md', 'utf8').replaceAll('\r\n', '\n'))
    const dormant = join(root, 'square/src/adapters/renderer')
    mkdirSync(dormant, { recursive: true })
    writeFileSync(join(dormant, 'terrace-water.wgsl'), '')
    expect(catalog(root)).toEqual(clean)
    const library = join(root, 'art-source/outputs/onsen-20261226')
    mkdirSync(library, { recursive: true })
    writeFileSync(join(library, 'README.md'), '')
    for (const file of ['duo-corner.mjs', 'bake-tiles.mjs', 'tile-glb.mjs', 'tile-materials.mjs', 'lamp-high.glb', 'desk-high.glb'])
      rmSync(join(root, 'art-source', file))
    rmSync(join(root, 'public/assets/coast/moss-lod1.glb'))
    const { errors } = catalog(root)
    expect(errors).toContain('加载器缺少 public/assets/coast/moss-lod1.glb')
    expect(errors).toContain('edition.all 缺少文件 art-source/outputs/onsen-20261226/00-onsen-all.blend')
    expect(errors).toContain('duo_corner_source 缺少文件 art-source/duo-corner.mjs')
    expect(errors).toContain('bake_tiles 缺少文件 art-source/bake-tiles.mjs')
    expect(errors).toContain('tile_glb 缺少文件 art-source/tile-glb.mjs')
    expect(errors).toContain('tile_materials 缺少文件 art-source/tile-materials.mjs')
    expect(errors).toContain('lamp_high 缺少文件 art-source/lamp-high.glb')
    expect(errors).toContain('desk_high 缺少文件 art-source/desk-high.glb')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
