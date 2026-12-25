import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { cornerId, cornerMarkdown, cornerPlan } from '../docs/art-assets/corners'
import { DualGrid } from '../src/domain/dualGrid'
import { QuadGrid } from '../src/domain/quadGrid'
import { same } from '../src/domain/tilemap'
import config from '../data/coast.json'

it('角件编号保留 A、B 方向，岛边开放且不跨海', () => {
  const states = ['land','road','pool'] as const
  expect(cornerId({ states, boundary:false },0)).toBe('CT-LPR')
  expect(cornerId({ states:['pool','land','road'], boundary:false },1)).toBe('CT-LPR')
  expect(cornerId({ states:['land','pool','road'], boundary:false },0)).toBe('CT-LRP')
  expect(cornerId({ states, boundary:true },0)).toBe('CT-LXR')
  expect(cornerId({ states, boundary:true },2)).toBe('CT-PRX')
  expect(cornerId({ states:['dug'], boundary:true },0)).toBe('CT-DXX')
})

it('用真实主格的边序交叉检查每个扇区的两邻格', () => {
  const grid = new QuadGrid(7, config.grid)
  for (const cell of new DualGrid(grid).cells) {
    const n = cell.sectors.length
    for (const [i,s] of cell.sectors.entries()) {
      const q = grid.cell(s.tile)
      for (const [side,j] of [[s.corner,i-1],[(s.corner+3)%4,i+1]]) {
        const neighbor = q.sides[side]
        if (cell.boundary && (j<0 || j>=n)) expect(neighbor).toBeUndefined()
        else expect(neighbor && same(neighbor,cell.sectors[(j+n)%n].tile)).toBe(true)
      }
    }
  }
})

it('穷举七类交点，100 个有向接口均命中，制作表与模型登记同步', () => {
  const plan = cornerPlan()
  expect(plan.counts.reduce((n,c) => n+c.assignments,0)).toBe(5524)
  expect(plan.counts.reduce((n,c) => n+c.sectors,0)).toBe(31140)
  expect(new Set(plan.rows.map(row=>row.id)).size).toBe(100)
  expect(plan.rows.reduce((n,r)=>n+r.examples.size,0)).toBe(293)
  expect([0,1,2].map(n=>plan.rows.filter(r=>r.id.split('X').length===n+1).length)).toEqual([64,32,4])
  expect(plan.rows.find(r=>r.id==='CT-LLL')!.examples.has('tip')).toBe(true)
  expect([...plan.rows.find(r=>r.id==='CT-PXX')!.examples.keys()]).toEqual(['tip'])
  const current = readFileSync('docs/art-assets/corner-table.md','utf8').replaceAll('\r\n','\n')
  expect(current, '请运行 node --experimental-strip-types docs/art-assets/sync.ts').toBe(cornerMarkdown(plan))
})

it('不接受角件表以外的模型绑定', () => {
  expect(() => cornerPlan([{ id:'demo', name:'样件', group:'模型', mode:'海岛',
    file:'public/demo.glb', origin:'测试', status:'未接入', use:'检查编号', corners:['CT-XLL'] }])).toThrow('CT-XLL')
})
