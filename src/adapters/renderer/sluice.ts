import * as T from 'three/webgpu'
import type {CoastView} from '../../domain/coast'
import {baseY} from '../../domain/coastElevation'
import {gap} from '../../domain/quadGrid'
import type {GateEdge} from '../../domain/sluice'
import {clear,point,Shapes,shift} from './spring3d/shapes'
import {turfDrop} from './duoSurface'

const cypress=[0x815238,0x985f39,0xab7343,0xbb8651]
const copper=0x6b806b,brass=0xe4b75c

/** Place posts at the actual ends. Each board follows both halves of the
 * dual edge, so bent sides and clipped seafronts share their pick geometry. */
function drawGate(batch:Shapes,view:CoastView,edge:GateEdge,ghost:boolean){
  const {a,b,points,setting}=edge
  const top=Math.max(baseY(view,view.grid.cells[a].id),b===undefined?-Infinity:baseY(view,view.grid.cells[b].id))-turfDrop
  const bed=(id:number)=>baseY(view,view.grid.cells[id].id)+(view.holes.find(h=>h.i===id)?.height??0)-turfDrop
  const bottom=b===undefined?bed(a):Math.max(bed(a),bed(b))
  const span=gap(points[0],points.at(-1)!),scale=Math.min(1,span/.68)
  const timber=(n:number)=>ghost?0x9de0c9:cypress[n%4]
  const tint=ghost?0xefffca:setting==='closed'?0xbb542d:setting==='half'?brass:0x4aa987
  const depth=Math.max(.12,top-bottom)
  const underBridge=view.bridges?.ids.includes(a)&&b!==undefined&&view.bridges.ids.includes(b)
  const crest=top+(underBridge?.095:.46*scale)
  const rise=setting==='closed'?0:setting==='open'?1:.5
  const face=underBridge?top+.028:top+.12*scale
  const sill=bottom+rise*(depth-.016)
  const boards=Math.max(1,Math.ceil((face-sill)/.092))
  for(let i=1;i<points.length;i++){
    const start=point(points[i-1],0),end=point(points[i],0)
    const dir=end.clone().sub(start).normalize()
    const across=new T.Vector3(-dir.z,0,dir.x)
    const v=(base:T.Vector3,y:number,d:number)=>base.clone().addScaledVector(across,d).setY(y)
    const plank=(y:number,h:number,w:number,n:number)=>{
      const p=v(start,y,w),q=v(end,y,w),r=v(end,y,-w),s=v(start,y,-w)
      const a=shift(p,0,h,0),b=shift(q,0,h,0),c=shift(r,0,h,0),d=shift(s,0,h,0)
      batch.quad(p,q,b,a,timber(n))
      batch.quad(r,s,d,c,timber(n+1))
      batch.quad(a,b,c,d,timber(3))
      batch.quad(s,p,a,d,timber(0))
      batch.quad(q,r,c,b,timber(0))
    }
    for(let j=0;j<boards;j++){
      const step=(face-sill)/boards
      plank(sill+j*step,Math.max(.008,step-.004),.034*scale,j+1)
    }
    plank(crest-.054*scale,.064*scale,.056*scale,0)
  }
  for(const p of [points[0],points.at(-1)!]){
    const base=point(p,crest)
    batch.stack(base,[[bottom-crest-.03,.063*scale,timber(1)],[-.09*scale,.065*scale,timber(1)],
      [-.083*scale,.069*scale,copper],[-.023*scale,.069*scale,copper],[.044*scale,.068*scale,timber(2)],
      [.056*scale,.052*scale,timber(3)]],8)
  }
  const mid=point(points[1],crest)
  batch.stack(mid,[[-.065*scale,.069*scale,copper],[.022*scale,.078*scale,tint],[.046*scale,.065*scale,tint]],8)
  if(!underBridge){
    batch.bar(shift(mid,0,face-crest,0),shift(mid,0,.072*scale,0),.023*scale,copper)
    const arm=point(points[0],0).sub(point(points.at(-1)!,0)).normalize().multiplyScalar(.135*scale)
    const handle=shift(mid,0,.082*scale,0)
    batch.bar(handle.clone().sub(arm),handle.clone().add(arm),.032*scale,tint)
  }
}

export class SluiceRenderer {
  readonly root=new T.Group()
  private readonly posts=new T.Group()
  private readonly hint=new T.Group()
  private readonly wood=new T.MeshStandardMaterial({vertexColors:true,roughness:.77,side:T.DoubleSide})
  private readonly preview=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.55,side:T.DoubleSide,depthWrite:false})
  private revision=-1
  private target?:string
  constructor(){this.root.add(this.posts,this.hint)}
  update(view:CoastView,target?:GateEdge){
    const changed=view.revision!==this.revision
    if(changed){
      this.revision=view.revision
      clear(this.posts)
      const shapes=new Shapes()
      for(const edge of view.waterway?.edges??[])if(edge.setting)drawGate(shapes,view,edge,false)
      shapes.attach(this.posts,this.wood)
      this.posts.children.forEach(c=>c.castShadow=true)
    }
    if(changed||this.target!==target?.key){
      this.target=target?.key
      clear(this.hint)
      if(!target)return
      const shapes=new Shapes()
      if(!target.setting)drawGate(shapes,view,target,true)
      const y=baseY(view,view.grid.cells[target.a].id)+.04
      for(let i=1;i<target.points.length;i++)
        shapes.strip(point(target.points[i-1],y),point(target.points[i],y),.092,0xffec98)
      shapes.attach(this.hint,this.preview)
    }
  }
  dispose(){
    this.root.removeFromParent()
    clear(this.root)
    this.wood.dispose();this.preview.dispose()
  }
}
