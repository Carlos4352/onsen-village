import { expect, test } from 'vitest'
import { accepts, act, dangoInfo, harvestCount, herbInfo, productOf, teaInfo, trialGoal, trialStart, workAt, type State, type Station } from './workshop'

const use = (s: State, station: Station, ...commands: string[]) =>
  commands.reduce((prev, cmd) => workAt(prev, station, cmd, accepts(station, cmd, 'drag') ? 'drag' : 'click'), s)

test('空篮开局，一次收两畦就够备齐茶、团子和晚风汤，重复确认不多扣', () => {
  const start = trialStart()
  expect(start.stock).toEqual([0, 0, 0])
  expect(trialGoal(start)).toBe('garden')
  const basket = use(start, 'garden', 'harvest', 'harvest')
  expect(basket.stock).toEqual([3, 3, 0])
  expect(trialGoal(basket)).toBe('tea')
  const tea = use(basket, 'tea', 'pour0', 'pour0', 'pour0', 'makeTea', 'makeTea')
  expect(trialGoal(tea)).toBe('dango')
  const dango = use(tea, 'dango', 'fire', 'flip', 'fire', 'brush0', 'makeDango', 'makeDango')
  expect(trialGoal(dango)).toBe('herbs')
  const done = use(dango, 'herbs', 'add1', 'grind', 'add0', 'smell', 'makeHerb', 'makeHerb')
  expect(trialGoal(done)).toBe('done')
  expect(done).toMatchObject({ stock: [0, 2, 0], drinks: 2, skewers: 1, bags: 1, spent: 4 })
  expect(start).toEqual(trialStart())
})

test('只能点自己工位上的东西，来车由海岛时钟决定', () => {
  const start = trialStart()
  expect(use(start, 'tea', 'harvest', 'fire', 'seed0', 'cup2', 'add1', 'nextTrain')).toBe(start)
  const tea = use(use(start, 'garden', 'harvest'), 'tea', 'pour1', 'pour1', 'pour1')
  expect(use(tea, 'herbs', 'makeTea', 'undoTea', 'brush1')).toBe(tea)
  expect(use(tea, 'garden', 'nextTrain', 'makeTea')).toBe(tea)
  expect(use(tea, 'dango', 'makeTea', 'makeHerb')).toBe(tea)
})

test('留景跳收，没熟不采，缺料保留草稿，第三班到站后可以补做', () => {
  const kept = use(trialStart(), 'garden', 'keep0', 'keep1', 'harvest')
  expect(harvestCount(kept)).toBe(0)
  expect(trialGoal(kept)).toBe('garden')
  const harvested = use(kept, 'garden', 'seed1', 'keep1', 'harvest')
  const draft = use(harvested, 'tea', 'tea2', 'pour1', 'pour1', 'pour1', 'makeTea')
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
  const bags = use(basket, 'herbs', 'add0', 'grind', 'add1', 'smell', 'makeHerb')
  const dango = use(bags, 'dango', 'brush1', 'fire', 'flip', 'fire', 'makeDango')
  expect(trialGoal(dango)).toBe('tea')
  const tea = use(dango, 'tea', 'tea1', 'pour1', 'pour1', 'pour1', 'makeTea')
  expect(trialGoal(tea)).toBe('done')
  expect(tea.stock).toEqual([2, 0, 0])
})

test('点击茶壶、杯子、酱碟、刷子、料碗、石钵和研磨棒都不能加工，点击也不能冒充拖放', () => {
  const basket = act(trialStart(), 'harvest')
  const draft = act(act(basket, 'dip0'), 'add1')
  const blocked: Record<Station, string[]> = {
    garden: [],
    tea: ['spout', 'cup0', 'cup1', 'pour0', 'pour1'],
    dango: ['brush', 'sauce0', 'sauce1', 'sauce2', 'dip0', 'dip1', 'dip2', 'brush0', 'brush1', 'brush2'],
    herbs: ['mortar', 'grind', 'bowl0', 'bowl1', 'bowl2', 'add0', 'add1', 'add2'],
  }
  for (const id of Object.keys(blocked) as Station[]) {
    for (const cmd of blocked[id]) expect(workAt(draft, id, cmd), cmd).toBe(draft)
  }
  for (const cmd of ['spout', 'cup0', 'cup1', 'brush', 'sauce1', 'bowl0', 'mortar']) {
    expect(act(draft, cmd), cmd).toBe(draft)
  }
  expect(workAt(draft, 'herbs', 'grind', 'drag').grind).toEqual([0, 2, 0])
  expect(workAt(draft, 'tea', 'pour0', 'drag').tea).toEqual([0])
  expect(workAt(draft, 'dango', 'brush0', 'drag').sauce).toBe(0)
  expect(workAt(draft, 'tea', 'pour0')).toBe(draft)
  expect(workAt(draft, 'tea', 'tea1', 'drag')).toBe(draft)
  expect(workAt(draft, 'dango', 'add2', 'drag')).toBe(draft)
})

test('拖壶每次倒一口，自动续倒可以连同上一步撤销。交替倒能均分', () => {
  const start = use(trialStart(), 'garden', 'harvest')
  const held = use(start, 'tea', 'pour1', 'pour1', 'pour1')
  expect(held.tea).toEqual([1, 1, 1, 0, 0, 0])
  expect(act(held, 'undoTea').tea).toEqual([1, 1])
  const equal = use(start, 'tea', 'pour0', 'pour1', 'pour0', 'pour1', 'pour0')
  expect(teaInfo(equal).equal).toBe(true)
  expect(productOf(held, act(held, 'makeTea'))).toMatchObject({strengths: ['偏浓', '偏淡']})
})

test('蘸酱单独保留，刷上才算。蘸新口味后旧酱不会替客人交单', () => {
  const start = use(trialStart(), 'garden', 'harvest')
  const dipped = use(start, 'dango', 'fire', 'flip', 'fire', 'dip1')
  expect(dipped).toMatchObject({sauce: -1, dip: 1, spent: 0})
  expect(dangoInfo(dipped).canMake).toBe(false)
  const brushed = use(dipped, 'dango', 'brush1')
  expect(brushed).toMatchObject({sauce: 1, dip: 1, spent: 0})
  expect(dangoInfo(brushed).canMake).toBe(true)
  expect(dangoInfo(act(brushed, 'dip0')).canMake).toBe(false)
  const made = use(brushed, 'dango', 'brush0', 'makeDango')
  expect(made).toMatchObject({sauce: -1, dip: -1, spent: 2, stock: [2, 3, 0]})
})

test('石钵先磨一味和两味同磨成汤不同，改料清掉试香，扎包才扣料', () => {
  const start = use(trialStart(), 'garden', 'harvest')
  const evening = use(start, 'herbs', 'add1', 'grind', 'add0', 'add0', 'smell')
  expect(evening.grind).toEqual([1, 2, 0])
  expect(herbInfo(evening).name).toBe('晚风汤')
  const next = use(evening, 'herbs', 'grind', 'makeHerb')
  expect(next).toMatchObject({grind: [2, 3, 0], tested: false, bags: 0, stock: start.stock})
  const clear = use(next, 'herbs', 'clearHerb', 'add0', 'add1', 'grind', 'smell')
  expect(clear.grind).toEqual([2, 2, 0])
  expect(herbInfo(clear).name).toBe('清柚汤')
  const made = act(clear, 'makeHerb')
  expect(made).toMatchObject({grind:[0, 0, 0], bags:1, stock:[2, 2, 0]})
})

test('三味可同磨，同步变细，到细末为止。缺料不能部分扣掉', () => {
  const start = use(trialStart(), 'garden', 'harvest')
  const draft = use(start, 'herbs', 'add0', 'add1', 'add2', 'grind', 'smell')
  expect(herbInfo(draft)).toMatchObject({same:true, name:'三和汤', canMake:false})
  expect(act(draft, 'makeHerb')).toMatchObject({bags:0, stock:start.stock})
  const supplied = {...start, stock:[3,3,3]}
  const all = use(supplied, 'herbs', 'add0', 'add1', 'add2', 'grind', 'grind', 'grind', 'smell')
  expect(all.grind).toEqual([3,3,3])
  expect(herbInfo(all)).toMatchObject({name:'三和汤', canMake:true, canGrind:false})
  expect(act(all, 'makeHerb')).toMatchObject({bags:1, stock:[2,2,2]})
})
