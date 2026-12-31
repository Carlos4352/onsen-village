import { crops, dangoInfo, herbInfo, roast, sauces, teaInfo, teas, type Product, type State, type Station } from './workshop'

type Kind = Exclude<Station, 'garden'>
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
}

// 单独记录每杯和每人份。一包汤能交三次，一壶茶也能分给不同客人。
const teaKey = (flavor: number, strength: string) => `tea/${flavor}/${strength}`
const dangoKey = (sauce: number, heat: readonly number[]) => `dango/${sauce}/${heat[0]}-${heat[1]}`
const soupKey = (name: string) => 'herbs/' + name

function tea(i: number, strength: '偏淡' | '偏浓' | '适中'): Dish {
  const action = strength==='适中' ? '两只杯子轮流接茶，最后一口自动补满。' : '先让一只杯子接满三口，另一只会自动接完。'
  return {kind:'tea', name:teas[i], detail:strength, ingredients:[i], price:8,
    key:teaKey(i, strength), how:`选${crops[i]}。${action}`}
}

function dango(i: number, heat: number): Dish {
  return {kind:'dango', name:sauces[i].slice(0,-1)+'团子', detail:'两面'+roast[heat], price:10,
    key:dangoKey(i,[heat,heat]), ingredients:[i],
    how:`每面烤${heat===1?'一':'两'}次，拖刷子蘸${sauces[i]}，刷过团子。`}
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

function portions(p: Product): Portion[] {
  if(p.kind==='tea') return p.strengths.map(strength=>({key:teaKey(p.flavor,strength),name:p.name+' · '+strength}))
  if(p.kind==='dango') return [{key:dangoKey(p.sauce,p.heat),name:p.name+' · '+p.detail}]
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
export function startOrders(guests: readonly number[], previous?: OrderBook): OrderBook {
  if(previous && (!completed(previous) || previous.round>=tableCount)) return previous
  const round = (previous?.round ?? 0)+1
  const used = new Set(previous?.tickets.map(t=>t.guest))
  const roster = [...new Set(guests)]
  roster.sort((a,b)=>Number(used.has(a))-Number(used.has(b)) || a-b)
  const tickets = menus[round-1].map((dish,i):Ticket=>{
    const id = (round-1)*4+i+1
    // 空位用预订号，避免顾客不足时卡住独立试玩。负号区分站台号。
    return {id,guest:roster[i] ?? -id,dish,status:'waiting'}
  })
  return reserve({round,tickets,income:previous?.income ?? 0,shelf:previous?.shelf ?? []})
}

export function stockProduct(book: OrderBook, product: Product) {
  return reserve({...book,shelf:[...book.shelf,...portions(product)]})
}

export function completed(book: OrderBook) {
  return book.tickets.every(t=>t.status==='served')
}

export function selectTicket(book: OrderBook, id: number): OrderBook {
  return book.tickets.some(t=>t.id===id && t.status==='waiting') ? {...book,selected:id} : book
}

export function deliver(book: OrderBook, ids: readonly number[]): OrderBook {
  let income = book.income
  const tickets = book.tickets.map(t=>{
    if(t.status!=='ready' || !ids.includes(t.id)) return t
    income+=t.dish.price
    return {...t,status:'served' as const}
  })
  return income===book.income ? book : {...book, tickets, income}
}

export function orderGuide(book: OrderBook, s: State, station?: Station) {
  const open = book.tickets.filter(t=>t.status==='waiting')
  const focus = open.find(t=>t.id===book.selected) ?? open.at(0)
  const local = open.find(t=>t.dish.kind===station && t.id===book.selected) ?? open.find(t=>t.dish.kind===station)
  const missing = focus?.dish.ingredients.find(i=>s.stock[i]===0)
  const ready = book.tickets.filter(t=>t.status==='ready')
  const goal: Station | 'done' = missing!==undefined ? 'garden' : focus?.dish.kind ?? ready.at(0)?.dish.kind ?? 'done'
  return {goal,focus,local,missing,ready,done:completed(book)}
}

// 试做时已经能判断口味，留给玩家一次不扣料的修改机会。
export function previewMatch(book: OrderBook, s: State, station: Station) {
  let keys: string[] = []
  if(station==='tea') {
    const t=teaInfo(s)
    if(t.canMake) keys=t.labels.map(label=>teaKey(s.flavor,label))
  } else if(station==='dango' && dangoInfo(s).canMake) keys=[dangoKey(s.sauce,s.heat)]
  else if(station==='herbs') {
    const h=herbInfo(s)
    if(h.canMake) keys=[soupKey(h.name)]
  }
  if(!keys.length) return
  return book.tickets.filter(t=>{
    if(t.status!=='waiting') return false
    const index=keys.indexOf(t.dish.key)
    if(index<0) return false
    keys.splice(index,1)
    return true
  })
}
