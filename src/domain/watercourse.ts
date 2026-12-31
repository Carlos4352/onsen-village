import {clamp,err,ok} from './types'
import type {IslandGrid} from './quadGrid'
import {fieldBlend,portion,pure,waterKinds,type Blend,type WaterKind} from './supplyMix'
import {gateHint,gateLabel,nextSetting,passages,type Passage,type GateEdge,type GateSetting} from './sluice'

export interface Inlet {
  readonly id:number
  readonly flowLPerTick:number
  readonly kind?:WaterKind
  /** Only this lined bath can convey its surplus to a more distant rim. */
  readonly lining?:readonly number[]
  readonly temperatureC:number
}
export interface WaterCell {
  readonly id:number
  readonly liters:number
  readonly capacity:number
  readonly temperatureC:number
  readonly levelY:number
  readonly floorY:number
}
export interface Current {
  readonly edge:Passage
  readonly from:number
  readonly to?:number
  readonly liters:number
}
export interface WaterView {
  readonly sources:readonly Inlet[]
  readonly cells:readonly WaterCell[]
  readonly currents:readonly Current[]
  readonly edges:readonly GateEdge[]
  readonly connected:readonly number[]
  readonly alert:'none'|'rising'|'flood'
  readonly flooded:readonly number[]
  /** The last simulated minute reduced the volume above ground level. */
  readonly receding:boolean
  /** Connected pit volume, including empty capacity beyond the advancing front. */
  readonly buffer:{readonly liters:number;readonly capacity:number}
  readonly stored:number
  readonly supplied:number
  readonly taken:number
  readonly seeped:number
  readonly sea:number
  readonly outflow:number
}
interface Bed {
  readonly id:number
  readonly top:number
  readonly scale:number // litres / metre of depth
  readonly exits:Passage[]
  bottom:number
  volume:number
  temperature:number
  /** Litres of each spring per litre. Withdrawals leave concentrations unchanged. */
  fractions:Blend
  blocked:boolean
}

const level=(b:Bed)=>b.bottom+b.volume/b.scale
const capacity=(b:Bed)=>(b.top-b.bottom)*b.scale
const cut=(b:Bed)=>b.bottom<b.top
const onGrass=(b:Bed)=>!cut(b)&&b.volume>0
const retention=(b:Bed)=>Math.min(.16,.32*(b.top-b.bottom))
const subdivisions=8
const epsilon=1e-8

function add(b:Bed,liters:number,temperature:number,fractions:Blend) {
  if(liters<=0)return
  if(b.volume===0)b.temperature=temperature
  else if(b.temperature!==temperature)b.temperature+=(temperature-b.temperature)*liters/(b.volume+liters)
  const share=liters/(b.volume+liters)
  for(const k of waterKinds)b.fractions[k]+=(fractions[k]-b.fractions[k])*share
  b.volume+=liters
}

/**
 * Finite volumes on the island's actual shared sides. Excavation changes
 * storage, never the amount of water. Each microstep transfers at most the
 * volume needed to meet the neighbour's level. Alternate sweep direction
 * to avoid a preference for high or low parcel IDs.
 *
 * const w = new Watercourse(grid, elevations)
 * w.terrain([{i:source,height:-.25}], [{id:source,flowLPerTick:32,temperatureC:41}])
 * w.step(); w.take(source,10)
 */
export class Watercourse {
  private readonly beds:Bed[]
  private readonly links:Passage[]
  private readonly settings=new Map<string,GateSetting>()
  private readonly vents=new Set<number>()
  private readonly wet=new Set<Bed>()
  private readonly flux=new Map<Passage,number>()
  private sources:readonly Inlet[]=[]
  private edges:readonly GateEdge[]=[]
  private connected:readonly number[]=[]
  private readonly basins=new Set<Bed>()
  private available=0
  private readonly rims=new Map<number,Bed[]>()
  private supplied=0
  private taken=0
  private seeped=0
  private sea=0
  private outflow=0
  private beforeSpill=0

  constructor(grid:IslandGrid,elevations:readonly number[],previous?:Watercourse){
    if(!grid.primal)throw Error('水道需要潮见岛的对偶地块')
    this.beds=grid.cells.map(({area,id:{i}})=>({
      id:i,scale:area*1000,top:elevations[i]??0,bottom:elevations[i]??0,volume:0,temperature:0,fractions:pure(),exits:[],blocked:false
    }))
    this.links=passages(grid)
    for(const p of this.links){
      this.beds[p.a].exits.push(p)
      if(p.b!==undefined)this.beds[p.b].exits.push(p)
    }
    // New coastline only appends dry cells. Carry every stored litre, heat
    // and gate through the new adjacency graph, without advancing a minute.
    if(previous){
      for(const old of previous.wet){
        const b=this.beds[old.id]
        b.volume=old.volume;b.temperature=old.temperature;b.bottom=old.bottom;b.fractions={...old.fractions}
        this.wet.add(b)
      }
      for(const [key,value] of previous.settings)this.settings.set(key,value)
      this.sea=previous.sea;this.taken=previous.taken;this.supplied=previous.supplied;this.seeped=previous.seeped
    }
  }

  /** Changing the floor leaves the water in place. A filled-in wet cell
   * sheds its displaced volume to neighbouring cuts before it wets grass. */
  terrain(holes:readonly {i:number;height:number}[],sources:readonly Inlet[],blocked:Iterable<number>=[]){
    const cutBefore=new Set([...this.wet].filter(cut))
    for(const b of this.beds){b.bottom=b.top;b.blocked=false}
    for(const i of blocked)this.beds[i].blocked=true
    for(const {i,height} of holes)this.beds[i].bottom+=Math.min(0,height)
    this.vents.clear()
    this.sources=sources
    for(const s of sources)this.vents.add(s.id)
    this.rims.clear()
    for(const {id,lining} of sources)if(this.beds[id].blocked){
      const banks=new Set<Bed>()
      // A lamp, ramp or unrelated bath might touch the source bath. Only
      // flood over its own outline, never through another blocked parcel.
      for(const i of lining??[id])for(const e of this.beds[i].exits){
        const j=e.a===i?e.b:e.a
        if(j===undefined)continue
        const bank=this.beds[j]
        if(!bank.blocked&&bank.top<=this.beds[id].top)banks.add(bank)
      }
      this.rims.set(id,[...banks])
    }
    this.reconnect()
    this.flux.clear()
    this.outflow=0
    // Planting elsewhere or placing a road must never act like a free tick.
    for(const b of [...this.wet])if(b.blocked||!cut(b)&&cutBefore.has(b)){
      const neighbours=b.exits.flatMap(e=>{
        const n=e.a===b.id?e.b:e.a
        return n===undefined||this.beds[n].blocked?[]:[this.beds[n]]
      }).sort((a,c)=>level(a)-level(c))
      for(const n of neighbours){
        const move=Math.min(b.volume,Math.max(0,capacity(n)-n.volume))
        if(move>0)this.transfer(b,n,move)
      }
      // A sealed bath or foundation cannot retain a displaced puddle.
      if(b.blocked&&b.volume>0){
        if(neighbours.length)this.transfer(b,neighbours[0],b.volume)
        else {this.seeped+=b.volume;b.volume=0}
      }
      if(!b.volume)this.wet.delete(b)
    }
  }

  private reconnect(){
    this.beforeSpill=0
    const open=(id:number)=>cut(this.beds[id])&&!this.beds[id].blocked
    const valid=this.links.filter(({a,b})=>open(a)&&(b===undefined||open(b)))
    const keys=new Set(valid.map(e=>e.key))
    for(const key of this.settings.keys())if(!keys.has(key))this.settings.delete(key)
    this.edges=valid.map(e=>({...e,setting:this.settings.get(e.key)}))
    const reach=new Set<number>()
    for(const e of this.edges)if(e.b===undefined&&e.setting!=='closed')reach.add(e.a)
    for(const id of reach)for(const e of this.beds[id].exits){
      const next=e.a===id?e.b:e.a
      if(next!==undefined&&open(next)&&this.settings.get(e.key)!=='closed'&&
         this.beds[next].top>=this.beds[id].top)reach.add(next)
    }
    this.connected=this.sources.filter(s=>reach.has(s.id)||this.rims.get(s.id)?.some(b=>reach.has(b.id))).map(s=>s.id)
    this.basins.clear()
    this.available=0
    for(const id of this.vents){
      for(const b of this.rims.get(id)??[this.beds[id]])if(cut(b)&&!b.blocked)this.basins.add(b)
    }
    for(const b of this.basins){
      this.available+=capacity(b)
      for(const e of b.exits){
        const next=e.a===b.id?e.b:e.a
        if(next===undefined||this.settings.get(e.key)==='closed')continue
        const n=this.beds[next]
        if(!n.blocked&&cut(n)&&n.top<=b.top)this.basins.add(n)
      }
    }
  }

  gate(key:string,remove=false,preview=false){
    const edge=this.edges.find(e=>e.key===key)
    if(!edge)return err(gateHint())
    if(remove&&!edge.setting)return err('这里还没有闸门')
    const next=nextSetting(edge.setting)
    if(!preview){
      if(remove)this.settings.delete(key)
      else this.settings.set(key,next)
      this.reconnect()
      this.flux.clear()
      this.outflow=0
    }
    return ok(remove?'木闸已拆除，恢复自然流速':(edge.setting?'木闸已调至':'沿共边装好木闸 · ')+gateLabel[next])
  }

  take(id:number,limit:number){
    const b=this.beds[id]
    if(!b||!Number.isFinite(limit)||limit<=0||b.volume<=epsilon)return
    const liters=Math.min(limit,b.volume)
    b.volume-=liters
    this.taken+=liters
    if(!b.volume)this.wet.delete(b)
    return {liters,temperatureC:b.temperature,parts:portion(b.fractions,liters)}
  }
  /** Returning a bucket is a transfer from inventory, not spring production. */
  pour(id:number,liters:number,temperatureC:number,parts?:Blend) {
    const b=this.beds[id]
    if(!b||b.blocked||!Number.isFinite(temperatureC)||!Number.isFinite(liters)||liters<=0)return false
    this.taken-=liters
    add(b,liters,temperatureC,parts?portion(parts,1):fieldBlend(1,temperatureC))
    this.wet.add(b)
    return true
  }
  private transfer(from:Bed,to:Bed,amount:number) {
    from.volume-=amount
    add(to,amount,from.temperature,from.fractions)
    this.wet.add(to)
  }
  private exchange(e:Passage){
    const a=this.beds[e.a],b=e.b===undefined?undefined:this.beds[e.b]
    if(a.blocked||b?.blocked||(!a.volume&&!b?.volume))return
    const gate=this.settings.get(e.key)
    if(gate==='closed')return
    // A stone sill at the shoreline and a lip around the vent protect a
    // shallow usable reserve. Outflow falls continuously as head decreases.
    if(!b){
      if(!cut(a))return
      const sill=a.bottom+retention(a),head=level(a)-sill
      if(head<=epsilon)return
      const rate=gate==='half'?11:gate==='open'?105:72
      const moved=Math.min(head*a.scale,rate*clamp(head/.115,0,1)/subdivisions)
      a.volume-=moved
      this.sea+=moved
      this.outflow+=moved
      this.flux.set(e,(this.flux.get(e)??0)+moved)
      return
    }
    const [from,to]=level(a)>level(b)?[a,b]:[b,a]
    if(!from.volume)return
    const sill=from.bottom+(this.vents.has(from.id)?retention(from):0)
    const diff=level(from)-Math.max(sill,level(to))
    if(diff<=epsilon)return
    // Grass carries a thin, slow sheet. An open ditch conducts much faster.
    const ditch=cut(from)&&cut(to)
    const speed=ditch?.91:cut(to)?.42:.105
    const equalize=diff/(1/from.scale+1/to.scale)
    const flow=gate==='half'?11:gate==='open'?105:ditch?140:36
    const moved=Math.min(from.volume,diff*from.scale,equalize*speed,flow/subdivisions)
    this.transfer(from,to,moved)
    this.flux.set(e,(this.flux.get(e)??0)+(from===a?moved:-moved))
  }

  /** One deterministic game minute. In a lined business bath only its
   * measured surplus, if any, reaches the natural watercourse. */
  step(surplusL?:number|ReadonlyMap<number,number>){
    this.flux.clear()
    this.outflow=0
    // The extent can increase while a shallow sheet is already subsiding.
    // Compare the actual excess, excluding all water safely inside pits.
    this.beforeSpill=0
    for(const b of this.wet)this.beforeSpill+=Math.max(0,b.volume-capacity(b))
    for(const s of this.sources){
      const amount=typeof surplusL==='number'?surplusL:surplusL?.get(s.id)??s.flowLPerTick
      if(!amount)continue
      this.supplied+=amount
      const rim=this.rims.get(s.id)
      const b=rim?rim.reduce<Bed|undefined>((a,n)=>!a||level(n)<level(a)?n:a,undefined):this.beds[s.id]
      if(!b){this.seeped+=amount;continue}
      add(b,amount,s.temperatureC,s.kind?pure(1,s.kind):fieldBlend(1,s.temperatureC))
      this.wet.add(b)
    }
    if(!this.wet.size)return
    // Only sweep sides touching an initially wet parcel. A wave front can
    // advance at most one new parcel per tick, independent of grid ordering.
    const sides=[...new Set([...this.wet].flatMap(b=>b.exits))]
    for(let k=0;k<subdivisions;k++){
      for(let j=0;j<sides.length;j++)this.exchange(sides[k%2?sides.length-1-j:j])
    }
    for(const b of this.wet){
      if(onGrass(b)){
        const infiltration=Math.min(b.volume,b.scale*.00085)
        b.volume-=infiltration
        this.seeped+=infiltration
      }
      if(b.volume<=epsilon){
        this.seeped+=b.volume
        b.volume=0
        this.wet.delete(b)
      }
    }
  }

  snapshot():WaterView{
    const cells:WaterCell[]=[],currents:Current[]=[],flooded:number[]=[]
    let stored=0,buffered=0,excess=0,rising=false
    for(const b of this.wet){
      stored+=b.volume
      const cap=capacity(b)
      excess+=Math.max(0,b.volume-cap)
      if(this.basins.has(b))buffered+=Math.min(b.volume,cap)
      if(onGrass(b)||b.volume>cap+.1)flooded.push(b.id)
      else if(this.basins.has(b)&&b.volume>=.82*cap)rising=true
      cells.push({id:b.id,liters:b.volume,capacity:cap,temperatureC:b.temperature,levelY:level(b),floorY:b.bottom})
    }
    for(const [edge,signed] of this.flux)if(Math.abs(signed)>.005){
      const {a,b}=edge
      currents.push({edge,from:signed>0?a:b!,to:signed>0?b:a,liters:Math.abs(signed)})
    }
    const insufficient=this.connected.length<this.sources.length||
      this.outflow+.1<this.sources.reduce((n,s)=>n+s.flowLPerTick,0)
    const alert=flooded.length?'flood':rising&&insufficient?'rising':'none'
    const receding=flooded.length>0&&excess+.1<this.beforeSpill
    return {sources:this.sources,edges:this.edges,connected:this.connected,cells,currents,flooded,receding,alert,stored,
      buffer:{liters:buffered,capacity:this.available},supplied:this.supplied,taken:this.taken,
      seeped:this.seeped,sea:this.sea,outflow:this.outflow}
  }
}
