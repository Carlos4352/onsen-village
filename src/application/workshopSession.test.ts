import {expect, it} from 'vitest'
import {trialPlaces, workshopScene} from '../app/workshopScene'
import {accepts, trialGoal, type Station} from '../domain/workshop'
import {WorkshopSession} from './workshopSession'

function walk(game: WorkshopSession, id: Station) {
  expect(game.approach(id)).toBe(true)
  const place = game.destination!
  for (let n = 0; n < 500 && game.destination; n++) game.advance(.12)
  expect(game.destination).toBeUndefined()
  const at = game.island.position
  return Math.atan2(place.x - at.x, at.z - place.z)
}

function use(game: WorkshopSession, id: Station, ...commands: string[]) {
  const yaw = walk(game, id)
  expect(game.enter(yaw)).toBe(id)
  for (const cmd of commands) expect(game.perform(yaw, cmd, accepts(id, cmd, 'drag')?'drag':'click'), cmd).toBe(true)
  return yaw
}

it('手册不会代做。手作订单可留料，做错时拒扣，按单做好后自动释放',()=>{
  const game=new WorkshopSession(workshopScene(),trialPlaces)
  expect(game.buy('clip')).toBe(false)
  expect(game.menu('sample','tray')).toBe(false)
  use(game,'garden','harvest')
  game.leave()
  use(game,'tea','pour0','pour0','pour0','makeTea')
  expect(game.buy('sieve')).toBe(false)
  expect(game.serve([1,2])).toBe(16)
  expect(game.buy('clip')).toBe(true)
  expect(game.buy('clip')).toBe(false)
  expect(game.clip('dango')).toBe(true)
  expect(game.state.spent).toBe(14)
  expect(game.clip('herbs')).toBe(false)
  game.leave()
  const angle=use(game,'dango','fire','flip','fire','brush1','makeDango')
  expect(game.product).toBeUndefined()
  expect(game.state.message).toContain('留料夹')
  expect(game.state.stock).toEqual([2,3,0])
  expect(game.perform(angle,'brush0','drag')).toBe(true)
  expect(game.perform(angle,'makeDango')).toBe(true)
  expect(game.state.clips).toEqual([])
  expect(game.state.stock).toEqual([1,3,0])
  expect(game.serve([3])).toBe(10)
  expect(game.nextTable()).toBe(false)
  game.leave()
  use(game,'herbs','add1','grind','add0','smell','makeHerb')
  expect(game.serve([4])).toBe(6)
  expect(game.nextTable()).toBe(true)
  expect(game.state.tools).toEqual(['clip'])
  expect(game.orders.income-game.state.spent).toBe(16)
})

it('助行只带人到台前，按 F 才能操作。提交时还要检查朝向和工位', () => {
  const game = new WorkshopSession(workshopScene(), trialPlaces)
  const yaw = walk(game, 'garden')
  expect(game.active).toBeUndefined()
  expect(game.perform(yaw, 'harvest')).toBe(false)
  expect(game.approach('tea')).toBe(true)
  expect(game.enter(yaw)).toBeUndefined()
  game.stop()
  expect(game.enter(yaw)).toBe('garden')
  expect(game.perform(yaw + Math.PI, 'harvest')).toBe(false)
  expect(game.perform(yaw, 'pour0')).toBe(false)
  expect(game.perform(yaw, 'nextTrain')).toBe(false)
  expect(game.state.stock).toEqual([0, 0, 0])
})

it('近景停表。离开后只在列车实际靠站时生长，第三班成熟', () => {
  const island = workshopScene(), game = new WorkshopSession(island, trialPlaces)
  use(game, 'garden', 'keep0', 'harvest')
  const {tick, train} = island.view
  for (let n = 0; n <= train.toArrival; n++) game.step()
  expect(island.view.tick).toBe(tick)
  game.leave()
  for (let age = 1; age <= 3; age++) {
    const wait = island.view.train.toArrival
    for (let n = 1; n < wait; n++) game.step()
    expect(game.state.beds[1].age).toBe(age - 1)
    game.step()
    expect(island.view.train.arrival).toBe(true)
    expect(game.state.train).toBe(age)
    expect(game.state.beds.map(b => b.age)).toEqual([3, age])
  }
  use(game, 'garden', 'harvest')
  expect(game.state.stock).toEqual([0, 6, 0])
})

it('退镜保留半壶茶。确认只入库一次，再做和离开清掉展示，保留成品', () => {
  const game = new WorkshopSession(workshopScene(), trialPlaces)
  use(game, 'garden', 'harvest')
  game.leave()
  use(game, 'tea', 'pour0', 'pour1', 'pour0')
  game.leave()
  use(game, 'herbs', 'add1', 'grind', 'add0', 'smell', 'makeHerb')
  expect(game.product).toMatchObject({kind: 'herbs', name: '晚风汤', count: 1, cost: 0})
  game.leave()
  expect(game.product).toBeUndefined()
  expect(game.state.tea).toEqual([0, 1, 0])
  const yaw = use(game, 'tea', 'pour1', 'pour0', 'makeTea')
  expect(game.product).toMatchObject({kind: 'tea', cups: [[1, 2, 3], [1, 2, 3]], count: 2, cost: 2})
  expect(game.perform(yaw, 'makeTea')).toBe(false)
  expect(game.perform(yaw, 'pour1', 'drag')).toBe(false)
  game.another()
  expect(game.product).toBeUndefined()
  expect(game.perform(yaw, 'pour1')).toBe(false)
  expect(game.perform(yaw, 'pour1', 'drag')).toBe(true)
  game.leave()
  use(game, 'dango', 'fire', 'flip', 'fire', 'brush0', 'makeDango')
  expect(game.product).toMatchObject({kind: 'dango', heat: [1, 1], count: 1, cost: 2})
  game.leave()
  expect(trialGoal(game.state)).toBe('done')
  expect(game.state).toMatchObject({stock: [0, 2, 0], drinks: 2, skewers: 1, bags: 1, spent: 4})
})
