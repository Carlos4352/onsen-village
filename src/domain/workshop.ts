// 图册和潮见岛试玩共用手作规则，时间和库存由调用方提供。
export type Station = 'garden' | 'tea' | 'dango' | 'herbs'
export type Bed = { crop: number; age: number; keep: boolean; next: number | null }
export type State = {
  stock: number[]
  beds: Bed[]
  train: number
  tea: number[]  // 每口的杯号，0 左，1 右，包括自动续倒的几口
  flavor: number
  heat: number[]
  face: number
  sauce: number
  grind: number[]
  tested: boolean
  drinks: number
  skewers: number
  bags: number
  spent: number
  message: string
}

export const crops = ['月柚', '风铃叶', '赤穗姜']
const teas = ['柚子茶', '清叶茶', '暖姜茶']
export const sauces = ['柚蜜酱', '青叶酱', '姜糖酱']
const notes = ['甜香', '凉香', '暖香']
export const grades = ['不放', '整片', '轻捣', '细末']
export const roast = ['原色', '金黄', '焦香']
export const pours = [1, 1, 2, 2, 3, 3]

export function initial(): State {
  return {
    stock: [3, 3, 3], train: 0,
    beds: [0, 1].map(crop => ({ crop, age: 3, keep: false, next: null })),
    tea: [], flavor: 0, heat: [0, 0], face: 0, sauce: -1, grind: [1, 1, 0], tested: false,
    drinks: 0, skewers: 0, bags: 0, spent: 0, message: '',
  }
}

function missing(s: State, ids: number[]) {
  const absent = ids.filter(i => !s.stock[i]).map(i => crops[i])
  return absent.length ? `还缺${absent.join('、')}，去药圃补料，做法会保留。` : ''
}

export function teaInfo(s: State) {
  const cups: number[][] = [[], []]
  s.tea.forEach((cup, i) => cups[cup].push(pours[i]))
  const sums = cups.map(cup => cup.reduce((a, b) => a + b, 0))
  const labels = cups.map((cup, i) => {
    if (!cup.length) return '空杯'
    const delta = sums[i] - 2 * cup.length
    return delta < 0 ? '偏淡' : delta > 0 ? '偏浓' : '适中'
  })
  const next = pours[s.tea.length] ?? 0
  const full = s.tea.length === pours.length
  const equal = full && sums[0] === sums[1]
  const name = teas[s.flavor]
  const result = equal ? '两杯一样浓' : sums[0] < sums[1] ? '左淡右浓' : '左浓右淡'
  const lack = missing(s, [s.flavor])
  const text = full ? `${result}。${lack}` : `下一口${['', '偏淡', '浓淡适中', '偏浓'][next]}，点杯子倒茶。`
  return { cups, sums, labels, next, full, equal, name, text, canMake: full && !lack }
}

export function dangoInfo(s: State) {
  const ready = s.heat.every(x => x > 0) && s.sauce >= 0
  const lack = s.sauce < 0 ? '' : missing(s, [s.sauce])
  const sides = `正面${roast[s.heat[0]]}，背面${roast[s.heat[1]]}`
  const glaze = s.sauce < 0 ? '待选酱' : sauces[s.sauce]
  return { sides, glaze, lack, text: `${sides}，${glaze}。${lack}`, canMake: ready && !lack }
}

export function herbInfo(s: State) {
  const pick = [0, 1, 2].filter(i => s.grind[i] > 0).sort((a, b) => s.grind[b] - s.grind[a])
  const [first, second] = pick
  const ready = pick.length === 2
  const same = ready && s.grind[first] === s.grind[second]
  const lack = ready ? missing(s, pick) : ''
  let name = ''
  let text = '只选两味，再点试杯。'
  if (ready) {
    if (same && pick.includes(0) && pick.includes(2)) name = '暖柚汤'
    else if (!same && first === 1 && second === 0) name = '晚风汤'
    else if (!same && first === 0 && second === 1) name = '回甘汤'
    else name = '自配药汤'
    text = same ? `${notes[first]}和${notes[second]}同时出现。` : `先闻到${notes[first]}，再闻到${notes[second]}。`
    text = s.tested ? text + lack : '两味都选好了，点试杯闻香。'
  }
  return { pick, same, ready, name, text, canMake: ready && s.tested && !lack }
}

// 只在确认时扣料。缺料则原样留下整份草稿。
function make(s: State, cmd: string): State {
  const stock = s.stock.slice()
  if (cmd === 'makeTea') {
    const tea = teaInfo(s)
    if (!tea.canMake) return { ...s, message: tea.text }
    stock[s.flavor]--
    return { ...s, stock, tea: [], flavor: 0, drinks: s.drinks + 2, spent: s.spent + 2,
      message: `做好两杯${tea.name}，茶底花了 2 文。` }
  }
  if (cmd === 'makeDango') {
    if (s.heat.includes(0)) return { ...s, message: '两面都要烤一下。' }
    if (s.sauce < 0) return { ...s, message: '先选一碟酱。' }
    const dango = dangoInfo(s)
    if (!dango.canMake) return { ...s, message: dango.text }
    stock[s.sauce]--
    return { ...s, stock, heat: [0, 0], face: 0, sauce: -1, skewers: s.skewers + 1, spent: s.spent + 2,
      message: `做好一串${sauces[s.sauce]}团子，米团花了 2 文。` }
  }
  const herb = herbInfo(s)
  if (!herb.canMake) return { ...s, message: herb.text }
  for (const i of herb.pick) stock[i]--
  return { ...s, stock, grind: [1, 1, 0], tested: false, bags: s.bags + 1,
    message: `扎好一包${herb.name}，可供三人使用。` }
}

function harvest(s: State): State {
  const stock = s.stock.slice()
  const beds = s.beds.map(b => {
    if (b.keep || b.age !== 3) return b
    stock[b.crop] += 3
    return { ...b, age: 0, crop: b.next ?? b.crop, next: null }
  })
  const count = stock.reduce((n, qty, i) => n + qty - s.stock[i], 0)
  return { ...s, stock, beds, message: count ? `收获 ${count} 份，下一茬已种好。` : '未熟或已留景，这次不收。' }
}

export function harvestCount(s: State) {
  const result = harvest(s)
  return result.stock.reduce((n, amount, i) => n + amount - s.stock[i], 0)
}

export function act(s: State, cmd: string): State {
  const n = Number(cmd.slice(-1))
  if (cmd === 'nextTrain') {
    const beds = s.beds.map(b => ({ ...b, age: Math.min(3, b.age + 1) }))
    return { ...s, beds, train: s.train + 1, message: `第 ${s.train + 1} 班车靠站。` }
  }
  if (cmd === 'harvest') return harvest(s)
  if (/^(keep|seed)[01]$/.test(cmd)) {
    const beds = s.beds.slice()
    const b = beds[n]
    if (cmd.startsWith('keep')) {
      beds[n] = { ...b, keep: !b.keep }
      return { ...s, beds, message: b.keep ? '已摘下留景牌。' : '已留景，整园采收会跳过这畦。' }
    }
    const crop = ((b.next ?? b.crop) + 1) % crops.length
    beds[n] = { ...b, next: crop === b.crop ? null : crop }
    return { ...s, beds, message: `下茬种${crops[crop]}，本茬保留。` }
  }
  if (/^tea[012]$/.test(cmd)) {
    const draft = { ...s, flavor: n }
    const tea = teaInfo(draft)
    return { ...draft, message: tea.full ? tea.text : `本壶做${teas[n]}。` }
  }
  if (/^cup[01]$/.test(cmd)) {
    if (s.tea.length >= pours.length) return { ...s, message: '两杯都满了，可以退一步。' }
    const tea = [...s.tea, n]
    if (tea.filter(i => i === n).length === 3) {
      while (tea.length < pours.length) tea.push(1 - n)
    }
    const draft = { ...s, tea }
    return { ...draft, message: teaInfo(draft).text }
  }
  if (cmd === 'undoTea') {
    // 从第一杯装满的那次点击开始，后面的续倒都属于同一个动作。
    const levels = [0, 0]
    const fill = s.tea.findIndex(i => ++levels[i] === 3)
    return { ...s, tea: s.tea.slice(0, fill < 0 ? -1 : fill), message: s.tea.length ? '已退回上一步。' : '还没倒茶。' }
  }
  if (cmd === 'clearTea') return { ...s, tea: [], message: '可以重新分茶了。' }
  if (cmd === 'flip') return { ...s, face: 1 - s.face, message: s.face ? '现在烤正面。' : '现在烤背面。' }
  if (cmd === 'fire' || cmd === 'back') {
    const heat = s.heat.slice()
    heat[s.face] = Math.max(0, Math.min(2, heat[s.face] + (cmd === 'fire' ? 1 : -1)))
    return { ...s, heat, message: `${s.face ? '背面' : '正面'} · ${roast[heat[s.face]]}` }
  }
  if (/^sauce[012]$/.test(cmd)) return { ...s, sauce: n, message: missing(s, [n]) || `试刷${sauces[n]}。` }
  if (cmd === 'clearDango') return { ...s, heat: [0, 0], face: 0, sauce: -1, message: '换一串重新试。' }
  if (/^bowl[012]$/.test(cmd)) {
    const grind = s.grind.slice()
    grind[n] = (grind[n] + 1) % grades.length
    return { ...s, grind, tested: false, message: `${crops[n]} · ${grades[grind[n]]}` }
  }
  if (cmd === 'smell') {
    const draft = { ...s, tested: herbInfo(s).ready }
    return { ...draft, message: herbInfo(draft).text }
  }
  if (cmd === 'clearHerb') return { ...s, grind: [1, 1, 0], tested: false, message: '重新试香，不扣原料。' }
  if (cmd === 'makeTea' || cmd === 'makeDango' || cmd === 'makeHerb') return make(s, cmd)
  return s
}

// 试玩从收第一篮开始。图册仍用 initial()，打开任意工位都能试。
export function trialStart(): State {
  return { ...initial(), stock: [0, 0, 0] }
}

const actions: Record<Station, string[]> = {
  garden: ['seed0', 'seed1', 'keep0', 'keep1', 'harvest'],
  tea: ['tea0', 'tea1', 'tea2', 'cup0', 'cup1', 'undoTea', 'clearTea', 'makeTea'],
  dango: ['fire', 'flip', 'back', 'sauce0', 'sauce1', 'sauce2', 'clearDango', 'makeDango'],
  herbs: ['bowl0', 'bowl1', 'bowl2', 'smell', 'clearHerb', 'makeHerb'],
}

// 只接受当前工位的点击。列车到站由海岛时钟单独调用 act(s, 'nextTrain')。
export function workAt(s: State, station: Station, cmd: string): State {
  return actions[station].includes(cmd) ? act(s, cmd) : s
}

// 只有确认并入库时才产生一份结果。售卖、挂池等可从这里读取，动画不会重复结算。
export function productOf(before: State, after: State) {
  const cost = after.spent - before.spent
  if (after.drinks > before.drinks) {
    const tea = teaInfo(before)
    return {kind: 'tea', name: tea.name, detail: tea.text, cups: tea.cups,
      flavor: before.flavor, count: after.drinks - before.drinks, cost} as const
  }
  if (after.skewers > before.skewers) {
    const dango = dangoInfo(before)
    return {kind: 'dango', name: dango.glaze + '团子', detail: dango.sides, heat: [...before.heat],
      sauce: before.sauce, count: after.skewers - before.skewers, cost} as const
  }
  if (after.bags > before.bags) {
    const herb = herbInfo(before)
    return {kind: 'herbs', name: herb.name, detail: herb.text, grind: [...before.grind],
      count: after.bags - before.bags, cost} as const
  }
}
export type Product = NonNullable<ReturnType<typeof productOf>>
export const trialNeeds = {drinks: 2, skewers: 1, bags: 1} as const

// 推荐顺序不限制操作。缺料时保留草稿，回药圃采收或等下一茬。
export function trialGoal(s: State): Station | 'done' {
  const kinds = s.stock.filter(qty => qty > 0).length
  if (s.drinks < trialNeeds.drinks) {
    const haveTea = s.tea.length ? s.stock[s.flavor] > 0 : kinds > 0
    return haveTea ? 'tea' : 'garden'
  }
  if (s.skewers < trialNeeds.skewers) {
    const haveSauce = s.sauce >= 0 ? s.stock[s.sauce] > 0 : kinds > 0
    return haveSauce ? 'dango' : 'garden'
  }
  if (s.bags < trialNeeds.bags) {
    if (s.tested && !herbInfo(s).canMake) return 'garden'
    return kinds >= 2 ? 'herbs' : 'garden'
  }
  return 'done'
}
