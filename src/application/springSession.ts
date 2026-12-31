import type {CoastView} from '../domain/coast'
import {surfaceY} from '../domain/coastElevation'
import {bridgeCrossing,IslandWorks,type WorkOrder} from '../domain/islandWorks'
import {bridgeFooting} from '../domain/tileBridgeShape'
import {bridgeDeck} from '../domain/tileBridge'
import {displayLiters} from '../domain/coastWater'
import type {CoastConfig} from '../domain/coastGuests'
import {DualGrid,type DualState} from '../domain/dualGrid'
import {gap,offset,sub} from '../domain/quadGrid'
import {SpringField,type FieldView,type SpringResult} from '../domain/springDiscovery/field'
import type {SpringAction} from '../domain/springDiscovery'
import type {Tile,Vec2} from '../domain/types'
import {approach,CoastSession,type CoastMode} from './coastSession'

const reject=(message:string):SpringResult=>({ok:false,message})

/** 试玩只借用潮见岛的地形和步行。不会调用经营局的挖掘、存档或时间推进。 */
export class SpringSession {
  private readonly coast:CoastSession
  private readonly field:SpringField
  private readonly works:IslandWorks
  private readonly cuts=new Map<number,number>()
  private temperature?:number
  private readonly dual:DualGrid
  private readonly junctions:DualGrid
  private state:FieldView
  private scene:CoastView
  private destination?:{id:number;path:Vec2[]}
  private selected?:number
  private camera:CoastMode='first'

  constructor(config:CoastConfig,seed:number){
    this.coast=new CoastSession(config,seed)
    this.coast.setView(this.camera)
    const {grid}=this.coast.view
    this.works=new IslandWorks(grid,this.coast.view.elevations,this.coast.view.ramps)
    this.field=new SpringField(grid,{manualDrainage:true,blocked:id=>this.works.bridges.ids.includes(id),
      excavated:id=>this.cuts.has(id)})
    this.state=this.field.snapshot()
    this.dual=new DualGrid(grid)
    this.junctions=new DualGrid(grid,'junctions')
    this.scene={...this.coast.view,survey:[],bucketCapacity:20,bridges:this.works.bridges,waterway:this.works.water.snapshot()}
    // 站在热石外缘的草地，优先从南面看到它。沿原岛可走的共边进入。
    const hot=this.active.hotStone
    const p=this.at(hot)
    for(let j=0;j<16;j++){
      const angle=Math.ceil(j/2)*(j%2?1:-1)*Math.PI/8
      const x=p.x+2.28*Math.sin(angle),z=p.z+2.28*Math.cos(angle)
      const t=grid.at({x,z})
      if(!t||this.scene.ramps[t.i]||this.scene.elevations[t.i]!==this.scene.elevations[hot])continue
      const path=approach(this.scene,this.position,t,0)
      if(path&&path.every(q=>this.coast.move(q.x,q.z))&&this.coast.move(x,z)&&this.reachable(hot))break
    }
  }

  get view(){return this.scene}
  get survey(){return this.state}
  get active(){return this.state.deep??this.state.shallow}
  get searching(){return this.state.unlocked&&!this.state.deep}
  get stage(){return this.searching?'search':this.active.stage}
  get position(){return this.coast.position}
  get mode(){return this.camera}
  get moving(){return !!this.destination}
  get floor(){
    const at=this.scene.grid.at(this.position)
    return (at&&bridgeDeck(this.works.bridges,at.i))??surfaceY(this.scene,at,this.position)
  }
  get bucketTemperature(){return this.temperature}
  get opened(){return this.state.shallow.stage==='flowing'}
  get minerals(){
    const ids=new Set<number>()
    for(const s of [this.state.shallow,this.state.deep])if(s){
      for(const r of s.rocks)if(s.stage!=='flowing'||this.cuts.has(r.id))ids.add(r.id)
    }
    return ids
  }
  get caps(){return this.active.rocks.filter(r=>r.cap).sort((a,b)=>'松竹石'.indexOf(a.cap!)-'松竹石'.indexOf(b.cap!))}
  get goal():number|undefined {
    if(this.destination)return this.destination.id
    if(this.stage==='opening'||this.stage==='flowing')return this.active.source
    if(this.stage==='choose')return this.selected??this.active.marked
    if(this.stage!=='dig')return
    // 只沿已露出的白碎石找下一格，绝不查询尚未出土的盖。
    return this.active.frontier.slice().sort((a,b)=>this.distance(a)-this.distance(b))[0]
  }
  tile(id:number){return this.scene.grid.cells[id].id}
  at(id:number){return this.scene.grid.cells[id].center}
  distance(id:number){return gap(this.position,this.at(id))}
  height(id:number){return surfaceY(this.scene,this.tile(id))}
  signal(yaw:number){return this.field.signal(this.position,yaw)}
  reachable(id:number|undefined):id is number {
    return id!==undefined&&!!this.scene.grid.cells[id]&&!this.coast.tooFar(this.tile(id))
  }
  clearance(){return new Set([...this.field.reserved(),...this.works.bridges.ids,...this.scene.holes.map(t=>t.i)])}
  setMode(mode:CoastMode){
    this.stop()
    this.camera=this.coast.setView(mode)
  }
  select(id:number){
    if(this.stage!=='choose'||!this.caps.some(r=>r.id===id))return false
    this.stop()
    this.selected=id
    return true
  }
  stop(){this.destination=undefined}
  move(x:number,z:number):boolean {
    if(this.camera!=='first')return false
    const p=this.position
    const {grid,bridges}=this.scene
    const from=grid.at(p),to=grid.at({x,z})
    if(to&&!bridgeFooting(grid,bridges,to,{x,z}))return false
    if(from&&to&&from.i!==to.i&&!bridgeCrossing(bridges,from,to))return false
    if(this.coast.move(x,z))return true
    // 低帧率下，一小步也可能跨过地块尖角。细分到共边，不允许跳过坡口或崖壁。
    const d=Math.hypot(x-p.x,z-p.z)
    return d<=.2&&d>.0002&&this.move((x+p.x)/2,(z+p.z)/2)&&this.move(x,z)
  }
  approach(id=this.goal):SpringResult {
    if(this.camera!=='first')return reject('按 M 回到地面再走近')
    if(this.searching&&id===undefined)return reject('看尺尖转向，按 W 自己走近泉脉')
    if(id===undefined||!this.scene.grid.cells[id])return reject('先选一个岩盖，按 1、2 或 3 查看')
    if(!this.opened&&id!==this.goal&&!this.active.frontier.includes(id)&&!this.caps.some(r=>r.id===id))return reject('请先找露出的白碎石')
    const path=approach(this.scene,this.position,this.tile(id),this.coast.reach)
    if(!path)return reject('前面被挡住了，换个方向走近')
    this.destination=path.length?{id,path}:undefined
    return {ok:true,message:''}
  }
  /** 只消耗步行距离，到达时不执行任何劳动。 */
  advance(metres:number){
    if(!this.destination)return
    const {path,id}=this.destination
    while(metres>0&&path.length){
      const p=this.position,q=path[0],d=gap(p,q)
      // A sub-millimetre remainder can still be just outside tool reach.
      if(!d){path.shift();continue}
      const step=Math.min(.12,metres,d),next=step===d?q:offset(p,sub(q,p),step/d)
      if(!this.move(next.x,next.z)){this.stop();return {id,arrived:false}}
      if(step===d)path.shift()
      metres-=step
    }
    if(!path.length){this.stop();return {id,arrived:this.reachable(id)}}
  }
  research(){
    if(this.camera!=='first')return reject('回到地面再研究')
    return this.record(this.field.act({type:'research'}))
  }
  probe(){
    if(this.camera!=='first'||this.moving)return reject('请在地面站稳再探测')
    const {id}=this.signal(0)
    if(id===undefined)return reject('还没合拢，跟着尺尖走近些')
    return this.record(this.field.act({type:'probe',id,position:this.position}))
  }
  act(type:SpringAction['type'],id?:number){
    if(this.camera!=='first')return reject('俯视只能查看，按 M 回到地面')
    if(this.moving)return reject('等走近后再动手')
    if(id===undefined)return reject('先对准目标，按 R 可转向')
    if(!this.reachable(id))return reject('还够不到，按 E 走近再动手')
    if(type==='fill'&&this.cuts.has(id))return this.shovel(id,true)
    if(type==='reveal'&&(this.active.stage==='flowing'||!this.field.inDeposit(id)))return this.shovel(id,false)
    if(type==='reveal'&&this.works.bridges.ids.includes(id))return reject('先用 J 选木桥，Shift + F 拆掉盖上的桥')
    const result=this.field.act({type,id})
    if(result.ok){
      if(type==='reveal')this.cuts.delete(id)
      if(type==='mark'||type==='exclude')this.selected=id
      if(type==='fill'||type==='confirm')this.selected=undefined
    }
    return this.record(result)
  }
  private shovel(id:number,fill:boolean):SpringResult{
    if(id===this.scene.station.i||this.scene.ramps[id])return reject('站台和坡道要留给行人，请选平地')
    if(this.scene.waterway?.sources.some(s=>s.id===id))return reject('泉眼要留着，选周围的土回填或开沟')
    if(!fill){
      const unsafe=this.works.unsafeEdit(id,this.scene.grid.at(this.position),true)
      if(unsafe)return reject(unsafe)
    }
    const gated=fill&&this.scene.waterway?.edges.some(e=>!!e.setting&&(e.a===id||e.b===id))
    const wet=fill&&this.scene.waterway?.cells.some(c=>c.id===id)
    if(fill)this.cuts.delete(id)
    else{
      const height=this.cuts.get(id)??0
      if(height<=-.5)return reject('沟已经挖到半米，可以沿相邻格继续')
      this.cuts.set(id,height-.25)
    }
    this.rebuild()
    const edge=this.scene.grid.cells[id].fan?.boundary
    const message=fill?'已填平'+(gated?'，相连的闸已拆除':'')+(wet?'，积水会流向低处':''):
      !this.opened||this.stage==='dig'||this.stage==='choose'?
      '碎石变少，已到探泉区外 · B 可回填':edge?'挖到海岸了 · 按 K 在水边装闸':
        this.scene.waterway?.connected.length?'水沟通海 · K 装闸调节流量':'已挖沟 · 沿相邻低地继续挖到海岸'
    return {ok:true,message}
  }
  step(){
    if(!this.opened)return
    this.works.water.step()
    this.scene={...this.scene,tick:this.scene.tick+1,waterway:this.works.water.snapshot()}
  }
  bucket(id:number,pour=false):SpringResult{
    if(this.mode!=='first'||this.moving||!this.reachable(id))return reject('拿着木桶走近水边再操作')
    const {bucket,bucketCapacity}=this.scene
    if(pour){
      if(!bucket||this.temperature===undefined)return reject('桶里还没有水')
      if(!this.works.water.pour(id,bucket,this.temperature))return reject('请对准空地或水沟倒入')
      this.temperature=undefined
      this.scene={...this.scene,bucket:0,waterway:this.works.water.snapshot()}
      return {ok:true,message:'倒回 '+displayLiters(bucket)+' 升泉水'}
    }
    if(bucket>=bucketCapacity)return reject('木桶已满 · Shift + F 对准水沟倒回')
    const water=this.works.water.take(id,bucketCapacity-bucket)
    if(!water)return reject('这里还没有水，请对准有积水的地方')
    const volume=bucket+water.liters
    this.temperature=((this.temperature??0)*bucket+water.temperatureC*water.liters)/volume
    this.scene={...this.scene,bucket:volume,waterway:this.works.water.snapshot()}
    return {ok:true,message:'舀起 '+displayLiters(water.liters)+' 升 · '+this.temperature.toFixed(1)+' ℃'}
  }
  bridgePreview(ids:readonly number[]){
    const next=this.works.preview(ids,this.position)
    if(!next.ok)return next
    if(this.stage!=='flowing'&&ids.some(id=>this.active.rocks.some(r=>r.id===id)))
      return {...next,ok:false,message:'先探完这片碎石土再搭桥'}
    return next
  }
  construct(order:WorkOrder):SpringResult{
    if(!this.opened)return reject('先开出暖雾泉，再规划木桥和水闸')
    if(this.moving)return reject('请先站稳')
    if(this.mode==='map'&&order.remove)return reject('回到第一人称，走近后才能拆除')
    if(this.mode==='first'&&(!this.reachable(order.tile.i)||order.span?.some(id=>id!==order.tile.i)))
      return reject('请走近施工格，或用 M 俯视拖动铺桥')
    if(order.tool==='bridge'&&!order.remove){
      const next=this.bridgePreview(order.span??[order.tile.i])
      if(!next.ok)return reject(next.message)
    }
    if(order.remove&&order.tool==='bridge'){
      const unsafe=this.works.unsafeEdit(order.tile.i,this.scene.grid.at(this.position))
      if(unsafe)return reject(unsafe)
    }
    const result=this.works.act(order)
    if(!result.ok)return reject(result.error)
    this.scene={...this.scene,revision:this.scene.revision+1,bridges:this.works.bridges,waterway:this.works.water.snapshot()}
    return {ok:true,message:result.value}
  }
  private record(result:SpringResult){
    if(!result.ok)return result
    const before=this.state
    this.state=this.field.snapshot()
    const prev=before.deep??before.shallow,now=this.active
    if(now.stage==='flowing'&&prev.stage!=='flowing'){
      for(const rock of now.rocks)this.cuts.set(rock.id,-now.depthM)
    }
    if(before.probed!==this.state.probed||before.partial!==this.state.partial||
      prev.rocks.length!==now.rocks.length||now.stage==='flowing'&&prev.stage!=='flowing')this.rebuild()
    return result
  }
  private rebuild(){
    const holes=new Map(this.cuts)
    for(const s of [this.state.shallow,this.state.deep]){
      if(s&&s.stage!=='flowing')for(const rock of s.rocks)holes.set(rock.id,-s.depthM)
    }
    if(this.state.partial!==undefined)holes.set(this.state.partial,-this.state.shallow.depthM)
    const roads=new Set(this.scene.roads.map(t=>t.i))
    const read=(t:Tile):DualState=>holes.has(t.i)?'dug':roads.has(t.i)?'road':'land'
    const minerals=this.minerals
    const excavated=Array.from(holes,([id,height])=>({...this.tile(id),height,hot:false,rumbling:false,
      hint:minerals.has(id)?'探泉区 · 碎石土':'普通土'}))
    const sources=[this.state.shallow,this.state.deep].flatMap(s=>s?.stage==='flowing'?
      [{id:s.source!,flowLPerTick:s.flowLPerTick,temperatureC:s.temperatureC}]:[])
    this.works.terrain(excavated,sources)
    this.scene={...this.scene,revision:this.scene.revision+1,
      holes:excavated,waterway:this.works.water.snapshot(),bridges:this.works.bridges,
      dualTiles:this.dual.resolve(read),groundTiles:this.junctions.resolve(read)}
  }
}
