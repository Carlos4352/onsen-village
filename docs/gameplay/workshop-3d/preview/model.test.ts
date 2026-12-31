import { test } from 'node:test'
import { deepStrictEqual as same, equal, match } from 'node:assert/strict'
import { act, initial, teaInfo, dangoInfo, herbInfo, harvestCount, type State } from './model.ts'

const run = (s: State, ...commands: string[]) => commands.reduce(act, s)
const split = ['pour0', 'pour0', 'pour0']
const golden = ['fire', 'flip', 'fire', 'brush0']
const evening = ['add1', 'grind', 'add0', 'smell']

test('初始两畦都熟。点一次整园采收只收非留景畦，换种只改下茬', () => {
  const s = run(initial(), 'keep0', 'seed1')
  same(s.beds[1], { crop: 1, age: 3, keep: false, next: 2 })
  equal(harvestCount(initial()), 6)
  equal(harvestCount(s), 3)
  const harvested = run(s, 'harvest', 'harvest')
  equal(harvestCount(harvested), 0)
  same(harvested.stock, [3, 6, 3])
  same(harvested.beds[1], { crop: 2, age: 0, keep: false, next: null })
  const growing = run(harvested, 'nextTrain', 'nextTrain', 'harvest')
  equal(growing.beds[1].age, 2)
  same(growing.stock, harvested.stock)
  const ripe = run(growing, 'nextTrain', 'nextTrain', 'keep0', 'harvest')
  equal(ripe.train, 4)
  same(ripe.stock, [6, 6, 6])
  same(ripe.beds.map(b => b.age), [0, 0])
})

test('连续提壶往左杯倒三口得到一淡一浓。自动续倒和最后一次手倒合在一起撤销', () => {
  const s = run(initial(), ...split)
  const info = teaInfo(s)
  same(info.cups, [[1, 1, 2], [2, 3, 3]])
  same(info.sums, [4, 8])
  same(info.labels, ['偏淡', '偏浓'])
  equal(info.equal, false)
  equal(info.next, 0)
  same(act(s, 'pour1').tea, s.tea)
  same(act(s, 'undoTea').tea, [0, 0])
  same(run(initial(), 'pour0', 'pour1', 'undoTea').tea, [0])
  const even = run(s, 'clearTea', 'pour0', 'pour1', 'pour0', 'pour1', 'pour0')
  equal(teaInfo(even).equal, true)
  same(teaInfo(even).sums, [6, 6])
})

test('选味不改浓淡，未满一壶不扣料。三种口味都能各做两杯', () => {
  let s = run(initial(), 'pour0', 'makeTea', 'clearTea')
  equal(s.spent, 0)
  same(s.stock, [3, 3, 3])
  for (const [i, name] of ['柚子茶', '清叶茶', '暖姜茶'].entries()) {
    s = run(s, ...split, 'tea' + i)
    equal(teaInfo(s).name, name)
    same(teaInfo(s).sums, [4, 8])
    s = act(s, 'makeTea')
  }
  same(s.stock, [2, 2, 2])
  same([s.drinks, s.spent], [6, 6])
})

test('遍历每种手倒顺序。每步可撤销，20 种结果都恰好两杯各三口', () => {
  const results = new Set<string>()
  function visit(s: State) {
    const info = teaInfo(s)
    if (info.full) {
      same(info.cups.map(c => c.length), [3, 3])
      equal(info.sums[0] + info.sums[1], 12)
      results.add(s.tea.join(''))
      return
    }
    for (const id of ['pour0', 'pour1']) {
      const after = act(s, id)
      same(act(after, 'undoTea').tea, s.tea)
      visit(after)
    }
  }
  visit(initial())
  equal(results.size, 20)
})

test('团子两面分别升降火候。停手、换酱和来车不会继续烤', () => {
  const s = run(initial(), 'back', 'fire', 'fire', 'fire', 'flip', 'brush0', 'makeDango')
  same(s.heat, [2, 0])
  equal(s.skewers, 0)
  const done = run(s, 'fire', 'fire', 'back', 'nextTrain', 'brush2')
  same(done.heat, [2, 1])
  equal(dangoInfo(done).canMake, true)
  const made = run(done, 'makeDango', 'makeDango')
  same(made.stock, [3, 3, 2])
  equal(made.skewers, 1)
  equal(made.spent, 2)
  same(made.heat, [0, 0])
  equal(made.sauce, -1)
})

test('调汤可用两味或三味。改粗细后重新试香，顺序决定方名', () => {
  const a = run(initial(), ...evening)
  equal(herbInfo(a).name, '晚风汤')
  same(herbInfo(a).pick, [1, 0])
  equal(herbInfo(run(initial(), 'add0', 'grind', 'add1', 'smell')).name, '回甘汤')
  const warm = run(initial(), 'add0', 'add2', 'smell')
  equal(herbInfo(warm).same, true)
  equal(herbInfo(warm).name, '暖柚汤')
  const changed = act(a, 'grind')
  equal(changed.tested, false)
  equal(act(changed, 'makeHerb').bags, 0)
  const three = run(a, 'add2', 'smell')
  equal(herbInfo(three).ready, true)
  equal(act(three, 'makeHerb').bags, 1)
  const reset = act(a, 'clearHerb')
  same(reset.grind, [0, 0, 0])
  equal(reset.tested, false)
})

test('三个工位可同时试做。确认各扣一次，重复点击不多花钱，用同样的动作能重放', () => {
  const source = initial()
  const draft = run(source, ...evening, ...split, ...golden)
  same(draft.stock, [3, 3, 3])
  equal(draft.spent, 0)
  const finish = ['makeHerb', 'makeHerb', 'makeTea', 'makeTea', 'makeDango', 'makeDango']
  const done = run(draft, ...finish)
  same([done.bags, done.drinks, done.skewers, done.spent], [1, 2, 1, 4])
  same(done.stock, [0, 2, 3])
  same(source, initial())
  same(done, run(initial(), ...evening, ...split, ...golden, ...finish))
})

test('最后一份月柚已经做了团子。其他草稿仍在，缺料不扣，采收后可继续', () => {
  const source = { ...initial(), stock: [1, 1, 0] }
  const s = run(source, ...split, ...evening, ...golden, 'makeDango', 'makeTea', 'makeHerb')
  same(s.stock, [0, 1, 0])
  same([s.spent, s.drinks, s.bags], [2, 0, 0])
  equal(s.tea.length, 6)
  equal(s.tested, true)
  match(s.message, /缺月柚/)
  const recovered = run(s, 'harvest', 'makeTea', 'makeHerb')
  same(recovered.stock, [1, 3, 0])
  same([recovered.spent, recovered.drinks, recovered.bags], [4, 2, 1])
  same(source.stock, [1, 1, 0])
})
