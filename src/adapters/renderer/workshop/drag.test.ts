import { expect, it } from 'vitest'
import { type CylinderGeometry, type Mesh, Vector3 } from 'three/webgpu'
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

it('固定左右杯。提壶拖空或中途取消不倒茶，松手不会重复执行',()=>{
  const {tables,point,start}=station('tea')
  const target=point('cup0'), pot=tables.root.getObjectByName('月纹提梁壶')!
  const cup=tables.root.getObjectByName('__CUP_L')!, base=pot.position.clone()
  const rested=pot.quaternion.clone(), spot=cup.position.clone()
  expect(start('cup0')).toBeUndefined()
  expect(start('cup1')).toBeUndefined()
  const drag=start('spout')
  expect(drag.move(target.x,target.y)).toContain('左杯')
  expect(pot.position.y).toBeGreaterThan(base.y+.1)
  expect(pot.position.x).toBeLessThan(base.x)
  expect(pot.quaternion.angleTo(rested)).toBeGreaterThan(.4)
  expect(cup.position).toEqual(spot)
  expect(tables.root.getObjectByName('__CATCH_0')!.visible).toBe(true)
  drag.cancel()
  expect(pot.position).toEqual(base)
  expect(pot.quaternion.equals(rested)).toBe(true)
  expect(tables.root.getObjectByName('__CATCH_0')!.visible).toBe(false)
  expect(drag.end(target.x,target.y)).toBeUndefined()
  expect(start('spout').end(.99,.99)).toBeUndefined()
  expect(pot.position).toEqual(base)
  const again=start('spout')
  expect(again.end(target.x,target.y)).toBe('pour0')
  expect(again.end(target.x,target.y)).toBeUndefined()
  tables.dispose()
})

it.each([0,1])('壶移到第 %i 杯松手，动画从预览位置出水，满杯后换边断流',side=>{
  const state=act(act(trialStart(),'pour'+side),'pour'+side)
  const {tables,point,start}=station('tea',state)
  const pot=()=>tables.root.getObjectByName('月纹提梁壶')!
  const rest=pot().position.clone(), target=point('cup'+side)
  const drag=start('spout')
  drag.move(target.x,target.y)
  const position=pot().position.clone(), rotation=pot().quaternion.clone()
  const cmd=drag.end(target.x,target.y)!
  expect(cmd).toBe('pour'+side)
  tables.update('tea',act(state,cmd),cmd)
  expect(pot().position.distanceTo(position)).toBeLessThan(1e-8)
  expect(pot().quaternion.equals(rotation)).toBe(true)
  const items=pot().parent!.parent!
  const flow=items.getObjectByName('__TEA_STREAM') as Mesh<CylinderGeometry>
  const sample=(time:number,index:number)=>{
    items.userData.animate(time,cmd,state)
    expect(flow.visible).toBe(true)
    const mouth=pot().getObjectByName('__SPOUT')!.getWorldPosition(new Vector3())
    expect(flow.getWorldPosition(new Vector3()).distanceTo(mouth)).toBeLessThan(1e-6)
    // 茶流最后一圈顶点的中心就是落点，要随杯中水位一起上升。
    const pos=flow.geometry.getAttribute('position')
    const segments=flow.geometry.parameters.radialSegments
    const landing=new Vector3()
    for(let i=1;i<=segments;i++) landing.add(new Vector3().fromBufferAttribute(pos,pos.count-i))
    landing.divideScalar(segments)
    const cup=items.getObjectByName(index?'__CUP_R':'__CUP_L')!
    const surface=cup.getObjectByName('__FILL')!.getWorldPosition(new Vector3())
    expect(flow.localToWorld(landing).distanceTo(surface)).toBeLessThan(1e-5)
  }
  sample(.12,side)
  items.userData.animate(.39,cmd,state)
  expect(flow.visible).toBe(false)
  sample(.65,1-side)
  tables.tick(Infinity)
  expect(flow.visible).toBe(false)
  expect(pot().position.distanceTo(rest)).toBeLessThan(1e-8)
  expect(start('spout')).toBeUndefined()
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
  tables.update('herbs',act(act(act(initial(),'add0'),'add1'),'add2'))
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
