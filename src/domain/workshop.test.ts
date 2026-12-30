import { expect, test } from 'vitest'
import { act, harvestCount, trialGoal, trialStart, workAt, type State, type Station } from './workshop'

const use = (s: State, station: Station, ...commands: string[]) =>
  commands.reduce((prev, cmd) => workAt(prev, station, cmd), s)

test('空篮开局，一次收两畦就够备齐茶、团子和晚风汤，重复确认不多扣', () => {
  const start = trialStart()
  expect(start.stock).toEqual([0, 0, 0])
  expect(trialGoal(start)).toBe('garden')
  const basket = use(start, 'garden', 'harvest', 'harvest')
  expect(basket.stock).toEqual([3, 3, 0])
  expect(trialGoal(basket)).toBe('tea')
  const tea = use(basket, 'tea', 'cup0', 'cup0', 'cup0', 'makeTea', 'makeTea')
  expect(trialGoal(tea)).toBe('dango')
  const dango = use(tea, 'dango', 'fire', 'flip', 'fire', 'sauce0', 'makeDango', 'makeDango')
  expect(trialGoal(dango)).toBe('herbs')
  const done = use(dango, 'herbs', 'bowl1', 'smell', 'makeHerb', 'makeHerb')
  expect(trialGoal(done)).toBe('done')
  expect(done).toMatchObject({ stock: [0, 2, 0], drinks: 2, skewers: 1, bags: 1, spent: 4 })
  expect(start).toEqual(trialStart())
})

test('只能点自己工位上的东西，来车由海岛时钟决定', () => {
  const start = trialStart()
  expect(use(start, 'tea', 'harvest', 'fire', 'seed0', 'cup2', 'bowl1', 'nextTrain')).toBe(start)
  const tea = use(use(start, 'garden', 'harvest'), 'tea', 'cup1', 'cup1', 'cup1')
  expect(use(tea, 'herbs', 'makeTea', 'undoTea', 'sauce1')).toBe(tea)
  expect(use(tea, 'garden', 'nextTrain', 'makeTea')).toBe(tea)
  expect(use(tea, 'dango', 'makeTea', 'makeHerb')).toBe(tea)
})

test('留景跳收，没熟不采，缺料保留草稿，第三班到站后可以补做', () => {
  const kept = use(trialStart(), 'garden', 'keep0', 'keep1', 'harvest')
  expect(harvestCount(kept)).toBe(0)
  expect(trialGoal(kept)).toBe('garden')
  const harvested = use(kept, 'garden', 'seed1', 'keep1', 'harvest')
  const draft = use(harvested, 'tea', 'tea2', 'cup1', 'cup1', 'cup1', 'makeTea')
  expect(draft).toMatchObject({ stock: [0, 3, 0], drinks: 0, spent: 0 })
  expect(trialGoal(draft)).toBe('garden')
  const growing = act(act(draft, 'nextTrain'), 'nextTrain')
  expect(harvestCount(growing)).toBe(0)
  const ready = act(growing, 'nextTrain')
  expect(harvestCount(ready)).toBe(3)
  const basket = workAt(ready, 'garden', 'harvest')
  expect(trialGoal(basket)).toBe('tea')
  expect(workAt(basket, 'tea', 'makeTea')).toMatchObject({ stock: [0, 3, 2], drinks: 2, spent: 2 })
})

test('先调汤也行，换茶和团子的口味不影响完成', () => {
  const basket = use(trialStart(), 'garden', 'harvest')
  const bags = use(basket, 'herbs', 'bowl0', 'smell', 'makeHerb')
  const dango = use(bags, 'dango', 'sauce1', 'fire', 'flip', 'fire', 'makeDango')
  expect(trialGoal(dango)).toBe('tea')
  const tea = use(dango, 'tea', 'tea1', 'cup1', 'cup1', 'cup1', 'makeTea')
  expect(trialGoal(tea)).toBe('done')
  expect(tea.stock).toEqual([2, 0, 0])
})
