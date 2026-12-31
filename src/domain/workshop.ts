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
  sauce: number  // 已刷上团子的酱
  dip: number    // 刷头上的酱，蘸一下还没有刷
  grind: number[]
  tested: boolean
  drinks: number
  skewers: number
  bags: number
  spent: number
  message: string
}

export const crops = ['月柚', '风铃叶', '赤穗姜']
export const teas = ['柚子茶', '清叶茶', '暖姜茶']
export const sauces = ['柚蜜酱', '青叶酱', '姜糖酱']
const notes = ['甜香', '凉香', '暖香']
export const grades = ['不放', '整片', '轻捣', '细末']
export const roast = ['原色', '金黄', '焦香']
export const pours = [1, 1, 2, 2, 3, 3]

export function initial(): State {
  return {
    stock: [3, 3, 3], train: 0,
    beds: [0, 1].map(crop => ({ crop, age: 3, keep: false, next: null })),
    tea: [], flavor: 0, heat: [0, 0], face: 0, sauce: -1, dip: -1, grind: [1, 1, 0], tested: false,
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
  const text = full ? `${result}。${lack}` : `下一口${['', '偏淡', '浓淡适中', '偏浓'][next]}，拖杯或点杯接茶。`
  return { cups, sums, labels, next, full, equal, name, text, canMake: full && !lack }
}

export function dangoInfo(s: State) {
  const pending = s.dip >= 0 && s.sauce !== s.dip
  const ready = s.heat.every(x => x > 0) && s.sauce >= 0 && !pending
  const lack = pending ? `刷子蘸了${sauces[s.dip]}，拖到团子上刷一遍。` : s.sauce < 0 ? '' : missing(s, [s.sauce])
  const sides = `正面${roast[s.heat[0]]}，背面${roast[s.heat[1]]}`
  const glaze = s.sauce < 0 ? '待选酱' : sauces[s.sauce]
  return { sides, glaze, lack, text: `${sides}，${glaze}。${lack}`, canMake: ready && !lack }
}

// 同一钵里可以先磨一味，再放下一味；磨得越细越早出香。
export function herbInfo(s: State) {
  const pick = s.grind.map((_, i) => i).filter(i => s.grind[i]).sort((a, b) => s.grind[b] - s.grind[a])
  const [first, second] = pick
  const ready = pick.length >= 2
  const canGrind = pick.some(i => s.grind[i] < grades.length - 1)
  const same = ready && pick.every(i => s.grind[i] === s.grind[first])
  const together = same && s.grind[first] >= 2
  const lack = ready ? missing(s, pick) : ''
  let name = ''
  let text = pick.length ? '还差一味。可以先磨，再放下一味。' : '把两味或三味原料拖到石钵里。'
  if (ready) {
    if (pick.length === 3) name = together ? '三和汤' : '自配药汤'
    else if (same && pick.includes(0) && pick.includes(2)) name = '暖柚汤'
    else if (together && first === 0 && second === 1) name = '清柚汤'
    else if (!same && first === 1 && second === 0) name = '晚风汤'
    else if (!same && first === 0 && second === 1) name = '回甘汤'
    else name = '自配药汤'
    const levels = [...new Set(pick.map(i => s.grind[i]))]
    const scent = levels.map(g => {
      const names = pick.filter(i => s.grind[i] === g).map(i => notes[i])
      return names.length < 3 ? names.join('和') : names[0] + '、' + names[1] + '和' + names[2]
    })
    const aroma = same ? `${scent[0]}同时出现。` : `先闻到${scent.join('，再闻到')}。`
    text = s.tested ? aroma + lack : '料齐了，可以一起磨，也可以直接试香。'
  }
  return { pick, same, ready, canGrind, name, text, canMake: ready && s.tested && !lack }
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
    if (s.sauce < 0 && s.dip < 0) return { ...s, message: '先选一碟酱。' }
    const dango = dangoInfo(s)
    if (!dango.canMake) return { ...s, message: dango.text }
    stock[s.sauce]--
    return { ...s, stock, heat: [0, 0], face: 0, sauce: -1, dip: -1, skewers: s.skewers + 1, spent: s.spent + 2,
      message: `做好一串${sauces[s.sauce]}团子，米团花了 2 文。` }
  }
  const herb = herbInfo(s)
  if (!herb.canMake) return { ...s, message: herb.text }
  for (const i of herb.pick) stock[i]--
  return { ...s, stock, grind: [0, 0, 0], tested: false, bags: s.bags + 1,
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
  if (cmd === 'spout') {
    const [left, right] = teaInfo(s).cups
    return act(s, left.length <= right.length ? 'cup0' : 'cup1')
  }
  if (/^(cup|pour)[01]$/.test(cmd)) {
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
  if (/^dip[012]$/.test(cmd)) return { ...s, dip: n, message: `蘸好了${sauces[n]}。拖动刷子抹到团子上。` }
  if (cmd === 'brush') return s.dip < 0 ? { ...s, message: '先把刷子拖进一碟酱里。' } : act(s, 'brush' + s.dip)
  if (/^(sauce|brush)[012]$/.test(cmd)) {
    return { ...s, sauce: n, dip: n, message: missing(s, [n]) || `刷好了${sauces[n]}。` }
  }
  if (cmd === 'clearDango') return { ...s, heat: [0, 0], face: 0, sauce: -1, dip: -1, message: '换一串重新试。' }
  if (cmd === 'mortar') {
    const grind = s.grind.map((grade, i) => grade || (s.stock[i] > 0 ? 1 : 0))
    if (grind.every((grade, i) => grade === s.grind[i])) {
      return { ...s, message: grind.some(Boolean) ? '手边的原料都放进钵了。' : '原料篮空了，去药圃收一篮。' }
    }
    return { ...s, grind, tested: false, message: '手边的原料都放进去了，转动研磨棒一起磨。' }
  }
  if (cmd === 'grind') {
    const info = herbInfo(s)
    if (!info.canGrind) return { ...s, message: info.pick.length ? '已经磨得很细了。' : '先往石钵里放些原料。' }
    const grind = s.grind.map(g => g ? Math.min(g + 1, grades.length - 1) : 0)
    return { ...s, grind, tested: false, message: `${info.pick.map(i => crops[i]).join('、')}磨好了。` }
  }
  if (/^add[012]$/.test(cmd) && s.grind[n]) return { ...s, message: `钵里已经有${crops[n]}了。` }
  if (/^(bowl|add)[012]$/.test(cmd)) {
    const grind = s.grind.slice()
    grind[n] = (grind[n] + 1) % grades.length
    return { ...s, grind, tested: false, message: `${crops[n]} · ${grades[grind[n]]}` }
  }
  if (cmd === 'smell') {
    const draft = { ...s, tested: herbInfo(s).ready }
    return { ...draft, message: herbInfo(draft).text }
  }
  if (cmd === 'clearHerb') return { ...s, grind: [0, 0, 0], tested: false, message: '石钵清空了，不扣原料。' }
  if (cmd === 'makeTea' || cmd === 'makeDango' || cmd === 'makeHerb') return make(s, cmd)
  return s
}

// 试玩从收第一篮开始。图册仍用 initial()，打开任意工位都能试。
export function trialStart(): State {
  return { ...initial(), stock: [0, 0, 0], grind: [0, 0, 0] }
}

const actions: Record<Station, string[]> = {
  garden: ['seed0', 'seed1', 'keep0', 'keep1', 'harvest'],
  tea: ['tea0', 'tea1', 'tea2', 'cup0', 'cup1', 'pour0', 'pour1', 'spout', 'undoTea', 'clearTea', 'makeTea'],
  dango: ['fire', 'flip', 'back', 'sauce0', 'sauce1', 'sauce2', 'dip0', 'dip1', 'dip2', 'brush', 'brush0', 'brush1', 'brush2', 'clearDango', 'makeDango'],
  herbs: ['bowl0', 'bowl1', 'bowl2', 'add0', 'add1', 'add2', 'mortar', 'grind', 'smell', 'clearHerb', 'makeHerb'],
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
    return {kind: 'tea', name: tea.name, detail: tea.text, cups: tea.cups, strengths: tea.labels,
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
