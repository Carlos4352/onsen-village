// Browser proof. Read the exported files through GLTFLoader with no shader
// overrides, fixed source-derived framing, one camera and the archive sun.
import {artPage,closeArtBrowser} from '../guard.mjs'
import {chromium} from '@playwright/test'
import {fileURLToPath} from 'node:url'
import {join,resolve,sep} from 'node:path'
import {readFile,writeFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {readAsset} from './furniture-source.mjs'

const root=fileURLToPath(new URL('../../../../',import.meta.url))
const three=join(root,'node_modules','three')
const out=join(root,'本地交付','低模烘焙')
const proof=join(out,'furniture'),source=join(root,'本地交付','庭园源件')
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||(existsSync(chrome)?chrome:undefined),args:['--ignore-gpu-blocklist','--enable-unsafe-webgpu']})
const flags=process.argv.slice(2),wantGPU=flags.includes('--gpu')
const ids=flags.filter(a=>/^(G0[6-9]|G10|C0[123]|C14)$/.test(a))
const angles={C01:[19,29],C02:[32,33],C03:[32,33],C14:[37,43]}
const names={C01:'海风草',C02:'米白野花',C03:'金黄野花',C14:'三叶草'}
async function count(path){
  const {gltf:g}=readAsset(await readFile(path))
  return g.meshes.flatMap(m=>m.primitives).reduce((sum,p)=>sum+g.accessors[p.indices??p.attributes.POSITION].count/3,0)
}
const base='http://127.0.0.1:5196'
const html='<!doctype html><meta charset=utf-8><script type="importmap">'+
  JSON.stringify({imports:{three:'/three/build/three.webgpu.js','three/addons/':'/three/examples/jsm/'}})+'</script>'
try {
  const page=await artPage(browser,{viewport:{width:1920,height:900}})
  page.on('pageerror',e=>console.error(e.message))
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(url.origin!==base)return route.abort()
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:html})
    if(url.pathname.startsWith('/three/')){
      const file=resolve(three,url.pathname.slice(7))
      if(file.startsWith(three+sep)&&file.endsWith('.js'))return route.fulfill({path:file,contentType:'application/javascript'})
    }
    const match=url.pathname.match(/^\/(high|low)\/(G0[6-9]|G10|C0[123]|C14)\.glb$/)
    if(match)return route.fulfill({path:join(match[1]==='high'?source:out,match[2]+'.glb'),contentType:'model/gltf-binary'})
    return route.abort()
  })
  await page.goto(base)
  const backend=await page.evaluate(async gpu=>{
    const T=await import('three')
    const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js')
    const renderer=new T.WebGPURenderer({antialias:true,forceWebGL:!gpu})
    await renderer.init()
    renderer.setSize(960,810,false)
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
    const isGL=renderer.backend.isWebGLBackend
    if(gpu&&isGL)throw Error('WebGPU was not active')
    const loader=new GLTFLoader()
    globalThis.comparePair=async ({id,label,highTriangles,triangles,yaw,tilt})=>{
      const pair=await Promise.all(['high','low'].map(async name=>(await loader.loadAsync('/'+name+'/'+id+'.glb')).scene))
      const [raw,low]=pair
      const meshes=pair.map(r=>{
        const group=[]
        r.traverse(m=>{if(m.isMesh){m.castShadow=m.receiveShadow=true;group.push(m)}})
        return group
      })
      const m=meshes[1][0],attr=m.geometry.attributes
      if(!m.material.normalMap||!m.material.map||(!m.material.roughnessMap&&id.startsWith("G"))||!attr.tangent||!attr.uv||(m.geometry.index?.count??m.geometry.attributes.position.count)!==3*triangles)throw Error(id+' GLB 读回属性不完整')
      const scene=new T.Scene(),camera=new T.OrthographicCamera()
      scene.background=new T.Color(0xf5f2ea)
      const az=yaw*Math.PI/180,el=tilt*Math.PI/180,aspect=960/810
      const ray=new T.Vector3(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el))
      const bounds=new T.Box3().setFromObject(raw,true),focus=bounds.getCenter(new T.Vector3())
      const right=new T.Vector3(Math.cos(az),0,-Math.sin(az)),up=new T.Vector3().crossVectors(ray,right)
      const extents=new T.Box2(),p=new T.Vector3()
      for(const mesh of meshes[0])for(let i=0;i<mesh.geometry.attributes.position.count;i++){
        p.fromBufferAttribute(mesh.geometry.attributes.position,i).applyMatrix4(mesh.matrixWorld).sub(focus)
        extents.expandByPoint(new T.Vector2(p.dot(right),p.dot(up)))
      }
      const dims=extents.getSize(new T.Vector2()),c=extents.getCenter(new T.Vector2())
      const height=1.27*Math.max(dims.x/aspect,dims.y),half=height/2
      focus.addScaledVector(right,c.x).addScaledVector(up,c.y-.024*height)
      Object.assign(camera,{left:-aspect*half,right:aspect*half,bottom:-half,top:half,near:.001,far:12*height})
      camera.position.copy(focus).addScaledVector(ray,height*4);camera.lookAt(focus);camera.updateProjectionMatrix()
      const sun=new T.DirectionalLight(0xffefd6,2.51)
      sun.castShadow=true;sun.target.position.copy(focus);sun.position.set(-1.8,3.1,1.35).multiplyScalar(height).add(focus)
      const shadow=sun.shadow,span=height*1.08
      shadow.mapSize.set(1536,1536);shadow.radius=2.5;shadow.bias=-.00016;shadow.normalBias=height*.00145
      Object.assign(shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.001,far:8*height});shadow.camera.updateProjectionMatrix()
      const plane=new T.Mesh(new T.PlaneGeometry(12*height,12*height),new T.ShadowMaterial({color:0x554f41,opacity:.24}))
      plane.rotation.x=-Math.PI/2;plane.position.set(focus.x,bounds.min.y-.0005*height,focus.z);plane.receiveShadow=true
      scene.add(plane,new T.HemisphereLight(0xf0fbff,0xc4b5a1,1.72))
      const proof=document.createElement('canvas'),gc=proof.getContext('2d',{willReadFrequently:true})
      proof.width=1920;proof.height=884
      gc.fillStyle='#f5f2ea';gc.fillRect(0,0,1920,884)
      const png=can=>can.toDataURL('image/png').split(',')[1]
      const frames=[]
      for(const [n,item] of pair.entries()){
        // A reused shadow node may keep the previous object's depth map
        // across synchronous renderer.render calls. Use independent maps.
        const light=sun.clone()
        light.shadow.needsUpdate=true
        scene.add(item,light,light.target)
        await new Promise(r=>requestAnimationFrame(r))
        renderer.render(scene,camera)
        if(isGL)renderer.domElement.getContext('webgl2').finish()
        else await renderer.backend.device.queue.onSubmittedWorkDone()
        const target=document.createElement('canvas')
        target.width=960;target.height=810
        target.getContext('2d').drawImage(renderer.domElement,0,0)
        gc.drawImage(target,960*n,0)
        frames.push(png(target))
        gc.fillStyle='#254b43';gc.textAlign='center';gc.font='600 28px Microsoft YaHei, sans-serif'
        gc.fillText(id+'  '+label+'     '+(n?'烘焙低模   '+triangles:'源模型   '+highTriangles)+' 三角面',480+960*n,835)
        scene.remove(item,light,light.target)
        light.shadow.dispose()
      }
      gc.fillStyle='#d2d5c9';gc.fillRect(959,60,2,784)
      const pixels=gc.getImageData(0,0,1920,810).data
      let overlap=0,union=0,error=0
      for(let y=0;y<810;y++)for(let x=0;x<955;x++){
        const pos=(y*1920+x)*4,offset=pos+960*4
        const active=i=>pixels[i]<190||pixels[i+1]<185||pixels[i+2]<175
        const a=active(pos),b=active(offset)
        if(a||b)union++
        if(a&&b){
          overlap++
          for(let k=0;k<3;k++)error+=Math.abs(pixels[pos+k]-pixels[offset+k])
        }
      }
      if(overlap<3000)throw Error('图像为空 '+id)
      for(const g of meshes)for(const o of g){
        o.geometry.dispose()
        for(const tex of Object.values(o.material))if(tex?.isTexture)tex.dispose()
        o.material.dispose()
      }
      sun.shadow.dispose();plane.geometry.dispose();plane.material.dispose()
      return {frames,proof:png(proof),silhouetteIoU:overlap/union,meanChannelError:error/(3*overlap)}
    }
    return isGL?'webgl2':'webgpu'
  },wantGPU)
  for(const id of ids.length?ids:['G06','G07','G08','G09','G10']){
    const [yaw,tilt]=angles[id]??[27,20]
    const report=id.startsWith('G')?JSON.parse(await readFile(join(proof,id+'-report.json'),'utf8')):
      {id,label:names[id],highTriangles:await count(join(source,id+'.glb')),triangles:await count(join(out,id+'.glb'))}
    Object.assign(report,{yaw,tilt})
    const {frames,proof:png,...metrics}=await page.evaluate(d=>globalThis.comparePair(d),report)
    const suffix=wantGPU?'-gpu':''
    for(const [i,key] of ['high','low'].entries())await writeFile(join(proof,id+'-'+key+suffix+'.png'),Buffer.from(frames[i],'base64'))
    await writeFile(join(proof,id+'-compare'+suffix+'.png'),Buffer.from(png,'base64'))
    await writeFile(join(proof,id+'-preview'+suffix+'.json'),JSON.stringify({backend,yaw,tilt,...metrics},null,2)+'\n')
    console.log(id,backend,metrics)
  }
}finally{await closeArtBrowser(browser)}
