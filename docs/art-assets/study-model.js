import * as T from 'three/webgpu'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { CoastAssets } from '../../src/adapters/renderer/coastAssets.ts'
import { coastModelUrl } from '../../src/adapters/renderer/coastModelUrl.ts'
import { QuadGrid } from '../../src/domain/quadGrid.ts'
import { coastConfig } from '../../src/content/load.ts'
import budget from './budget.json'
import sourceLamp from '../../art-source/lamp-high.glb?url'
import sourceDesk from '../../art-source/desk-high.glb?url'
import { collectionAssets, createCollection, gardenFrame, kitEntry, models, prepareExport } from './archive/collection.js'

const terrain = [
  ['ground', '草地母件', '每边 13 个采样点。UV0 留给母件，游戏用变形后的世界坐标生成 UV1。'],
  ['bank_straight','直岸','沿直岸看压顶、下沿、湿润带和错缝的池壁。'],
  ['bank_concave','凹角岸','内弯沿水面转向，运行时按扫掠参数拟合。'],
  ['bank_convex','凸角岸','外弯的两个端面沿用直岸截面。'],
  ['bank_ladder','木梯入口','保留新版的 1 米刚性槽、拱形扶手、靛绳、铜钉和独立梯板。'],
  ['bank_steps','石阶入口','同一槽宽的整体石阶。壳体收口，没有额外封墙。']
].map(([source,name,edit], i) => ({id:'A0'+(i+1), name, edit, source}))
const entries = [...models, ...terrain]
const originalsUrl={B03:sourceLamp,B04:sourceDesk}
const infoFor=id=>budget.find(m=>m.id===id)
const floor = 0xe6ecdb
const fileUrl = id => coastModelUrl(id, '../../')
const fmt = n => n.toLocaleString('zh-CN')

// The GLB retains the unlit pigment and authored UVs. Laboratory lights,
// wireframe mode, presentation base and thumbnail camera never enter the file.
async function exportMesh(id, collection, source) {
  const recipe=infoFor(id)
  if(recipe&&(!source||originalsUrl[id]))return (await fetch(source?originalsUrl[id]:fileUrl(recipe.key))).blob()
  const original = terrain.find(m=>m.id === id)
  if (original) return (await fetch(fileUrl(original.source))).blob()
  const item = collection.build(id)
  const {textures}=prepareExport(item)
  try {
    const bytes = await new GLTFExporter().parseAsync(item.root, {binary:true})
    return new Blob([bytes], {type:'model/gltf-binary'})
  } finally { textures.forEach(t=>t.dispose());item.dispose() }
}

export async function createStudy($, choices) {
  const host = $('#turntable'), select = $('#model')
  const renderer = new T.WebGPURenderer({antialias:true,
    forceWebGL:new URLSearchParams(location.search).get('backend') === 'webgl2'})
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6))
  const kit = new CoastAssets(), loader = new GLTFLoader(), originals = new Map()
  await Promise.all([renderer.init(),kit.load(collectionAssets,async id => {
    const {scene} = await loader.loadAsync(fileUrl(id))
    originals.set(id,scene)
    return scene
  })])
  const high=new CoastAssets()
  await high.load(['lamp','desk'],async id=>(await loader.loadAsync(id==='lamp'?sourceLamp:sourceDesk)).scene)
  const collection = createCollection(kit),sourceCollection=createCollection(high)
  const scene = new T.Scene()
  const sky = new T.HemisphereLight(), sun = new T.DirectionalLight()
  renderer.shadowMap.enabled = true
  sun.castShadow = true
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.radius=2.5
  sun.shadow.bias=-.00023
  const base = new T.Mesh(new T.CircleGeometry(1,80),new T.MeshStandardMaterial({color:floor,roughness:1}))
  base.rotation.x=-Math.PI/2
  base.receiveShadow=true
  const lights = Array.from({length:3},()=>new T.PointLight(0xffa449,0,3.4,2))
  scene.add(sky,sun,sun.target,base,...lights)
  const grid=new QuadGrid(1,coastConfig.coast.grid)
  const camera = new T.OrthographicCamera(-1,1,1,-1,.005,160)
  const controls = new OrbitControls(camera,renderer.domElement)
  controls.enablePan=true
  controls.minZoom=.27
  controls.maxZoom=12
  const swatches = new Map()
  const ink = new T.MeshBasicMaterial({color:0x143733,side:T.DoubleSide})
  let phase='baked'
  const wires = new T.MeshBasicMaterial({color:0x195547,wireframe:true,side:T.DoubleSide})
  const size=new T.Vector3(), center=new T.Vector3(), box=new T.Box3()
  let current, appearance='lit', half=1, overview=false
  let raf=0
  // Render a fresh frame after swapping assets, so a previous high mesh
  // cannot leave its shadow in a close-up of the baked version.
  const draw=()=>{
    if(raf)return
    raf=requestAnimationFrame(()=>{
      raf=0
      if(host.clientWidth&&host.clientHeight&&current)renderer.render(scene,camera)
    })
  }
  function resize() {
    const w=host.clientWidth,h=host.clientHeight
    if(!w||!h)return
    renderer.setSize(w,h,false)
    const span=half*Math.max(1,h/w)
    Object.assign(camera,{top:span,bottom:-span,left:-span*w/h,right:span*w/h})
    camera.updateProjectionMatrix()
    draw()
  }
  function look() {
    const blue=appearance==='night',island=select.value==='E01'
    const lit=appearance==='lit'||blue
    const radius=Math.max(...size.toArray())
    scene.background=new T.Color(blue?0x263f5c:floor)
    base.visible=lit&&!island&&!select.value.startsWith('D') && select.value!=='A01'
    sky.color.setHex(blue?0x83c3ff:0xd5f3ff)
    sky.groundColor.setHex(blue?0x726786:0xc09c87)
    sky.intensity=blue?1.82:1.74
    sun.color.setHex(blue?0x90c0ff:0xffe7bc)
    sun.intensity=blue?1.35:2.92
    const span=island?19:Math.max(.17,radius*1.19)
    sun.target.position.copy(center)
    sun.position.copy(center).addScaledVector(new T.Vector3(-10,14,6).normalize(),span*1.73)
    sun.shadow.normalBias=span*.00175
    Object.assign(sun.shadow.camera,{near:.005,far:span*4.5,left:-span,right:span,top:span,bottom:-span})
    sun.shadow.camera.updateProjectionMatrix()
    lights.forEach((l,i)=>{
      if(island){
        const [a,b]=[[45,1],[40,1],[39,2]][i],pt=grid.center({i:a,j:b})
        l.position.set(pt.x+.14,.84,pt.z+.06)
        l.distance=3.6
        l.intensity=blue?4.65:0
      }else{
        l.position.copy(center).addScaledVector(new T.Vector3(.58,.24,.48),radius)
        l.distance=radius*1.55
        l.intensity=blue&&i===0?.61*radius*radius:0
      }
    })
    for(const [o,item] of swatches)o.material=lit?(phase==='smooth'?item.smooth:item.pbr):
      appearance==='wire'?wires:appearance==='base'?item.pigment:item.cutout??ink
    $('#lighting').textContent=blue?'蓝色天光和暖灯只用于审样，游戏没有新增昼夜计时。':
      appearance==='base'?'不计受光，只看底色、顶点色及实例染色。':
      appearance==='wire'?'线框来自实际三角网格。可滚轮放大查看接缝。':
      appearance==='silhouette'?'转到侧面和俯视，检查枝叶、开口和轮廓缺口。':'灯光参数与潮见岛晴天一致，单件另有展示底面。'
    draw()
  }
  function reset() {
    const garden=select.value==='E01'&&!overview
    const a=(garden?gardenFrame.yaw:22)*Math.PI/180
    const e=(garden?gardenFrame.tilt:overview||/^[AD]/.test(select.value)?48:24)*Math.PI/180
    const span=Math.max(...size.toArray())
    half=garden?gardenFrame.height/2:Math.max(size.y*.65,Math.hypot(size.x,size.z)*.495,span*.63)
    if(garden)controls.target.fromArray(gardenFrame.focus)
    else controls.target.copy(center)
    camera.position.set(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e))
      .multiplyScalar(garden?23:Math.max(2,span*1.6)).add(controls.target)
    camera.zoom=1
    controls.update()
    resize()
  }
  function release() {
    for(const [mesh,{pbr,pigment,cutout,smooth}] of swatches){
      mesh.material=pbr; pigment.dispose();cutout?.dispose()
      if(smooth!==pbr)smooth.dispose()
    }
    swatches.clear()
    current?.dispose()
    current=null
  }
  const layers=$('#layers')
  function layerView(mode) {
    for(const child of current.root.children){
      const label=child.userData.layer
      child.visible=mode==='full'||['地面','岛壁与池底','岸件','入口','池水'].includes(label)
        ||(mode!=='grass'&&label==='道路')||(mode==='plants'&&label==='地表植被')
    }
    draw()
  }
  choices('#layers',layerView)
  function show(id,keepFrame=false){
    const entry=entries.find(m=>m.id===id)
    if(!entry)return
    const info=infoFor(id)
    if(!keepFrame||!info)phase='baked'
    const isSource=info&&phase==='source'
    const descriptor=isSource?entry:kitEntry(entry,kit)
    $('#sourceView').hidden=$('#assetMaps').hidden=!info
    $('#sourceView').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.value===phase)))
    $('#one').textContent=isSource?'导出高模 GLB':info?'导出烘焙低模 GLB':'导出当前 GLB'
    $('#assetMaps').onclick=()=>{
      location.hash='maps'
      window.dispatchEvent(new CustomEvent('choose-baked-sheet',{detail:info.key}))
    }
    release()
    select.value=id
    overview=false
    $('#overview').hidden=id!=='E01'
    layers.hidden=id!=='E01'
    layers.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.value==='full')))
    $('#overview').textContent='看整岛'
    if(id.startsWith('A')){
      const root=originals.get(descriptor.source)
      current={root,dispose:()=>root.removeFromParent()}
    }else current=(isSource?sourceCollection:collection).build(id)
    const {root}=current
    scene.add(root)
    box.setFromObject(root).getCenter(center)
    box.getSize(size)
    let faces=0,vertices=0
    root.traverse(o=>{
      if(!o.isMesh)return
      o.castShadow=!o.material.transparent
      o.receiveShadow=true
      const g=o.geometry,m=o.material
      faces+=(g.index?.count??g.attributes.position.count)/3
      vertices+=g.attributes.position.count
      const smooth=info?m.clone():m
      if(info)smooth.normalMap=null
      const cutout=m.alphaTest?new T.MeshBasicMaterial({map:m.map,color:0,side:m.side,alphaTest:m.alphaTest}):null
      swatches.set(o,{pbr:m,smooth,cutout,pigment:new T.MeshBasicMaterial({
        map:m.map,color:m.color,vertexColors:m.vertexColors,side:m.side,opacity:m.opacity,transparent:m.transparent,alphaTest:m.alphaTest
      })})
    })
    base.position.set(center.x,box.min.y-.002,center.z)
    base.scale.setScalar(Math.max(...size.toArray())*.88)
    $('#explain').textContent=([descriptor.use,descriptor.edit].filter(Boolean)).join('')
    $('#export-status').textContent=id==='E01'?'切换分层只影响预览。导出整座主岛的静态场景。':'导出原尺寸网格及材质，不带展示灯光。'
    if(info)$('#export-status').textContent=phase==='source'?'源件保留在美术工具中。游戏加载烘焙低模。':
      phase==='smooth'?'预览暂时关闭切线法线。导出仍含贴图。':'直接保存游戏内的 GLB，含原始贴图和切线。'
    $('#detail').replaceChildren()
    for(const [k,v] of [['三角面',fmt(faces)],['顶点',fmt(vertices)],
      ...(info?[
        ['高模 → 低模',fmt(info.source)+' → '+fmt(info.triangles)+' 面'],
        ['面数减少',((1-info.triangles/info.source)*100).toFixed(1)+'%'],
        ['贴图',info.maps.length+' 张 · '+info.maps[0].width+'²']
      ]:[]),
      ['宽 · 高 · 深',size.toArray().map(n=>n.toFixed(2)).join(' × ')+' m']]){
      const key=document.createElement('dt'),val=document.createElement('dd')
      key.textContent=k;val.textContent=v;$('#detail').append(key,val)
    }
    look();if(!keepFrame)reset()
  }
  for(const [k,title] of [['E','整岛实景'],['G','庭园装饰'],['B','灯具与接待檐'],['C','花木与远景'],['D','地面拼装'],['A','原版地块接口']]){
    const group=document.createElement('optgroup')
    group.label=title
    for(const m of entries.filter(item=>item.id.startsWith(k)))group.append(new Option(m.id+'　'+m.name,m.id))
    select.add(group)
  }
  $('#one').onclick=async () => {
    const id=select.value
    $('#one').disabled=true
    try {
      const source=phase==='source'
      const url=URL.createObjectURL(await exportMesh(id,source?sourceCollection:collection,source))
      const a=document.createElement('a')
      a.download='潮见岛-'+id+(source?'-高模':'')+'.glb';a.href=url;a.click()
      setTimeout(()=>URL.revokeObjectURL(url),2000)
      $('#export-status').textContent=id+' 已生成，可用 Blender 的 glTF 2.0 导入。'
    }catch(error){$('#export-status').textContent='导出失败，请重试。';console.error(error)}
    finally{$('#one').disabled=false}
  }
  $('#overview').onclick=()=>{
    overview=!overview;$('#overview').textContent=overview?'看庭园':'看整岛'
    reset()
  }
  choices('#surface',mode=>{appearance=mode;look()})
  choices('#sourceView',v=>{phase=v;show(select.value,true)})
  controls.addEventListener('change',draw)
  select.onchange=()=>show(select.value)
  $('#reset').onclick=reset
  $('#reset').disabled=select.disabled=$('#one').disabled=false
  $('#backend').textContent=(renderer.backend.isWebGLBackend?'WebGL 2':'WebGPU')+'　拖动旋转 · 右键平移 · 滚轮缩放'
  host.replaceChildren(renderer.domElement)
  const observer=new ResizeObserver(resize)
  observer.observe(host)
  window.addEventListener('pagehide',event=>{
    if(event.persisted)return
    observer.disconnect();cancelAnimationFrame(raf);release();controls.dispose()
    base.geometry.dispose();base.material.dispose();ink.dispose();wires.dispose()
    sun.shadow.dispose();high.dispose();kit.dispose();renderer.dispose()
  },{once:true})
  return show
}

// Read the actual embedded PNGs, not previews re-encoded from the lit scene.
async function sheets(id) {
  const res=await fetch(fileUrl(id))
  if(!res.ok)throw Error('材质读取失败')
  const glb=await res.arrayBuffer()
  const end=20+new DataView(glb).getUint32(12,true)
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(glb,20,end-20)))
  const material=doc.materials[0],pbr=material.pbrMetallicRoughness
  const maps=[pbr.baseColorTexture,material.normalTexture,pbr.metallicRoughnessTexture,material.emissiveTexture]
  const textures=await Promise.all(maps.map(async ref=>{
    if(!ref)return null
    const image=doc.images[doc.textures[ref.index].source],view=doc.bufferViews[image.bufferView]
    const blob=new Blob([new Uint8Array(glb,end+8+(view.byteOffset||0),view.byteLength)],{type:image.mimeType})
    return {blob,image:await createImageBitmap(blob,{colorSpaceConversion:'none'}),uv:ref.texCoord||0}
  }))
  return {textures,factor:pbr.baseColorFactor||[1,1,1,1]}
}

export function createSheets($,choices) {
  const canvas=$('#tex canvas')
  const cache=new Map()
  let material='ground',channel='tint',repeat=1,job=0
  const descriptions={
    ground:['A01　连续草皮','每 1.35 米重复。草叶压痕跨过四边，基色、细纹法线和粗糙度一起使用 UV1。勘泉标记和路肩在拼装阶段加入。'],
    bank_straight:['A02　石材图集','底色每 1.30 米重复。法线和 ORM 跟随 UV0，左下的大矩形供 D 系列路板读磨圆。压顶、两层池壁占上半部。'],
    bank_ladder:['A05　木梯与接头','木纹、绳圈与压边随刚性件走。右侧窄条保留木纹，局部磨损跟着入口转向，游戏中槽宽固定 1 米。']
  }
  const selector=$('#baked-sheet')
  for(const [key,[label]] of Object.entries(descriptions))selector.add(new Option(label,key))
  for(const asset of budget){
    const {id,name,key,triangles}=asset
    const label=id+'　'+name
    selector.add(new Option(label,key))
    descriptions[key]=[label,fmt(triangles)+' 个三角面。查看 UV0 的底色和切线法线，沿着图块边缘检查留色。']
  }
  const channels={
    tint:[0,'底色与染色','草地显示母件染色，石材和木料的最终色差另由顶点色提供。'],
    base:[0,'原始底色','底色按 sRGB 读取。先检查笔触及周期接缝，再分配色相。'],
    normal:[1,'切线法线','作为线性数据采样。紫蓝色越平，微表面起伏越小。'],
    orm:[2,'ORM','从红到蓝依次存遮蔽、粗糙度、金属度，都是线性数据。'],
    r:[2,'遮蔽','越暗表示遮蔽越强。草地应为白色，避免沿着每块母件出现一圈暗线。'],
    g:[2,'粗糙度','白色接近 1，高光更宽更柔。对比草地、湿石和木板。'],
    b:[2,'金属度','黑色表示非金属。'],
    emissive:[3,'自发光','用于灯笼暖纸的发光纹理。亮度还受材质参数影响。']
  }
  const linear=n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4
  const srgb=n=>n<=.0031308?n*12.92:1.055*n**(1/2.4)-.055
  async function draw(){
    const rev=++job
    if(!cache.has(material))cache.set(material,sheets(material))
    const {textures,factor}=await cache.get(material)
    if(rev!==job)return
    for(const button of document.querySelectorAll('#channel button')){
      const available=!!textures[channels[button.value][0]]
      button.hidden=!available
    }
    if(!textures[channels[channel][0]])channel='normal'
    for(const button of document.querySelectorAll('#channel button'))
      button.setAttribute('aria-pressed',String(button.value===channel))
    const [index,label,info]=channels[channel]
    const {image,blob,uv}=textures[index],w=image.width,h=image.height
    const raw=document.createElement('canvas')
    raw.width=w;raw.height=h
    const ctx=raw.getContext('2d',{willReadFrequently:true})
    ctx.drawImage(image,0,0)
    const component=['r','g','b'].indexOf(channel)
    if(component>=0||channel==='tint'){
      const rgba=ctx.getImageData(0,0,w,h),d=rgba.data
      for(let i=0;i<d.length;i+=4){
        if(component>=0)d[i]=d[i+1]=d[i+2]=d[i+component]
        else for(let c=0;c<3;c++)d[i+c]=255*srgb(linear(d[i+c]/255)*factor[c])
      }
      ctx.putImageData(rgba,0,0)
    }
    canvas.width=repeat*w;canvas.height=repeat*h
    const display=canvas.getContext('2d')
    for(let x=0;x<repeat;x++)for(let y=0;y<repeat;y++)display.drawImage(raw,x*w,y*h)
    $('#map-name').textContent=descriptions[material][0]
    $('#map-note').textContent=descriptions[material][1]
    $('#map-channel').textContent=info
    $('#texinfo').textContent=[label,w+' × '+h+' px','UV'+uv,repeat+' × '+repeat].join('　·　')
    $('#save-map').onclick=()=>{
      const a=document.createElement('a')
      a.download=material+'-'+['base','normal','orm','emissive'][index]+'.png'
      a.href=URL.createObjectURL(blob);a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),1000)
    }
  }
  const selectSheet=(key,normal=false)=>{
    if(!descriptions[key])return
    selector.value=material=key
    if(normal){channel='normal';repeat=1;$('#repeat').textContent='平铺 3 × 3'}
    for(const button of document.querySelectorAll('#sheet button'))button.setAttribute('aria-pressed',String(button.value===key))
    return draw()
  }
  choices('#sheet',v=>selectSheet(v))
  selector.onchange=()=>selectSheet(selector.value)
  window.addEventListener('pagehide',event=>{
    if(!event.persisted)for(const sheet of cache.values())sheet.then(s=>s.textures.forEach(t=>t?.image.close()))
  },{once:true})
  choices('#channel',v=>{channel=v;draw()})
  $('#repeat').onclick=()=>{
    repeat=repeat===1?3:1
    $('#repeat').textContent=repeat===1?'平铺 3 × 3':'看单张'
    draw()
  }
  return draw().then(()=>selectSheet)
}
