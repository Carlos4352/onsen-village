// Browser module shared by the art library and capture.mjs. No DOM or save data.
import * as T from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Batch, clearInstances } from '../../../src/adapters/renderer/coastAssets.ts'
import { CoastTerrain } from '../../../src/adapters/renderer/coastTerrain.ts'
import { Surface, pavedPath } from '../../../src/adapters/renderer/coastMasonry.ts'
import { drawDecoration } from '../../../src/adapters/renderer/garden/index.ts'
import { cameraScene } from '../../../src/app/coastCameraScene.ts'
import { coastConfig } from '../../../src/content/load.ts'
import { Coast } from '../../../src/domain/coast.ts'
import { decorations } from '../../../src/domain/decorations.ts'
import { jointKind, key, variation } from '../../../src/domain/tilemap.ts'

export const sourceAssets = Object.freeze([
  'ground', 'bank_straight', 'bank_concave', 'bank_convex', 'bank_ladder', 'bank_steps', 'lamp', 'desk',
])

export const collectionAssets = Object.freeze([...sourceAssets,
  'c01','c02','c03','c04','c05','c06','c07','c14','g01','g02','g03','g04','g05','g06','g07','g08','g09','g10'])

// E01 keeps all world coordinates. For the garden detail, use an orthographic
// camera 23 m from focus, azimuth from +Z towards +X and elevation in degrees.
export const gardenFrame = Object.freeze({
  focus: Object.freeze([15.38, .5, 10.36]), height: 5.28, yaw: 157, tilt: 33,
})

const renderer = 'src/adapters/renderer/'
const plants = [
  ['C01', 'grass_tuft', 'tuft', '海风草', '普通草地的低矮草簇。', '从根部调整叶片弯折，保留叶脊明暗。'],
  ['C02', 'blossom', 'cream', '米白野花', '草地上的浅色野花。', '花茎、花心与花瓣可按相连网格选取。'],
  ['C03', 'blossom_gold', 'gold', '金黄野花', '草地上的金色野花。', '保留花心与花瓣的暖色渐变。'],
  ['C04', 'plum', 'plum', '粉花树', '远岛上的开花树木。', '花朵沿树冠分布，保留顶点色与树冠法线。'],
  ['C05', 'shrub', 'laurel', '阔叶树', '远岛上的常绿树木。', '枝叶与树干按相连网格选取，保留根部原点。'],
  ['C06', 'pine_far', 'fir', '远景松树', '远山与离岛上的松树。', '保留四层树冠的错位，场景实例另有缩放。'],
  ['C07', 'islet', 'islet', '离岛基座', '外海小岛的土层和草缘。', '原点位于岛台中部，海水、树木和礁石分开布置。'],
  ['C14', 'clover', 'clover', '三叶草', '草皮上的贴地小叶。', '按相连网格选取叶片，保留叶尖的浅色。'],
]
const paths = [
  ['D01', 0, '独立石板'], ['D02', 1, '尽头路'], ['D03', 5, '直路'],
  ['D04', 3, '弯路'], ['D05', 7, '丁字路'], ['D06', 15, '十字路'],
]
const furniture = [
  ['G01', 'pine', '松干、枝条与分层树冠可按相连网格选取。'],
  ['G02', 'hydrangea', '三簇花球各自带茎，花瓣颜色来自顶点色。'],
  ['G03', 'bamboo', '竹节沿倾斜竹竿排布，叶片与竹身分材质。'],
  ['G04', 'rockery', '石块、苔团与蕨叶可按相连网格选取。'],
  ['G05', 'basin', '保留竹筒出水方向和柄杓位置，钵内水盘为道具的一部分。'],
  ['G06', 'bench', '保留木条与支撑之间的留缝。'],
  ['G07', 'parasol', '伞顶与伞沿的轮廓决定俯视辨识度。'],
  ['G08', 'fence', '柱脚对齐相邻格，横档可跨格连续摆放。'],
  ['G09', 'banner', '保留布面、横杆和底座的前后关系。'],
  ['G10', 'lantern', '保留提梁、灯芯和灯罩的宽度差。'],
]

const cuts = [
  ['D09','soil_shallow','浅挖一铲'], ['D10','soil_cut','单格深坑'],
  ['D11','soil_bridge','对角双坑'], ['D12','soil_trench','三格连挖'], ['D13','soil_tier','五格错层'],
]

export const models = Object.freeze([
  {id:'B03', object:'B03_lamp', name:'梨灯', key:'lamp', use:'庭园石灯和站台照明，按原件米制尺寸展示。',
    source:'art-source/lamp-high.glb',edit:'保留灯笼挂点。庭园放置缩放至 0.71，站台缩放至 0.68。'},
  {id:'B04', object:'B04_desk', name:'露天接待檐', key:'desk', use:'离岛接待檐。仅供远景布置。',
    source:'art-source/desk-high.glb',edit:'保留台面、檐线、木柱和灯光。游戏外海按原尺寸的 0.66 倍摆放。'},
  ...plants.map(([id, suffix, plant, name, use, edit]) => ({
    id, object: id + '_' + suffix, name, plant, use, edit, source: renderer + 'garden/botany.ts',
  })),
  ...paths.map(([id, mask, name]) => ({
    id, object: id + '_path_' + jointKind(mask), name, mask, source: renderer + 'coastMasonry.ts',
    use: '地图 1 的同一格上铺设' + name + '，仅保留路板。',
    edit: '连接掩码 ' + mask + '，沿主格边序连接。UV0 保留磨损，UV1 按世界尺寸铺色。',
  })),
  {
    id: 'D08', object: 'D08_surface', name: '连续草皮', source: renderer + 'coastTerrain.ts',
    use: '地图 1 的九格同高草地与花草散点。', edit: '隐藏地表植被检查连续草纹，外圈为样本截取边界。',
  },
  ...cuts.map(([id,suffix,name])=>({
    id, object:id+'_'+suffix, name, cut:true, type:'开挖样例', source:renderer+'coastExcavation.ts',
    use:'地图 1 · '+name+'。顶面经三段圆弧接入土层。',edit:'转到低机位看草根和土壁。外圈为样本截取边界。',
  })),
  {
    id: 'E01', object: 'E01_island_01', name: '潮见岛庭园', source: 'docs/art-assets/archive/collection.js · gardenView', frame: gardenFrame,
    use: '从地图 1 试镜场景第 93 个模拟时刻改造，保留浴池、石路与庭园布置。',
    edit: '保留主岛世界坐标，可按图层单独编辑。池水取自模拟快照，未收录海面、人物、列车或水汽。',
  },
  ...furniture.map(([id, key, edit]) => ({
    id, key, object: id + '_' + key, name: decorations[key][0], source: renderer + (id <= 'G05' ? 'garden/nature.ts' : 'garden/furniture.ts'),
    use: '可摆放的庭园' + decorations[key][1] + '，用装饰工具放置，按 Q 旋转。', edit,
  })),
].map(entry => {
  if(!entry.plant&&!entry.key)return Object.freeze(entry)
  const runtime=entry.id==='B03'?'lamp':entry.id==='B04'?'desk':entry.id.toLowerCase()
  return Object.freeze({...entry,runtime})
}))

// A derivative is identified by its file in the live renderer kit, not by
// a screenshot or a copy of the display mesh. The unscaled lamp keeps its socket.
export function kitEntry(model,kit){
  if(!model.runtime||!kit.has(model.runtime))return model
  return {...model, source:'public/assets/coast/'+model.runtime+'-lod1.glb',
    type:model.plant?'烘焙植被':'烘焙装饰',
    edit:'使用 UV0，保留软边法线、切线和内嵌贴图。'+(model.id.startsWith('B')?model.edit:'转动查看轮廓。重新拓扑后需要从源件重烘焙。')}
}

// Starting from the camera fixture, issue accepted game commands in a fresh
// session. The garden stays at the same simulation time as the original view.
function gardenView() {
  const app = cameraScene(coastConfig)
  const path = ['2.3','36.0','37.1','37.2','37.3','26.0','31.1','20.2','39.0']
  const garden = {
    pine: ['49.1','36.1','61.2','17.1','31.3','67.1','41.3','39.0'],
    bamboo: ['23.1','36.2','17.0','32.1','31.0','65.1','41.2','57.0'],
    hydrangea: ['49.2','37.0','40.3','26.2','31.2','41.1','57.1','32.0','45.3'],
    lamp: ['49.3','67.0'], lantern: ['17.3','57.2'], rockery: ['26.3','67.2','62.2','15.3','49.0'],
    fence: ['39.1','15.0'], bench: ['62.1'],
  }
  function place(cell, action) {
    const [i, j] = cell.split('.').map(Number)
    const result = app.perform({ ...action, tile: { i, j } })
    if (!result.ok) throw Error('庭园施工失败 ' + cell + ' ' + result.error)
  }
  for (const cell of path) place(cell, { tool: 'road' })
  for (const [decoration, cells] of Object.entries(garden)) {
    cells.forEach((cell, n) => {
      if (!path.includes(cell)) place(cell, { tool: 'lamp', decoration, turn: n % 4 })
    })
  }
  const view = app.view
  if (view.tick !== 93 || view.seed !== 1) throw Error('试镜场景已改变，请重新核对 E01 的时间与地图')
  return view
}

// Keep whole sectors (including shared midpoints) so the terrain renderer
// computes grass colours, UV1 and scatter using the original island coordinates.
function samplePatch(view, cells, origin) {
  const keep=new Set(cells.map(q=>key(q.id)))
  // D08–D13 crop both gameplay and render sectors. A full-island ground
  // batch would refer to paint outside the sample's grid.cells.
  const crop=tiles=>tiles.map(tile => {
    const sectors=tile.sectors.filter(sector => keep.has(key(sector.tile)))
    return {...tile,sectors,states:sectors.map(s=>tile.states[tile.sectors.indexOf(s)])}
  })
  const dualTiles=crop(view.dualTiles)
  const groundTiles=view.groundTiles===view.dualTiles ? dualTiles : crop(view.groundTiles)
  // A sample ends on continuous grass. Mirror its height at cropped edges:
  // null denotes the sea, and a neighbour without paint denotes a pool.
  const patch=cells.map(q=>({...q, sides:q.sides.map(side=>
    side && !keep.has(key(side)) ? q.id : side)}))
  const grid=Object.create(view.grid,{cells:{value:patch}})
  return {...view,grid,survey:[],roads:[],dualTiles,groundTiles,origin}
}
function cutView(id){
  const game=new Coast(coastConfig,1),view=game.snapshot(),{grid}=view
  const dry=q=>q.sides.every(Boolean)&&!view.roads.some(t=>key(q.id)===key(t))
  const target=grid.center({i:25,j:2})
  const distance=q=>Math.hypot(q.center.x-target.x,q.center.z-target.z)
  const local=[...grid.cells].sort((a,b)=>distance(a)-distance(b))
  for(const q of local){
    if(q.indices.some(i=>view.dualTiles[i].sectors.length!==4))continue
    const orders=new Map([[q,id==='D09'?1:4]])
    if(id==='D11'){
      const opposite=grid.cells.find(t=>t!==q&&t.indices.includes(q.indices[0])&&!q.sides.includes(t.id))
      if(!opposite)continue
      orders.set(opposite,4)
    }
    if(id==='D12'||id==='D13'){
      const [a,b,c,d]=q.sides
      if(!a||!b||!c||!d)continue
      orders.set(grid.cell(a),4);orders.set(grid.cell(d),4)
      if(id==='D13'){orders.set(grid.cell(b),1);orders.set(grid.cell(c),2)}
    }
    const points=new Set([...orders.keys()].flatMap(s=>s.indices))
    const cells=grid.cells.filter(s=>s.indices.some(i=>points.has(i)))
    if(!cells.every(dry))continue
    for(const [cell,count] of orders)for(let i=0;i<count;i++){
      const result=game.act({tool:'dig',tile:cell.id})
      if(!result.ok)throw Error(result.error)
    }
    return samplePatch(game.snapshot(),cells,q.center)
  }
  throw Error('找不到完整的开挖样例 '+id)
}
function lawnView(view) {
  const grid = view.grid
  const focus = grid.center({ i: 25, j: 2 })
  const distance = q => Math.hypot(q.center.x - focus.x, q.center.z - focus.z)
  for (const q of [...grid.cells].sort((a,b) => distance(a) - distance(b))) {
    if (q.indices.some(i => view.dualTiles[i].sectors.length !== 4)) continue
    const cells = grid.cells.filter(cell => cell.indices.some(i => q.indices.includes(i)))
    if (cells.length !== 9 || !cells.every(cell => cell.sides.every(Boolean))) continue
    const keep = new Set(cells.map(cell => key(cell.id)))
    if (view.roads.some(t => keep.has(key(t)))) continue
    return samplePatch(view,cells,q.center)
  }
  throw Error('找不到完整的九格草地')
}

// CoastTerrain currently appends stone surfaces in the order below. Verify
// that layout before assigning labels, so renderer changes cannot silently
// interchange the three meshes sharing the A02 atlas.
function terrainLayers(kit, root, island, view) {
  const [fixed, surfaces, turf] = root.children
  const layers = new Map([[turf, '地面']])
  const stone = surfaces.children.filter(o => o.material.map === kit.parts('bank_straight')[0].material.map)
  if (island && stone.length !== 3) throw Error('请核对 E01 的道路、岸件与岛体分层')
  stone.forEach((o, i) => layers.set(o, ['道路','岸件','岛壁与池底'][i]))
  for (const o of surfaces.children) {
    if (!layers.has(o)) layers.set(o, o.material.transparent ? '池水' : '地面')
  }
  const entries = new Set(['bank_ladder', 'bank_steps'].flatMap(id => kit.parts(id).map(p => p.geometry)))
  const pieces=ids=>new Set(ids.flatMap(id=>kit.has(id)?kit.parts(id).map(p=>p.geometry):[]))
  const scatter=pieces(['c01','c02','c03','c14']),garden=pieces(['g01','g02','g03'])
  if(!scatter.size)for(const id of ['tuft','cream','gold','clover'])scatter.add(kit.foliage(id))
  if(view.holes.length&&surfaces.children[0]?.material===turf.material){
    layers.set(surfaces.children[0],'坑沿与侧壁')
    if(surfaces.children[1]?.material===turf.material)layers.set(surfaces.children[1],'交点草皮')
  }
  for (const o of fixed.children) {
    const g = o.geometry
    const layer = entries.has(g) ? '入口' : scatter.has(g) ? '地表植被' :
      o.material === kit.botanical || garden.has(g) ? '庭园植栽' : '庭园陈设'
    layers.set(o, layer)
  }
  // A ring is also used on the garden banner. Batch combines instances
  // by geometry, so only the ring at the station belongs to the marker.
  const at = view.grid.center(view.station)
  return (mesh, index) => {
    if (mesh.geometry === kit.ring) {
      const matrix = new T.Matrix4()
      mesh.getMatrixAt(index, matrix)
      if (Math.hypot(matrix.elements[12] - at.x, matrix.elements[14] - at.z) < 1e-4) return '站台标记'
    }
    return layers.get(mesh)
  }
}

function sourceFor(model, kit, getMap) {
  const root = new T.Group()
  if(model.runtime&&kit.has(model.runtime)){
    return {root:kit.model(model.runtime),layer:()=>model.plant?'植被':'庭园装饰'}
  }
  if (model.plant) {
    root.add(new T.Mesh(kit.foliage(model.plant), kit.botanical))
    return { root, layer: () => '植被' }
  }
  if (model.key) {
    const batch = new Batch(kit)
    drawDecoration(batch, kit, model.key, 0, 0)
    batch.build(root)
    return { root, layer: () => '庭园装饰', dispose: () => clearInstances(root) }
  }
  if (model.mask !== undefined) {
    const view = getMap(), q = view.grid.cell({ i: 25, j: 2 })
    const path = new Surface()
    pavedPath(path, q, view, model.mask, variation(view.seed, key(q.id)))
    const geometry = path.geom()
    const material = kit.parts('bank_straight')[0].material.clone()
    material.vertexColors = true
    material.side = T.DoubleSide
    root.add(new T.Mesh(geometry, material))
    root.position.set(-q.center.x, 0, -q.center.z)
    return { root, layer: () => '道路', dispose() { geometry.dispose(); material.dispose() } }
  }
  const island = model.id === 'E01'
  const view = island ? gardenView() : model.cut ? cutView(model.id) : lawnView(getMap())
  const terrain = new CoastTerrain(kit)
  terrain.update(view)
  if (!island) terrain.root.position.set(-view.origin.x, 0, -view.origin.z)
  const layer = terrainLayers(kit, terrain.root, island, view)
  const extra = { seed: view.seed, cells: view.grid.cells.length }
  if (island) Object.assign(extra, { tick: view.tick, decorations: view.lamps.length, roads: view.roads.length })
  return { root: terrain.root, layer, extra, dispose: () => terrain.dispose() }
}

// Pose and tint are per-instance in the game. Convert these to ordinary
// vertices in glTF's Y-up space. The Blender importer owns axis conversion.
function bake(mesh, index) {
  const pose = mesh.matrixWorld.clone(), tint = new T.Color()
  if (mesh.isInstancedMesh) {
    const local = new T.Matrix4()
    mesh.getMatrixAt(index, local)
    pose.multiply(local)
    if (mesh.instanceColor) mesh.getColorAt(index, tint)
  }
  if (pose.determinant() <= 0) throw Error('不允许镜像或零尺寸实例')
  const flat = mesh.material.flatShading
  const source = mesh.geometry
  const g = flat && source.index ? source.toNonIndexed() : source.clone()
  g.applyMatrix4(pose)
  if (flat) g.computeVertexNormals()
  const count = g.attributes.position.count, color = g.attributes.color
  const values = new T.BufferAttribute(new Float32Array(count * 3), 3)
  for (let i = 0; i < count; i++) {
    if (color) values.setXYZ(i, color.getX(i) * tint.r, color.getY(i) * tint.g, color.getZ(i) * tint.b)
    else values.setXYZ(i, tint.r, tint.g, tint.b)
  }
  g.setAttribute('color', values)
  return g
}

function partName(model, original, kit, layer) {
  if (model.runtime&&kit.has(model.runtime)) return model.name
  if (model.id === 'G03') return original === kit.botanical ? '竹叶' : '竹身与竹节'
  if (model.id === 'G04') return original === kit.mineral ? '山石' : '苔藓与蕨叶'
  if (model.id === 'G05') return original === kit.mineral ? '石座' :
    original === kit.botanical ? '钵沿与苔藓' : '竹筒、柄杓与水盘'
  if (model.id === 'D08') return layer === '地面' ? '九格草皮' : '花草散点'
  if (model.id === 'E01') return original === kit.mineral ? '景石与基石' : layer
  return model.name
}

function flatten(model, source, kit) {
  const root = new T.Group()
  root.name = model.object
  root.userData = { id: model.id, label: model.name, ...source.extra }
  source.root.updateMatrixWorld(true)
  const batches = new Map()
  source.root.traverseVisible(mesh => {
    if (!mesh.isMesh || !mesh.geometry.attributes.position.count) return
    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
      const layer = source.layer(mesh, i)
      if (!layer || !mesh.material.isMeshStandardMaterial) throw Error('网格缺少分层或标准材质 ' + model.id)
      if (!batches.has(layer)) batches.set(layer, new Map())
      const materials = batches.get(layer)
      if (!materials.has(mesh.material)) materials.set(mesh.material, [])
      materials.get(mesh.material).push(bake(mesh, i))
    }
  })
  for (const [layer, materials] of batches) {
    const group = new T.Group()
    group.name = model.id + '_' + layer
    group.userData.layer = layer
    root.add(group)
    for (const [original, pieces] of materials) {
      // Only some untextured primitive shapes have UV0, retain those UVs.
      if (pieces.some(g => g.attributes.uv)) for (const g of pieces) {
        if (!g.attributes.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
      }
      const geometry = pieces.length === 1 ? pieces[0] : mergeGeometries(pieces)
      if (!geometry) throw Error('同材质的网格属性不一致 ' + layer)
      const material = original.clone()
      material.vertexColors = true
      material.flatShading = false // Flat parts already have explicit per-face normals.
      const part = partName(model, original, kit, layer)
      material.name ||= part + ' · 顶点色'
      const mesh = new T.Mesh(geometry, material)
      mesh.name = group.name + '_' + (group.children.length + 1)
      mesh.userData = { layer, part, instances: pieces.length }
      mesh.castShadow = !material.transparent
      mesh.receiveShadow = true
      group.add(mesh)
    }
  }
  return { root, dispose() {
    root.removeFromParent()
    root.traverse(o => { if (o.isMesh) { o.material.dispose(); o.geometry.dispose() } })
  } }
}

/** Use await kit.load(collectionAssets) first. Each build owns its meshes
 * and materials, while shared textures remain owned by the caller's kit.
 * Example: const {root, dispose} = createCollection(kit).build('G01') */
export function createCollection(kit) {
  let map
  const getMap = () => map ??= new Coast(coastConfig, 1).snapshot()
  return { build(id) {
    const model = models.find(entry => entry.id === id)
    if (!model) throw Error('未知庭园模型 ' + id)
    const source = sourceFor(model, kit, getMap)
    try { return flatten(model, source, kit) } finally { source.dispose?.() }
  } }
}

// Prepare a disposable collection item. All shared textures still belong to the kit.
export function prepareExport(source){
  const slots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']
  const textures = new Map()
  source.root.traverse(mesh => {
    if (!mesh.isMesh) return
    for (const slot of slots) {
      const original = mesh.material[slot]
      if (!original) continue
      if (!textures.has(original)) {
        const copy = original.clone()
        // ImageBitmap has already applied its decode orientation. The
        // exporter draws to a canvas and must not invert those pixels again.
        if (copy.image instanceof ImageBitmap) copy.flipY = false
        copy.userData = { ...original.userData, mimeType: 'image/png' }
        textures.set(original, copy)
      }
      mesh.material[slot] = textures.get(original)
    }
    // GLTFLoader clones textures when selecting UV1. Keep the source ORM
    // atlas shared, otherwise GLTFExporter recombines G/B and drops its R.
    const { metalnessMap, roughnessMap, aoMap } = mesh.material
    if (roughnessMap && metalnessMap?.image === roughnessMap.image &&
      metalnessMap.channel === roughnessMap.channel) mesh.material.metalnessMap = roughnessMap
    if (roughnessMap && aoMap?.image === roughnessMap.image &&
      aoMap.channel === roughnessMap.channel) mesh.material.aoMap = roughnessMap
  })
  return {slots,textures}
}
