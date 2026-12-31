import {readFileSync} from 'node:fs'
import {expect,it,vi} from 'vitest'
import {Texture,Mesh,Vector3,SRGBColorSpace,NoColorSpace,type MeshStandardMaterial} from 'three/webgpu'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {act,initial,trialStart,type Station} from '../../../domain/workshop'
import {kitFromScene} from './baked'
import {WorkshopTables} from './tables'

const targets:Record<Station,string[]>={
  tea:['tea0','tea1','tea2','cup0','cup1','spout'],
  herbs:['bowl0','bowl1','bowl2','mortar','grind','smell','makeHerb'],
  dango:['fire','flip','sauce0','sauce1','sauce2','brush'],
  garden:['seed0','seed1','keep0','keep1','harvest'],
}

it('实包换上低模后，四台可拾取。重建不丢挂点，共用贴图和网格只释放一次',async()=>{
  const file=readFileSync('src/adapters/renderer/workshop/assets/workshop.glb')
  // 测试环境没有浏览器图片解码，仅拦截该一步。节点、材质关系和几何均用运行时加载器读实包。
  const loader=new GLTFLoader().register(()=>({name:'test-images',loadTexture:async()=>new Texture()}))
  const gltf=await loader.parseAsync(Uint8Array.from(file).buffer,'')
  const kit=kitFromScene(gltf.scene)
  expect(kit.ids).toHaveLength(21)
  for(const node of gltf.scene.children){
    const {geometry:g,material:m}=node as Mesh<Mesh['geometry'],MeshStandardMaterial>
    expect(g.index!.count/3).toBeLessThan(1000)
    expect(g.attributes.tangent.count).toBe(g.attributes.position.count)
    expect(g.attributes.uv.count).toBe(g.attributes.position.count)
    const {uv,tangent}=g.attributes
    const [a,b,c]=g.index!.array
    const det=(uv.getX(b)-uv.getX(a))*(uv.getY(c)-uv.getY(a))-
      (uv.getX(c)-uv.getX(a))*(uv.getY(b)-uv.getY(a))
    expect(tangent.getW(a)).toBe(-Math.sign(det))
    expect(m.map!.colorSpace).toBe(SRGBColorSpace)
    expect(m.normalMap!.colorSpace).toBe(NoColorSpace)
    expect(m.roughnessMap!.colorSpace).toBe(NoColorSpace)
  }
  const cup=gltf.scene.getObjectByName('Cup') as Mesh<Mesh['geometry'],MeshStandardMaterial>
  const freed=vi.spyOn(cup.geometry,'dispose')
  const released=vi.spyOn(cup.material.normalMap!,'dispose')
  const layout=(Object.keys(targets) as Station[]).map((id,i)=>({id,x:i*3,z:4,yaw:i*1.45}))
  const state=trialStart()
  const tables=new WorkshopTables(layout,state,kit)
  const used:string[]=[]
  tables.root.traverse(m=>{if(m.userData.workshopShared)used.push(m.userData.workshopPart)})
  expect(used).toHaveLength(29)
  expect(new Set(used)).toEqual(new Set(kit.ids))
  for(const {id} of layout){
    const mount=tables.root.getObjectByName(id)!
    expect(kit.apply(mount,id)).toBe(0)
    tables.camera(id,1.6)
    for(const cmd of targets[id]){
      const {x,y}=tables.marker(id,cmd)!
      expect(tables.pick(id,x,y),cmd).toBe(cmd)
    }
  }
  const pouch=()=> (tables.root.getObjectByName('WS_Pouch') as Mesh<Mesh['geometry'],MeshStandardMaterial>).material
  const dim=pouch()
  expect(dim.color.r).toBeLessThan(1)
  expect(dim.normalMap).toBe(cup.material.normalMap)
  expect(cup.material.color.getHex()).toBe(0xffffff)
  tables.update('herbs',act(act(act(initial(),'add0'),'add1'),'smell'))
  expect(pouch()).toBe(cup.material)
  expect(dim.color.r).toBeLessThan(1)
  tables.update('tea',state)
  const camera=tables.camera('tea',1.6)
  const body=tables.marker('tea','spout')!
  const grip=tables.root.getObjectByName('__GRIP')!.localToWorld(new Vector3(0,-.045,0)).project(camera)
  expect(tables.pick('tea',grip.x,grip.y)).toBe('spout')
  for(const part of ['__GRIP','__SPOUT']){
    const point=tables.root.getObjectByName(part)!.getWorldPosition(new Vector3()).project(camera)
    expect(tables.pick('tea',point.x,point.y),part).toBe('spout')
  }
  for(const i of [0,1]){
    const c=tables.marker('tea','cup'+i)!
    expect(tables.beginDrag('tea','cup'+i,c.x,c.y)).toBeUndefined()
    expect(tables.beginDrag('tea','spout',body.x,body.y)?.end(c.x,c.y)).toBe('pour'+i)
  }
  tables.update('herbs',act(state,'add0'),'add0')
  tables.update('dango',act(state,'dip0'),'dip0')
  tables.tick(Infinity)
  expect(pouch()).toBe(dim)
  for(const name of ['__BRUSH_TIP','__PESTLE','__GRIST','__DOSE','WS_Cup','WS_Pestle','WS_Brush'])
    expect(tables.root.getObjectByName(name),name).toBeDefined()
  const upgraded:typeof state={...initial(),tools:['bed3','bed4','grill','tray','dish','pestle','brush']}
  upgraded.beds.push({crop:2,age:3,next:null,keep:false},{crop:0,age:3,next:null,keep:false})
  const after=act(act(upgraded,'second'),'split0')
  for(const {id} of layout){
    tables.update(id,after)
    tables.camera(id,1.6)
    const added={garden:['seed2','seed3','keep2','keep3'],dango:['swap'],herbs:['plate','grind'],tea:['tea0','tea1','tea2']}
    for(const cmd of [...targets[id],...added[id]]){
      const point=tables.marker(id,cmd)!
      expect(tables.pick(id,point.x,point.y),cmd).toBe(cmd)
    }
  }
  tables.dispose()
  expect(freed).not.toHaveBeenCalled()
  expect(released).not.toHaveBeenCalled()
  kit.dispose()
  kit.dispose()
  expect(freed).toHaveBeenCalledTimes(1)
  expect(released).toHaveBeenCalledTimes(1)
})
