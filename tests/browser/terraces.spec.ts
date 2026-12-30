import {expect,test} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {OrthographicCamera,Vector3} from 'three/webgpu';
import {CoastSession,dualCoastKey} from '../../src/application/coastSession';
import {baseY,surfaceY} from '../../src/domain/coastElevation';
import {proposeRoad} from '../../src/domain/coast';
import {standingPoint} from '../../src/domain/quadGrid';
import {frameMap,mapTilt} from '../../src/adapters/renderer/coastCamera';
import coast from '../../data/coast.json' with {type:'json'};
import balance from '../../data/balance.json' with {type:'json'};

const config={coast:{...coast,grid:{...coast.grid,quality:'pole-aware-v1' as const}},balance};
const local=process.env.BOR_LOCAL_HTML==='1';
const file=(name:string)=>pathToFileURL(resolve(name)).href;

for(const backend of ['auto','webgl2'])test(backend+' · 台地漫游离线看岛、选高地、走近挖掘，独立于正式进度',async({page,context},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await context.setOffline(true);
  await page.addInitScript(key=>localStorage.setItem(key,'保留正式进度'),dualCoastKey);
  if(backend==='auto'&&!local){
    await page.goto(file('dist/开始游戏.html'));
    await page.getByRole('link',{name:'台地漫游'}).click();
  }else{
    const url=new URL(file(local?'本地交付/潮见岛高差试玩.html':'dist/onsen.html'));
    if(!local)url.searchParams.set('preview','heights');
    if(backend!=='auto')url.searchParams.set('backend',backend);
    await page.goto(url.href);
  }
  const game=page.locator('.co-game'),canvas=page.locator('.co-canvas');
  await expect(game).toHaveAttribute('data-preview','heights',{timeout:45000});
  await expect(game).toHaveAttribute('data-view','map');
  await expect(game).toHaveAttribute('data-grid','pole-aware');
  await expect(canvas).toHaveAttribute('data-grid','off');
  const actual=await canvas.evaluate(el=>{
    const c=el as HTMLCanvasElement;
    if(c.getContext('webgl2'))return 'webgl2';
    const gpu=c.getContext('webgpu');
    if(gpu&&'getConfiguration' in gpu&&typeof gpu.getConfiguration==='function'&&gpu.getConfiguration()?.device)return 'webgpu';
    throw Error('未初始化图形后端');
  });
  console.log('高差实测',backend,actual);
  if(backend==='webgl2')expect(actual).toBe('webgl2');
  await expect(game).toHaveAttribute('data-backend',actual);
  const shot=async(name:string)=>{
    await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    await page.screenshot({path:info.outputPath(name+'-'+backend+'.png')});
  };
  await shot('island');
  const {width,height}=page.viewportSize()!,camera=new OrthographicCamera(-1,1,1,-1,.06,150);
  const {view}=new CoastSession(config,1),{grid}=view;
  frameMap(camera,width/height,grid.width,grid.depth,1.12,{x:0,z:0});
  const highest=Math.max(...view.elevations);
  expect(highest).toBeGreaterThan(0);
  for(const y of [highest,.5,0]){
    const parcel=grid.cells.filter(c=>baseY(view,c.id)===y).sort((a,b)=>
      Math.abs(a.center.z-grid.depth*.5)-Math.abs(b.center.z-grid.depth*.5))[0];
    const {x,z}=parcel.center,screen=new Vector3(x,y,z).project(camera);
    await page.mouse.move((screen.x+1)*width/2,(1-screen.y)*height/2);
    await expect(page.locator('.co-hint')).toContainText((y?'台地 +'+y.toFixed(2)+' 米':'平地 0 米')+' · '+parcel.area.toFixed(2)+' ㎡');
    if(y===highest)await shot('summit');
  }
  await page.keyboard.press('g');
  await expect(canvas).toHaveAttribute('data-grid','dual');
  await shot('parcels');
  await page.keyboard.press('1');
  await expect(page.locator('.co-toast')).toContainText('切到第一人称');
  for(const key of ['g','g','m'])await page.keyboard.press(key);
  await expect(game).toHaveAttribute('data-view','first');
  await shot('start');
  for(const key of ['1','r','e'])await page.keyboard.press(key);
  await expect(page.locator('.co-hint')).not.toContainText(/距离过远|正在绕行/,{timeout:25000});
  await page.keyboard.press('r');await page.keyboard.press('f');
  await expect(page.locator('.co-toast')).toContainText('0.25 米');
  await shot('first-dig');
  expect(await page.evaluate(k=>localStorage.getItem(k),dualCoastKey)).toBe('保留正式进度');
  expect(await page.evaluate(k=>localStorage.getItem(k+'-1'),dualCoastKey)).toBeNull();
  expect(errors).toEqual([]);
});

for(const backend of ['auto','webgl2'])test(backend+' · 山顶池按台面选格、往返提水、通路收款并重载',async({page,context},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await context.setOffline(true);
  const app=new CoastSession(config,1),{grid}=app.view;
  const hill=grid.cells[123].id,spring=grid.cells[268].id;
  for(const tile of [spring,spring,spring,spring,hill,hill])
    expect(app.perform({tool:'dig',tile}).ok).toBe(true);
  // The fixture ends at a bare excavation. Leave construction, the last
  // stretch of paving and both water interactions to the player.
  const plan=CoastSession.restore(config,app.save());
  expect(plan.perform({tool:'build',tile:hill}).ok).toBe(true);
  const [pool]=plan.view.pools,road=proposeRoad(plan.view,pool);
  for(const tile of road.slice(1,-1))expect(app.perform({tool:'road',tile}).ok).toBe(true);
  const landing=road.at(-1)!,{x,z}=standingPoint(grid.cell(landing));
  expect(app.move(x,z)).toBe(true);
  const slot=dualCoastKey+'-1';
  await page.addInitScript(({slot,payload})=>{
    if(!localStorage.getItem(slot))localStorage.setItem(slot,
      JSON.stringify({schemaVersion:1,savedAt:new Date().toISOString(),payload}));
  },{slot,payload:app.save()});
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).payload,slot);
  const url=file(local?'本地交付/海雾汤庭.html':'dist/onsen.html')+'?seed=1&view=map&dual=0&quality=low&backend='+backend;
  await page.goto(url);
  const game=page.locator('.co-game'),hint=page.locator('.co-hint');
  const press=(k:string)=>page.keyboard.press(k);
  const shot=(name:string)=>page.screenshot({path:info.outputPath(name+'-'+backend+'.png')});
  await expect(game).toHaveAttribute('data-view','map',{timeout:45000});
  await expect(game).toHaveAttribute('data-grid','pole-aware');
  if(backend==='webgl2')await expect(game).toHaveAttribute('data-backend',backend);
  await press('Space');
  const {width,height}=page.viewportSize()!,camera=new OrthographicCamera(-1,1,1,-1,.06,150);
  const ground=surfaceY(app.view,grid.at(app.position));
  expect(ground).toBe(1.5);
  frameMap(camera,width/height,grid.width,grid.depth,1,{x:x-grid.width*.5,z:z-grid.depth*.512-ground/Math.tan(mapTilt)});
  const click=async(t:typeof hill)=>{
    const p=grid.center(t),s=new Vector3(p.x,baseY(app.view,t),p.z).project(camera);
    await page.mouse.click(width*(1+s.x)/2,height*(1-s.y)/2);
  };
  await press('2');await click(hill);
  await expect(page.locator('.co-level')).toHaveText('0 / 887 升');
  expect((await read()).actions.at(-1).action).toMatchObject({tool:'build',tile:hill});
  await press('4');await click(landing);
  await expect(page.locator('.co-status')).toHaveText('水位不足');
  expect((await read()).actions.at(-1).action).toMatchObject({tool:'road',tile:landing});
  await shot('hill-road');
  await press('m');await press('3');
  const walk=async()=>{
    await press('r');await press('e');
    await expect(hint).not.toContainText(/距离过远|正在绕行/,{timeout:30000});
    await press('r');
  };
  await walk();await press('f');
  await expect(page.locator('.co-bucket span')).toHaveText('670 / 670 升');
  await walk();await shot('hill-ladder');await press('f');
  await expect(page.locator('.co-level')).toHaveText('670 / 887 升');
  await expect(page.locator('.co-bucket span')).toHaveText('0 / 670 升');
  const filled=CoastSession.restore(config,await read()).view.pools[0];
  expect(filled.baseY).toBe(1.5);
  expect(filled.surfaceY).toBeCloseTo(1+670/1000/grid.cell(hill).area);
  await press('m');
  await page.mouse.move(width/2,height/2);
  await page.mouse.wheel(0,-880);
  await shot('hill-water');
  for(let n=0;n<2;n++)await page.getByRole('button',{name:'切换倍速'}).click();
  await press('Space');
  await expect(page.locator('.co-money')).not.toHaveText('240',{timeout:45000});
  await press('Space');
  const cash=await page.locator('.co-money').innerText();
  await shot('hill-payment');
  await page.reload();
  await expect(page.locator('.co-money')).toHaveText(cash,{timeout:45000});
  const after=CoastSession.restore(config,await read()).view;
  expect(after.paid).toBeGreaterThan(0);
  expect(after.pools[0].route).toEqual(road);
  expect(after.elevations).toEqual(app.view.elevations);
  expect(errors).toEqual([]);
});
