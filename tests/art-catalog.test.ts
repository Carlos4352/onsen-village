import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { catalog } from '../docs/art-assets/catalog.ts'
import { entries, icons } from '../docs/art-assets/entries.ts'

it('美术资产均已登记，索引与源码、模型文件一致', () => {
  const { markdown, errors } = catalog(process.cwd())
  const hint = '核对 docs/art-assets/entries.ts 后运行 node --experimental-strip-types docs/art-assets/sync.ts'
  expect(errors, hint).toEqual([])
  expect(readFileSync('docs/art-assets/README.md', 'utf8').replaceAll('\r\n', '\n'), hint).toBe(markdown)
})

it('新文件和内联图标进入待登记区，不能自动视为已接入', () => {
  const root = mkdtempSync(join(tmpdir(), 'onsen-art-'))
  try {
    for (const path of ['src', 'art-source', 'public', 'docs/3d-asset-list.md'])
      cpSync(path, join(root, path), { recursive: true })
    writeFileSync(join(root, 'src/adapters/renderer/water.wgsl'), '')
    writeFileSync(join(root, 'src/adapters/renderer/coastSea.ts'), "\nimport 'three/tsl'\n", { flag: 'a' })
    writeFileSync(join(root, 'public/assets/coast/fern-lod1.glb'), '')
    const path = join(root, icons)
    writeFileSync(path, readFileSync(path, 'utf8').replace(/const icons\s*=\s*\{/, "const icons={fern:'M0 0',"))
    const { markdown, pending } = catalog(root)
    expect(pending).toEqual(expect.arrayContaining(['icons fern', 'src/adapters/renderer/water.wgsl',
      '内联 Shader src/adapters/renderer/coastSea.ts',
      'public/assets/coast/fern-lod1.glb']))
    expect(markdown).toContain('## 待登记')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

it('拒绝重复编号、过期的代码定位与缺失的文件', () => {
  const bad = { ...entries[0], file: 'public/missing.glb', model: undefined,
    refs: [['src/app/main.ts', 'missingSymbol'] as [string, string]] }
  const { errors } = catalog(process.cwd(), [...entries, bad])
  expect(errors.join('\n')).toMatch(/重复 ID[\s\S]*缺少文件[\s\S]*引用失效/)
})
