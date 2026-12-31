import { expect, it } from 'vitest'
import { act, initial, trialStart, type Station } from '../../../domain/workshop'
import { WorkshopTables } from './tables'

function station(id:Station, state=trialStart()) {
  const tables=new WorkshopTables([{id,x:12.3,z:5.45,yaw:-2.19}],state)
  const lens=tables.camera(id,935/608)
  lens.setViewOffset(935,608,-28,-122,1366,768)
  function point(cmd:string) {
    const p=tables.marker(id,cmd)!
    expect(tables.pick(id,p.x,p.y),cmd).toBe(cmd)
    return p
  }
  function start(cmd:string) {
    const p=point(cmd)
    return tables.beginDrag(id,cmd,p.x,p.y)!
  }
  return {tables,point,start}
}

it('拖杯到壶嘴下，拖空不算，取消恢复杯位且不能重复松手',()=>{
  const {tables,point,start}=station('tea')
  const spout=point('spout'), cup=tables.root.getObjectByName('__CUP_L')!
  const origin=cup.position.clone(), drag=start('cup0')
  drag.move(spout.x,spout.y)
  expect(cup.position.distanceTo(origin)).toBeGreaterThan(.1)
  drag.cancel()
  expect(cup.position).toEqual(origin)
  expect(drag.end(spout.x,spout.y)).toBeUndefined()
  expect(start('cup1').end(.99,.99)).toBeUndefined()
  expect(start('cup1').end(spout.x,spout.y)).toBe('pour1')
  tables.dispose()
})

it('刷子可以连着蘸刷或先蘸好再拿。拖空不试刷，取消恢复刷头',()=>{
  const {tables,point,start}=station('dango')
  const sauce=point('sauce0'), rice=point('fire')
  const tip=tables.root.getObjectByName('__BRUSH_TIP')!
  const drag=start('brush')
  expect(drag.move(sauce.x,sauce.y)).toContain('柚蜜酱')
  expect(tip.visible).toBe(true)
  expect(drag.end(rice.x,rice.y)).toBe('brush0')
  expect(tip.visible).toBe(false)
  expect(start('brush').end(rice.x,rice.y)).toBeUndefined()
  expect(start('brush').end(sauce.x,sauce.y)).toBe('dip0')
  tables.update('dango',act(initial(),'dip0'))
  expect(start('brush').end(rice.x,rice.y)).toBe('brush0')
  const skim=start('brush')
  skim.move(rice.x,rice.y)
  skim.move(rice.x+.16,rice.y)
  expect(skim.end(rice.x+.27,rice.y)).toBe('brush0')
  const miss=start('brush')
  miss.move(rice.x,rice.y)
  miss.move(rice.x+.16,rice.y)
  expect(miss.end(.99,.99)).toBeUndefined()
  tables.dispose()
})

it('三碟都能拖入钵心。直穿钵心不算转圈，双向研磨一次一档',()=>{
  const {tables,point,start}=station('herbs')
  const center=point('mortar')
  for(const i of [0,1,2]) expect(start('bowl'+i).end(center.x,center.y)).toBe('add'+i)
  tables.update('herbs',act(initial(),'mortar'))
  const handle=point('grind')
  const x=handle.x-center.x,y=handle.y-center.y
  const straight=start('grind')
  straight.move(center.x,center.y)
  expect(straight.end(center.x-x,center.y-y)).toBeUndefined()
  for(const sign of [-1,1]){
    const drag=start('grind')
    for(let i=0;i<14;i++){
      const a=i*Math.PI/7*sign
      drag.move(center.x+x*Math.cos(a)-y*Math.sin(a),center.y+y*Math.cos(a)+x*Math.sin(a))
    }
    expect(drag.end(handle.x,handle.y)).toBe('grind')
    expect(drag.end(handle.x,handle.y)).toBeUndefined()
  }
  tables.dispose()
})
