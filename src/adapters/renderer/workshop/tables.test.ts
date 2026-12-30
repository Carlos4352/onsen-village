import { expect, it } from 'vitest'
import { Scene } from 'three/webgpu'
import { initial, act, type Station } from '../../../domain/workshop'
import { WorkshopTables } from './tables'

it('转动工位并给操作栏留位置后，提示仍指向能点中的模型',()=>{
  const targets:Record<Station,string[]> = {
    garden:['seed0','seed1','keep0','keep1','harvest'],
    tea:['tea0','tea1','tea2','cup0','cup1'],
    dango:['fire','flip','sauce0','sauce1','sauce2'],
    herbs:['bowl0','bowl1','bowl2','smell','makeHerb'],
  }
  const layout=(Object.keys(targets) as Station[]).map((id,i)=>({id,x:4+i*3,z:6,yaw:i*Math.PI/2+.23}))
  const scene=new Scene(), state=initial(), tables=new WorkshopTables(layout,state)
  scene.add(tables.root)
  for(const {id} of layout){
    for(const [width,height,sidebar] of [[1366,768,350],[1920,1080,0]]){
      const camera=tables.camera(id,(width-sidebar)/height)
      if(sidebar) camera.setViewOffset(width-sidebar,height,0,0,width,height)
      for(const cmd of targets[id]){
        const {x,y}=tables.marker(id,cmd)!
        expect(Math.abs(x)).toBeLessThan(1)
        expect(Math.abs(y)).toBeLessThan(1)
        expect((x+1)*width/2).toBeLessThan(width-sidebar)
        expect(tables.pick(id,x,y)).toBe(cmd)
      }
    }
  }
  tables.update('herbs',act(state,'smell'),'smell')
  tables.tick(performance.now()+2000)
  tables.camera('herbs',1.4)
  const bag=tables.marker('herbs','makeHerb')!
  expect(tables.pick('herbs',bag.x,bag.y)).toBe('makeHerb')
  tables.dispose()
  expect(scene.children).toHaveLength(0)
})
