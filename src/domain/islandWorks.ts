import {bridgePlan,bridgePlace,bridgeRemove,type BridgeSite,type BridgePlan} from './tileBridge'
import {err,ok,type Tile,type Vec2} from './types'
import {bridgeFooting} from './tileBridgeShape'
import type {IslandGrid} from './quadGrid'
import {Watercourse,type Inlet} from './watercourse'

export interface WorkOrder {
  readonly tool:'gate'|'bridge'
  readonly tile:Tile
  readonly edge?:string
  readonly span?:readonly number[]
  readonly remove?:true
}

export function bridgeCrossing(plan:BridgePlan|undefined,a:Tile,b:Tile){
  if(!plan?.tiles.length)return true
  for(const t of plan.tiles){
    if(t.kind!=='span'||t.id!==a.i&&t.id!==b.i)continue
    if(!t.walkable||!t.links.includes(t.id===a.i?b.i:a.i))return false
  }
  return true
}

/** No water or path state is saved separately. Replay recomputes both from
 * the terrain, placed bridge parcels and gate operations in the journal. */
export class IslandWorks {
  readonly water:Watercourse
  private plan:BridgePlan
  private readonly sites:BridgeSite[]=[]
  private readonly site=(id:number)=>this.sites[id]
  get bridges(){return this.plan}
  constructor(private readonly grid:IslandGrid,private readonly elevations:readonly number[],
    private readonly ramps:readonly unknown[],previous?:IslandWorks){
    this.water=new Watercourse(grid,elevations,previous?.water)
    this.plan=bridgePlan(grid,[],this.site)
    if(previous)this.plan=previous.plan
    else this.terrain([],[])
  }

  terrain(holes:readonly {i:number;height:number}[],sources:readonly Inlet[],obstacles:readonly number[]=[],roads:readonly number[]=[],protectedGround?:(id:number)=>boolean){
    const blocked=new Set([this.grid.station.i,...obstacles])
    const gaps=new Set(holes.map(h=>h.i)),paths=new Set(roads)
    for(const {id:{i}} of this.grid.cells){
      if(this.ramps[i])blocked.add(i)
      const y=this.elevations[i]??0
      this.sites[i]=protectedGround?.(i)?{kind:'blocked',y,reason:'先探明这片岩层，再架桥'}:
        blocked.has(i)||sources.some(s=>s.id===i)?
        {kind:'blocked',y,reason:'请绕开泉眼、坡口、站台、汤池和摆设'}:
        {kind:gaps.has(i)?'gap':'land',y,road:paths.has(i)}
    }
    this.plan=bridgePlan(this.grid,this.plan.ids,this.site)
    this.water.terrain(holes,sources,blocked)
  }

  /** A change at one end may take the floor out from under a different
   * parcel. Check the resulting component before committing any edits. */
  lostDecks(id:number,excavate=false){
    if(!this.plan.ids.includes(id))return []
    const next=excavate?bridgePlan(this.grid,this.plan.ids,t=>t===id?{...this.site(t),kind:'gap'}:this.site(t)):
      bridgeRemove(this.grid,this.plan.ids,id,this.site)
    return this.plan.tiles.filter(t=>t.walkable&&!next.tiles.some(b=>b.id===t.id&&b.walkable))
  }
  unsafeEdit(id:number,standing?:Tile,excavate=false){
    if(standing&&this.lostDecks(id,excavate).some(t=>t.id===standing.i&&
      (t.kind==='span'||excavate)))return '请先走到岸上，再改动这段桥'
  }

  preview(span:readonly number[],standing?:Vec2):BridgePlan{
    const next=bridgePlace(this.grid,this.plan.ids,span,this.site)
    if(!next.ok||!standing)return next
    const at=this.grid.at(standing)
    if(!at||bridgeFooting(this.grid,next,at,standing))return next
    return {...this.plan,ok:false,message:'先走到岸上，给脚下的桥身留出空间',invalid:[at.i],
      rejected:next.tiles.filter(t=>t.id===at.i).map(({id,y})=>({id,y}))}
  }

  act(order:WorkOrder,preview=false){
    const {tile,remove,edge,span,tool}=order
    if(!tile||!this.grid.contains(tile)||remove!==undefined&&remove!==true)return err('施工位置无效')
    if(tool==='gate'){
      const found=this.water.snapshot().edges.find(e=>e.key===edge)
      if(!found||found.a!==tile.i&&found.b!==tile.i||span!==undefined)
        return err('先挖通相邻两格或挖到海岸，再对准沟边')
      return this.water.gate(found.key,remove,preview)
    }
    if(tool!=='bridge'||edge!==undefined||span!==undefined&&(!Array.isArray(span)||!span.length||
      span.length>this.grid.cells.length||!span.includes(tile.i)||remove))return err('桥的范围无效')
    if(span){
      const selected=new Set(span),seen=new Set([tile.i])
      for(const i of seen)for(const next of this.grid.adjacent(this.grid.cells[i].id))
        if(selected.has(next.i))seen.add(next.i)
      if(seen.size!==selected.size)return err('桥面要沿着共边连续铺设')
    }
    const next=remove?bridgeRemove(this.grid,this.plan.ids,tile.i,this.site):this.preview(span??[tile.i])
    if(!next.ok)return err(next.message)
    if(!remove&&next.ids.length===this.plan.ids.length)return err('这里已有木桥，可从桥头接着铺')
    if(!preview)this.plan=next
    return ok(next.message)
  }
}
