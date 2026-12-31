import {expect,it} from 'vitest'
import {terraceConfig} from '../src/content/load'
import {SpringField} from '../src/domain/springDiscovery/field'
import {coastGrid} from '../src/domain/dualIsland'
import {islandRelief} from '../src/domain/coastElevation'
import {Watercourse} from '../src/domain/watercourse'
import {passageKey} from '../src/domain/sluice'

/** The test deliberately chooses a single mouth for both sources. The game
 * has no route to the sea until the player excavates one. */
function commonMouth(seed:number){
  const grid=coastGrid(seed,terraceConfig.coast.grid),field=new SpringField(grid,{manualDrainage:true})
  const {elevations,ramps}=islandRelief(grid)
  const spring=()=>{
    const v=field.snapshot()
    return v.deep??v.shallow
  }
  function open(){
    for(let i=0;i<12&&spring().stage==='dig';i++){
      expect(field.act({type:'reveal',id:spring().frontier[0]}).ok).toBe(true)
    }
    const lid=spring().rocks.find(r=>r.cap&&(r.highJet&&r.crystal||r.warm&&r.connection==='joined'))!
    for(const type of ['mark','confirm','open','open','open'] as const){
      expect(field.act({type,id:lid.id}).ok).toBe(true)
    }
    return spring()
  }
  const shallow=open()
  expect(field.act({type:'research'}).ok).toBe(true)
  const position=grid.cells.find(q=>field.signal(q.center,0).locked)!.center
  expect(field.act({type:'probe',id:field.signal(position,0).id!,position}).ok).toBe(true)
  const deep=open(),cuts=new Map<number,number>()
  const sources=[shallow,deep].map(s=>{
    for(const rock of s.rocks)cuts.set(rock.id,-s.depthM)
    return {id:s.source!,temperatureC:s.temperatureC,flowLPerTick:s.flowLPerTick}
  })
  const coast=(i:number)=>!!grid.cells[i].fan?.boundary
  function link(start:number,goal:(i:number)=>boolean,allowCoast=false){
    const back=new Map([[start,-1]])
    for(const [i] of back){
      if(goal(i)){
        for(let j=i;j!==-1;j=back.get(j)!)if(!cuts.has(j))cuts.set(j,-.25)
        return i
      }
      for(const t of grid.adjacent(grid.cells[i].id)){
        if(elevations[t.i]||ramps[t.i]||t.i===grid.station.i||back.has(t.i))continue
        if(allowCoast||!coast(t.i))back.set(t.i,i)
      }
    }
    throw Error('地图 '+seed+' 没有可挖的平地')
  }
  link(sources[1].id,i=>i===sources[0].id)
  const key=passageKey(link(sources[0].id,coast,true))
  const holes=[...cuts].map(([i,height])=>({i,height}))
  const blocked=[grid.station.i,...ramps.flatMap((r,i)=>r?[i]:[])]
  const water=new Watercourse(grid,elevations)
  water.terrain(holes,sources,blocked)
  const run=(minutes:number)=>{
    for(let i=0;i<minutes;i++)water.step()
    const v=water.snapshot()
    expect(Math.abs(v.supplied-v.stored-v.taken-v.seeped-v.sea)).toBeLessThan(1e-6)
    return v
  }
  const ventIds=sources.map(s=>s.id),normal=run(1600)
  expect(normal.connected).toEqual(ventIds)
  expect(normal.alert).toBe('none')
  expect(normal.outflow).toBeCloseTo(50,1)
  expect(normal.cells.every(c=>c.liters>=0&&c.temperatureC>=41&&c.temperatureC<=47)).toBe(true)
  const mouth=normal.edges.find(e=>e.key===key)!
  const c=normal.cells.find(c=>c.id===mouth.a)!
  expect(c.temperatureC).toBeGreaterThan(41)
  expect(c.temperatureC).toBeLessThan(47)

  expect(water.gate(key).ok).toBe(true)
  const half=run(10)
  expect(half.outflow).toBeGreaterThan(0)
  expect(half.outflow).toBeLessThanOrEqual(11)
  water.gate(key);water.gate(key)
  const shut=run(100)
  expect(shut.outflow).toBe(0)
  expect(shut.alert).toBe('flood')
  water.gate(key);water.gate(key)
  expect(run(390).alert).toBe('none')

  water.terrain(holes,sources.map(s=>({...s,flowLPerTick:0})),blocked)
  const left=run(450)
  for(const [i,id] of ventIds.entries()){
    const depthMm=left.cells.find(cell=>cell.id===id)!.liters/grid.cells[id].area
    expect(depthMm).toBeGreaterThanOrEqual((i?160:80)-.01)
  }
}

const count=Number(process.env.SPRING_FLOW_SEEDS)
it('浅深泉各留原坑共用一个海口，全开退水，停泉后仍保留底水',()=>{
  for(const seed of count?Array.from({length:count},(_,i)=>i):[1,233]){
    try{commonMouth(seed)}
    catch(error){throw new Error('双泉合流地图 '+seed,{cause:error})}
  }
},Math.max(10000,count>0?count*800:0))
