import {expect,it} from 'vitest'
import {SpringSession} from '../src/application/springSession'
import {terraceConfig} from '../src/content/load'
import {gap} from '../src/domain/quadGrid'

function walk(game:SpringSession){
  const id=game.goal!
  const before=game.survey
  expect(game.approach(id).ok).toBe(true)
  for(let n=0;game.moving&&n<200;n++)game.advance(.2)
  expect(game.moving).toBe(false)
  expect(game.reachable(id)).toBe(true)
  expect(game.survey).toBe(before)
  return id
}
function clearBed(game:SpringSession){
  for(let i=0;i<11&&game.stage==='dig';i++){
    const id=walk(game)
    expect(game.act('reveal',id).ok).toBe(true)
    expect(game.view.holes.find(t=>t.i===id)?.height).toBe(game.survey.partial===id?-.25:-game.active.depthM)
  }
  expect(game.stage).toBe('choose')
  expect(game.goal).toBeUndefined()
  expect(game.caps.map(c=>c.cap)).toEqual(['松','竹','石'])
}
function open(game:SpringSession){
  const chosen=game.caps.find(r=>game.survey.deep?r.highJet&&r.crystal:r.warm&&r.connection==='joined')!
  expect(game.select(chosen.id)).toBe(true)
  const id=walk(game)
  const terrain=game.view
  expect(game.act('mark',id).ok).toBe(true)
  expect(game.view).toBe(terrain)
  expect(game.act('confirm',id).ok).toBe(true)
  expect(game.stage).toBe('opening')
  for(let i=0;i<3;i++){
    expect(game.active.strokes).toBe(i)
    expect(game.act('open',id).ok).toBe(true)
  }
  expect(game.stage).toBe('flowing')
  expect(game.view.holes.length).toBeGreaterThanOrEqual(game.active.rocks.length)
  expect(game.active.stream).toEqual([])
  expect(game.active.bank).toBeUndefined()
  expect(game.view.waterway!.sources.at(-1)!.id).toBe(id)
}

it('walks and aims independently of work, never revealing an island survey from overhead',()=>{
  const game=new SpringSession(terraceConfig,1)
  const start=game.position,id=game.goal!
  expect(gap(start,game.at(id))).toBeCloseTo(2.28)
  expect(game.reachable(id)).toBe(true)
  expect(game.view.survey).toEqual([])
  expect(game.survey.points).toBe(0)
  expect(game.research().ok).toBe(false)
  expect(game.act('reveal',999999).ok).toBe(false)
  expect(game.act('reveal',id).ok).toBe(true)
  expect(game.view.holes.map(h=>h.i)).toEqual([id])
  game.setMode('map')
  const state=game.survey
  expect(game.act('fill',id).ok).toBe(false)
  expect(game.act('reveal',game.goal).ok).toBe(false)
  expect(game.approach().ok).toBe(false)
  expect(game.move(start.x+.1,start.z)).toBe(false)
  expect(game.probe().ok).toBe(false)
  expect(game.survey).toBe(state)
  game.setMode('first')
  expect(game.act('fill',id).ok).toBe(true)
  expect(game.goal).toBe(id)
  expect(game.view.holes).toEqual([])
  expect(game.view.tick).toBe(0)
})

it('rejects distant and queued manual work even during an assisted walk',()=>{
  const game=new SpringSession(terraceConfig,1)
  const p=game.position
  expect(game.move(p.x,p.z+.45)).toBe(true)
  const id=game.goal!,before=game.survey
  expect(game.reachable(id)).toBe(false)
  expect(game.act('reveal',id).ok).toBe(false)
  expect(game.approach().ok).toBe(true)
  expect(game.moving).toBe(true)
  expect(game.act('reveal',id).ok).toBe(false)
  game.setMode('map')
  expect(game.moving).toBe(false)
  game.setMode('first')
  walk(game)
  expect(game.survey).toBe(before)
  expect(game.act('reveal',id).ok).toBe(true)
})

// On 233 a step 0.96 mm short of the goal left the shovel 0.05 mm out of reach.
const flowSeeds=Number(process.env.SPRING_FLOW_SEEDS)
it.each(flowSeeds?Array.from({length:flowSeeds},(_,id)=>id):[1,7,183,233])('follows the visible rod from shallow to deep with the same standing height on island %i',seed=>{
  const game=new SpringSession(terraceConfig,seed)
  clearBed(game)
  open(game)
  const first=game.active
  expect(game.survey).toMatchObject({points:1,unlocked:false})
  game.setMode('map')
  expect(game.research().ok).toBe(false)
  game.setMode('first')
  expect(game.research().ok).toBe(true)
  expect(game.survey.points).toBe(0)
  expect(game.research().ok).toBe(false)
  expect(game.stage).toBe('search')
  expect(game.approach().ok).toBe(false)
  expect(game.probe().ok).toBe(false)
  const yaw=game.signal(0).bearing
  for(let n=0;n<180&&!game.signal(yaw).locked;n++){
    const p=game.position
    const ok=game.move(p.x+Math.sin(yaw)*.085,p.z-Math.cos(yaw)*.085)
    expect(ok).toBe(true)
  }
  expect(game.signal(yaw).locked).toBe(true)
  expect(game.probe().ok).toBe(true)
  const id=walk(game)
  expect(game.act('reveal',id).ok).toBe(true)
  expect(game.view.holes.find(h=>h.i===id)!.height).toBe(-.25)
  expect(game.active.rocks).toHaveLength(0)
  expect(game.act('fill',id).ok).toBe(true)
  expect(game.survey.partial).toBeUndefined()
  clearBed(game)
  open(game)
  expect(game.survey.shallow).toEqual(first)
  expect(game.survey.deep?.firstTry).toBe(true)
  expect(game.view.source).toBeUndefined()
  expect(game.view.tick).toBe(0)
  expect(game.view.holes).toHaveLength(first.rocks.length+game.active.rocks.length)
  expect(game.minerals.size).toBe(game.view.holes.length)
  expect(game.view.waterway!.connected).toEqual([])
  expect(game.view.waterway!.sources.map(s=>s.temperatureC)).toEqual([41,47])
  expect(game.survey.points).toBe(0)
  for(let i=0;i<7;i++)game.step()
  expect(game.view.waterway!.stored).toBeCloseTo(350,6)
  expect(game.view.waterway!.sea).toBe(0)
})

it('can shovel ordinary dirt, retain the survey, backfill selectively, and take water only on foot',()=>{
  const game=new SpringSession(terraceConfig,1)
  const outside=game.view.grid.cells.find(q=>game.reachable(q.id.i)&&!game.view.grid.survey.some(t=>t.i===q.id.i))!.id.i
  const goal=game.goal
  expect(game.act('reveal',outside).message).toContain('区外')
  expect(game.goal).toBe(goal)
  expect(game.act('fill',outside).ok).toBe(true)
  clearBed(game)
  open(game)
  const source=game.active.source!
  game.step()
  expect(game.view.waterway?.stored).toBe(32)
  game.setMode('map')
  expect(game.bucket(source).ok).toBe(false)
  expect(game.act('fill',source).ok).toBe(false)
  game.setMode('first')
  expect(game.act('fill',source).ok).toBe(false)
  expect(game.bucket(source).ok).toBe(true)
  expect(game.bucketTemperature).toBe(41)
  expect(game.view.bucket).toBe(20)
  expect(game.view.waterway?.stored).toBe(12)
  const near=game.view.holes.find(h=>h.i!==source&&game.reachable(h.i))!
  expect(game.bucket(near.i,true).ok).toBe(true)
  expect(game.view.waterway?.stored).toBe(32)
  expect(game.minerals.has(near.i)).toBe(true)
  expect(game.act('fill',near.i).ok).toBe(true)
  expect(game.minerals.has(near.i)).toBe(false)
  expect(game.view.holes.some(h=>h.i===near.i)).toBe(false)
  expect(game.view.waterway?.stored).toBe(32)
  expect(game.view.holes).toHaveLength(game.active.total-1)
})
