import type {CoastView} from '../domain/coast'
import {surfaceY} from '../domain/coastElevation'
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
    this.field=new SpringField(grid)
    this.state=this.field.snapshot()
    this.dual=new DualGrid(grid)
    this.junctions=new DualGrid(grid,'junctions')
    this.scene={...this.coast.view,survey:[]}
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
  get floor(){return surfaceY(this.scene,this.scene.grid.at(this.position),this.position)}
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
  clearance(){return new Set(this.field.reserved())}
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
    if(this.coast.move(x,z))return true
    // 低帧率下，一小步也可能跨过地块尖角。细分到共边，不允许跳过坡口或崖壁。
    const d=Math.hypot(x-p.x,z-p.z)
    return d<=.2&&d>.0002&&this.move((x+p.x)/2,(z+p.z)/2)&&this.move(x,z)
  }
  approach(id=this.goal):SpringResult {
    if(this.camera!=='first')return reject('按 M 回到地面再走近')
    if(this.searching)return reject('看尺尖转向，按 W 自己走近泉脉')
    if(id===undefined||!this.scene.grid.cells[id])return reject('先选一个岩盖，按 1、2 或 3 查看')
    if(id!==this.goal&&!this.active.frontier.includes(id)&&!this.caps.some(r=>r.id===id))return reject('请先找露出的白碎石')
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
      if(d<.001){path.shift();continue}
      const step=Math.min(.12,metres,d),next=offset(p,sub(q,p),step/d)
      if(!this.move(next.x,next.z)){this.stop();return {id,arrived:false}}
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
    const result=this.field.act({type,id})
    if(result.ok){
      if(type==='mark'||type==='exclude')this.selected=id
      if(type==='fill'||type==='confirm')this.selected=undefined
    }
    return this.record(result)
  }
  private record(result:SpringResult){
    if(!result.ok)return result
    const before=this.state
    this.state=this.field.snapshot()
    const prev=before.deep??before.shallow,now=this.active
    if(before.probed!==this.state.probed||before.partial!==this.state.partial||
      prev.rocks.length!==now.rocks.length||now.stage==='flowing'&&prev.stage!=='flowing')this.rebuild()
    return result
  }
  private rebuild(){
    const holes=new Map<number,number>()
    for(const s of [this.state.shallow,this.state.deep]){
      if(s&&s.stage!=='flowing')for(const rock of s.rocks)holes.set(rock.id,-s.depthM)
    }
    if(this.state.partial!==undefined)holes.set(this.state.partial,-this.state.shallow.depthM)
    const roads=new Set(this.scene.roads.map(t=>t.i))
    const read=(t:Tile):DualState=>holes.has(t.i)?'dug':roads.has(t.i)?'road':'land'
    this.scene={...this.scene,revision:this.scene.revision+1,
      holes:Array.from(holes,([id,height])=>({...this.tile(id),height,hot:false,rumbling:false,hint:'围岩'})),
      dualTiles:this.dual.resolve(read),groundTiles:this.junctions.resolve(read)}
  }
}
