import {expect,test} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {OrthographicCamera,Vector3} from 'three/webgpu';
import {CoastSession,dualCoastKey} from '../../src/application/coastSession';
import {baseY,canCross,groundY,rampAt,surfaceY} from '../../src/domain/coastElevation';
import {proposeRoad} from '../../src/domain/coast';
import {crossing,mid,standingPoint} from '../../src/domain/quadGrid';
import {frameMap,mapHome} from '../../src/adapters/renderer/coastCamera';
import {aim} from '../../src/app/coastField';
import {defaultLens,lookRate} from '../../src/ports/coastLens';
import coast from '../../data/coast.json' with {type:'json'};
import balance from '../../data/balance.json' with {type:'json'};

const config={coast:{...coast,grid:{...coast.grid,quality:'pole-aware-v1' as const}},balance};
const local=process.env.BOR_LOCAL_HTML==='1';
const file=(name:string)=>pathToFileURL(resolve(name)).href;

for(const backend of ['auto','webgl2'])test(backend+' · 台地漫游离线看岛、拾取三层平地和两级草坡、走近挖掘，独立于正式进度',async({page,context},info)=>{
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
  await expect(canvas).toHaveAttribute('data-edit-grid','dual');
  await expect(canvas).toHaveAttribute('data-dual-cells','321');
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
  frameMap(camera,width/height,grid.width,grid.depth,1.12,{x:0,z:0},true);
  const hover=async(i:number,label:string,p=grid.cells[i].center)=>{
    const parcel=grid.cells[i];
    const y=groundY(view,parcel.id,p),screen=new Vector3(p.x,y,p.z).project(camera);
    await page.mouse.move((screen.x+1)*width/2,(1-screen.y)*height/2);
    await expect(page.locator('.co-hint')).toContainText(label+' · '+parcel.area.toFixed(2)+' ㎡');
  };
  expect([...new Set(view.elevations)].sort((a,b)=>a-b)).toEqual([0,.8,1.6]);
  await hover(123,'高地 +1.60 米');
  await shot('summit');
  // On the way up the hill, hit both flat neighbours as well as the
  // low and high halves of each inclined fan from the station view.
  const levels=['低地 0 米','中地 +0.80 米','高地 +1.60 米'];
  for(const [i,level,range] of [[165,0,'0.00 → 0.80'],[261,1,'0.80 → 1.60']] as const){
    const parcel=grid.cells[i],ramp=rampAt(view,parcel.id)!;
    const label='坡道 '+range+' 米 · 可顺坡铺路';
    for(const end of [ramp.low,ramp.high]){
      await hover(end.i,levels[level+Number(end===ramp.high)]);
      const mouth=crossing(parcel,parcel.sides.indexOf(end));
      await hover(i,label,mid(mouth,parcel.center));
    }
    await hover(i,label);
    await shot('ramp-'+i);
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

for(const backend of ['auto','webgl2'])test(backend+' · 山顶挖池、跨两段坡道铺路、往返提水、接客收款并重载',async({page,context},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await context.setOffline(true);
  const app=new CoastSession(config,1),{grid}=app.view;
  const hill=grid.cells[123].id,spring=grid.cells[268].id;
  for(let i=0;i<4;i++)expect(app.perform({tool:'dig',tile:spring}).ok).toBe(true);
  // Locate the dry landing in a temporary plan. The browser receives only
  // the uncovered spring and the starting position, with no bath or path.
  const plan=CoastSession.restore(config,app.save());
  for(let i=0;i<2;i++)expect(plan.perform({tool:'dig',tile:hill}).ok).toBe(true);
  expect(plan.perform({tool:'build',tile:hill}).ok).toBe(true);
  const [pool]=plan.view.pools,road=proposeRoad(plan.view,pool);
  const passes=road.filter(t=>rampAt(plan.view,t));
  expect(passes.map(t=>rampAt(plan.view,t)!.bottom)).toEqual([0,.8]);
  expect(road.every((t,i)=>!i||canCross(plan.view,road[i-1],t))).toBe(true);
  const landing=road.at(-1)!,position=standingPoint(grid.cell(landing));
  const start=CoastSession.restore(config,{...app.save(),position});
  const slot=dualCoastKey+'-1';
  await page.addInitScript(({slot,payload})=>{
    if(!localStorage.getItem(slot))localStorage.setItem(slot,
      JSON.stringify({schemaVersion:1,savedAt:new Date().toISOString(),payload}));
  },{slot,payload:start.save()});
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
  const ground=surfaceY(start.view,grid.at(position),position);
  expect(ground).toBe(1.6);
  const pan=mapHome(grid.width,grid.depth,position,ground,true);
  frameMap(camera,width/height,grid.width,grid.depth,1,pan,true);
  const xy=(t:typeof hill):[number,number]=>{
    const p=standingPoint(grid.cell(t)),s=new Vector3(p.x,baseY(app.view,t),p.z).project(camera);
    return [width*(1+s.x)/2,height*(1-s.y)/2];
  };
  await press('m');
  await expect(game).toHaveAttribute('data-look','locked');
  // Aim from an ordinary R shortcut and turn the shovel toward P123.
  const from=aim(position,grid.center(spring),defaultLens.eye+ground);
  const to=aim(position,grid.center(hill)),angle=to.yaw-from.yaw;
  const rate=lookRate(defaultLens.look),dx=Math.atan2(Math.sin(angle),Math.cos(angle))/rate;
  const dy=(from.pitch-to.pitch)/rate;
  await page.mouse.move(width/2-dx/2,height/2-dy/2);
  for(const k of ['3','r','1'])await press(k);
  await page.mouse.move(width/2+dx/2,height/2+dy/2,{steps:4});
  await expect(hint).toContainText('高地 +1.60 米');
  await press('f');await press('f');
  expect(CoastSession.restore(config,await read()).view.holes).toContainEqual(expect.objectContaining({...hill,height:-.5}));
  await shot('summit-dig');
  await press('m');await press('2');
  await page.mouse.click(...xy(passes[1]));
  await expect(page.locator('.co-toast')).toContainText('坡道');
  expect((await read()).actions).toHaveLength(6);
  await page.mouse.click(...xy(hill));
  await expect(page.locator('.co-level')).toHaveText('0 / 887 升');
  expect((await read()).actions.at(-1).action).toMatchObject({tool:'build',tile:hill});
  await press('4');
  // Back out to include the seaward platform without the toolbar covering it.
  await page.mouse.wheel(0,360);
  await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  frameMap(camera,width/height,grid.width,grid.depth,.78,pan,true);
  await page.mouse.move(...xy(grid.station));await page.mouse.down();
  await page.mouse.move(...xy(landing));
  await expect(hint).toContainText('途经 '+road.length+' 格');
  await page.mouse.up();
  await expect(page.locator('.co-status')).toHaveText('水位不足');
  expect((await read()).actions.at(-1).action).toMatchObject({tool:'road',tile:landing});
  expect(CoastSession.restore(config,await read()).view.pools[0].route).toEqual(road);
  await shot('hill-road');
  await press('m');await press('3');
  const walk=async()=>{
    await press('r');await press('e');
    await expect(hint).toContainText('正在绕行');
    await expect(hint).not.toContainText('正在绕行',{timeout:40000});
    await press('r');
  };
  await walk();await press('f');
  await expect(page.locator('.co-bucket span')).toHaveText('670 / 670 升');
  const low=(await read()).position;
  expect(groundY(app.view,grid.at(low),low)).toBe(0);
  await walk();await shot('hill-ladder');await press('f');
  await expect(page.locator('.co-level')).toHaveText('670 / 887 升');
  await expect(page.locator('.co-bucket span')).toHaveText('0 / 670 升');
  const delivery=CoastSession.restore(config,await read()),filled=delivery.view.pools[0];
  expect(groundY(app.view,grid.at(delivery.position),delivery.position)).toBe(1.6);
  expect(filled.baseY).toBe(1.6);
  expect(filled.surfaceY).toBeCloseTo(1.1+670/1000/grid.cell(hill).area);
  await press('m');
  await page.mouse.move(width/2,height/2);
  await page.mouse.wheel(0,-1060);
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
  expect(after.ramps).toEqual(app.view.ramps);
  expect(errors).toEqual([]);
});
