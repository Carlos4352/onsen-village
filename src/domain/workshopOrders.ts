import { availableStock, crops, dangoInfo, herbInfo, roast, sauces, teaInfo, teas, type Product, type State, type Station } from './workshop'

type Kind = Exclude<Station, 'garden'>
type NewDish = 'tray'|'brush'|'dish'
type Feature = NewDish|'dango0'|'dango1'|'dango2'|'tea0'|'tea1'|'tea2'
type Portion = { key: string, name: string }
export type Dish = Portion & {
  kind: Kind
  detail: string
  how: string
  price: number
  ingredients: readonly number[]
}
export type Ticket = {
  id: number
  guest: number
  dish: Dish
  status: 'waiting' | 'ready' | 'served'
}
export type OrderBook = {
  round: number
  tickets: readonly Ticket[]
  selected?: number
  shelf: readonly Portion[]
  income: number
  soldTea: readonly string[]
  soldDango: readonly string[]
  learnedPour: boolean
  tried: readonly NewDish[]
  sample?: NewDish
  feature?: Feature
}

// 单独记录每杯和每人份。一包汤能交三次，一壶茶也能分给不同客人。
const teaKey = (flavor: number, strength: string, mixed=false) =>
  (mixed?'tray/':'tea/')+flavor+'/'+strength
const dangoKey = (pattern: readonly number[], heat: readonly number[]) => 'dango/'+pattern.join('')+'/'+heat.join('-')
const soupKey = (name: string) => 'herbs/' + name

function tea(i: number, strength: '偏淡' | '偏浓' | '适中', mixed=false): Dish {
  const action = strength==='适中' ? '左右交替倒，让两杯一样浓。' : '先给同一只杯倒三口，就能做出一淡一浓。'
  return {kind:'tea', name:teas[i], detail:strength, ingredients:[i], price:mixed?9:8,
    key:teaKey(i, strength,mixed), how:`选${crops[i]}。${action}`}
}

function dango(i: number, heat: number): Dish {
  return {kind:'dango', name:sauces[i].slice(0,-1)+'团子', detail:'两面'+roast[heat], price:10,
    key:dangoKey([i,i,i],[heat,heat]), ingredients:[i],
    how:`每面烤${heat===1?'一':'两'}次，刷上${sauces[i]}。`}
}

function soup(name: string, detail: string, how: string, ingredients: number[]): Dish {
  return {kind:'herbs',name,detail,how,ingredients,price:6,key:soupKey(name)}
}

const menus = [
  [tea(0,'偏淡'),tea(0,'偏浓'),dango(0,1),soup('晚风汤','先凉后甜','风铃叶先磨一档，再加整片月柚。别再磨，试香后扎包。',[0,1])],
  [tea(1,'适中'),tea(1,'适中'),dango(1,2),soup('清柚汤','两味同磨','月柚和风铃叶一起入钵，同磨一档，试香后扎包。',[0,1])],
  [tea(2,'偏淡'),tea(2,'偏浓'),dango(2,1),soup('三和汤','三味同磨','月柚、风铃叶、赤穗姜全放进石钵，同磨一档再试香。',[0,1,2])],
]
export const tableCount = menus.length

// 试卖保留一次机会。推荐牌只替换下一桌愿意尝新的菜，不改已经贴出的单。
const specials:readonly {id:NewDish,name:string}[]=[
  {id:'tray',name:'分味茶'},{id:'brush',name:'双味团子'},{id:'dish',name:'两头甜'},
]
const regulars:readonly {id:Feature,name:string}[]=[
  {id:'tea0',name:teas[0]},{id:'tea1',name:teas[1]},{id:'tea2',name:teas[2]},
  {id:'dango0',name:'柚蜜团子'},{id:'dango1',name:'青叶团子'},{id:'dango2',name:'姜糖团子'},
]
export function menuOptions(book:OrderBook,s:State) {
  const known=specials.filter(x=>s.tools.includes(x.id))
  const trial=known.filter(x=>!book.tried.includes(x.id))
  const choices=s.tools.includes('recommend')?[...regulars,...known]:[]
  const choice=book.sample??book.feature
  const waiting=choice && !acceptsDish(book.round+1,choice)
  return {trial,choices,waiting}
}

export function chooseMenu(book:OrderBook,s:State,mode:'sample'|'feature',id:string):OrderBook {
  const {trial,choices}=menuOptions(book,s)
  if(!id) return {...book,[mode]:undefined}
  if(mode==='sample'){
    const sample=trial.find(item=>item.id===id)
    return sample?{...book,sample:sample.id}:book
  }
  const feature=choices.find(item=>item.id===id)
  return feature?{...book,feature:feature.id}:book
}

// 开放试卖后，每轮第二桌只有一位茶客愿尝新，第三桌是指定口味。未匹配的机会顺延。
function acceptsDish(round:number,id:Feature){
  if(round<=tableCount) return true
  const request=(round-1)%tableCount
  return request===0 || (request===1 && !id.startsWith('tea') && id!=='tray')
}

// 没有主动点选时，头三桌沿用原客单。第四桌起可继续攒钱。
function dishes(round:number,book?:OrderBook) {
  const menu=menus[(round-1)%tableCount].slice()
  if(round>tableCount && (round-1)%tableCount===0) menu[3]=menus[1][3]
  const chosen=book?.sample ?? book?.feature
  if(!chosen || !acceptsDish(round,chosen)) return menu
  const i=Number(chosen.at(-1))
  if(chosen==='tray'){
    // 两杯按人交单，补做一杯时仍要按分味配方备齐一壶的料。
    const recipe={ingredients:[0,1],how:'把月柚拖到左杯、风铃叶拖到右杯，前三口倒进左杯。'}
    menu[0]={...tea(0,'偏淡',true),...recipe}
    menu[1]={...tea(1,'偏浓',true),...recipe}
  }else if(chosen==='brush'){
    menu[2]={kind:'dango',name:'双味团子',detail:'柚蜜、柚蜜、青叶',price:12,ingredients:[0,1],
      key:dangoKey([0,0,1],[1,1]),how:'两面金黄。先刷整串柚蜜，再选小刷蘸青叶酱，刷靠签柄的最后一颗。'}
  }else if(chosen==='dish'){
    menu[3]=soup('两头甜','先甜再凉后甜','月柚拖到分香碟，磨一档。加叶同磨一档，再把碟中半份拖回石钵。',[0,1])
  }else if(chosen.startsWith('tea')){
    menu[0]=tea(i,'偏淡')
    menu[1]=tea(i,'偏浓')
  }else menu[2]=dango(i,i===1?2:1)
  return menu
}

export function nextDishes(book:OrderBook) {
  return dishes(book.round+1,book)
}

function portions(p: Product): Portion[] {
  if(p.kind==='tea') return p.strengths.map((strength,i)=>({key:teaKey(p.flavors[i],strength,p.flavors[0]!==p.flavors[1]),name:teas[p.flavors[i]]+' · '+strength}))
  if(p.kind==='dango') return [{key:dangoKey(p.pattern,p.heat),name:p.name+' · '+p.detail}]
  return Array.from({length:3*p.count},()=>({key:soupKey(p.name),name:p.name}))
}

// 逐份预留，两个客人要同一种茶也不会占用同一杯。
function reserve(book: OrderBook): OrderBook {
  const shelf = book.shelf.slice()
  const tickets = book.tickets.map(t => {
    if(t.status!=='waiting') return t
    const index = shelf.findIndex(p=>p.key===t.dish.key)
    if(index<0) return t
    shelf.splice(index,1)
    return {...t,status:'ready' as const}
  })
  return {...book,tickets,shelf}
}

// 客人点单后，记住当时的号牌。列车进出不撤单，不用追着客人跑。
export function startOrders(guests: readonly number[], previous?: OrderBook, continueServing=false): OrderBook {
  if(previous && (!completed(previous) || (!continueServing && previous.round>=tableCount))) return previous
  const round = (previous?.round ?? 0)+1
  const used = new Set(previous?.tickets.map(t=>t.guest))
  const roster = [...new Set(guests)]
  roster.sort((a,b)=>Number(used.has(a))-Number(used.has(b)) || a-b)
  const tickets = dishes(round,previous).map((dish,i):Ticket=>{
    const id = (round-1)*4+i+1
    // 空位用预订号，避免顾客不足时卡住独立试玩。负号区分站台号。
    return {id,guest:roster[i] ?? -id,dish,status:'waiting'}
  })
  const tried=previous?.tried??[]
  const selected=previous?.sample
  const usedTrial=selected && acceptsDish(round,selected)
  return reserve({round,tickets,income:previous?.income ?? 0,shelf:previous?.shelf ?? [],
    learnedPour:previous?.learnedPour??false,soldTea:previous?.soldTea??[],soldDango:previous?.soldDango??[],
    tried:usedTrial?[...tried,selected]:tried,sample:usedTrial?undefined:selected,feature:previous?.feature})
}

export function stockProduct(book: OrderBook, product: Product) {
  const next=reserve({...book,shelf:[...book.shelf,...portions(product)]})
  if(product.kind==='tea' && !book.learnedPour &&
    next.tickets.filter((t,i)=>t.dish.kind==='tea' && t.status==='ready' && book.tickets[i].status==='waiting').length===2)
    return {...next,learnedPour:true}
  return next
}

export function completed(book: OrderBook) {
  return book.tickets.every(t=>t.status==='served')
}

export function selectTicket(book: OrderBook, id: number): OrderBook {
  return book.tickets.some(t=>t.id===id && t.status==='waiting') ? {...book,selected:id} : book
}

export function deliver(book: OrderBook, ids: readonly number[]): OrderBook {
  let income = book.income
  const soldTea=new Set(book.soldTea),soldDango=new Set(book.soldDango)
  const tickets = book.tickets.map(t=>{
    if(t.status!=='ready' || !ids.includes(t.id)) return t
    income+=t.dish.price
    if(t.dish.kind==='tea') soldTea.add(t.dish.name)
    if(t.dish.kind==='dango') soldDango.add(t.dish.name)
    return {...t,status:'served' as const}
  })
  return income===book.income ? book : {...book, tickets, income,soldTea:[...soldTea],soldDango:[...soldDango]}
}

// 一壶茶的两张单只占一夹。只锁已有原料，不预支、不挪作他用。
export function clipOptions(book:OrderBook,s:State) {
  const waiting=book.tickets.filter(t=>t.status==='waiting')
  const places=[...new Set(waiting.map(t=>t.dish.kind))]
  const limit=s.tools.includes('clip2')?2:s.tools.includes('clip')?1:0
  return places.map(kind=>{
    const ingredients=[...new Set(waiting.filter(t=>t.dish.kind===kind).flatMap(t=>t.dish.ingredients))]
    const held=s.clips.some(c=>c.kind===kind)
    const absent=ingredients.filter(i=>availableStock(s,kind,i)<=0)
    const reason=held?'':s.clips.length>=limit?'没有空夹':absent.length?'缺'+absent.map(i=>crops[i]).join('、'):''
    return {kind,ingredients,held,reason}
  })
}

export function clipOrder(book:OrderBook,s:State,id:string):State {
  const row=clipOptions(book,s).find(x=>x.kind===id)
  if(!row || row.reason) return s
  const {kind,ingredients,held}=row
  const clips=held?s.clips.filter(c=>c.kind!==kind):[...s.clips,{kind,ingredients}]
  return {...s,clips,message:(held?'已松夹，原料未扣。':'已留好'+ingredients.map(i=>crops[i]).join('和')+'，确认制作后才扣料。')}
}

export function orderGuide(book: OrderBook, s: State, station?: Station) {
  const open = book.tickets.filter(t=>t.status==='waiting')
  const focus = open.find(t=>t.id===book.selected) ?? open.at(0)
  const local = open.find(t=>t.dish.kind===station && t.id===book.selected) ?? open.find(t=>t.dish.kind===station)
  const missing = focus && focus.dish.ingredients.find(i=>availableStock(s,focus.dish.kind,i)<=0)
  const ready = book.tickets.filter(t=>t.status==='ready')
  const goal: Station | 'done' = missing!==undefined ? 'garden' : focus?.dish.kind ?? ready.at(0)?.dish.kind ?? 'done'
  return {goal,focus,local,missing,ready,done:completed(book)}
}

// 试做时已经能判断口味，留给玩家一次不扣料的修改机会。
export function previewMatch(book: OrderBook, s: State, station: Station) {
  let keys: string[] = []
  if(station==='tea') {
    const t=teaInfo(s)
    if(t.canMake) keys=t.labels.map((label,i)=>teaKey(t.flavors[i],label,t.ingredients.length>1))
  } else if(station==='dango' && dangoInfo(s).canMake) keys=[dangoKey(dangoInfo(s).pattern,s.heat)]
  else if(station==='herbs') {
    const h=herbInfo(s)
    if(h.canMake) keys=[soupKey(h.name)]
  }
  if(!keys.length) return
  const waiting=book.tickets.filter(t=>t.status==='waiting' && t.dish.kind===station)
  const matches=waiting.filter(t=>{
    const index=keys.indexOf(t.dish.key)
    if(index<0) return false
    keys.splice(index,1)
    return true
  })
  // 同壶两杯共用一夹。只匹配其中一杯时仍要保住另一杯的料。
  if(matches.length!==waiting.length && s.clips.some(c=>c.kind===station)) return []
  return matches
}
