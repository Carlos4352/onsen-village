// Node 22: node scripts/test-browser.mjs --capture
// Set CHROME_PATH to use a local Chromium browser instead of Playwright's.
import {launchBrowser,artPage,closeArtBrowser} from './guard.mjs'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const sourceOnly = process.argv.includes('--source')
const output = join(root, '本地交付', sourceOnly?'庭园源件':'低模图鉴源件')
const entry = '/__garden_capture.html'
const html = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">
<title>庭园模型采集</title><script type="module">
  import * as T from 'three/webgpu'
  import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
  import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
  import { CoastAssets } from '/src/adapters/renderer/coastAssets.ts'
  import { collectionAssets, sourceAssets, createCollection, gardenFrame, models, prepareExport, kitEntry } from '/docs/art-assets/archive/collection.js'
  import lampHigh from '/art-source/lamp-high.glb?url'
  import deskHigh from '/art-source/desk-high.glb?url'
  const kit = new CoastAssets(), sourceOnly=${sourceOnly}
  const read = sourceOnly ? async id=>{
    const {coastModelUrl}=await import('/src/adapters/renderer/coastModelUrl.ts')
    return (await new GLTFLoader().loadAsync(id==='lamp'?lampHigh:id==='desk'?deskHigh:coastModelUrl(id))).scene
  }:undefined
  const renderer = new T.WebGPURenderer({ antialias: true, forceWebGL: true })
  window.archive = Promise.all([kit.load(sourceOnly?sourceAssets:collectionAssets,read), renderer.init()]).then(() => {
    renderer.setSize(960, 810, false)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFShadowMap
    return { T, kit, renderer, GLTFExporter, GLTFLoader, models:sourceOnly?models:models.map(m=>kitEntry(m,kit)), gardenFrame, prepareExport, collection: createCollection(kit) }
  })
</script>`

// Use the same Vite asset versions and module graph as the game, without
// starting the game, touching a player profile or writing a preview page.
const server = await createServer({
  root, logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] },
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  plugins: [{
    name: 'garden-preview',
    configureServer(vite) {
      vite.middlewares.use(async (req, res, next) => {
        if (req.url !== entry) return next()
        try {
          const page = await vite.transformIndexHtml(entry, html)
          res.setHeader('Content-Type', 'text/html;charset=utf-8')
          res.end(page)
        } catch (error) { next(error) }
      })
    },
  }],
})

// This function is serialized by Playwright. All geometry and texture work
// runs inside Chrome. Render the reopened GLB, not an alternate preview mesh.
async function capture(id) {
  const { T, renderer, GLTFExporter, GLTFLoader, collection, gardenFrame, prepareExport } = await window.archive
  const source = collection.build(id)
  function check(ok, reason) {
    if (!ok) throw Error(id + ' · ' + reason)
  }
  const {slots, textures} = prepareExport(source)
  const buffer = await new GLTFExporter().parseAsync(source.root, { binary: true })
  const bytes = new DataView(buffer)
  check(bytes.getUint32(0, true) === 0x46546c67 && bytes.getUint32(4, true) === 2 &&
    bytes.getUint32(8, true) === buffer.byteLength, 'GLB 头部不完整')
  const data = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, bytes.getUint32(12, true))))
  const images = data.images ?? []
  check(images.every(image => !image.uri && data.bufferViews[image.bufferView]) &&
    data.buffers.every(b => !b.uri), '发现外链资源')
  check(!data.extensionsUsed?.includes('EXT_mesh_gpu_instancing'), '实例尚未展开')
  const { scene: model } = await new GLTFLoader().parseAsync(buffer, '')
  const meshes = [], compared = new Set()
  check(model.children.length === 1 && model.children[0].name === source.root.name,
    'GLB 根对象有误')
  let t = 0, v = 0
  function sample(image) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(image, 0, 0, 32, 32)
    return ctx.getImageData(0, 0, 32, 32).data
  }
  model.traverse(mesh => {
    if (!mesh.isMesh) return
    const original = source.root.getObjectByName(mesh.name)
    const g = mesh.geometry
    check(original?.isMesh && !mesh.isInstancedMesh && mesh.material.isMeshStandardMaterial &&
      mesh.userData.layer === original.userData.layer && mesh.userData.layer === mesh.parent.userData.layer,
      '模型层级或材质异常 ' + mesh.name)
    check(g.attributes.position && g.attributes.normal && g.attributes.color, '缺少顶点色或法线')
    const indices = original.geometry.index
    check(g.index?.count === indices?.count && (!indices || indices.array.every((n,i) =>
      n === g.index.array[i] && n < g.attributes.position.count)), '三角面索引或绕序异常')
    for (const [key, before] of Object.entries(original.geometry.attributes)) {
      const after = g.attributes[key]
      check(after && before.itemSize === after.itemSize && after.count === before.count, '属性缺失 ' + key)
      const a = before.array, b = after.array
      for (let i = 0; i < b.length; i++) {
        if (!Number.isFinite(b[i]) || Math.abs(a[i] - b[i]) > .0001) throw Error(id + ' · 属性偏差 ' + key + ' ' + i)
      }
    }
    for (const slot of slots) {
      const before = original.material[slot], after = mesh.material[slot]
      if (!before) continue
      check(after && before.channel === after.channel && before.colorSpace === after.colorSpace &&
        g.attributes[after.channel ? 'uv' + after.channel : 'uv'], '材质通道异常 ' + slot)
      if (compared.has(after.image)) continue
      const a = sample(before.image), b = sample(after.image)
      check(!after.flipY && before.image.width === after.image.width && before.image.height === after.image.height &&
        a.every((value, i) => Math.abs(value - b[i]) <= 1), '贴图像素或方向异常 ' + slot)
      compared.add(after.image)
    }
    v += g.attributes.position.count
    t += (g.index?.count ?? g.attributes.position.count) / 3
    mesh.castShadow = !mesh.material.transparent
    mesh.receiveShadow = true
    meshes.push(mesh)
  })
  check(v > 0 && t > 0 && Number.isInteger(t), '空模型或三角面计数异常')
  const layers = [...new Set(meshes.map(o => o.userData.layer))]
  if (id === 'E01') check(['岸件','道路','入口','地面','池水','地表植被','庭园植栽','庭园陈设'].every(l => layers.includes(l)), '缺少主岛图层')
  if (id === 'D08') check(source.root.userData.cells === 9 && layers.includes('地表植被'), '草皮范围异常')
  if (/^D(?:08|09|1[0-3])$/.test(id)) {
    const ground = meshes.find(m => m.userData.layer === '地面')
    check(ground?.geometry.attributes.position.count === source.root.userData.cells * 169, '样本地面与截取格数不符')
    check(layers.includes('坑沿与侧壁') === (id !== 'D08'), '样本坑壁分层异常')
    check(new T.Box3().setFromObject(model).min.y >= -1.001, '截取边界不应产生海岸侧壁')
  }
  if (id.startsWith('D') || id === 'E01') check(images.length >= 3, '贴图不完整')

  const canvas = renderer.domElement, aspect = canvas.width / canvas.height
  const scene = new T.Scene(), camera = new T.OrthographicCamera()
  scene.background = new T.Color(0xf5f2ea)
  scene.add(model)
  const island = id === 'E01'
  const views = {
    C01: [19, 29], C02: [32, 33], C03: [32, 33], C07: [34, 22], C14: [37, 43],
    G01: [21, 16], G02: [29, 24], G03: [41, 15], G04: [-24, 23], G05: [33, 31],
  }
  const [yaw, tilt] = island ? [gardenFrame.yaw, gardenFrame.tilt] :
    views[id] ?? (id.startsWith('D') ? [22, 51] : [27, 20])
  const az = T.MathUtils.degToRad(yaw), el = T.MathUtils.degToRad(tilt)
  const ray = new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
  const bounds = new T.Box3().setFromObject(model, true)
  const focus = bounds.getCenter(new T.Vector3())
  let height = gardenFrame.height
  if (island) focus.fromArray(gardenFrame.focus)
  else {
    // Fit actual screen-space vertices. A world bounding box would leave
    // excessive margins around diagonal roads, overhanging trees and leaves.
    const right = new T.Vector3(Math.cos(az), 0, -Math.sin(az))
    const up = new T.Vector3().crossVectors(ray, right)
    const extents = new T.Box2(), p = new T.Vector3(), projected = new T.Vector2()
    for (const mesh of meshes) {
      const pos = mesh.geometry.attributes.position
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).sub(focus)
        extents.expandByPoint(projected.set(p.dot(right), p.dot(up)))
      }
    }
    const size = extents.getSize(new T.Vector2()), center = extents.getCenter(new T.Vector2())
    height = Math.max(size.x / aspect, size.y) * 1.27
    focus.addScaledVector(right, center.x).addScaledVector(up, center.y - .024 * height)
  }
  const half = height * .5
  Object.assign(camera, { left: -aspect * half, right: aspect * half, bottom: -half, top: half, near: .001, far: 12 * height })
  camera.position.copy(focus).addScaledVector(ray, island ? 23 : height * 4)
  camera.lookAt(focus)
  camera.updateProjectionMatrix()
  const sun = new T.DirectionalLight(0xffefd6, 2.51)
  sun.castShadow = true
  sun.target.position.copy(focus)
  sun.position.set(-1.8, 3.1, 1.35).multiplyScalar(height).add(focus)
  const shadow = sun.shadow, span = height * 1.08
  shadow.mapSize.set(1536, 1536)
  shadow.radius = 2.5
  shadow.bias = -.00016
  shadow.normalBias = height * .00145
  Object.assign(shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: .001, far: 8 * height })
  shadow.camera.updateProjectionMatrix()
  scene.add(sun, sun.target, new T.HemisphereLight(0xf0fbff, 0xc4b5a1, 1.72))
  const floor = new T.Mesh(new T.PlaneGeometry(12 * height, 12 * height),
    new T.ShadowMaterial({ color: 0x554f41, opacity: .24 }))
  floor.rotation.x = -Math.PI / 2
  floor.position.set(focus.x, bounds.min.y - .0005 * height, focus.z)
  floor.receiveShadow = true
  if (!island) scene.add(floor)
  renderer.render(scene, camera)
  const jpg = canvas.toDataURL('image/jpeg', .945).split(',')[1]
  const pixels = sample(canvas)
  check(pixels.some((value, i) => i % 4 === 0 && value < 205) &&
    pixels.some((value, i) => i % 4 === 1 && value > 125), '缩略图空白')
  const glb = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(new Blob([buffer]))
  })
  for (const mesh of meshes) {
    mesh.geometry.dispose()
    for (const slot of slots) mesh.material[slot]?.dispose()
    mesh.material.dispose()
  }
  for (const image of compared) image.close?.()
  for (const copy of textures.values()) copy.dispose()
  shadow.dispose()
  floor.geometry.dispose()
  floor.material.dispose()
  source.dispose()
  return { glb, jpg, t, v, layers, images: images.length, extra: source.root.userData }
}

let browser
try {
  await mkdir(output, { recursive: true })
  await server.listen()
  browser = await launchBrowser()
  const page = await artPage(browser)
  const errors = []
  const loaded = new Map()
  page.on('response', response => {
    const url = new URL(response.url())
    if (response.ok() && url.pathname.startsWith('/assets/coast/')) {
      loaded.set(url.pathname.split('/').at(-1), url.searchParams.get('v'))
    }
  })
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text())
    if (['warning','error'].includes(msg.type())) console.warn(msg.text())
  })
  page.on('pageerror', error => { errors.push(error.message); console.error(error) })
  await page.goto(new URL(entry, server.resolvedUrls.local[0]).href)
  const { models, backend } = await page.evaluate(async () => {
    const { models, renderer } = await window.archive
    return { models, backend: renderer.backend.isWebGLBackend ? 'WebGL 2' : 'WebGPU' }
  })
  console.log('Chrome', browser.version(), backend)
  for (const file of ['ground-lod1.glb', 'bank_straight-lod1.glb']) {
    const local = await readFile(join(root, 'public', 'assets', 'coast', file))
    const version = createHash('sha256').update(local).digest('hex').slice(0, 12)
    if (loaded.get(file) !== version) throw Error('本地文件与浏览器材质版本不一致 ' + file)
    console.log(file, version)
  }
  const manifest = { edition:sourceOnly?'原始高模':'烘焙低模', models: [] }
  // On interruption only, resume a fresh folder after the last completed
  // pair. The normal invocation always regenerates every source and preview.
  const resume = process.argv.includes('--resume')
  const only=process.argv.find(value=>value.startsWith('--only='))?.slice(7).split(',')
  const old=only?JSON.parse(await readFile(join(output,'manifest.json'),'utf8')):null
  if(only?.some(id=>!models.some(m=>m.id===id))||old&&old.edition!==manifest.edition)
    throw Error('请核对指定的采集编号和目标目录版本')
  for (const model of models) {
    const { id } = model, { plant, ...entry } = model
    const file = id + '.glb', image = id + '.jpg'
    if(only&&!only.includes(id)){
      const prev=old.models.find(m=>m.id===id)
      if(!prev||!existsSync(join(output,file))||!existsSync(join(output,image)))
        throw Error('缺少旧版样本 '+id+'，请完整采集')
      manifest.models.push(prev)
      continue
    }
    if (resume && !model.runtime && existsSync(join(output, file)) && existsSync(join(output, image))) {
      const bytes = await readFile(join(output, file))
      const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
      if (json.nodes[json.scenes[0].nodes[0]].name !== model.object) throw Error('源件编号不一致 ' + id)
      let v = 0, t = 0
      for (const p of json.meshes.flatMap(m => m.primitives)) {
        v += json.accessors[p.attributes.POSITION].count
        t += json.accessors[p.indices ?? p.attributes.POSITION].count / 3
      }
      manifest.models.push({ ...entry, file, image, t, v })
      continue
    }
    const { glb, jpg, t, v, layers, images, extra } = await page.evaluate(capture, id)
    if (errors.length) throw Error(errors.join('\n'))
    // Copy the actual baked bytes to preserve authored tangents, the lamp
    // socket and colours hidden behind alpha. Flatten only procedural sources.
    const original=model.runtime&&(!sourceOnly||id.startsWith('B'))
    const bytes=original?await readFile(join(root,model.source)):Buffer.from(glb,'base64')
    await writeFile(join(output,file),bytes)
    await writeFile(join(output, image), Buffer.from(jpg, 'base64'))
    manifest.models.push({ ...entry, file, image, t, v })
    console.log(id, v + ' 顶点', t + ' 三角面', images + ' 张贴图', layers.join('、'), JSON.stringify(extra))
  }
  await page.evaluate(async () => {
    const { kit, renderer } = await window.archive
    kit.dispose()
    renderer.dispose()
  })
  await writeFile(join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  console.log('采集与回读完成', manifest.models.length, output)
} finally {
  await closeArtBrowser(browser)
  await server.close()
}
