import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';

const editionTag = (edition:'coast'|'square') => `<meta name="onsen-edition" content="${edition}" />`;

// Both files ship the same embedded game. Only the default island differs.
export function squarePage(page:string) {
  if (!page.includes(editionTag('coast'))) throw Error('缺少潮见岛离线版本标记');
  return page.replace(editionTag('coast'),editionTag('square'))
    .replace('<title>BOR 温泉乡</title>', '<title>叠翠岛 · 方格试验版</title>');
}

export function packagedLauncher(root:string,layout:'web'|'folders'='web') {
  const page=readFileSync(join(root,'开始游戏.html'),'utf8');
  if (!page.includes('<html lang="zh-CN">')) throw Error('缺少开始游戏页的入口标记');
  const marker=layout==='folders'?'data-folders':'data-packaged';
  return page.replace('<html lang="zh-CN">','<html lang="zh-CN" '+marker+'>');
}

// Vite moves the web entry's module and styles out of the template into
// <head>. Defer them again until index.html chooses web or local navigation.
export function webEntry(html:string) {
  const assets:string[]=[];
  const body=html.replace(/<script type="module"[^>]*\bsrc="[^"]+"[^>]*><\/script>|<link rel="(?:stylesheet|modulepreload)"[^>]*>/g,tag=>{
    assets.push(tag);
    return '';
  });
  if (!assets.some(tag=>tag.startsWith('<script'))||!body.includes('<template id="game-files">')) throw Error('网页入口缺少加载模板或资源');
  return body.replace('<html lang="zh-CN">','<html lang="zh-CN" data-packaged>')
    .replace('<template id="game-files">',tag=>tag+'\n'+assets.join('\n'));
}

export function commitId(root:string, fromCI=process.env.GITHUB_SHA):string|null {
  const valid = (s:string) => /^[a-f0-9]{40}$/i.test(s) && !/^0+$/.test(s);
  if(fromCI && valid(fromCI))return fromCI.toLowerCase();
  if(!existsSync(join(root,'.git')))return null;
  const git = (...args:string[]) => execFileSync('git',['--no-optional-locks',...args],{
    cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore'],windowsHide:true,
  }).trim();
  try {
    if(git('status','--porcelain'))return null;
    const head=git('rev-parse','--verify','HEAD');
    return valid(head)?head:null;
  } catch {
    return null;
  }
}

export function coastModels(root:string) {
  const dir=join(root,'public/assets/coast');
  return readdirSync(dir).filter(f=>f.endsWith('-lod1.glb')).sort().map(file=>{
    const path=join(dir,file);
    const bytes=readFileSync(path);
    const version=createHash('sha256').update(bytes).digest('hex').slice(0,12);
    return {file,path,bytes,version};
  });
}

// Fold the same HTML entry and every lazy scene into one deferred module.
// Assets are injected after minification so Vite never parses megabytes of base64.
export async function offlinePage(root:string, commit:string|null, models=coastModels(root)) {
  const result=await build({
    root,configFile:false,base:'./',logLevel:'error',
    define:{__COAST_GLB_SOURCES__:'__embeddedGLBs'},
    build:{
      write:false,copyPublicDir:false,cssCodeSplit:false,modulePreload:false,
      assetsInlineLimit:()=>true,rollupOptions:{output:{inlineDynamicImports:true}},
    },
  });
  if(!('output' in result))throw Error('离线包需要单一构建结果');
  const outputs=result.output;
  const html=outputs.find(item=>item.fileName==='index.html');
  const js=outputs.find(item=>item.type==='chunk'&&item.isEntry);
  const css=outputs.find(item=>item.fileName.endsWith('.css'));
  if(outputs.length!==3||html?.type!=='asset'||css?.type!=='asset'||js?.type!=='chunk'
      ||js.imports.length||js.dynamicImports.length)throw Error('离线包存在未合并的脚本、样式或资源');
  const urls=Object.fromEntries(models.map(({file,bytes})=>[file,'data:model/gltf-binary;base64,'+bytes.toString('base64')]));
  const source='const __embeddedGLBs='+JSON.stringify(urls)+';\n'+js.code;
  const document=html.source.toString()
    .replace(/<template id="game-files">\s*<\/template>\s*<script id="file-launcher">[\s\S]*?<\/script>/,'')
    .replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/, (tag,path)=>
      path==='./'+js.fileName?'<script type="module">'+source.replace(/<\/script/gi,'<\\/script')+'</script>':tag)
    .replace(/<link\b[^>]*\bhref="([^"]+\.css)"[^>]*>/, (tag,path)=>
      path==='./'+css.fileName?'<style>'+css.source.toString().replace(/<\/style/gi,'<\\/style')+'</style>':tag)
    .replace('</head>',editionTag('coast')+'\n    <meta name="onsen-commit" content="'+(commit??'')+'" />\n  </head>');
  if(document.includes('id="file-launcher"')||!document.includes('<script type="module">const __embeddedGLBs=')||!document.includes('<style>'))
    throw Error('未能内嵌游戏脚本和样式，请检查入口模板');
  return document;
}
