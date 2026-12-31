import {expect, it} from 'vitest'
import {act, productOf, trialStart, type State} from './workshop'
import {completed, deliver, orderGuide, previewMatch, selectTicket, startOrders, stockProduct} from './workshopOrders'

const doSteps = (s:State,...steps:string[]) => steps.reduce(act,s)
const opening=()=>startOrders([1,2,3,4,5,6])
const grow=['nextTrain','nextTrain','nextTrain']

it('点单只指路，做对的两杯按浓淡分别预留，交给客人才收钱',()=>{
  const empty=trialStart()
  const orders=selectTicket(opening(),4)
  expect(orderGuide(orders,empty).goal).toBe('garden')
  const basket=act(empty,'harvest')
  expect(orderGuide(orders,basket).goal).toBe('herbs')
  const cups=doSteps(basket,'pour1','pour1','pour1')
  expect(previewMatch(orders,cups,'tea')?.map(t=>t.id)).toEqual([1,2])
  expect(deliver(orders,[1,2])).toBe(orders)
  const full=stockProduct(orders,productOf(cups,act(cups,'makeTea'))!)
  expect(full.income).toBe(0)
  expect(full.shelf).toEqual([])
  const first=deliver(full,[2,2,4])
  expect(first.income).toBe(8)
  expect(deliver(first,[2])).toBe(first)
  expect(deliver(first,[1,2]).income).toBe(16)
  expect(startOrders([7,8],first)).toBe(first)
})

it('分错浓淡或刷错酱不交单。柜里的货可留给后面点同样口味的客人',()=>{
  const basket=act(trialStart(),'harvest')
  const cups=doSteps(basket,'tea1','pour0','pour1','pour0','pour1','pour0')
  const orders=opening()
  expect(previewMatch(orders,cups,'tea')).toEqual([])
  const held=stockProduct(orders,productOf(cups,act(cups,'makeTea'))!)
  expect(held.shelf).toHaveLength(2)
  expect(deliver(held,[1,2])).toBe(held)
  const dango=doSteps(basket,'fire','flip','fire','brush1')
  expect(previewMatch(held,dango,'dango')).toEqual([])
  const next=startOrders([5,6,7,8],{...held,tickets:held.tickets.map(t=>({...t,status:'served'}))})
  expect(next.tickets.filter(t=>t.status==='ready').map(t=>t.id)).toEqual([5,6])
  expect(next.shelf).toHaveLength(0)
  expect(deliver(next,[1,2])).toBe(next)
  expect(deliver(next,[5,6]).income).toBe(16)
})

it('三桌全用自种原料。先后加料、两味同磨、三味同磨分别交单，每次药汤只收一人的钱',()=>{
  let s=trialStart(), b=opening()
  function make(confirm:string,...steps:string[]){
    const recipe=doSteps(s,...steps)
    s=act(recipe,confirm)
    const p=productOf(recipe,s)
    expect(p,confirm).toBeDefined()
    b=stockProduct(b,p!)
    b=deliver(b,b.tickets.map(t=>t.id))
  }
  for(const i of [0,1,2]){
    if(i>0){
      expect(completed(b)).toBe(true)
      b=startOrders([1,2,3,4,5,6,7,8],b)
      s=doSteps(s,...grow)
    }
    if(i===1) s=act(s,'seed1')
    s=act(s,'harvest')
    make('makeTea','tea'+i,...(i===1?['pour0','pour1','pour0','pour1','pour0']:['pour0','pour0','pour0']))
    make('makeDango',...(i===1?['fire','fire','flip','fire','fire']:['fire','flip','fire']),'dip'+i,'brush'+i)
    make('makeHerb',...(i===0?['add1','grind','add0']:i===1?['add0','add1','grind']:['add0','add1','add2','grind']),'smell')
    expect(completed(b)).toBe(true)
    expect(b.income).toBe((i+1)*32)
    expect(b.shelf).toHaveLength((i+1)*2)
  }
  expect(b.income-s.spent).toBe(84)
  expect(s.stock).toEqual([4,1,0])
  expect(startOrders([],b)).toBe(b)
})
