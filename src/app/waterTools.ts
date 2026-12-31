import type {CoastView} from '../domain/coast'
import type {WorkOrder} from '../domain/islandWorks'
import {gateAt,gateHint} from '../domain/sluice'
import type {BridgePlan} from '../domain/tileBridge'
import type {Tile,Vec2} from '../domain/types'

export type WaterHit={tile:Tile;side:number;point:Vec2}
export type FieldTool='dig'|'rod'|'bucket'|'bridge'|'gate'
export type BridgePreview=(span:readonly number[])=>BridgePlan|undefined

/** A map drag is a proposal until release. The same candidate edge drives
 * the ghost, the text quote and the actual order, from either bank. */
export class WaterTools {
  private anchor?:Tile
  private signature=''
  private plan?:BridgePlan
  get dragging(){return !!this.anchor}
  start(t:Tile){this.anchor=t}
  cancel(){this.anchor=undefined;this.signature='';this.plan=undefined}
  private ids(v:CoastView,t:Tile){
    if(!this.anchor||this.anchor.i===t.i)return [t.i]
    return v.grid.stroke(this.anchor,t).map(q=>q.i)
  }
  private gate(v:CoastView,h:WaterHit){
    return gateAt(v.grid,v.waterway?.edges??[],h.tile.i,h.side,h.point)
  }
  order(v:CoastView,h:WaterHit,tool:'bridge'|'gate',remove=false):WorkOrder{
    const tile=h.tile
    const drop=remove?{remove:true as const}:{}
    return tool==='gate'?{tool,tile,edge:this.gate(v,h)?.key,...drop}:
      {tool,tile,...(remove?drop:{span:this.ids(v,tile)})}
  }
  hover(v:CoastView,h:WaterHit|undefined,tool:string,preview:BridgePreview){
    if(!h||!v.waterway?.sources.length)return
    if(tool==='gate'){
      const gate=this.gate(v,h)
      return {gate,text:gateHint(gate)+(gate?.setting?' · Shift + F 拆闸':'')}
    }
    if(tool!=='bridge')return
    const signature=[v.revision,this.anchor?.i,h.tile.i].join('/')
    if(this.signature!==signature){
      this.signature=signature
      this.plan=preview(this.ids(v,h.tile))
    }
    const bridge=this.plan
    if(!bridge)return
    const existing=v.bridges?.tiles.find(t=>t.id===h.tile.i)
    const text=!bridge.ok?bridge.message:this.dragging?'松开铺桥 · '+this.ids(v,h.tile).length+' 格 · Esc 取消':
      existing?(existing.kind==='end'?'桥头':existing.walkable?'可过桥':'桥身待接岸')+' · Shift + F 拆一格':
      '木桥 · 在实地落桥头，跨空自动接桥身'
    return {bridge,text}
  }
}

/** A pencil mark only. No command is enqueued, no shore is searched for,
 * and the guide always skips ground the player has already excavated. */
export class ChannelSketch {
  private path:number[]=[]
  private draft?:number[]
  active=false
  get drawing(){return !!this.draft}
  get ids():readonly number[]{return this.draft??this.path}
  /** An unfinished stroke never replaces the player's last confirmed line. */
  save(){return this.path.length?{channelPlan:this.path.slice()}:{}}
  restore(v:CoastView,ids?:readonly number[]){
    this.clear()
    if(!v.waterway||!Array.isArray(ids)||ids.length>v.grid.cells.length||
      ids.some(id=>!Number.isInteger(id)||!v.grid.cells[id]))return
    this.path=[...new Set<number>(ids)]
    this.trim(v)
  }
  cancel(){this.draft=undefined}
  leave(){this.cancel();this.active=false}
  clear(){this.path=[];this.leave()}
  start(t:Tile){
    this.draft=this.path.at(-1)===t.i?this.path.slice():[t.i]
  }
  drag(v:CoastView,t:Tile){
    const a=this.draft?.at(-1)
    if(!this.draft||a===undefined||a===t.i)return
    for(const cell of v.grid.stroke(v.grid.cells[a].id,t).slice(1)){
      const old=this.draft.indexOf(cell.i)
      if(old>=0)this.draft.length=old+1
      else this.draft.push(cell.i)
    }
  }
  commit(v:CoastView){
    const ids=this.draft
    this.cancel()
    if(!ids?.length)return '已取消'
    if(ids.some(id=>this.obstructed(v,id)))return '请绕开站台、坡道、道路、汤池和摆设，再画一笔'
    this.path=ids
    this.trim(v)
    if(!this.path.length)return '这一段已经挖开了'
    const climbs=ids.some((id,i)=>i>0&&v.elevations[id]>v.elevations[ids[i-1]])
    const end=climbs?'途经高地，留意水位差':v.grid.cells[ids.at(-1)!].fan?.boundary?'已画到海岸':'末端可续画'
    return '标好 '+this.path.length+' 格 · '+end+' · M 回地面，R 对准，E 走近，F 开挖'
  }
  private obstructed(v:CoastView,id:number){
    return !!v.ramps[id]||v.station.i===id||v.lamps.some(l=>l.i===id)||v.roads.some(r=>r.i===id)||
      v.pools.some(p=>p.shape.cells.some(c=>c.i===id))
  }
  trim(v:CoastView){
    this.path=this.path.filter(id=>!v.holes.some(h=>h.i===id)&&!this.obstructed(v,id))
  }
  get next(){return this.path.at(0)}
  get text(){
    return this.active?(this.draft?'已画 '+this.draft.length+' 格 · 松开留下标记 · Esc 撤销':
      '拖出想挖的沟线 · 从末端续画，另起一笔重画 · Esc 清空'):
      this.path.length?'沟线还剩 '+this.path.length+' 格 · R 对准，E 走近，F 挖掘':''
  }
}
