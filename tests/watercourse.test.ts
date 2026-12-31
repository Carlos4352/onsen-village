import {describe,it,expect} from 'vitest'
import {terraceConfig} from '../src/content/load'
import {SpringSession} from '../src/application/springSession'
import {ChannelSketch} from '../src/app/waterTools'
import {coastGrid} from '../src/domain/dualIsland'
import {islandRelief} from '../src/domain/coastElevation'
import {Watercourse,type WaterView} from '../src/domain/watercourse'
import {gateAt,passageKey} from '../src/domain/sluice'
import {bridgeCrossing,IslandWorks} from '../src/domain/islandWorks'

function example(seed=1){
  const grid=coastGrid(seed,terraceConfig.coast.grid)
  const {elevations,ramps}=islandRelief(grid)
  const start=grid.survey[0]
  const allowed=({i}:{i:number})=>!elevations[i]&&!ramps[i]&&i!==grid.station.i
  const channel=grid.cells.filter(q=>q.fan!.boundary&&allowed(q.id)).map(q=>grid.stroke(start,q.id,allowed))
    .filter(path=>path.length>2).sort((a,b)=>a.length-b.length)[0].map(t=>t.i)
  const holes=channel.map(i=>({i,height:-.25}))
  const source={id:start.i,flowLPerTick:32,temperatureC:41}
  const water=new Watercourse(grid,elevations)
  const mouth=channel.at(-1)!
  const site=new IslandWorks(grid,elevations,ramps)
  return {grid,channel,source,mouth,holes,water,site}
}
function balance(v:WaterView){
  expect(v.supplied).toBeCloseTo(v.stored+v.seeped+v.taken+v.sea,6)
  expect(v.cells.every(c=>c.liters>=0&&Number.isFinite(c.levelY))).toBe(true)
}
function step(w:Watercourse,n=1){
  for(let i=0;i<n;i++)w.step()
  const v=w.snapshot()
  balance(v)
  return v
}

describe('shared-edge spring water',()=>{
  it.each([1,7,42,183,274])('drains an excavated route to the actual sea with a persistent reserve on island %i',seed=>{
    const {water:w,holes,source,channel}=example(seed)
    w.terrain(holes,[source])
    const v=step(w,420)
    expect(v.connected).toEqual([source.id])
    expect(v.sea).toBeGreaterThan(0)
    expect(v.cells.map(c=>c.id).sort()).toEqual([...channel].sort())
    expect(v.alert).toBe('none')
    expect(v.outflow).toBeCloseTo(32,1)
    expect(v.currents.some(c=>c.to===undefined)).toBe(true)
    w.terrain(holes,[{...source,flowLPerTick:0}])
    const left=step(w,1600)
    expect(left.stored).toBeGreaterThan(1)
    expect(left.cells.find(c=>c.id===source.id)!.liters).toBeGreaterThan(0)
    expect(left.outflow).toBeLessThan(.01)
    expect(left.cells.every(c=>c.temperatureC===41)).toBe(true)
  })
  it('fills a pit before spilling, spreads one front, then recedes without changing the terrain',()=>{
    const {water:w,holes,source,grid}=example()
    w.terrain(holes.slice(0,1),[source])
    const first=step(w)
    expect(first.stored).toBe(32)
    expect(first.flooded).toEqual([])
    expect(first.cells).toHaveLength(1)
    const range=Math.floor(first.cells[0].capacity/32)
    const full=step(w,range-1)
    expect(full.alert).toBe('rising')
    const flood=step(w,90)
    expect(flood.connected).toEqual([])
    expect(flood.sea).toBe(0)
    expect(flood.alert).toBe('flood')
    expect(flood.flooded.length).toBeGreaterThan(3)
    expect(flood.currents.some(c=>c.to!==undefined)).toBe(true)
    const spot=flood.cells.find(c=>!c.capacity)!
    expect(w.take(spot.id,5)?.temperatureC).toBe(41)
    const saved=flood.stored
    w.terrain(holes,[source])
    expect(w.snapshot().stored).toBeGreaterThanOrEqual(saved-5-.00001)
    expect(w.snapshot().receding).toBe(false)
    let sawRetreat=false
    for(let n=0;n<32;n++){
      const current=step(w)
      if(current.receding){
        expect(current.alert).toBe('flood')
        sawRetreat=true
      }
    }
    expect(sawRetreat).toBe(true)
    const dry=step(w,688)
    expect(dry.flooded).toEqual([])
    expect(dry.receding).toBe(false)
    expect(grid.survey[0].i).toBe(source.id)
  })
  it('snaps both sides to the same shared gate and closes a complete sea mouth',()=>{
    const {water:w,holes,source,mouth,channel,grid}=example()
    w.terrain(holes,[source])
    const {edges}=step(w,440)
    const [a,b]=channel
    const side=(i:number,j:number)=>grid.cells[i].sides.findIndex(t=>t?.i===j)
    for(const [i,j] of [[a,b],[b,a]]){
      const k=side(i,j)
      for(const n of [k,(k+1)%grid.cells[i].sides.length].filter(n=>grid.cells[i].sides[n]?.i===j))
        expect(gateAt(grid,edges,i,n)?.key).toBe(passageKey(a,b))
    }
    const sea=edges.find(e=>e.a===mouth&&e.b===undefined)!
    expect(sea.points).toHaveLength(3)
    expect(w.gate('not-an-edge').ok).toBe(false)
    expect(w.gate(sea.key,false,true).ok).toBe(true)
    expect(w.snapshot().edges.every(e=>!e.setting)).toBe(true)
    w.gate(sea.key)
    const half=step(w,50)
    expect(half.outflow).toBeCloseTo(11)
    w.gate(sea.key)
    expect(step(w).outflow).toBeGreaterThan(11)
    w.gate(sea.key)
    const shut=step(w,240)
    expect(shut.outflow).toBe(0)
    expect(shut.alert).toBe('flood')
    expect(shut.connected).toEqual([])
    expect(w.gate(sea.key,true).ok).toBe(true)
    expect(step(w,720).alert).toBe('none')
    w.gate(passageKey(a,b))
    w.terrain(holes.slice(1),[])
    expect(w.snapshot().edges.every(e=>!e.setting)).toBe(true)
    balance(w.snapshot())
  })
  it('meters the full upstream buffer before a dry channel fills and avoids moving puddles on unrelated edits',()=>{
    const {water:w,holes,source,channel:[a,b],grid}=example()
    w.terrain(holes,[source])
    const total=holes.reduce((n,h)=>n+grid.cells[h.i].area*250,0)
    const first=step(w)
    expect(first.buffer.capacity).toBeCloseTo(total)
    expect(first.buffer.liters).toBeCloseTo(32)
    w.gate(passageKey(a,b));w.gate(passageKey(a,b));w.gate(passageKey(a,b))
    expect(w.snapshot().buffer.capacity).toBeCloseTo(grid.cells[a].area*250)
    const grass=grid.adjacent(grid.cells[a].id).find(t=>holes.every(h=>h.i!==t.i))!
    expect(w.pour(grass.i,7,41)).toBe(true)
    const before=w.snapshot().cells
    w.terrain(holes,[source],[grid.station.i])
    expect(w.snapshot().cells).toEqual(before)
    balance(w.snapshot())
  })
  it('spills over any free bank of the source bath, never through an unrelated building',()=>{
    const {water:w,grid,channel,holes,source}=example()
    const [a,b,c]=channel
    const lining=[a,b]
    const blocked=grid.adjacent(grid.cells[a].id).map(t=>t.i).filter(id=>id!==b&&id!==c)
    w.terrain(holes.slice(2),[{...source,lining}],[...lining,...blocked])
    expect(w.snapshot().connected).toEqual([a])
    const open=step(w)
    expect(open.cells.map(n=>n.id)).toContain(c)
    expect(open.cells.every(n=>channel.slice(2,4).includes(n.id))).toBe(true)
    expect(open.currents.some(flow=>flow.from===c&&flow.to===channel[3])).toBe(true)
    expect(open.stored).toBeCloseTo(32,6)
    const closed=new Watercourse(grid,grid.cells.map(()=>0))
    closed.terrain(holes.slice(2),[{...source,lining:[a]}],[a,...grid.adjacent(grid.cells[a].id).map(t=>t.i)])
    const sealed=step(closed,3)
    expect(sealed.stored).toBe(0)
    expect(sealed.seeped).toBe(96)
    expect(sealed.connected).toEqual([])
  })
  it('counts displaced water, scoops partial buckets and conserves heat when the two springs meet',()=>{
    const {water:w,holes,source,channel:[a,b]}=example()
    w.terrain(holes.slice(0,2),[source,{...source,id:b,flowLPerTick:18,temperatureC:47}])
    const v=step(w,5)
    expect(v.cells.reduce((n,c)=>n+c.liters*c.temperatureC,0)).toBeCloseTo(5*(32*41+18*47),6)
    const fill=w.take(b,9999)!
    expect(fill.liters).toBeGreaterThan(0)
    expect(w.take(b,1)).toBeUndefined()
    expect(w.take(b,NaN)).toBeUndefined()
    expect(w.pour(a,fill.liters,fill.temperatureC,fill.parts)).toBe(true)
    w.terrain(holes.slice(1,2),[])
    expect(w.snapshot().stored).toBeCloseTo(v.stored,7)
    balance(w.snapshot())
    expect(step(w,80).cells[0].temperatureC).toBeCloseTo((32*41+18*47)/50)
  })
  it('风铃和赤晶各半同为 41 ℃，回填、重建水道和分次舀水后仍保留两种泉纹',()=>{
    const {water:w,holes,grid,channel:[a,b]}=example()
    w.terrain(holes.slice(0,2),[
      {id:a,kind:'wind',flowLPerTick:60,temperatureC:35},
      {id:b,kind:'ember',flowLPerTick:60,temperatureC:47}
    ])
    step(w)
    w.terrain(holes.slice(1,2),[])
    const next=new Watercourse(grid,islandRelief(grid).elevations,w)
    next.terrain(holes.slice(1,2),[])
    const half=next.take(b,60)!
    expect(half.temperatureC).toBeCloseTo(41)
    expect(half.parts).toEqual({mist:0,wind:30,ember:30,moss:0})
    expect(next.pour(b,half.liters,half.temperatureC,half.parts)).toBe(true)
    expect(next.take(b,120)?.parts).toEqual({mist:0,wind:60,ember:60,moss:0})
    balance(next.snapshot())
  })
  it('rebuilds bridge ends after digging/filling, rejects disjoint strokes and forbids stepping through a rail',()=>{
    const {site,grid,channel,holes}=example()
    const [a,b,c]=channel.slice(0,3)
    site.terrain(holes.slice(1,2),[])
    const tile=grid.cells[a].id
    expect(site.preview([b],grid.cells[b].center).ok).toBe(false)
    expect(site.preview([b],grid.cells[a].center).ok).toBe(true)
    expect(site.act({tool:'bridge',tile,span:[a,c]}).ok).toBe(false)
    expect(site.act({tool:'bridge',tile,span:[a,b,c]}).ok).toBe(true)
    expect(site.bridges.complete).toBe(true)
    expect(bridgeCrossing(site.bridges,tile,grid.cells[b].id)).toBe(true)
    const side=grid.adjacent(grid.cells[b].id).find(t=>t.i!==a&&t.i!==c)!
    expect(bridgeCrossing(site.bridges,side,grid.cells[b].id)).toBe(false)
    site.terrain([],[])
    expect(site.bridges.tiles.every(t=>t.kind==='end')).toBe(true)
    site.terrain(holes.slice(1,2),[])
    site.act({tool:'bridge',tile,remove:true})
    expect(site.bridges.complete).toBe(false)
  })
})

/** Exhaustive seed check, opt in along with tests/springSession.test.ts.
 * The channel chooser lives in this test only. Neither game draws a route. */
const sweep=Number(process.env.SPRING_FLOW_SEEDS)
if(sweep)it('drains a hand-dug example from each revealed shallow vent, then leaves at least eight centimeters',()=>{
  for(let seed=0;seed<sweep;seed++){
    const game=new SpringSession(terraceConfig,seed)
    const {grid,elevations,ramps}=game.view
    const walk=(id:number)=>{
      expect(game.approach(id).ok).toBe(true)
      for(let step=0;step<300&&game.moving;step++)game.advance((seed%5+1)*.085)
      expect(game.reachable(id),'地图 '+seed+' 走近 P'+id).toBe(true)
      return id
    }
    for(let i=0;i<9;i++)expect(game.act('reveal',walk(game.goal!)).ok).toBe(true)
    const lid=game.caps.find(r=>r.warm&&r.connection==='joined')!
    game.select(lid.id)
    walk(lid.id)
    for(const action of ['mark','confirm','open','open','open'] as const)
      expect(game.act(action,lid.id).ok).toBe(true)
    const back=new Map([[lid.id,-1]])
    let mouth=-1
    for(const [i] of back){
      if(grid.cells[i].fan!.boundary){mouth=i;break}
      for(const t of grid.adjacent(grid.cells[i].id)){
        if(!elevations[t.i]&&!ramps[t.i]&&t.i!==grid.station.i&&!back.has(t.i))back.set(t.i,i)
      }
    }
    expect(mouth,'地图 '+seed+' 需要存在可挖至海岸的平地').toBeGreaterThanOrEqual(0)
    const holes:{i:number;height:number}[]=[]
    for(let i=mouth;i!==-1;i=back.get(i)!)holes.push({i,height:-.25})
    const sketch=new ChannelSketch()
    game.setMode('map')
    sketch.start(game.tile(lid.id))
    for(const {i} of holes.slice().reverse())sketch.drag(game.view,game.tile(i))
    const before=game.view
    expect(sketch.commit(before)).toContain('已画到海岸')
    expect(game.view).toBe(before)
    sketch.leave()
    game.setMode('first')
    while(sketch.next!==undefined){
      const left=sketch.ids.length
      expect(game.act('reveal',walk(sketch.next)).ok).toBe(true)
      sketch.trim(game.view)
      expect(sketch.ids).toHaveLength(left-1)
      game.step()
    }
    expect(game.view.waterway!.connected).toEqual([lid.id])

    // Isolate the same route without side storage to measure free discharge
    // and then switch the inlet off for the retention check.
    const source={id:lid.id,temperatureC:41,flowLPerTick:32},w=new Watercourse(grid,elevations)
    w.terrain(holes,[source])
    const v=step(w,340)
    expect(v.alert).toBe('none')
    expect(v.outflow,'地图 '+seed+' 的自然出海量').toBeCloseTo(32,1)
    const key=passageKey(mouth)
    for(let n=0;n<3;n++)w.gate(key)
    expect(step(w,2).outflow).toBe(0)
    w.gate(key,true)
    w.terrain(holes,[{...source,flowLPerTick:0}])
    const left=step(w,460),reserve=left.cells.find(c=>c.id===lid.id)!
    expect(reserve.liters/grid.cells[lid.id].area,'地图 '+seed+' 的停泉底水').toBeGreaterThanOrEqual(79.99)
    expect(left.cells.every(c=>c.temperatureC===41)).toBe(true)
  }
},Math.max(180000,sweep*600))
