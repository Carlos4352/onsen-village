import {expect,test} from './guarded';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'vite';
import {coastModels} from '../../scripts/distribution';

declare global {interface Window {slopeReview:typeof import('./slopeScene')}}
let documentSource:string;
test.beforeAll(async()=>{
  const result=await build({configFile:false,logLevel:'error',
    define:{__COAST_GLB_SOURCES__:'slopeModels'},
    build:{write:false,copyPublicDir:false,
      lib:{entry:resolve('tests/browser/slopeScene.ts'),name:'slopeReview',formats:['iife']}}});
  const bundle=Array.isArray(result)?result[0]:result;
  if(!('output' in bundle))throw Error('斜坡验收缺少离线脚本');
  const entry=bundle.output.find(o=>o.type==='chunk'&&o.isEntry);
  if(!entry||entry.type!=='chunk')throw Error('斜坡验收缺少离线入口');
  const assets=Object.fromEntries(coastModels(process.cwd()).map(({file,bytes})=>
    [file,'data:model/gltf-binary;base64,'+bytes.toString('base64')]));
  documentSource='<!doctype html><style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>'+
    '<script>const slopeModels='+JSON.stringify(assets)+';'+entry.code.replace(/<\/script/gi,'<\\/script')+'</script>';
});

for(const backend of ['auto','webgl2'])test(backend+' · 第一人称检查坡口、坡肩与四次邻格开挖',async({page,context},info)=>{
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await context.setOffline(true);
  const path=info.outputPath('slope.html');
  await writeFile(path,documentSource);
  await page.goto(pathToFileURL(path).href);
  const actual=await page.evaluate(gl=>window.slopeReview.init(gl),backend==='webgl2');
  console.log('斜坡实测',backend,actual);
  if(backend==='webgl2')expect(actual).toBe('webgl2');
  try{
    for(const [name,from,to,cut] of [
      ['approach',31,165],['shoulder',310,165],['mouth',75,113],['side',131,130],
      ['dig',131,130,133],['dig2',131,130,133],['dig3',131,130,133],['dig4',131,130,133],
    ] as const){
      const picked=await page.evaluate(([a,b,c])=>window.slopeReview.frame(a,b,c),[from,to,cut] as const);
      expect(picked).toBe(to);
      await page.screenshot({path:info.outputPath(actual+'-'+name+'.png')});
    }
  }finally{await page.evaluate(()=>window.slopeReview.dispose());}
  expect(errors).toEqual([]);
});
