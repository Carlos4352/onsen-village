import type {Object3D, Mesh, MeshStandardMaterial} from 'three/webgpu'
import type {Station} from '../../../domain/workshop.ts'

type Piece = Mesh<Mesh['geometry'],MeshStandardMaterial>
export type Part = {id:string, anchor:Object3D, source:Piece[]}

function fixed(o:Object3D):o is Piece {
  const mesh=o as Piece
  return mesh.isMesh && mesh.material.isMeshStandardMaterial && !mesh.material.transparent &&
    !mesh.userData.workshopShared && !('isInstancedMesh' in mesh) && mesh.material.emissive.getHex()===0
}

// 采集和换件共用边界，保留动作的父组、透明阴影、液面、蘸酱刷头和工位提示。
export function partsOf(root:Object3D, station:Station):Part[] {
  const parts:Part[]=[]
  const add=(anchor:Object3D,id:string,source=anchor.children.filter(fixed))=>{
    if(source.length) parts.push({id,anchor,source})
  }
  root.traverse(o=>{
    if(!('isGroup' in o) || o.children.some(c=>c.userData.workshopShared)) return
    const name=o.name
    const direct=o.children.filter(fixed)
    if(name==='cedar_counter') add(o,station==='tea'?'TeaDesk':'Desk')
    if(name==='__BASKET') add(o,'Basket')
    if(name==='杉木畦边') add(o,'Rails')
    if(name==='__CROP') add(o,/^seed[02]$/.test(o.userData.action)?'BedLeft':'BedRight')
    if(name==='__CUP_L'||name==='__CUP_R') add(o,'Cup')
    if(name==='壶座') add(o,'Hearth')
    if(name==='月纹提梁壶') add(o,'Kettle')
    if(name==='__SPOUT') add(o,'Lip')
    if(name==='__MORTAR') add(o,'Mortar',direct.slice(0,2))
    if(name==='__PESTLE') add(o,'Pestle')
    if(name==='__TEST') add(o,'Tester',direct.slice(0,2))
    if(name==='__BAG') add(o,o.visible?'Pouch':'Bundle')
    // 选中碟多一圈提示环。碟上的原料一直在 __DOSE 里，环和原料都可独立更新。
    if(name.startsWith('__BOWL_')&&direct.length>=2)
      add(o,direct.length>2?'JadeDish':'Dish',direct.slice(0,2))
    if(name.startsWith('__SAUCE_')) add(o,'Saucer',direct.slice(0,3))
    if(name==='DG-01'||name==='__BRUSH'){
      const all:Piece[]=[]
      o.traverse(m=>{if(fixed(m)&&m.name!=='__BRUSH_TIP')all.push(m)})
      add(o,name==='DG-01'?'Grill':'Brush',all)
    }
    if(o.userData.action==='flip'||o.name==='__SPARE_HANDLE') add(o,'Skewer')
  })
  return parts
}
