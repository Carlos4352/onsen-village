import type {CoastSession} from './coastSession'
import {WorkshopFloor, type Place} from './workshopFloor'
import {act, workAt, trialStart, productOf, type Product, type Station, type WorkshopInput} from '../domain/workshop'
import {startOrders, selectTicket, stockProduct, deliver, type OrderBook} from '../domain/workshopOrders'
import {gap, offset, sub} from '../domain/quadGrid'
import type {Vec2} from '../domain/types'

/** 只管理一次试玩。接入经营时由外层提供工位和开场库存，继续用同一个制作入口。 */
export class WorkshopSession {
  readonly floor: WorkshopFloor
  private walk?:{place:Place, points:Vec2[]}
  private station?:Station
  private draft
  private book: OrderBook
  get orders(){return this.book}
  private made?:Product
  get product(){return this.made}
  get state(){return this.draft}
  get active(){return this.station}
  get destination(){return this.walk?.place}

  constructor(readonly island:CoastSession, readonly places:readonly Place[], state=trialStart()) {
    this.floor = new WorkshopFloor(island,places)
    this.draft = state
    this.book = startOrders(this.guests())
  }

  private guests(){
    return this.island.view.guests.filter(g=>g.stage!=='boarding' && g.stage!=='returning').map(g=>g.number)
  }
  select(id: number){this.book=selectTicket(this.book,id)}
  serve(ids: readonly number[]){
    const before=this.book.income
    this.book=deliver(this.book,ids)
    return this.book.income-before
  }
  nextTable(){
    const next=startOrders(this.guests(),this.book)
    if(next===this.book) return false
    this.book=next
    return true
  }

  stop(){this.walk=undefined}
  approach(id:Station) {
    if(this.station) return false
    const place=this.places.find(p=>p.id===id)
    const points=this.floor.path(id)
    this.walk=place && points ? {place,points} : undefined
    return !!this.walk
  }

  // 到了只停步，等玩家另按一次 F。向前走的预算按米计算。
  advance(meters:number) {
    const path=this.walk?.points
    if(!path) return
    while(path.length && meters>0) {
      const from=this.island.position, point=path[0], distance=gap(from,point)
      const next=distance<=meters ? point : offset(from,sub(point,from),meters/distance)
      if(!this.floor.move(next.x,next.z)){this.stop();return}
      if(distance<=meters) path.shift()
      meters-=distance
    }
    if(!path.length) this.stop()
  }

  enter(yaw:number) {
    if(this.walk || this.station) return
    this.station=this.floor.facing(yaw)
    return this.station
  }
  leave(){this.station=undefined;this.made=undefined}
  another(){this.made=undefined}

  perform(yaw:number, cmd:string, input:WorkshopInput='click') {
    if(!this.station || this.made || this.floor.facing(yaw)!==this.station) return false
    const next=workAt(this.draft,this.station,cmd,input)
    if(next===this.draft) return false
    this.made=productOf(this.draft,next)
    if(this.made) this.book=stockProduct(this.book,this.made)
    this.draft=next
    return true
  }

  // 和岛上列车共用一个时钟。有人没上车或停止迎客，都不影响作物生长。
  step() {
    if(this.station) return
    this.island.step()
    if(this.island.view.train.arrival) this.draft=act(this.draft,'nextTrain')
  }
}
