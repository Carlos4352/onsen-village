import * as T from 'three/webgpu'
import type {CoastView} from '../../domain/coast'
import {surfaceY} from '../../domain/coastElevation'
import type {IslandGrid} from '../../domain/quadGrid'
import type {GateEdge} from '../../domain/sluice'
import type {BridgePlan} from '../../domain/tileBridge'
import type {Vec2} from '../../domain/types'
import {springOutlet} from './coastMotion'
import {turfDrop} from './duoSurface'
import {SluiceRenderer} from './sluice'
import {point} from './spring3d/shapes'
import {clearance} from './spring3d/rock'
import {Water} from './spring3d/water'
import {TileBridgeRenderer} from './tileBridge'
import {Waterline,waterY} from './waterline'

export interface WorksPreview {gate?:GateEdge;bridge?:BridgePlan}

/** Both entries render exactly the same measured bed, flow and construction. */
export class WorksRenderer {
  readonly root=new T.Group()
  private readonly springs=new T.Group()
  private readonly wet=new T.MeshStandardMaterial({vertexColors:true,roughness:.3,emissive:0x14545a,side:T.DoubleSide})
  private readonly jets=new Water(this.springs,this.wet)
  private readonly water:Waterline
  private readonly gates=new SluiceRenderer()
  private readonly bridges:TileBridgeRenderer
  private signature=''
  private plan?:BridgePlan
  private preview?:BridgePlan

  constructor(grid:IslandGrid,private readonly outline:(id:number)=>readonly Vec2[]){
    this.bridges=new TileBridgeRenderer(grid)
    this.water=new Waterline(grid,outline)
    this.root.add(this.springs,this.water.root,this.bridges.root,this.gates.root)
  }

  update(v:CoastView,time:number,hint?:WorksPreview){
    const {waterway:w,grid,bridges}=v
    if(!w||!bridges)return
    this.water.tick(w,time)
    if(bridges!==this.plan||hint?.bridge!==this.preview){
      this.plan=bridges
      this.preview=hint?.bridge
      this.bridges.update(bridges,this.preview)
    }
    this.gates.update(v,hint?.gate)
    const pool=v.pools.find(p=>p.source)
    const signature=w.sources.map(s=>s.id).join(',')+'/'+(pool?.door?.id??pool?.id??'')
    const reset=signature!==this.signature
    if(reset){this.jets.reset();this.signature=signature}
    for(const s of w.sources){
      if(pool?.maintenance)continue // a capped, manually serviced bath has a small inlet
      const q=grid.cells[s.id]
      const bed=pool?pool.baseY-.5:surfaceY(v,q.id)-turfDrop
      const cell=w.cells.find(c=>c.id===s.id)
      const level=pool?.surfaceY??(cell?waterY(cell):bed)
      if(reset){
        const p=pool?springOutlet(q,pool.door?.slot):q.center
        this.jets.spring(s.id,point(p,bed),level,s.flowLPerTick,Math.max(.09,clearance(p,pool?q.points:this.outline(s.id))*.84))
      }else this.jets.level(s.id,level,s.flowLPerTick)
    }
    this.jets.tick(time)
  }
  dispose(){
    this.root.removeFromParent()
    this.jets.dispose();this.wet.dispose();this.bridges.dispose();this.gates.dispose();this.water.dispose()
  }
}
