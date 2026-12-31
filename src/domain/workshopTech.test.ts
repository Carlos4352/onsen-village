import {expect,it} from 'vitest'
import {act,availableStock,dangoInfo,herbInfo,initial,productOf,teaInfo,trialStart,workAt,type State} from './workshop'
import {chooseMenu,clipOptions,clipOrder,completed,deliver,menuOptions,nextDishes,orderGuide,previewMatch,startOrders,stockProduct,type OrderBook} from './workshopOrders'
import {buyTech,quoteTech,workshopBudget,workshopTech,type WorkshopTechId} from './workshopTech'

const run=(s:State,...steps:string[])=>steps.reduce(act,s)
const train=['nextTrain','nextTrain','nextTrain']
const divide=['pour0','pour0','pour0']
const gold=['fire','flip','fire']
const order=(income=0):OrderBook=>({...startOrders([]),income})
function tools(...ids:WorkshopTechId[]):State {return {...initial(),tools:ids}}
function cook(s:State,b:OrderBook,cmd:string,...steps:string[]){
  const draft=run(s,...steps)
  const done=act(draft,cmd)
  const made=productOf(draft,done)
  if(!made) throw Error(done.message)
  const ready=stockProduct(b,made)
  return {s:done,b:deliver(ready,b.tickets.map(t=>t.id))}
}

// 按原三桌实际做完，不预置经历、解锁或货物。
function thirdTable(){
  let trial={s:trialStart(),b:order()}
  for(const i of [0,1,2]){
    if(i){
      trial.b=startOrders([],trial.b)
      trial.s=run(trial.s,...train)
    }
    if(i===1) trial.s=act(trial.s,'seed1')
    trial.s=act(trial.s,'harvest')
    trial=cook(trial.s,trial.b,'makeTea','tea'+i,...(i===1?['pour0','pour1','pour0','pour1','pour0']:divide))
    trial=cook(trial.s,trial.b,'makeDango',...(i===1?['fire','fire','flip','fire','fire']:gold),'brush'+i)
    trial=cook(trial.s,trial.b,'makeHerb',...(i===0?['add1','grind','add0']:i===1?['add0','add1','grind']:['add0','add1','add2','grind']),'smell')
    expect(completed(trial.b)).toBe(true)
  }
  return trial
}

it('五条科技线都从亲手做起。余额、未收钱、同壶、重购和二阶条件都在下单时复查',()=>{
  expect(new Set(workshopTech.map(t=>t.id)).size).toBe(12)
  const empty=trialStart()
  for(const item of workshopTech) expect(buyTech(empty,order(),item.id)).toBe(empty)
  expect(buyTech(empty,order(200),'bed3')).toBe(empty)
  const s=act(empty,'harvest')
  expect(buyTech(s,order(23),'bed3')).toBe(s)
  const third=buyTech(s,order(24),'bed3')
  expect(third.beds[2]).toMatchObject({age:0,crop:2})
  expect(buyTech(third,order(100),'bed3')).toBe(third)
  expect(buyTech(third,order(100),'unknown')).toBe(third)
  const tea=run(s,...divide)
  const unsold=stockProduct(order(100),productOf(tea,act(tea,'makeTea'))!)
  expect(unsold.learnedPour).toBe(true)
  expect(buyTech(s,unsold,'sieve')).toBe(s)
  expect(buyTech(s,deliver(unsold,[1]),'sieve').spent).toBe(24)
  const {s:finished,b}=thirdTable()
  expect(workshopBudget(finished,b)).toBe(84)
  expect(workshopTech.filter(x=>!quoteTech(finished,b,x).canBuy).map(x=>x.id)).toEqual(['bed4','clip2'])
  const all=workshopTech.reduce((prev,item)=>buyTech(prev,{...b,income:900},item.id),finished)
  expect(all.tools).toHaveLength(12)
  expect(all.spent).toBe(12+workshopTech.reduce((sum,t)=>sum+t.price,0))
})

it('四畦首收需等车。手动换种后可按畦轮种，留景跳过，摘牌后接着轮换',()=>{
  const {s,b}=thirdTable()
  const more={...b,income:200}
  const four=buyTech(buyTech(buyTech(s,more,'bed3'),more,'bed4'),more,'rotation')
  const planting=run(four,'seed3','rotate3','keep3',...train,'harvest')
  expect(planting.beds[3]).toMatchObject({age:3,keep:true,crop:0,next:1})
  expect(planting.stock).toEqual([7,1,6])
  const first=run(planting,'keep3','harvest')
  expect(first.beds[3]).toMatchObject({crop:1,next:0})
  const second=run(first,...train,'harvest')
  expect(second.stock.reduce((a,b)=>a+b)-first.stock.reduce((a,b)=>a+b)).toBe(12)
  expect(second.beds[3]).toMatchObject({crop:0,next:1})
  expect(act(second,'seed5')).toBe(second)
})

it('分味杯托按杯收料，同味一份。细茶筛只减茶底，缺右杯的料时整壶保持原样',()=>{
  expect(run(initial(),...divide,'makeTea').message).toBe('分好了两杯柚子茶，茶底花了 2 文。')
  const both=run(tools('tray','sieve'),'tray12',...divide)
  expect(teaInfo(both)).toMatchObject({flavors:[0,2],cost:1,labels:['偏淡','偏浓']})
  expect(act(both,'makeTea')).toMatchObject({stock:[2,3,2],spent:1,message:'分好了柚子茶、暖姜茶各一杯，茶底花了 1 文。'})
  expect(run(both,'tray10','makeTea')).toMatchObject({stock:[2,3,3],spent:1})
  const short={...both,stock:[3,3,0]}
  expect(act(short,'makeTea')).toMatchObject({spent:0,stock:[3,3,0],tea:both.tea})
  expect(workAt(both,'tea','tray10','click')).toBe(both)
  expect(act(initial(),'tray11').cupFlavors).toBeUndefined()
})

it('双签分别确认和付费，小刷只盖过碰到的丸子，三味需改成两味才能入柜',()=>{
  const paired=run(tools('grill','brush'),'second','firePair','flipPair','firePair','fire','swap')
  expect(paired.heat).toEqual([1,1])
  expect(paired.spare?.heat).toEqual([1,2])
  const brushed=run(paired,'small','paint01','paint12','paint24')
  expect(dangoInfo(brushed)).toMatchObject({pattern:[0,1,2],canMake:false})
  expect(act(brushed,'makeDango').spent).toBe(0)
  const revise=act(brushed,'paint03')
  expect(dangoInfo(revise)).toMatchObject({pattern:[0,0,2],canMake:true})
  const done=run(revise,'makeDango','swap','fire','paint17','makeDango')
  expect(done).toMatchObject({stock:[2,2,2],spent:4,skewers:2})
  expect(workAt(paired,'dango','paint27','click')).toBe(paired)
  expect(act(initial(),'second').spare).toBeUndefined()
})

it('两档连磨、留半份、复磨和退回都保留准确出香次序。尚未回钵不能扎包',()=>{
  const fine=run(tools('pestle'),'scale','add2','fine')
  expect(fine.grind).toEqual([0,0,3])
  expect(workAt(fine,'herbs','fine','click')).toBe(fine)
  const split=run(tools('dish'),'split0','grind','add1','grind')
  expect(herbInfo(split).ready).toBe(false)
  expect(run(split,'smell','makeHerb').stock).toEqual([3,3,3])
  expect(act(split,'split2')).toBe(split)
  const ready=run(split,'returnDose','smell')
  expect(herbInfo(ready)).toMatchObject({name:'两头甜',text:'先闻到甜香，再闻到凉香，再闻到甜香。'})
  expect(act(ready,'makeHerb')).toMatchObject({stock:[2,2,3],bags:1,split:undefined})
  expect(herbInfo(act(ready,'grind')).name).not.toBe('两头甜')
  expect(act(split,'clearHerb').split).toBeUndefined()
  expect(workAt(split,'herbs','returnDose')).toBe(split)
})

it('留料只锁已有份数，同壶两单只占一夹。别处可改酱、松夹或补料',()=>{
  const start={...tools('clip'),stock:[1,1,0]}
  const b=order()
  const reserved=clipOrder(b,start,'tea')
  expect(reserved.clips).toEqual([{kind:'tea',ingredients:[0]}])
  expect(availableStock(reserved,'tea',0)).toBe(1)
  expect(availableStock(reserved,'herbs',0)).toBe(0)
  expect(clipOrder(b,reserved,'dango')).toBe(reserved)
  const draft=run(reserved,...gold,'brush0')
  expect(dangoInfo(draft).lack).toContain('留给茶摊')
  expect(act(draft,'makeDango')).toMatchObject({spent:0,stock:[1,1,0]})
  expect(run(draft,'brush1','makeDango').stock).toEqual([1,0,0])
  expect(act(clipOrder(b,draft,'tea'),'makeDango').stock).toEqual([0,1,0])
  const more=buyTech(reserved,order(18),'clip2')
  expect(clipOptions(b,more).find(x=>x.kind==='dango')?.reason).toContain('缺月柚')
  const replenished=act(more,'harvest')
  expect(clipOrder(b,replenished,'dango').clips).toHaveLength(2)
})

it('夹住分味茶时只对一杯不能扣料。松夹允许单杯交单，剩下的一杯仍能单独留料',()=>{
  const s={...tools('tray','clip'),stock:[1,1,1]}
  const b=startOrders([],chooseMenu(thirdTable().b,s,'sample','tray'),true)
  const wrong=run(clipOrder(b,s,'tea'),'tray12',...divide)
  expect(wrong.clips).toEqual([{kind:'tea',ingredients:[0,1]}])
  expect(previewMatch(b,wrong,'tea')).toEqual([])
  expect(previewMatch(b,act(wrong,'tray11'),'tea')?.map(t=>t.id)).toEqual([13,14])
  const free=clipOrder(b,wrong,'tea')
  expect(previewMatch(b,free,'tea')?.map(t=>t.id)).toEqual([13])
  const first=cook(free,b,'makeTea')
  expect(first.s.stock).toEqual([0,1,0])
  expect(orderGuide(first.b,first.s)).toMatchObject({goal:'garden',missing:0})
  expect(clipOptions(first.b,first.s).find(c=>c.kind==='tea')?.reason).toBe('缺月柚')
  const rest=run(clipOrder(first.b,act(first.s,'harvest'),'tea'),'tray11',...divide)
  expect(rest.clips).toEqual([{kind:'tea',ingredients:[0,1]}])
  expect(previewMatch(first.b,rest,'tea')?.map(t=>t.id)).toEqual([14])
})

it.each(['tray','brush','dish'] as const)('按试算用 %s 接第四桌，只换一道新菜。额外结算和库存正确，免费试卖只消耗一次',id=>{
  const trial=thirdTable()
  const planned=chooseMenu(trial.b,trial.s,'sample',id)
  expect(planned).toBe(trial.b)
  trial.s=buyTech(trial.s,trial.b,id)
  const offer=chooseMenu(trial.b,trial.s,'sample',id)
  expect(offer.tickets).toBe(trial.b.tickets)
  expect(menuOptions(offer,trial.s).trial.map(t=>t.id)).toEqual([id])
  trial.b=startOrders([],offer,true)
  expect(menuOptions(trial.b,trial.s).trial).toHaveLength(0)
  expect(trial.b.round).toBe(4)
  expect(trial.b.tickets.map(t=>t.dish)).toEqual(nextDishes(offer))
  const cup=cook(trial.s,trial.b,'makeTea',...(id==='tray'?['tray11']:[]),...divide)
  const stick=cook(cup.s,cup.b,'makeDango',...gold,'brush0',...(id==='brush'?['small','paint14']:[]))
  const last=id==='dish'?cook(stick.s,stick.b,'makeHerb','split0','grind','add1','grind','returnDose','smell'):stick
  expect(completed(last.b)).toBe(true)
  expect(last.s.stock).toEqual(id==='dish'?[1,0,0]:[2,0,0])
  expect(workshopBudget(last.s,last.b)).toBe(id==='dish'?76:id==='tray'?78:84)
})

it('推荐牌可以换菜，先试卖后推荐。茶客只有一位愿换、已有指定口味时均保持原单',()=>{
  const {s,b}=thirdTable()
  const menu=buyTech(buyTech(s,b,'tray'),b,'recommend')
  const sign=chooseMenu(b,menu,'feature','dango1')
  expect(nextDishes(sign)[2].name).toBe('青叶团子')
  const chosen=chooseMenu(sign,menu,'sample','tray')
  expect(nextDishes(chosen)[2].name).toBe('柚蜜团子')
  expect(nextDishes(chosen)[0].price).toBe(9)
  const fourth=startOrders([],chosen,true)
  expect(nextDishes(fourth)[2].name).toBe('青叶团子')
  const teaSign=chooseMenu(fourth,menu,'feature','tray')
  expect(menuOptions(teaSign,menu).waiting).toBe(true)
  expect(nextDishes(teaSign)[0].price).toBe(8)
  expect(nextDishes({...teaSign,round:5})[0].price).toBe(8)
  expect(nextDishes({...teaSign,round:6})[0].price).toBe(9)
  expect(previewMatch(fourth,run(menu,...divide),'tea')).toEqual([])
})
