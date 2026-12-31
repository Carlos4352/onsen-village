import {expect,test,type Response} from './guarded';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';
import {dualCoastKey} from '../../src/application/coastSession';
import previous from '../fixtures/coast-5510ed4.json' with {type:'json'};

// Opt in on an otherwise idle machine. The normal gameplay regression run
// should not supply competing GPU work or inherit a benchmark time budget.
if(process.env.BOR_COAST_LOAD==='1'){
  const viewport={width:1920,height:1080};
  test.use({viewport,screen:viewport,deviceScaleFactor:1});
  let pageSource:string;
  test.beforeAll(async()=>{
    const {build}=await import('vite');
    const {models}=JSON.parse(readFileSync('dist/version.json','utf8'));
    const glbs=Object.fromEntries(Object.keys(models).map(name=>[name,
      'data:model/gltf-binary;base64,'+readFileSync(resolve('dist/assets/coast',name)).toString('base64')]));
    const result=await build({configFile:false,logLevel:'error',publicDir:false,
      define:{__COAST_GLB_SOURCES__:'__models'},
      build:{target:'es2022',write:false,lib:{entry:'tests/fixtures/coastLoad.ts',formats:['iife'],name:'loadTest'}}});
    const bundle=Array.isArray(result)?result[0]:result;
    if(!('output' in bundle))throw Error('压测入口不能使用增量构建');
    const chunk=bundle.output[0];
    if(chunk.type!=='chunk')throw Error('压测入口没有生成');
    pageSource='<!doctype html><meta charset="utf-8"><style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style>'+
      '<canvas></canvas><script>const __models='+JSON.stringify(glbs)+';\n'+chunk.code.replace(/<\/script/gi,'<\\/script')+
      '\nconst gl=location.search.includes("webgl2");window.report=loadTest.measure(document.querySelector("canvas"),gl,gl,window.captureLoad);</script>';
  });
  for(const backend of ['webgpu','webgl2'])test(backend+' · 1080p 8 千格双网格持续渲染',async({page,context,browser},info)=>{
    const errors:string[]=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
    await context.setOffline(true);
    await page.exposeFunction('captureLoad',async()=>{await page.screenshot({path:info.outputPath('scene.png')});});
    const file=info.outputPath('coast-load.html');
    writeFileSync(file,pageSource);
    await page.goto(pathToFileURL(file).href+'?'+backend);
    const report=await page.evaluate(()=>(window as unknown as {
      report:ReturnType<typeof import('../fixtures/coastLoad').measure>
    }).report);
    console.log(browser.version(),JSON.stringify(report));
    writeFileSync(info.outputPath('metrics.json'),JSON.stringify({browser:browser.version(),...report},null,2));
    expect(errors).toEqual([]);
    expect(report).toMatchObject({backend,...viewport,cells:8000,guests:100,decorations:2000,pools:1});
    expect(report.frames).toBeGreaterThan(0);
    expect(report.durationMs).toBeGreaterThanOrEqual(60000);
    expect(report.triangles).toBeGreaterThan(0);
  });

  for(const backend of ['webgpu','webgl2'])test(backend+' · 网页正式新局的首屏和脚本预算',async({page,browser},info)=>{
    const errors:string[]=[],scripts=new Map<string,Response>();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('requestfailed',r=>errors.push(r.url()));
    page.on('response',r=>{
      if(!r.ok())errors.push(r.status()+' '+r.url());
      if(r.request().resourceType()==='script'&&/^https?:/.test(r.url())){
        // Keep the bodies until the first interaction, then compress outside
        // the measured interval. Exclude other scenes that were never fetched.
        scripts.set(r.url(),r);
      }
    });
    await page.goto('?seed=1'+(backend==='webgl2'?'&backend=webgl2&quality=low':''));
    const game=page.locator('.co-game');
    await expect(game).toHaveAttribute('data-backend',backend,{timeout:45000});
    await expect(game).toHaveAttribute('data-survey-stage','dig');
    await page.keyboard.press('m');
    await expect(game).toHaveAttribute('data-view','map');
    const readyMs=await page.evaluate(()=>Math.round(performance.now()));
    let gzipBytes=0;
    for(const response of scripts.values())gzipBytes+=gzipSync(await response.body()).length;
    const report={backend,browser:browser.version(),...viewport,readyMs,gzipBytes,
      scripts:[...scripts.keys()].map(url=>new URL(url).pathname)};
    console.log(JSON.stringify(report));
    writeFileSync(info.outputPath('startup.json'),JSON.stringify(report,null,2));
    expect(errors).toEqual([]);
    expect(gzipBytes).toBeGreaterThan(0);
    expect(gzipBytes).toBeLessThan(2_000_000);
  });

  for(const backend of ['webgpu','webgl2'])test(backend+' · 1080p 经营局扩站后连续观察两种视角',async({page,context,browser},info)=>{
    const errors:string[]=[],slot=dualCoastKey+'-1';
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await context.setOffline(true);
    await page.addInitScript(({slot,previous})=>{
      localStorage.setItem(slot,JSON.stringify({schemaVersion:1,savedAt:new Date().toISOString(),payload:previous}));
    },{slot,previous});
    const file=pathToFileURL(resolve('dist/onsen.html')).href;
    await page.goto(file+'?seed=1&progress=previous&view=map&backend='+backend+(backend==='webgl2'?'&quality=low':''));
    const game=page.locator('.co-game');
    await expect(game).toHaveAttribute('data-backend',backend,{timeout:45000});
    const setupMs=await page.evaluate(()=>Math.round(performance.now()));
    await page.keyboard.press('b');
    const book=game.locator('.wu-book');
    await book.locator('nav [data-book=tab-tools]').click();
    for(const id of ['buy-station','train3','commission','close'])await book.locator('[data-book='+id+']').click();
    await expect(game).toHaveAttribute('data-waterworks','true');
    const samples=[];
    for(const mode of ['map','first']){
      if(mode==='first')await page.keyboard.press('m');
      await expect(game).toHaveAttribute('data-view',mode);
      await page.screenshot({path:info.outputPath(mode+'.png')});
      const timing=await page.evaluate(async()=>{
        const next=()=>new Promise<number>(done=>requestAnimationFrame(done));
        const start=await next(),intervals:number[]=[];
        let last=start;
        do{
          const now=await next();
          intervals.push(now-last);last=now;
        }while(last-start<30000);
        intervals.sort((a,b)=>a-b);
        return {fps:+(intervals.length*1000/(last-start)).toFixed(2),
          frameP95:+intervals[Math.ceil(.95*intervals.length)-1].toFixed(2),durationMs:Math.round(last-start)};
      });
      samples.push({mode,...timing});
    }
    const tick=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).payload.tick as number,slot);
    expect(tick).toBeGreaterThan(previous.tick);
    const report={backend,browser:browser.version(),...viewport,setupMs,tick,samples};
    console.log(JSON.stringify(report));
    writeFileSync(info.outputPath('play.json'),JSON.stringify(report,null,2));
    expect(errors).toEqual([]);
  });
}
