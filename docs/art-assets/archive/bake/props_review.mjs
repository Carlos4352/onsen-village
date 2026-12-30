// 在项目根目录使用 Node 22 运行，读取并比较已生成的五件 GLB。
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {readFile,writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'

const require = createRequire(resolve('package.json'))
const {build} = require('esbuild')
import {artPage,closeArtBrowser,closeArtContext} from '../guard.mjs'
const {chromium} = require('playwright')
const out = resolve('本地交付/低模烘焙'), work = resolve(out, 'props')
const labels = {B03:'石灯',B04:'露天接待檐',G03:'翠竹',G04:'苔石组',G05:'手水钵'}
const requested=process.argv.slice(2)
const ids=requested.length?requested:Object.keys(labels)
const source = Object.fromEntries(await Promise.all(ids.map(async id=>{
  if(!Object.hasOwn(labels,id))throw Error(id)
  const stats=JSON.parse(await readFile(resolve(work,id+'-audit.json'),'utf8'))
  return [id,{name:labels[id],a:stats.sourceTriangles,b:stats.triangles}]
})))
const render = String.raw`
import * as T from 'three/webgpu'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
const settings=new URLSearchParams(location.search)
const renderer=new T.WebGPURenderer({antialias:true,forceWebGL:settings.has('gl2')})
const loader=new GLTFLoader(),scene=new T.Scene()
const camera=new T.OrthographicCamera(-1,1,1,-1,.01,80)
const $=id=>document.getElementById(id)
async function setup(){
  await renderer.init()
  renderer.setSize(1152,560)
  $('compare').append(renderer.domElement)
  scene.background=new T.Color(0xf5f3ea)
  const key=new T.DirectionalLight(0xfff0d7,2.15)
  key.position.set(4,6,5)
  const rim=new T.DirectionalLight(0xfffcf3,.96)
  rim.position.set(-2,4,-3)
  scene.add(new T.HemisphereLight(0xf8fdff,0xffe0cf,1.38),key,rim)
  window.backend=renderer.backend.isWebGPUBackend?'webgpu':renderer.backend.isWebGLBackend?'webgl2':'unknown'
  $('backend').textContent=window.backend==='webgpu'?'WebGPU':'WebGL 2'
  window.show=async (code,angle=0,tilt=0)=>{
    const info=window.assets[code]
    $('model').textContent=code+'　'+info.name
    $('high').textContent='原件　'+info.a.toLocaleString('zh-CN')+' 三角面'
    $('low').textContent='烘焙件　'+info.b.toLocaleString('zh-CN')+' 三角面'
    if(window.loaded!==code){
      for(const r of window.roots||[]){
        scene.remove(r)
        r.traverse(o=>{if(o.isMesh){o.geometry.dispose();for(const tex of Object.values(o.material))if(tex?.isTexture)tex.dispose();o.material.dispose()}})
      }
      const pair=await Promise.all(['high','low'].map(t=>loader.loadAsync('/'+code+'/'+t)))
      window.roots=pair.map(g=>g.scene)
      scene.add(...window.roots)
      window.loaded=code
    }
    const [a,b]=window.roots
    a.position.set(0,0,0);b.position.set(0,0,0)
    const box=new T.Box3().setFromObject(a,true)
    const center=box.getCenter(new T.Vector3()), size=box.getSize(new T.Vector3())
    const width=Math.max(size.x,size.y,size.z)
    const t=tilt*Math.PI/180,yaw=angle*Math.PI/180
    const eye=new T.Vector3(Math.cos(t)*Math.sin(yaw),Math.sin(t),Math.cos(t)*Math.cos(yaw))
    const right=new T.Vector3(Math.cos(yaw),0,-Math.sin(yaw))
    const up=new T.Vector3().crossVectors(eye,right)
    let span=0
    const p=new T.Vector3()
    a.traverse(o=>{
      if(!o.isMesh)return
      for(let i=0;i<o.geometry.attributes.position.count;i++){
        p.fromBufferAttribute(o.geometry.attributes.position,i).applyMatrix4(o.matrixWorld).sub(center)
        span=Math.max(span,Math.abs(p.dot(right)),Math.abs(p.dot(up)))
      }
    })
    const half=span*1.12
    camera.top=half;camera.bottom=-half
    camera.right=half*1152/560;camera.left=-camera.right
    camera.position.copy(center).addScaledVector(eye,Math.max(4,width*3))
    camera.lookAt(center);camera.updateProjectionMatrix()
    a.position.addScaledVector(right,-camera.right/2)
    b.position.addScaledVector(right,camera.right/2)
    let triangles=0
    b.traverse(o=>{if(o.isMesh){
      if(!o.material.normalMap||!o.material.map||!o.geometry.attributes.tangent)throw Error('贴图或切线缺失')
      if(o.material.map.colorSpace!==T.SRGBColorSpace||o.material.normalMap.colorSpace!==T.NoColorSpace)throw Error('贴图颜色空间错误')
      triangles+=o.geometry.index.count/3
    }})
    if(triangles!==info.b)throw Error('加载面数有误')
    for(let i=0;i<3;i++){
      renderer.render(scene,camera)
      await new Promise(requestAnimationFrame)
    }
    return {backend:window.backend,triangles}
  }
  window.roomReady=true
}
setup().catch(e=>window.failed=e.stack||String(e))
`
const js=(await build({stdin:{contents:render,resolveDir:process.cwd()},bundle:true,write:false,minify:true,format:'iife'})).outputFiles[0].contents
const html='<!doctype html><html lang="zh"><meta charset=utf-8><style>'+
  'body{margin:0;width:1152px;background:#f5f3ea;color:#193f36;font:17px/1.5 Microsoft YaHei,sans-serif}'+
  'header,footer{display:flex;align-items:center;justify-content:space-between}header{height:67px;padding:0 30px;background:#184d43;color:#fff5de}'+
  'strong{font-size:23px}footer{height:59px;border-top:1px solid #d6dbce}footer b{width:50%;text-align:center}canvas{display:block}'+
  '#compare{position:relative}#compare:after{content:"";position:absolute;left:50%;top:18px;bottom:18px;border-left:1px solid #d6dbce}</style>'+
  '<header><strong id=model></strong><span>潮见岛庭园　/　同机位对照　/　<span id=backend></span></span></header>'+
  '<div id=compare></div><footer><b id=high></b><b id=low></b></footer><script>window.assets='+JSON.stringify(source)+'</script><script src="/review.js"></script></html>'
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  if(path==='/'){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});return res.end(html)}
  if(path==='/review.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(js)}
  const [,id,variant]=path.split('/')
  if(!ids.includes(id)||!['high','low'].includes(variant)){res.writeHead(404);return res.end()}
  res.writeHead(200,{'Content-Type':'model/gltf-binary'})
  res.end(await readFile(resolve(variant==='high'?'本地交付/庭园源件':out,id+'.glb')))
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const url='http://127.0.0.1:'+server.address().port
let browser
try {
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined),args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist']})
  const report={browser:browser.version(),samples:[]}
  for(const gl2 of [true,false]){
    const page=await artPage(browser,{viewport:{width:1152,height:686},deviceScaleFactor:1})
    page.on('pageerror',e=>console.error('page',e.message))
    page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))console.error(m.text())})
    await page.goto(url+(gl2?'/?gl2=1':'/'))
    await page.waitForFunction(()=>window.roomReady||window.failed,null,{timeout:25000})
    const failure=await page.evaluate(()=>window.failed)
    if(failure)throw Error(failure)
    const actual=await page.evaluate(()=>window.backend)
    if(gl2&&actual!=='webgl2')throw Error('强制兼容后端失败')
    if(!gl2&&actual!=='webgpu')console.warn('默认后端回退为 '+actual)
    for(const id of ids){
      const shots=[[id==='B04'?14:id==='B03'?19:32,id==='B04'?5:id==='G05'?28:14],[147,23],[-27,66]]
      for(const [i,shot] of shots.entries()){
        const result=await page.evaluate(([id,angle,tilt])=>window.show(id,angle,tilt),[id,...shot])
        const file=id+'-'+(gl2?'gl2':'default')+'-'+i+'.png'
        const png=await page.screenshot({path:resolve(work,file)})
        const stats=await page.evaluate(async src=>{
          const img=new Image();img.src='data:image/png;base64,'+src;await img.decode()
          const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
          ctx.canvas.width=1152;ctx.canvas.height=560
          ctx.drawImage(img,0,-67)
          const pixels=ctx.getImageData(0,0,1152,560).data
          const visible=k=>Math.max(...[0,1,2].map(c=>Math.abs(pixels[k+c]-pixels[c])))>10
          let intersect=0,union=0,delta=0
          for(let y=0;y<560;y++)for(let x=4;x<572;x++){
            const a=4*(1152*y+x),b=a+4*576,va=visible(a),vb=visible(b)
            if(va||vb)union++
            if(va&&vb){intersect++;for(let c=0;c<3;c++)delta+=Math.abs(pixels[a+c]-pixels[b+c])}
          }
          return {silhouetteIoU:+(intersect/union).toFixed(4),sharedPixelMAE:+(delta/(intersect*3)).toFixed(2)}
        },png.toString('base64'))
        if(!Number.isFinite(stats.silhouetteIoU)||stats.silhouetteIoU<.58)throw Error('请复核画面 '+file)
        report.samples.push({id,file,yaw:shot[0],tilt:shot[1],...result,...stats})
        console.log(file,actual,stats)
      }
    }
    await closeArtContext(page.context())
  }
  await writeFile(resolve(work,'comparison.json'),JSON.stringify(report,null,2)+'\n')
} finally {await closeArtBrowser(browser);server.close()}
