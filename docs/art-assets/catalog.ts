import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import ts from 'typescript'
import { entries, hud, icons, library, type Entry } from './entries.ts'

// 只读静态声明，避免在 Node 中运行游戏、DOM 或 Three.js。
function keysOf(file: string, text: string, name: string): string[] {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest)
  for (const statement of tree.statements) {
    if (!ts.isVariableStatement(statement)) continue
    for (const decl of statement.declarationList.declarations) {
      if (decl.name.getText(tree) !== name || !decl.initializer) continue
      let node = decl.initializer
      while (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) node = node.expression
      if (ts.isArrayLiteralExpression(node)) {
        return node.elements.map(item => {
          if (ts.isStringLiteral(item)) return item.text
          throw Error(file + ' 无法解析 ' + name + ' 的动态值')
        })
      }
      if (ts.isObjectLiteralExpression(node)) {
        return node.properties.map(prop => {
          if (prop.name && (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name))) return prop.name.text
          throw Error(file + ' 无法解析 ' + name + ' 的动态键')
        })
      }
    }
  }
  throw Error(file + ' 未找到可读的静态声明 ' + name + '，请同步更新索引工具')
}

function glbInfo(buf: Buffer) {
  if (buf.toString('ascii', 0, 4) !== 'glTF' || buf.readUInt32LE(4) !== 2 ||
      buf.readUInt32LE(8) !== buf.length || buf.toString('ascii', 16, 20) !== 'JSON') throw Error('GLB 头无效')
  const doc = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)))
  let triangles = 0
  for (const mesh of doc.meshes) for (const p of mesh.primitives) {
    const n = doc.accessors[p.indices ?? p.attributes.POSITION].count
    if (p.mode == null || p.mode === 4) triangles += n / 3
    else if (p.mode === 5 || p.mode === 6) triangles += Math.max(0, n - 2)
  }
  const maps = new Set<string>()
  for (const m of doc.materials ?? []) {
    if (m.pbrMetallicRoughness?.baseColorTexture) maps.add('底色')
    if (m.pbrMetallicRoughness?.metallicRoughnessTexture) maps.add('金属粗糙度')
    if (m.normalTexture) maps.add('法线')
    if (m.occlusionTexture) maps.add('遮蔽')
    if (m.emissiveTexture) maps.add('自发光')
  }
  return [triangles, doc.materials?.length ?? 0, doc.images?.length ?? 0,
    [...maps].join('、') || '—', doc.animations?.length ?? 0]
}

function candidates(root: string, read: (path: string) => string, shaderFiles: Set<string>) {
  const paths: string[] = []
  for (const folder of ['public', 'art-source', 'src', 'square/src']) {
    const code = folder.endsWith('src')
    for (const name of readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })) {
      const path = folder + '/' + name.replaceAll('\\', '/')
      if (/(^|\/)\.|\/__pycache__\/|\.(md|blend\d+|pyc)$|\.(test|spec)\.tsx?$/i.test(path)) continue
      if (code && /\.[jt]sx?$/.test(path) &&
          /['"]three\/tsl['"]|\b(?:\w*NodeMaterial|RawShaderMaterial|ShaderMaterial|wgslFn|glslFn)\b/.test(read(path))) {
        shaderFiles.add(path)
      }
      if (code && !/^(?:square\/)?src\/(ui|adapters\/renderer)\//.test(path)
          && !/\.(glb|gltf|fbx|obj|hdr|exr|png|jpe?g|svg|webp|gif|avif|ktx2|dds|tga|woff2?|ttf|otf|css|scss|glsl|wgsl|frag|vert|tsl)$/i.test(path)
          && !/(shader|material|icons?|Lab|\/assets\/|\/art\/).*\.[jt]sx?$/i.test(path)) continue
      if (statSync(join(root, path)).isFile()) paths.push(path)
    }
  }
  return paths.sort()
}

function link(path: string, label = basename(path), line = 0) {
  const url = path.split('/').map(encodeURIComponent).join('/')
  return '[' + label + '](../../' + url + (line ? '#L' + line : '') + ')'
}

export function catalog(root: string, records: Entry[] = entries) {
  const errors: string[] = []
  const covered = new Set<string>()
  const texts = new Map<string, string>()
  function read(path: string) {
    if (!texts.has(path)) texts.set(path, readFileSync(join(root, path), 'utf8').replaceAll('\r\n', '\n'))
    return texts.get(path)!
  }
  const models = keysOf(library, read(library), 'modelIds')
  const svg = keysOf(icons, read(icons), 'icons')
  const tools = keysOf('src/domain/coast.ts', read('src/domain/coast.ts'), 'tools')
  const pending: string[] = []
  const shaderFiles = new Set<string>()
  const specs: string[] = []
  const groups = new Map<string, string[]>()
  const ids = new Set<string>()
  covered.add(library)
  // 兼容入口仍需这些代码。逐个核查，避免把兼容场景列入海岛制作目录。
  for (const file of ['src/adapters/renderer/index.ts', 'src/adapters/renderer/motion.ts',
    'src/ui/hud.ts', 'src/ui/hud.css']) {
    if (!existsSync(join(root, file))) errors.push('兼容入口缺少 ' + file)
    covered.add(file)
  }
  function reconcile(label: string, actual: string[], registered: string[]) {
    for (const id of actual) if (!registered.includes(id)) pending.push(label + ' ' + id)
    for (const id of registered) if (!actual.includes(id)) errors.push(label + ' 缺少定义 ' + id)
    if (new Set(actual).size !== actual.length || new Set(registered).size !== registered.length)
      errors.push(label + ' 有重复登记或定义')
  }
  reconcile('modelIds', models, records.flatMap(e => e.model ? [e.model] : []))
  reconcile('icons', svg, records.flatMap(e => e.icon ? [e.icon] : []))
  // The square edition uses the shared model and icon IDs. A new ID in its
  // independent loader also needs a catalog entry before delivery.
  for (const [path, name, known] of [[library, 'modelIds', models], [icons, 'icons', svg]] as const) {
    const file='square/' + path
    for (const key of keysOf(file, read(file), name)) {
      if (!known.includes(key)) pending.push('叠翠岛 ' + name + ' ' + key)
    }
  }
  for (const id of models) {
    const file = 'public/assets/coast/' + id + '-lod1.glb'
    if (!existsSync(join(root, file))) errors.push('加载器缺少 ' + file)
  }
  // Only the offline Blender library is optional. Once installed, check it in full.
  const installed = new Set(records.flatMap(e =>
    e.localSet && e.file && existsSync(join(root, e.file)) ? [e.localSet] : []))
  for (const e of records) {
    if (ids.has(e.id)) errors.push('重复 ID ' + e.id)
    ids.add(e.id)
    if (![e.id, e.group, e.mode, e.origin, e.use, e.name].every(value => value.trim())) errors.push(e.id + ' 登记信息不全')
    if (e.model && e.file !== 'public/assets/coast/' + e.model + '-lod1.glb') errors.push(e.id + ' 与加载路径不一致')
    if (['已接入', '占位'].includes(e.status) && !e.refs?.length) errors.push(e.id + ' 缺少调用证据')
    const links: string[] = []
    if (e.file) {
      const file = e.file
      covered.add(file)
      if (e.localSet) {
        if (e.status !== '制作工具' || !file.startsWith('art-source/outputs/'))
          errors.push(e.id + ' 仅离线制作源能标记为本地文件')
        if (installed.has(e.localSet) && !existsSync(join(root, file)))
          errors.push(e.id + ' 缺少文件 ' + file)
        links.push('本地 `' + file + '`')
      } else if (!existsSync(join(root, file))) errors.push(e.id + ' 缺少文件 ' + file)
      else {
        links.push(link(file))
        if (/\.glb$/i.test(file)) {
          const buf = readFileSync(join(root, file))
          try {
            const version = createHash('sha256').update(buf).digest('hex').slice(0, 12)
            specs.push('| ' + [link(file, e.id), ...glbInfo(buf), (buf.length/1024).toFixed(1), version].join(' | ') + ' |')
          } catch (err) { errors.push(file + ' 无法读取规格 ' + err) }
        }
      }
    }
    for (const [path, marker] of e.refs ?? []) {
      covered.add(path)
      const line = existsSync(join(root, path)) ? read(path).split('\n').findIndex(s => s.includes(marker)) + 1 : 0
      if (!line) errors.push(e.id + ' 引用失效 ' + path + ' → ' + marker)
      else links.push(link(path, basename(path) + ' L' + line, line))
    }
    if (e.icon && e.refs?.some(([file, marker]) => file === hud && marker === 'icon(tool)') && !tools.includes(e.icon))
      errors.push(e.id + ' 不在工具栏 tools 中')
    if (!groups.has(e.group)) groups.set(e.group, [])
    groups.get(e.group)!.push('| ' + [e.name + ' `' + e.id + '`', e.mode, e.status, e.use, links.join(' · '), e.origin].join(' | ') + ' |')
  }
  for (const path of candidates(root, read, shaderFiles)) if (!covered.has(path)) pending.push(path)
  for (const path of shaderFiles) {
    if (!records.some(e => e.group === 'Shader' && (e.file === path || e.refs?.some(([p]) => p === path))))
      pending.push('内联 Shader ' + path)
  }
  errors.push(...pending.map(name => '待登记 ' + name))
  const lines = [
    '# BOR 温泉乡 · 美术资产索引', '',
    '**[制作前必读 · 美术资产制作与验收规范](standard.md)** · [四角地块模型制作表](corner-table.md) · [使用与新增指南](guide.md) · [模型拼接规范](../3d-asset-list.md) · [美术方向](../art-direction.md) · [编辑登记表](entries.ts)', '',
    '本索引收录潮见岛、叠翠岛与配套制作工具。工坊用 `?mode=grid&step=dual`。按 Ctrl+F 查中文名、ID、文件或状态。', '',
    '已接入表示有代码使用位置。占位表示已有临时表现。可见条件见各行，画面质量、性能与授权需单独验收。', '',
    '启动 `npm run dev` 后打开 `/docs/art-assets/index.html` 可筛选、旋转模型和预览图标。查 Shader 请看[材质与特效](#材质与特效)及[实现说明](guide.md#shader)。', '',
    [...groups.keys(), 'GLB 规格'].map(g => '[' + g + '](#' + g.toLowerCase().replaceAll(' ', '-') + ')').join(' · '), '',
    records.length + ' 条登记，含 ' + models.length + ' 个海岛加载 ID、' + svg.length + ' 个 SVG 定义。' +
      [...new Set(records.map(e => e.status))].map(s => s + ' ' + records.filter(e => e.status === s).length).join(' · ') + '。', '',
    '> 由 sync.ts 生成，请编辑 entries.ts 后同步。项目声明原创的依据见 3D 规范，项目源码表示实现出处。', ''
  ]
  if (pending.length) lines.push('## 待登记', '', ...pending.map(p => '- `' + p + '`'), '')
  for (const [group, rows] of groups) {
    lines.push('## ' + group, '', '| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |', '|---|---|---|---|---|---|', ...rows, '')
  }
  lines.push('## GLB 规格', '', '按网格原语统计，贴图按文件内图像计数，槽位可能复用同一图像。请求参数 `v` 取文件 SHA-256 前 12 位。', '',
    '| ID | 三角面 | 材质 | 图像 | 贴图槽 | 动画片段 | KiB | 版本 |', '|---|---:|---:|---:|---|---:|---:|---|', ...specs, '')
  return { markdown: lines.join('\n'), errors, pending }
}
