import {describe,expect,it} from 'vitest'
import {InstancedMesh,Mesh} from 'three/webgpu'
import {coastGrid} from '../src/domain/dualIsland'
import {terraceConfig} from '../src/content/load'
import {islandRelief} from '../src/domain/coastElevation'
import {Waterline,waterY} from '../src/adapters/renderer/waterline'
import {Watercourse,type WaterCell} from '../src/domain/watercourse'
import {passageKey} from '../src/domain/sluice'
import {tideY} from '../src/adapters/renderer/duoShore'
import type {Vec2} from '../src/domain/types'

function estuary(){
  const g=coastGrid(1,terraceConfig.coast.grid)
  const water=new Watercourse(g,islandRelief(g).elevations)
  const waterline=new Waterline(g,id=>g.cells[id].points)
  const face=waterline.root.children[0] as Mesh
  const wakes=waterline.root.children[1] as InstancedMesh
  const vertices=()=>{
    const count=face.geometry.drawRange.count
    expect(count%3).toBe(0)
    for(const name of ['position','color','normal']){
      const attr=face.geometry.getAttribute(name)
      expect(attr.array.slice(0,count*attr.itemSize).every(Number.isFinite)).toBe(true)
    }
    return Array.from({length:count},(_,i)=>{
      const a=face.geometry.getAttribute('position')
      return {x:a.getX(i),z:a.getZ(i),y:a.getY(i)}
    })
  }
  return {g,water,waterline,face,wakes,vertices}
}

describe('tidal cut and water surface',()=>{
  it('welds both owners of a wet interior side, while a shut gate keeps both waterlines',()=>{
    const {g,water,waterline,vertices}=estuary()
    try{
      const a=91,b=87
      water.terrain([a,b].map(i=>({i,height:-.25})),[])
      water.pour(a,g.cells[a].area*150,41)
      water.pour(b,g.cells[b].area*90,41)
      const v=water.snapshot()
      const level=(id:number)=>waterY(v.cells.find(c=>c.id===id) as WaterCell)
      const at=(p:Vec2)=>[...new Set(vertices().filter(q=>Math.hypot(q.x-p.x,q.z-p.z)<.00001).map(v=>v.y))].sort((a,b)=>a-b)
      const rim=v.edges[0].points[1]
      waterline.tick(v,0)
      const joined=at(rim)
      expect(joined).toHaveLength(1)
      expect(joined[0]).toBeCloseTo((level(a)+level(b))*.5)
      for(let i=0;i<3;i++)water.gate(passageKey(a,b))
      waterline.tick(water.snapshot(),1)
      const split=at(rim)
      expect(split).toHaveLength(2)
      expect(split[0]).toBeCloseTo(level(b))
      expect(split[1]).toBeCloseTo(level(a))
    }finally{waterline.dispose()}
  })
  it('shows a drop only during actual discharge and clears every wake after closing or emptying',()=>{
    const {water,waterline,face,wakes,vertices}=estuary()
    try{
      const id=16
      water.terrain([{i:id,height:-.25}],[{id,temperatureC:41,flowLPerTick:32}])
      for(let i=0;i<12;i++)water.step()
      const v=water.snapshot()
      expect(v.outflow).toBeGreaterThan(0)
      waterline.tick(v,2,true)
      expect(wakes.count).toBe(1)
      expect(Math.min(...vertices().map(p=>p.y))).toBeLessThan(tideY+.025)
      for(let i=0;i<3;i++)water.gate(passageKey(id))
      waterline.tick(water.snapshot(),3,true)
      expect(wakes.count).toBe(0)
      expect(Math.min(...vertices().map(p=>p.y))).toBeGreaterThan(tideY+.025)
      water.take(id,1e6)
      waterline.tick(water.snapshot(),4)
      expect(face.visible).toBe(false)
      expect(wakes.count).toBe(0)
    }finally{waterline.dispose()}
  })
  it('shows the main current from above, reuses geometry between frames, and retreats with the grass',()=>{
    const {water,waterline,face,vertices,wakes}=estuary()
    try{
      const source={id:91,temperatureC:41,flowLPerTick:32},pit={i:91,height:-.25}
      water.terrain([pit],[source])
      for(let i=0;i<88;i++)water.step()
      const v=water.snapshot()
      expect(v.flooded.length).toBeGreaterThan(5)
      waterline.tick(v,123)
      vertices()
      const sheet=face.geometry,count=wakes.count
      waterline.tick(v,124,true)
      expect(wakes.count).toBeGreaterThan(0)
      expect(wakes.count).toBeLessThan(count)
      expect(face.geometry).toBe(sheet)
      water.terrain([pit],[])
      for(let i=0;i<300;i++)water.step()
      expect(water.snapshot().flooded).toEqual([])
      waterline.tick(water.snapshot(),127,true)
      expect(face.geometry).toBe(sheet)
      expect(wakes.count).toBe(0)
    }finally{waterline.dispose()}
  })
})
