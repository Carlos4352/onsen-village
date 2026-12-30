// node docs/art-assets/pack-study.mjs. Bundle the same modules that run under
// Vite. Only the project's GLBs and its own captured screenshots are inputs.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const here = name => new URL(name, import.meta.url)
const source = name => readFile(here(name),'utf8')
const dataURL = async (name, type) => 'data:' + type + ';base64,' + (await readFile(here(name))).toString('base64')
const assets = {}
for(const id of ['ground','bank_straight','bank_concave','bank_convex','bank_ladder','bank_steps','lamp','desk','c01','c02','c03','c04','c05','c06','c07','c14','g01','g02','g03','g04','g05','g06','g07','g08','g09','g10']) {
  const file=id+'-lod1.glb'
  assets[file]=await dataURL('../../public/assets/coast/'+file,'model/gltf-binary')
}
const [{output}] = await build({
  configFile:false,publicDir:false,logLevel:'error',
  root:fileURLToPath(here('../../')),
  define: {__COAST_GLB_SOURCES__:'globalThis.onsenSources'},
  build:{
    write:false,target:'es2022',minify:'esbuild',
    lib:{entry:fileURLToPath(here('./study-model.js')),name:'BORStudy',formats:['iife']},
    rollupOptions:{output:{inlineDynamicImports:true}}
  }
})
if(output.length!==1 || output[0].type!=='chunk')throw Error('模型查看器应当打成单个脚本')
const shots={}
for(const id of ['garden','paving','pool','game','dig']){
  for(const side of ['before','after']){
    const k=side+'-'+id
    shots[k]=await dataURL('study-shots/'+k+'.jpg','image/jpeg')
  }
}
for(const id of ['after-C04-plum','after-C05-laurel','after-basin']){
  shots[id]=await dataURL('study-shots/'+id+'.jpg','image/jpeg')
}
const script=code=>'<script>'+code.replace(/<\/script/gi,'<\\/script')+'</script>'
const html=await source('study.html'),css=await source('study.css')
const controls=await source('study.js'),notice=await source('../../node_modules/three/LICENSE')
const budget=await source('budget.json')
const portable=html
  .replace('<link rel="stylesheet" href="./study.css">',()=>'<style>'+css+'</style>')
  .replace('<script defer src="./study.js"></script>','')
  .replace(/ src="\.\/study-shots\/[^"]+\.jpg"/g,'')
  .replace('</body>',()=>[
    '<script type="application/json" id="packed-shots">'+JSON.stringify(shots)+'</script>',
    '<!-- '+notice+' -->',
    script('globalThis.onsenSources='+JSON.stringify(assets)),
    '<script type="application/json" id="packed-budget">'+budget+'</script>',
    script(output[0].code),
    script(controls),'</body>'
  ].join('\n'))
const folder=here('../../本地交付/')
await mkdir(folder,{recursive:true})
await writeFile(new URL('.gitignore',folder),'*\n',{flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e})
await writeFile(new URL('潮见岛庭园拆解台.html',folder),portable)
console.log('已生成 本地交付/潮见岛庭园拆解台.html')
