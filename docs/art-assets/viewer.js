import * as T from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

// 只在开发服按需加载，复用一个画布，静止时不重复渲染。
export async function createViewer(container) {
  const renderer = new T.WebGPURenderer({
    antialias: true, alpha: true,
    forceWebGL: new URLSearchParams(location.search).get('backend') === 'webgl2'
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  await renderer.init()
  const canvas = renderer.domElement
  const camera = new T.PerspectiveCamera(36, 1, .01, 200)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  const scene = new T.Scene()
  const sun = new T.DirectionalLight(0xffedd2, 2.4)
  sun.position.set(4, 7, 5)
  scene.add(sun, new T.HemisphereLight(0xfffafa, 0xc4cdda, 1.8))
  const loader = new GLTFLoader()
  const cache = new Map()
  const read = url => {
    if (!cache.has(url)) cache.set(url, loader.loadAsync(url).then(result => result.scene))
    return cache.get(url)
  }
  let active, assembly, release
  function draw() {
    if (canvas.isConnected && active) renderer.render(scene, camera)
  }
  function resize() {
    const w = container.clientWidth, h = container.clientHeight
    if (!w || !h || !canvas.isConnected) return
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    draw()
  }
  new ResizeObserver(resize).observe(container)
  controls.addEventListener('change', draw)
  async function display(url, hint, mode) {
    let model, setup
    if (mode === 'raw') model = await read(url)
    else {
      assembly ??= import('./assembly.js').then(m => m.createAssembly(read))
      setup = await assembly
    }
    if (!hint.isConnected) return
    if (active) scene.remove(active)
    release?.()
    const aspect = container.clientWidth / container.clientHeight
    const fit = setup?.(mode)
    release = fit?.dispose
    active = fit?.root ?? model
    scene.add(active)
    controls.maxPolarAngle = fit ? Math.PI * .47 : Math.PI
    controls.maxDistance = fit ? 14 : Infinity
    if (fit) {
      controls.target.copy(fit.focus)
      camera.position.copy(fit.offset).divideScalar(Math.min(1, aspect)).add(fit.focus)
    } else {
      const { center, radius } = new T.Box3().setFromObject(model).getBoundingSphere(new T.Sphere())
      const distance = 1.1 * radius / Math.sin(Math.atan(Math.min(1, aspect) * Math.tan(Math.PI / 10)))
      controls.target.copy(center)
      camera.position.set(1.1, 1, 1.9).setLength(distance).add(center)
    }
    controls.update()
    container.prepend(canvas)
    resize()
    return fit?.label ?? '原始母件'
  }
  return { display, backend: renderer.backend.isWebGLBackend ? 'WebGL 2' : 'WebGPU' }
}
