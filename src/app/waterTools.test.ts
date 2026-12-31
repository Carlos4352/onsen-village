import {it,expect} from 'vitest'
import {CoastSession} from '../application/coastSession'
import {terraceConfig} from '../content/load'
import {ChannelSketch} from './waterTools'

it('沿玩家手势拐弯、回拖、续画并跳过已挖格，草稿和坏标记都不改变存档指令',()=>{
  const s=new CoastSession(terraceConfig,1)
  const v=s.view,t=(i:number)=>v.grid.cells[i].id
  const pen=new ChannelSketch()
  pen.start(t(34))
  for(const id of [89,24,191,24])pen.drag(v,t(id))
  expect(pen.ids).toEqual([34,89,24])
  expect(pen.save()).toEqual({})
  pen.commit(v)
  pen.start(t(24));pen.drag(v,t(191));pen.drag(v,t(16))
  expect(pen.save().channelPlan).toEqual([34,89,24])
  expect(pen.commit(v)).toContain('已画到海岸')
  const saved=pen.save()
  pen.start(v.station)
  expect(pen.commit(v)).toContain('绕开')
  expect(pen.save()).toEqual(saved)
  expect(s.save().actions).toEqual([])
  pen.start(t(89));pen.cancel()
  expect(pen.ids).toEqual([34,89,24,191,16])
  expect(s.perform({tool:'dig',tile:t(34)}).ok).toBe(true)
  pen.restore(s.view,saved.channelPlan)
  expect(pen.ids).toEqual([89,24,191,16])
  expect(s.save().actions).toHaveLength(1)
  pen.restore(s.view,[NaN,1])
  expect(pen.next).toBeUndefined()
  pen.restore(s.view,[t(16).i,-1])
  expect(pen.ids).toEqual([])
})
