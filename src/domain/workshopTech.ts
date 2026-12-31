import type { State, WorkshopTechId } from './workshop.ts'
import type { OrderBook } from './workshopOrders.ts'

export type {WorkshopTechId} from './workshop.ts'
export type WorkshopTech = Readonly<{
  id: WorkshopTechId
  category: '药圃'|'茶摊'|'团子摊'|'石钵'|'点单'
  name: string
  price: number
  requires: string
  effect: string
}>

// 岛上手册与手作工位共用报价。独立试玩已摆好四个工位，不再收建摊费。
export const workshopTech: readonly WorkshopTech[] = [
  {id:'bed3',category:'药圃',name:'第三畦',price:24,requires:'亲手收获一茬',effect:'增种赤穗姜，三班车后可多收三份。'},
  {id:'bed4',category:'药圃',name:'第四畦',price:48,requires:'已有第三畦',effect:'再添一畦月柚，四畦一茬最多收十二份。'},
  {id:'rotation',category:'药圃',name:'轮种木牌',price:18,requires:'手动改过一次下茬',effect:'选好下茬，开启轮种。每次收获后交替种两种作物。'},
  {id:'sieve',category:'茶摊',name:'细茶筛',price:24,requires:'卖出第一杯手作茶',effect:'每壶茶底从两文减到一文。'},
  {id:'tray',category:'茶摊',name:'分味杯托',price:36,requires:'同一壶茶满足两张订单',effect:'可把两味料分别拖入左右杯，分味茶每杯九文。'},
  {id:'grill',category:'团子摊',name:'双签炉',price:36,requires:'亲手烤成一串',effect:'两串可一起烤，各自翻面、刷酱和离火。'},
  {id:'brush',category:'团子摊',name:'小刷',price:30,requires:'亲手做过两种酱味',effect:'按颗刷酱，刷错可覆盖。双味团子每串十二文。'},
  {id:'pestle',category:'石钵',name:'刻度杵',price:18,requires:'亲手扎过一包药汤',effect:'开启连磨后，一次转动可把整钵磨至细末。'},
  {id:'dish',category:'石钵',name:'分香碟',price:36,requires:'亲手扎过晚风汤和清柚汤',effect:'先留半份，研磨后再放回整片，调出「两头甜」。'},
  {id:'clip',category:'点单',name:'留料夹',price:12,requires:'交过一次手作订单',effect:'给一份订单预留篮里的料。同壶两杯只占一夹。'},
  {id:'clip2',category:'点单',name:'第二个留料夹',price:18,requires:'已有留料夹',effect:'可同时给两处工位留料。'},
  {id:'recommend',category:'点单',name:'今日推荐',price:24,requires:'同一摊卖过两种口味',effect:'选一道推荐菜，影响后续愿意尝新的客人。可免费换菜。'},
]

function meets(id:WorkshopTechId,s:State,book:OrderBook) {
  switch(id){
    case 'bed3': return s.harvested
    case 'bed4': return s.tools.includes('bed3')
    case 'rotation': return s.changedSeed
    case 'sieve': return book.soldTea.length>0
    case 'tray': return book.learnedPour
    case 'grill': return s.skewers>0
    case 'brush': return s.glazes.length>=2
    case 'pestle': return s.bags>0
    case 'dish': return s.recipes.includes('晚风汤') && s.recipes.includes('清柚汤')
    case 'clip': return book.income>0
    case 'clip2': return s.tools.includes('clip')
    case 'recommend': return book.soldTea.length>=2 || book.soldDango.length>=2
  }
}

export function workshopBudget(s:State,book:OrderBook) {
  return book.income-s.spent
}

export function quoteTech(s:State, book:OrderBook, item:WorkshopTech) {
  const owned=s.tools.includes(item.id)
  const short=Math.max(0,item.price-workshopBudget(s,book))
  const ready=meets(item.id,s,book)
  const reason=owned?'已置办':!ready?item.requires:short?'还差 '+short+' 文':'可置办'
  return {owned,ready,short,canBuy:!owned && ready && !short,reason}
}

// 只接收标识。校验所需经历与可支配收入后一次扣款，重复提交不重复计费。
export function buyTech(s:State,book:OrderBook,id:string):State {
  const item=workshopTech.find(x=>x.id===id)
  if(!item || !quoteTech(s,book,item).canBuy) return s
  const addBed=id==='bed3'||id==='bed4'
  const beds=addBed?[...s.beds,{crop:id==='bed3'?2:0,age:0,keep:false,next:null}]:s.beds
  return {...s,beds,tools:[...s.tools,item.id],spent:s.spent+item.price,
    message:'已置办'+item.name+'，花了 '+item.price+' 文。'+item.effect}
}
