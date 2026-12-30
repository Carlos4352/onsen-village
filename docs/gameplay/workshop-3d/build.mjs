// 从交接文档和独立样板生成一份可以双击的本地文件。不会动海岛的 dist 或存档。
import { build } from 'vite'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const root=fileURLToPath(new URL('.',import.meta.url))
const target=resolve(root,'../../../本地交付')
const result=await build({
  root,configFile:false,publicDir:false,base:'./',logLevel:'error',
  build:{
    target:'es2022',assetsInlineLimit:40*1024*1024,write:false,
    rollupOptions:{input:resolve(root,'preview/app.ts'),output:{inlineDynamicImports:true}},
  },
})
const js=result.output.find(f=>f.type==='chunk'&&f.isEntry)
if(!js || result.output.length!==1 || js.imports.length || js.dynamicImports.length)throw Error('还有未嵌入的脚本或图片')
const read=name=>readFile(resolve(root,name),'utf8')
const css=await read('ui.css')
const doc=(await read('index.html'))
  .replace('<link rel="stylesheet" href="./ui.css">',()=>'<style>\n'+css+'\n</style>')
  .replace(/\s*<script id="local-guide">[\s\S]*?<\/script>/,'')
  .replace('<script type="module" src="./preview/app.ts"></script>',()=>'<script type="module">'+js.code.replace(/<\/script/gi,'<\\/script')+'</script>')
if(!doc.includes('data:image/png;base64,') || doc.includes('local-guide') || doc.includes('src="./preview/app.ts"'))throw Error('图册装配失败')
await mkdir(target,{recursive:true})
const dest=resolve(target,'潮见岛手作图册.html')
await writeFile(dest,doc)
console.log('已生成',dest)
