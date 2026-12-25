import { DualGrid, type DualKind, type DualState, type DualTile } from '../../src/domain/dualGrid'
import { QuadGrid } from '../../src/domain/quadGrid'
import config from '../../data/coast.json'
import { entries, type Entry } from './entries'

const codes = { land: 'L', dug: 'D', pool: 'P', road: 'R', outside: 'X' } as const
export const labels = { land: '土地', dug: '挖土', pool: '温泉池', road: '道路', outside: '岛外' }
export const kinds: Record<DualKind, string> = {
  grass: '草地', earth: '土坡', road: '路肩', water: '池心',
  tip: '岸尖', bank: '连岸', inlet: '凹岸', split: '分离岸段'
}
type Side = DualState | 'outside'
const owners = Object.keys(codes).filter(k => k !== 'outside') as DualState[]
const sides: Side[] = [...owners, 'outside']
const idFor = (owner: DualState, a: Side, b: Side) => 'CT-' + codes[owner] + codes[a] + codes[b]

// DualSector.points = [交点, A 边中点, 主格中心, B 边中点]。岛边扇形不回绕。
export function cornerId(tile: Pick<DualTile, 'states' | 'boundary'>, i: number) {
  const { states, boundary } = tile
  const n = states.length
  if (!states[i]) throw Error('角件的扇区序号越界')
  const a = i === 0 && boundary ? 'outside' : states[(i+n-1)%n]
  const b = i === n-1 && boundary ? 'outside' : states[(i+1)%n]
  return idFor(states[i], a, b)
}

function shape(owner: DualState, a: Side, b: Side) {
  if (a === 'outside' && b === 'outside') return '双边临海'
  if (a === 'outside' || b === 'outside') return '单边临海'
  if (owner === a && owner === b) return '同类延续'
  if (owner === a || owner === b) return '单边过渡'
  return a === b ? '双边同类过渡' : '双边混合过渡'
}

export function cornerPlan(records: Entry[] = entries) {
  const rows = owners.flatMap(owner => sides.flatMap(a => sides.map(b => ({
    id: idFor(owner, a, b), owner, a, b, shape: shape(owner, a, b),
    examples: new Map<DualKind, string>(), assets: [] as string[]
  }))))
  const byId = new Map(rows.map(row => [row.id, row]))
  for (const e of records) for (const id of e.corners ?? []) {
    const row = byId.get(id)
    if (!row || !e.file?.endsWith('.glb') || row.assets.some(s => s.startsWith(e.id + '（')))
      throw Error('角件编号无效、重复或缺少 GLB ' + e.id + ' → ' + id)
    row.assets.push(e.id + '（' + e.status + '）')
  }

  // 地图 7 同时具备全部七种交点。每种取一个真实样本，选件逻辑只调用领域 API。
  const grid = new DualGrid(new QuadGrid(7, config.grid))
  const samples = new Map<string, typeof grid.cells[number]>()
  for (const cell of grid.cells) {
    const key = (cell.boundary ? '边界' : '内部') + cell.sectors.length
    if (!samples.has(key)) samples.set(key, cell)
  }
  const baseline = grid.resolve(() => 'land')
  const counts = []
  for (const key of ['内部3','内部4','内部5','内部6','边界1','边界2','边界3']) {
    const cell = samples.get(key)
    if (!cell) throw Error('角件穷举缺少样本 ' + key)
    const tiles = cell.sectors.map(s => s.tile)
    const n = tiles.length
    const assignments = owners.length ** n
    for (let m = 0; m < assignments; m++) {
      const state = new Map(tiles.map((t,i) => [t, owners[Math.floor(m / owners.length ** i) % owners.length]]))
      const resolved = grid.update(baseline, tiles, t => state.get(t) ?? 'land')[cell.vertex]
      for (let i = 0; i < n; i++) {
        const row = byId.get(cornerId(resolved, i))!
        if (row.examples.has(resolved.kind)) continue
        const pattern = resolved.states.map((s,j) => i === j ? '[' + codes[s] + ']' : codes[s]).join('')
        row.examples.set(resolved.kind, cell.boundary ? 'X' + pattern + 'X' : pattern)
      }
    }
    counts.push({ key, assignments, sectors: assignments*n })
  }
  if (samples.size !== counts.length || rows.some(row => !row.examples.size))
    throw Error('交点或角件覆盖范围发生变化，请重新核对制作表')
  return { rows, counts }
}

export function cornerMarkdown(plan = cornerPlan()) {
  const { rows, counts } = plan
  const lines = [
    '# 四角地块模型制作表', '',
    '[选件规则与制作要求](corner-guide.md) · [资产库](README.md) · [登记表](entries.ts)', '',
    '每个主格放四个角件。CT- 后三位依次表示本格、A 边邻格、B 边邻格。L 土地，D 挖土，P 温泉池，R 道路，X 岛外。两边按扇区点序区分。', '',
    '每行是一种可复用的角件接口。交点外观由 Dual Grid 另选，同一行的多种外观可共用几何。资产列只统计登记过的独立 GLB。', '',
    '| 本格 | 双边有邻格 | 单边临海 | 双边临海 | 角件编号 | 含交点外观的组合 |',
    '|---|---:|---:|---:|---:|---:|'
  ]
  for (const owner of [...owners, null]) {
    const group = rows.filter(r => !owner || r.owner === owner)
    const edge = (n: number) => group.filter(r => [r.a,r.b].filter(s => s === 'outside').length === n).length
    lines.push('| ' + [owner ? '[' + labels[owner] + '](#' + labels[owner] + ')' : '**合计**',
      edge(0), edge(1), edge(2), group.length, group.reduce((n,r) => n + r.examples.size, 0)].join(' | ') + ' |')
  }
  lines.push('', '## 覆盖核对', '', '按交点有序扇区赋值，逐个扇区取样。每个样本复用现有 DualGrid.update。工坊可试铺的组合全部计入。', '',
    '| 交点与扇区数 | 排列数 | 角件检查次数 |', '|---|---:|---:|',
    ...counts.map(c => '| ' + [c.key, c.assignments, c.sectors].join(' | ') + ' |'),
    '| 合计 | ' + counts.reduce((n,c) => n+c.assignments,0) + ' | ' + counts.reduce((n,c) => n+c.sectors,0) + ' |')
  for (const owner of owners) {
    lines.push('', '## ' + labels[owner], '', '| 角件 ID | A 边邻格 | B 边邻格 | 造型任务 | 可遇到的交点外观 | 独立资产 |',
      '|---|---|---|---|---|---|')
    for (const row of rows.filter(r => r.owner === owner)) {
      const variants = (Object.keys(kinds) as DualKind[]).filter(k => row.examples.has(k)).map(k => kinds[k])
      lines.push('| ' + ['`' + row.id + '`', labels[row.a], labels[row.b], row.shape,
        variants.join('、'), row.assets.join('、') || '未登记'].join(' | ') + ' |')
    }
  }
  lines.push('', '由 [corners.ts](corners.ts) 生成。资产归属改 entries.ts 的 corners 字段，随后[同步](guide.md#登记和同步)。', '')
  return lines.join('\n')
}
