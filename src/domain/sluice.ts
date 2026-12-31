import {gap,sideStarts,type GridCell,type IslandGrid} from './quadGrid'
import type {Vec2} from './types'

export type GateSetting='closed'|'half'|'open'
export const gateLabel={closed:'关闸',half:'半开',open:'全开'} as const
export const nextSetting=(level?:GateSetting):GateSetting=>
  !level?'half':level==='half'?'open':level==='open'?'closed':'half'

/** One controllable passage for the whole shared C–M–C side. The two clipped
 * sea segments on a boundary fan meet at P and form a single mouth as well. */
export interface Passage {
  readonly key:string
  readonly a:number
  readonly b?:number
  readonly side:number
  readonly points:readonly Vec2[]
}
export interface GateEdge extends Passage {readonly setting?:GateSetting}
export const passageKey=(a:number,b?:number)=>b===undefined?a+'/sea':Math.min(a,b)+'/'+Math.max(a,b)

function passage(q:GridCell,i:number):Passage {
  const n=q.points.length,a=q.id.i,b=q.sides[i]?.i
  const points=[q.points[i],q.points[(i+1)%n]]
  if(q.sides[i]===q.sides[(i+1)%n])points.push(q.points[(i+2)%n])
  return {key:passageKey(a,b),a,b,side:i,points}
}

export function passages(grid:IslandGrid) {
  return grid.cells.flatMap(q=>sideStarts(q).filter(i=>{
    const other=q.sides[i]
    return other?other.i>q.id.i:!!q.sides[(i+q.sides.length-1)%q.sides.length]
  }).map(i=>passage(q,i)))
}

export function gateAt(grid:IslandGrid,edges:readonly GateEdge[],id:number,side?:number,point?:Vec2) {
  const q=grid.cells[id]
  if(!q)return
  const direct=side!==undefined&&Number.isInteger(side)&&side>=0&&side<q.sides.length?
    passageKey(id,q.sides[side]?.i):undefined
  const found=edges.find(e=>e.key===direct)
  if(found||!point)return found
  // The near bank can hide the bed from the first-person ray. Only snap
  // within this parcel and never jump to an edge across another parcel.
  const distance=(e:Passage)=>Math.min(...e.points.slice(1).map((p,i)=>{
    const a=e.points[i],x=p.x-a.x,z=p.z-a.z
    const t=Math.max(0,Math.min(1,((point.x-a.x)*x+(point.z-a.z)*z)/(x*x+z*z)))
    return gap(point,{x:a.x+t*x,z:a.z+t*z})
  }))
  return edges.filter(e=>e.a===id||e.b===id).sort((a,b)=>distance(a)-distance(b))[0]
}

export function gateHint(edge?:GateEdge) {
  if(!edge)return '先挖通相邻两格，或挖到海岸，再对准共边'
  const place=edge.b===undefined?'入海口':'沟边'
  return edge.setting?place+'闸门 · '+gateLabel[edge.setting]+' → '+gateLabel[nextSetting(edge.setting)]:
    place+' · 安装木闸，初始半开'
}
