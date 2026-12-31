import * as T from 'three/webgpu'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import type {Station} from '../../../domain/workshop.ts'
import {partsOf} from './bakedParts.ts'
import url from './assets/workshop.glb?url&inline'

export interface WorkshopKit {
  readonly ids: readonly string[]
  apply(root: T.Object3D, id: Station): number
  dispose(): void
}

type Template = T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>

// GLB 里的平移只用于单独打开文件时陈列。游戏一直沿用工位原有的局部轴、动作和拾取点。
export function kitFromScene(scene:T.Object3D):WorkshopKit {
  const templates=new Map<string,Template>()
  const geometry=new Set<T.BufferGeometry>()
  const materials=new Set<T.MeshStandardMaterial>()
  const maps=new Set<T.Texture>()
  const linen=new T.Color(0xffebbf)
  let dimPouch:T.MeshStandardMaterial|undefined
  scene.traverse(o=>{
    const mesh=o as Template
    if(!mesh.isMesh) return
    const m=mesh.material
    if(!m.map || !m.normalMap || !m.roughnessMap || !m.aoMap || !m.metalnessMap ||
      !mesh.geometry.hasAttribute('tangent') || !mesh.geometry.hasAttribute('uv'))
      throw new Error('手作模型缺少烘焙贴图或切线 '+o.name)
    templates.set(o.name,mesh)
    geometry.add(mesh.geometry)
    materials.add(m)
    for(const map of [m.map,m.normalMap,m.roughnessMap,m.aoMap,m.metalnessMap]) maps.add(map)
  })
  if(!templates.size) throw new Error('手作模型为空')
  return {
    ids:[...templates.keys()],
    apply(root,station){
      let count=0
      for(const {anchor,source,id} of partsOf(root,station)){
        const template=templates.get(id)
        if(!template) continue
        let material=template.material
        if(id==='Pouch'){
          // 原袋的第二块是布。沿用工位给布的暗色提示，不去改其他器物共用的材质。
          const cloth=source[1].material.color
          if(!cloth.equals(linen)){
            if(!dimPouch){
              dimPouch=material.clone()
              dimPouch.color.setRGB(cloth.r/linen.r,cloth.g/linen.g,cloth.b/linen.b)
              materials.add(dimPouch)
            }
            material=dimPouch
          }
        }
        const mesh=new T.Mesh(template.geometry,material)
        mesh.name='WS_'+id
        mesh.userData={workshopShared:true,workshopPart:id}
        mesh.castShadow=source.some(m=>m.castShadow)
        mesh.receiveShadow=source.some(m=>m.receiveShadow)
        mesh.renderOrder=source[0].renderOrder
        for(const m of source){
          m.removeFromParent()
          m.geometry.dispose()
          m.material.dispose()
        }
        anchor.add(mesh)
        count++
      }
      return count
    },
    dispose(){
      if(!templates.size) return
      templates.clear()
      dimPouch=undefined
      for(const g of geometry) g.dispose()
      for(const m of materials) m.dispose()
      for(const map of maps) map.dispose()
      for(const image of new Set([...maps].map(m=>m.image as ImageBitmap))) image?.close?.()
      geometry.clear()
      materials.clear()
      maps.clear()
    },
  }
}

export async function loadWorkshopKit():Promise<WorkshopKit> {
  const gltf=await new GLTFLoader().loadAsync(url)
  return kitFromScene(gltf.scene)
}
