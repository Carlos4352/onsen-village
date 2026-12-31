// 图册和潮见岛试玩共用手作规则，时间和库存由调用方提供。
export type WorkshopTechId = 'bed3'|'bed4'|'rotation'|'sieve'|'tray'|'grill'|'brush'|'pestle'|'dish'|'clip'|'clip2'|'recommend'
export type Station = 'garden' | 'tea' | 'dango' | 'herbs'
export type Bed = { crop: number; age: number; keep: boolean; next: number | null; rotate?: boolean }
export type Craft = Exclude<Station,'garden'>
export type Skewer = { heat:number[], face:number, sauce:number, pattern?:number[] }
export type Clip = { kind:Craft, ingredients:readonly number[] }
const unique = (list:number[]) => [...new Set(list)]
const shops = {tea:'茶摊', dango:'团子摊', herbs:'调香案'} as const
export type State = {
  stock: number[]
  tools: WorkshopTechId[]
  harvested: boolean
  changedSeed: boolean
  recipes: string[]
  glazes: number[]
  clips: Clip[]
  cupFlavors?: number[]
  pattern?: number[] // 小刷从签尖到柄记录三颗团子的最终酱味
  spare?: Skewer
  detailBrush?: boolean
  doubleGrind?: boolean
  split?: { id:number, grade:number } // 零表示还在分香碟上，回钵后另记粗细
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
    tools: [], harvested:false, changedSeed:false, recipes:[], glazes:[], clips:[],
    beds: [0, 1].map(crop => ({ crop, age: 3, keep: false, next: null })),
    tea: [], flavor: 0, heat: [0, 0], face: 0, sauce: -1, dip: -1, grind: [0, 0, 0], tested: false,
    drinks: 0, skewers: 0, bags: 0, spent: 0, message: '',
  }
}

export function availableStock(s:State,kind:Craft,i:number) {
  return s.stock[i]-s.clips.filter(c=>c.kind!==kind && c.ingredients.includes(i)).length
}
function missing(s: State, kind:Craft, ids: number[]) {
  const absent = ids.filter(i => !s.stock[i]).map(i => crops[i])
  if(absent.length) return '还缺'+absent.join('、')+'，去药圃补料，做法会保留。'
  const reserved=ids.find(i=>availableStock(s,kind,i)<=0)
  if(reserved!==undefined){
    const owner=s.clips.find(c=>c.kind!==kind && c.ingredients.includes(reserved))!
    return crops[reserved]+'留给'+shops[owner.kind]+'了。可换料、松夹或另补料。'
  }
  return ''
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
  const flavors = s.cupFlavors ?? [s.flavor,s.flavor]
  const ingredients = unique(flavors)
  const name = ingredients.map(i=>teas[i]).join('、')
  const cost = s.tools.includes('sieve') ? 1 : 2
  const result = equal ? '两杯一样浓' : sums[0] < sums[1] ? '左淡右浓' : '左浓右淡'
  const lack = missing(s,'tea',ingredients)
  const text = full ? `${result}。${lack}` : `下一口${['', '偏淡', '浓淡适中', '偏浓'][next]}。`
  return { cups, sums, labels, flavors, ingredients, cost, next, full, equal, name, text, canMake: full && !lack }
}

export function dangoInfo(s: State) {
  const pattern=s.pattern ?? [s.sauce,s.sauce,s.sauce]
  const ingredients=unique(pattern.filter(i=>i>=0))
  const pending = s.dip >= 0 && s.sauce !== s.dip
  const ready = s.heat.every(x => x > 0) && !pattern.includes(-1) && !pending
  const lack = pending ? '刷子蘸了'+sauces[s.dip]+'，拖到团子上刷一遍。'
    : ingredients.length>2 ? '一串最多两味，换个酱盖过一颗。' : missing(s,'dango',ingredients)
  const sides = '正面'+roast[s.heat[0]]+'，背面'+roast[s.heat[1]]
  const glaze = pattern.includes(-1) ? '待选酱' : ingredients.map(i=>sauces[i]).join('和')
  return { pattern, ingredients, sides, glaze, lack, text: sides+'，'+glaze+'。'+lack, canMake: ready && !lack }
}

// 同一钵里可以先磨一味，再放下一味；磨得越细越早出香。
export function herbInfo(s: State) {
  const pick = s.grind.map((_, i) => i).filter(i => s.grind[i]).sort((a, b) => s.grind[b] - s.grind[a])
  const [first, second] = pick
  const held = s.split?.grade===0
  const ready = pick.length >= 2 && !held
  const layers=pick.map(id=>({id,grade:s.grind[id]}))
  if(s.split?.grade) layers.push(s.split)
  layers.sort((a,b)=>b.grade-a.grade)
  const canGrind = layers.some(layer=>layer.grade<grades.length-1)
  const same = ready && layers.every(layer=>layer.grade===s.grind[first])
  const together = same && s.grind[first] >= 2
  const lack = ready ? missing(s,'herbs',pick) : ''
  let name = ''
  let text = pick.length ? '还差一味。可以先磨，再放下一味。' : '把两味或三味原料拖到石钵里。'
  if (held) text = '小碟留着半份'+crops[s.split!.id]+'。按需研磨后拖回石钵。'
  if (ready) {
    if (s.split?.id===0 && s.split.grade===1 && s.grind[0]===3 && s.grind[1]===2 && !s.grind[2]) name='两头甜'
    else if (s.split && s.split.grade!==s.grind[s.split.id]) name='自配药汤'
    else if (pick.length === 3) name = together ? '三和汤' : '自配药汤'
    else if (same && pick.includes(0) && pick.includes(2)) name = '暖柚汤'
    else if (together && first === 0 && second === 1) name = '清柚汤'
    else if (!same && first === 1 && second === 0) name = '晚风汤'
    else if (!same && first === 0 && second === 1) name = '回甘汤'
    else name = '自配药汤'
    const levels = [...new Set(layers.map(l=>l.grade))]
    const scent = levels.map(g => {
      const names = unique(layers.filter(l=>l.grade===g).map(l=>l.id)).map(i=>notes[i])
      return names.length < 3 ? names.join('和') : names[0] + '、' + names[1] + '和' + names[2]
    })
    const aroma = levels.length===1 ? `${scent[0]}同时出现。` : `先闻到${scent.join('，再闻到')}。`
    text = s.tested ? aroma + lack : '料齐了，可以一起磨，也可以直接试香。'
  }
  return { pick, same, layers, ready, canGrind, name, text, canMake: ready && s.tested && !lack }
}

// 只在确认时扣料。缺料则原样留下整份草稿。
function make(s: State, cmd: string): State {
  const stock = s.stock.slice()
  if (cmd === 'makeTea') {
    const tea = teaInfo(s)
    if (!tea.canMake) return { ...s, message: tea.text }
    for(const i of tea.ingredients) stock[i]--
    const cups=tea.ingredients.length===1?'两杯'+tea.name:tea.name+'各一杯'
    return { ...s, stock, tea: [], flavor: 0, cupFlavors:undefined, drinks: s.drinks + 2, spent: s.spent + tea.cost,
      message: '分好了'+cups+'，茶底花了 '+tea.cost+' 文。' }
  }
  if (cmd === 'makeDango') {
    if (s.heat.includes(0)) return { ...s, message: '两面都要烤一下。' }
    if (s.sauce < 0 && s.dip < 0) return { ...s, message: '拖动刷子蘸酱，再刷过团子。' }
    const dango = dangoInfo(s)
    if (!dango.canMake) return { ...s, message: dango.text }
    for(const i of dango.ingredients) stock[i]--
    return { ...s, stock, heat: [0, 0], face: 0, sauce: -1, dip: -1, pattern:undefined,
      glazes:unique([...s.glazes,...dango.ingredients]),skewers: s.skewers + 1, spent: s.spent + 2,
      message: '做好一串'+dango.glaze+'团子，米团花了 2 文。' }
  }
  const herb = herbInfo(s)
  if (!herb.canMake) return { ...s, message: herb.text }
  for (const i of herb.pick) stock[i]--
  return { ...s, stock, grind: [0, 0, 0], split:undefined, tested: false, bags: s.bags + 1,
    recipes:[...new Set([...s.recipes,herb.name])],
    message: `扎好一包${herb.name}，可供三人使用。` }
}

function harvest(s: State): State {
  const stock = s.stock.slice()
  const beds = s.beds.map(b => {
    if (b.keep || b.age !== 3) return b
    stock[b.crop] += 3
    return { ...b, age: 0, crop: b.next ?? b.crop, next:b.rotate?b.crop:null }
  })
  const count = stock.reduce((n, qty, i) => n + qty - s.stock[i], 0)
  return { ...s, stock, beds, harvested:s.harvested||count>0, message: count ? `收获 ${count} 份，下一茬已种好。` : '未熟或已留景，这次不收。' }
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
  if (/^(keep|seed|rotate)[0-3]$/.test(cmd)) {
    const beds = s.beds.slice()
    const b = beds[n]
    if(!b) return s
    if(cmd.startsWith('rotate')){
      if(!s.tools.includes('rotation') || b.next===null) return s
      beds[n]={...b,rotate:!b.rotate}
      return {...s,beds,message:b.rotate?'收完按下茬种，不再轮换。':'收完自动轮种'+crops[b.crop]+'和'+crops[b.next]+'。'}
    }
    if (cmd.startsWith('keep')) {
      beds[n] = { ...b, keep: !b.keep }
      return { ...s, beds, message: b.keep ? '已摘下留景牌。' : '已留景，整园采收会跳过这畦。' }
    }
    const crop = ((b.next ?? b.crop) + 1) % crops.length
    beds[n] = { ...b, next: crop === b.crop ? null : crop }
    if(crop===b.crop) delete beds[n].rotate
    return { ...s, beds, changedSeed:true, message: `下茬种${crops[crop]}，本茬保留。` }
  }
  if(/^tray[01][012]$/.test(cmd) && s.tools.includes('tray')){
    const side=Number(cmd[4])
    const cupFlavors=teaInfo(s).flavors.slice()
    cupFlavors[side]=n
    return {...s,cupFlavors,message:(side?'右杯':'左杯')+'选了'+crops[n]+'。'}
  }
  if (/^tea[012]$/.test(cmd)) {
    const draft = { ...s, flavor: n, cupFlavors:undefined }
    const tea = teaInfo(draft)
    return { ...draft, message: tea.full ? tea.text : `本壶做${teas[n]}。` }
  }
  if (/^pour[01]$/.test(cmd)) {
    if (s.tea.length >= pours.length) return { ...s, message: '两杯都满了，可以退一步。' }
    const tea = [...s.tea, n]
    if (tea.filter(i => i === n).length === 3) {
      while (tea.length < pours.length) tea.push(1 - n)
    }
    const draft = { ...s, tea }
    return { ...draft, message: teaInfo(draft).text }
  }
  if (cmd === 'undoTea') {
    // 从第一杯装满的那次倾倒开始，后面的续倒都属于同一个动作。
    const levels = [0, 0]
    const fill = s.tea.findIndex(i => ++levels[i] === 3)
    return { ...s, tea: s.tea.slice(0, fill < 0 ? -1 : fill), message: s.tea.length ? '已退回上一步。' : '还没倒茶。' }
  }
  if (cmd === 'clearTea') return { ...s, tea: [], message: '可以重新分茶了。' }
  if(cmd==='small' && s.tools.includes('brush')) return {...s,detailBrush:!s.detailBrush,message:s.detailBrush?'改用整串刷。':'从签尖向柄逐颗刷酱，最多两种味道。'}
  if(s.tools.includes('grill')){
    if(cmd==='second' && !s.spare) return {...s,spare:{heat:[0,0],face:0,sauce:-1}, message:'后签已上架，两串可以同烤。'}
    if(cmd==='swap' && s.spare) return {...s,...s.spare,pattern:s.spare.pattern,dip:-1,
      spare:{heat:s.heat,face:s.face,sauce:s.sauce,pattern:s.pattern},message:'两签已换位。翻面、蘸酱和确认只作用于前签。'}
    if(cmd==='firePair' && s.spare){
      const fire=(p:Skewer)=>p.heat.map((v,i)=>p.face===i?Math.min(2,v+1):v)
      return {...s,heat:fire(s),spare:{...s.spare,heat:fire(s.spare)},message:'两串一起烤了一次，翻面可分别操作。'}
    }
    if(cmd==='flipPair' && s.spare) return {...s,face:1-s.face,spare:{...s.spare,face:1-s.spare.face},message:'两签同时翻面。'}
  }
  if (cmd === 'flip') return { ...s, face: 1 - s.face, message: s.face ? '现在烤正面。' : '现在烤背面。' }
  if (cmd === 'fire' || cmd === 'back') {
    const heat = s.heat.slice()
    heat[s.face] = Math.max(0, Math.min(2, heat[s.face] + (cmd === 'fire' ? 1 : -1)))
    return { ...s, heat, message: `${s.face ? '背面' : '正面'} · ${roast[heat[s.face]]}` }
  }
  if (/^dip[012]$/.test(cmd)) return { ...s, dip: n, message: `蘸好了${sauces[n]}。拖动刷子抹到团子上。` }
  // 一笔蘸好再刷与分两次拖动，最后都按实际刷到的酱结算。
  if(/^paint[012][1-7]$/.test(cmd) && s.tools.includes('brush') && s.detailBrush){
    const dip=Number(cmd[5])
    const pattern=dangoInfo(s).pattern.map((v,i)=>n & (1<<i)?dip:v)
    const draft={...s,sauce:dip,dip,pattern}
    return {...draft,message:dangoInfo(draft).lack || '从签尖起为'+pattern.map(v=>sauces[v]??'未刷').join('、')+'。'}
  }
  if (/^brush[012]$/.test(cmd) && !s.detailBrush) {
    return { ...s, sauce: n, dip: n, pattern:undefined, message: missing(s, 'dango',[n]) || `刷好了${sauces[n]}。` }
  }
  if (cmd === 'clearDango') return { ...s, pattern:undefined, heat: [0, 0], face: 0, sauce: -1, dip: -1, message: '换一串重新试。' }
  if(cmd==='scale' && s.tools.includes('pestle')) return {...s,doubleGrind:!s.doubleGrind,message:s.doubleGrind?'一档松手。':'转满两格磨到细末，第一格也可以松手。'}
  if(cmd==='fine' && s.doubleGrind && s.tools.includes('pestle')) return act(act(s,'grind'),'grind')
  if(cmd==='grind') {
    const info = herbInfo(s)
    if (!info.canGrind) return { ...s, message: info.pick.length ? '已经磨得很细了。' : '先往石钵里放些原料。' }
    const grind = s.grind.map(g => g ? Math.min(g + 1, grades.length - 1) : 0)
    const split=s.split?.grade?{...s.split,grade:Math.min(3,s.split.grade+1)}:s.split
    return { ...s, grind, split, tested: false, message: `${info.pick.map(i => crops[i]).join('、')}磨好了。` }
  }
  if(/^split[012]$/.test(cmd) && s.tools.includes('dish') && !s.split && !s.grind[n]){
    const placed=act(s,'add'+n)
    return {...placed,split:{id:n,grade:0},message:crops[n]+'留了半份。磨好后从小碟拖回石钵。'}
  }
  if(cmd==='returnDose' && s.tools.includes('dish') && s.split?.grade===0)
    return {...s,split:{...s.split,grade:1},tested:false,message:'留着的半份已回钵，可以试香了。'}
  if (/^add[012]$/.test(cmd)) {
    if (s.grind[n]) return s
    const grind = s.grind.slice()
    grind[n] = 1
    return { ...s, grind, tested: false, message: `${crops[n]}已入钵。` }
  }
  if (cmd === 'smell') {
    const draft = { ...s, tested: herbInfo(s).ready }
    return { ...draft, message: herbInfo(draft).text }
  }
  if (cmd === 'clearHerb') return { ...s, split:undefined, grind: [0, 0, 0], tested: false, message: '石钵清空了，不扣原料。' }
  if (cmd === 'makeTea' || cmd === 'makeDango' || cmd === 'makeHerb') return make(s, cmd)
  return s
}

// 试玩从收第一篮开始。图册仍用 initial()，打开任意工位都能试。
export function trialStart(): State {
  return { ...initial(), stock: [0, 0, 0] }
}

export type WorkshopInput = 'click' | 'drag'

// 桌上的物件名只用于拾取。只有拖到有效位置松手才能发出倒茶、蘸刷、投料和研磨指令。
const actions: Record<Station, Record<WorkshopInput, string[]>> = {
  garden: { click: ['harvest', ...[0,1,2,3].flatMap(i=>['seed'+i,'keep'+i,'rotate'+i])], drag: [] },
  tea: {
    click: ['tea0', 'tea1', 'tea2', 'undoTea', 'clearTea', 'makeTea'],
    drag: ['pour0', 'pour1', ...[0,1,2].flatMap(i=>['tray0'+i,'tray1'+i])],
  },
  dango: {
    click: ['fire', 'flip', 'back', 'clearDango', 'makeDango','second','swap','firePair','flipPair','small'],
    drag: ['dip0', 'dip1', 'dip2', 'brush0', 'brush1', 'brush2',...[0,1,2].flatMap(i=>[1,2,3,4,5,6,7].map(m=>'paint'+i+m))],
  },
  herbs: {
    click: ['smell', 'clearHerb', 'makeHerb','scale'],
    drag: ['add0', 'add1', 'add2', 'grind','fine','split0','split1','split2','returnDose'],
  },
}

export function accepts(station: Station, cmd: string, input: WorkshopInput) {
  return actions[station][input].includes(cmd)
}

// 默认按点击处理，界面按钮不能代替拖动。列车到站由外层单独调用 act(s, 'nextTrain')。
export function workAt(s: State, station: Station, cmd: string, input: WorkshopInput = 'click'): State {
  return accepts(station, cmd, input) ? act(s, cmd) : s
}

// 只有确认并入库时才产生一份结果。售卖、挂池等可从这里读取，动画不会重复结算。
export function productOf(before: State, after: State) {
  const cost = after.spent - before.spent
  if (after.drinks > before.drinks) {
    const tea = teaInfo(before)
    return {kind: 'tea', name: tea.name, detail: tea.text, cups: tea.cups, strengths: tea.labels,
      flavor: before.flavor, flavors:tea.flavors, count: after.drinks - before.drinks, cost} as const
  }
  if (after.skewers > before.skewers) {
    const dango = dangoInfo(before)
    return {kind: 'dango', name: dango.glaze + '团子', detail: dango.sides, heat: [...before.heat],
      sauce: before.sauce, pattern:dango.pattern, count: after.skewers - before.skewers, cost} as const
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
