import {expect,test,type Page} from './guarded';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {dualCoastKey,maintenanceKey,type CoastSave} from '../../src/application/coastSession';

const local=process.env.BOR_LOCAL_HTML==='1';
const file=(name:string)=>pathToFileURL(resolve(name)).href;
const store=maintenanceKey+'-red-1';
const journal=(page:Page)=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).payload as CoastSave,store);

async function backendUsed(page:Page){
  return page.locator('.co-canvas').evaluate(el=>{
    const canvas=el as HTMLCanvasElement;
    const gpu=canvas.getContext('webgpu');
    if(gpu&&'getConfiguration' in gpu&&typeof gpu.getConfiguration==='function'&&gpu.getConfiguration()?.device)return 'webgpu';
    if(canvas.getContext('webgl2'))return 'webgl2';
    throw Error('画布没有可用后端');
  });
}

for(const backend of ['auto','webgl2'])test(backend+' · 高差试玩从红牌池排水、下梯、逐笔刷洗、读档、提水复业',async({page,context},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await context.setOffline(true);
  await page.addInitScript(k=>localStorage.setItem(k,'保留旧档'),dualCoastKey);
  const url=new URL(file(local?'本地交付/潮见岛清池换水.html':'dist/onsen.html'));
  if(!local){url.searchParams.set('preview','heights');url.searchParams.set('bath','red');}
  if(backend==='webgl2'){url.searchParams.set('backend',backend);url.searchParams.set('quality','low');}
  await page.goto(url.href);
  const game=page.locator('.co-game'),pool=page.locator('.co-pool'),level=page.locator('.co-level');
  const action=page.locator('.co-action'),press=(k:string)=>page.keyboard.press(k);
  const snap=async(name:string)=>{
    await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    await page.screenshot({path:info.outputPath(name+'-'+backend+'.png')});
  };
  await expect(game).toHaveAttribute('data-bath','red',{timeout:45000});
  await expect(game).toHaveAttribute('data-view','first');
  await expect(game).toHaveAttribute('data-grid','pole-aware');
  const actual=await backendUsed(page);
  console.log('清池实测',backend,actual);
  if(backend==='webgl2')expect(actual).toBe('webgl2');
  await expect(game).toHaveAttribute('data-backend',actual);
  await expect(pool).toHaveAttribute('data-plate','red');
  await expect(level).toContainText('750 /');
  await expect(action).toContainText('开栓排水');
  const money=await page.locator('.co-money').innerText();
  const start=await journal(page);
  expect(start).toMatchObject({version:4,layout:'slopes',bucketCapacity:250});
  await snap('01-closed');
  await page.mouse.move(683,384);
  await press('f');
  await expect(pool).toHaveAttribute('data-stage','draining');
  await expect(level).toContainText(/(675|600|525) \//,{timeout:10000});
  await press('f');
  await expect(pool).toHaveAttribute('data-stage','paused');
  const paused=await level.innerText();
  await snap('02-drain');
  await page.reload();
  await expect(pool).toHaveAttribute('data-stage','paused',{timeout:45000});
  await expect(level).toHaveText(paused);
  await press('f');
  await expect(pool).toHaveAttribute('data-stage','dry',{timeout:25000});
  await expect(level).toContainText('0 /');
  await expect(action).toContainText('下池');
  await snap('03-dry');
  await press('f');
  await expect(pool).toHaveAttribute('data-inside','true');
  const left=page.locator('.co-strata span');
  await expect(left).toHaveText(['2','2','2']);
  await press('m');await press('8');await press('f');
  await expect(game).toHaveAttribute('data-view','map');
  await expect(left).toHaveText(['2','2','2']);
  await press('m');await press('r');
  await expect(action).toContainText('辅助一笔');
  await snap('04-dirt');
  // Recenter before dragging. Use the page's own event stream and the
  // simulated lock. No desktop pointer, no injected game commands.
  await page.mouse.down();
  await page.mouse.up();
  await expect(left).toHaveText(['2','2','2']);
  const stroke=async(show=false)=>{
    await page.mouse.down();
    // Short repeated passes fit the narrow waterline as well as the corner.
    for(const dx of [16,-16,16,-16,16,-16,0])await page.mouse.move(683+dx,384,{steps:3});
    await page.waitForTimeout(390);
    await expect(page.locator('.co-brush-meter')).toHaveAttribute('data-state','ready');
    await expect(page.locator('.co-toast')).toBeHidden();
    if(show)await snap('04-pressure');
    await page.mouse.up();
  };
  await stroke(true);
  await expect(left).toHaveText(['1','2','2']);
  await snap('05-one-stroke');
  await page.reload();
  await expect(pool).toHaveAttribute('data-inside','true',{timeout:45000});
  await expect(left).toHaveText(['1','2','2']);
  await press('Shift+f');
  await expect(pool).toHaveAttribute('data-inside','false');
  await expect(action).toContainText('下池');
  await press('f');await press('r');
  await page.keyboard.down('f');
  await page.waitForTimeout(480);
  await page.keyboard.up('f');
  await expect(left).toHaveText(['✓','2','2']);
  await press('r');await expect(action).toContainText('辅助一笔');
  await stroke();
  await expect(left).toHaveText(['✓','1','2']);
  await press('f');
  await expect(left).toHaveText(['✓','✓','2']);
  await expect(page.locator('.co-title')).toContainText('最后一片');
  await press('r');await snap('06-corner');
  await stroke();
  await expect(left).toHaveText(['✓','✓','1']);
  await stroke();
  await expect(action).toContainText('上岸');
  await snap('07-clean');
  await press('f');
  await expect(pool).toHaveAttribute('data-inside','false');
  await press('f');
  await expect(pool).toHaveAttribute('data-stage','filling');
  await expect(action).not.toContainText('翻牌迎客');
  await press('3');
  const walk=async()=>{
    await press('e');
    await expect(page.locator('.co-hint')).not.toContainText('正在绕行',{timeout:30000});
    await press('r');
  };
  for(let n=1;n<=3;n++){
    await walk();await expect(action).toContainText('打水');
    await press('f');await expect(page.locator('.co-bucket')).toContainText('250 / 250');
    await walk();await expect(action).toContainText('倒水');
    await press('f');await expect(level).toContainText(n*250+' /');
    if(n===1)await snap('08-refill');
    if(n===2){
      await press('8');await press('f');
      await expect(pool).toHaveAttribute('data-stage','filling');
      await expect(page.locator('.co-toast')).toContainText('还差');
      await press('3');
    }
  }
  await press('8');await expect(action).toContainText('翻牌迎客');
  await press('f');await expect(pool).toHaveAttribute('data-stage','serving');
  await expect(pool).toHaveAttribute('data-plate','open');
  await expect(page.locator('.co-fouling')).toContainText('积垢 0 / 100');
  await snap('09-open');
  const record=await journal(page);
  expect(record.actions.filter(a=>a.action.tool==='brush'&&a.action.care==='scrub')).toHaveLength(6);
  expect(await page.evaluate(k=>localStorage.getItem(k),dualCoastKey)).toBe('保留旧档');
  await page.getByRole('button',{name:'切换倍速'}).click();
  await page.getByRole('button',{name:'切换倍速'}).click();
  await expect(page.locator('.co-income')).toContainText('已接待 5 位',{timeout:20000});
  await expect(page.locator('.co-money')).not.toHaveText(money);
  await expect(page.locator('.co-fouling')).toContainText('积垢 25 /',{timeout:8000});
  expect(errors).toEqual([]);
});

test('普通台地入口 · 红牌存档隔离、自挖泉池、手动接客、无污换水和复业',async({page,context},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await context.setOffline(true);
  const url=new URL(file(local?'本地交付/潮见岛高差试玩.html':'dist/onsen.html'));
  if(!local)url.searchParams.set('preview','heights');
  url.searchParams.set('backend','webgl2');
  url.searchParams.set('quality','low');
  await page.goto(url.href);
  const game=page.locator('.co-game'),pool=page.locator('.co-pool'),level=page.locator('.co-level');
  const guide=page.locator('.co-waypoint'),hint=page.locator('.co-hint'),action=page.locator('.co-action');
  const press=(key:string)=>page.keyboard.press(key);
  const approach=async()=>{
    await press('r');await press('e');
    await expect(hint).not.toContainText(/距离过远|正在绕行/,{timeout:30000});
    await press('r');
  };
  const slot=maintenanceKey+'-free-1';
  const free=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).payload as CoastSave,slot);
  await expect(game).toHaveAttribute('data-bath','free',{timeout:45000});
  await expect(game).toHaveAttribute('data-view','map');
  await page.screenshot({path:info.outputPath('00-heights.png')});
  await page.getByRole('button',{name:/清池换水试玩/}).click();
  await expect(game).toHaveAttribute('data-bath','red',{timeout:45000});
  await expect(pool).toHaveAttribute('data-plate','red');
  await press('Escape');
  await page.getByRole('button',{name:'返回台地漫游'}).click();
  await expect(game).toHaveAttribute('data-bath','free',{timeout:45000});
  await expect(game).toHaveAttribute('data-view','map');
  expect((await free()).actions).toEqual([]);
  expect((await journal(page)).actions.length).toBeGreaterThan(10);
  await press('m');await press('1');
  for(let n=0;n<9&&!(await guide.innerText()).includes('轰鸣处');n++){
    await approach();await press('f');
  }
  await expect(guide).toContainText('轰鸣处');
  for(const k of ['f','f','f','2','f'])await press(k);
  await expect(pool).toHaveAttribute('data-stage','filling');
  await expect(level).toContainText('0 / 541');
  await press('3');
  for(let i=1;i<=2;i++){
    await expect(action).toContainText('打水',{timeout:6500});
    await press('f');await expect(action).toContainText('倒水');await press('f');
    await expect(level).toContainText(i*250+' /');
  }
  await press('4');
  for(let n=0;n<24&&await guide.isVisible();n++){
    const fill=(await guide.innerText()).includes('清理');
    await approach();
    if(fill)await press('5');
    await press('f');
    if(fill)await press('4');
  }
  await expect(guide).toBeHidden();
  await press('8');await approach();
  await expect(action).toContainText('翻牌迎客');
  await press('Space');
  await press('f');await expect(pool).toHaveAttribute('data-stage','serving');
  await press('f');await expect(pool).toHaveAttribute('data-stage','closed');
  await press('f');await expect(pool).toHaveAttribute('data-stage','draining');
  await press('Space');
  await expect(pool).toHaveAttribute('data-stage','dry',{timeout:20000});
  await expect(level).toContainText('0 /');
  await expect(action).toContainText('关栓开进水');
  await press('f');
  await press('3');await press('r');
  for(let i=1;i<=2;i++){
    await expect(action).toContainText('打水',{timeout:6500});
    await press('f');await expect(action).toContainText('倒水');await press('f');
  }
  await press('8');await press('r');await press('f');
  await expect(pool).toHaveAttribute('data-plate','open');
  await expect(level).toContainText('500 / 541');
  await page.screenshot({path:info.outputPath('10-local-pool.png')});
  const records=(await free()).actions;
  expect(records.filter(a=>a.action.tool==='brush').map(a=>a.action.tool==='brush'&&a.action.care))
    .toEqual(['open','close','drain','seal','open']);
  expect(await page.evaluate(k=>localStorage.getItem(k),dualCoastKey)).toBeNull();
  expect(errors).toEqual([]);
});

for(const backend of ['auto','webgl2'])test(backend+' · WASD 从平岸走进温泉、涉水续玩、走出和空池检修',async({page,context},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await context.setOffline(true);
  const url=new URL(file(local?'本地交付/潮见岛清池换水.html':'dist/onsen.html'));
  if(!local){url.searchParams.set('preview','heights');url.searchParams.set('bath','red');}
  if(backend==='webgl2'){url.searchParams.set('backend','webgl2');url.searchParams.set('quality','low');}
  await page.goto(url.href);
  const game=page.locator('.co-game'),pool=page.locator('.co-pool'),level=page.locator('.co-level');
  const press=(key:string)=>page.keyboard.press(key);
  const walk=async (key:string,basin:string)=>{
    await page.keyboard.down(key);
    try{await page.locator('.co-game[data-basin='+basin+']').waitFor({state:'visible',timeout:8000});}
    finally{await page.keyboard.up(key);}
  };
  const spot=async()=>{
    await press('e');
    await expect(page.locator('.co-hint')).not.toContainText('正在绕行',{timeout:12000});
    await press('r');
  };
  await expect(game).toHaveAttribute('data-basin','shore',{timeout:45000});
  const actual=await backendUsed(page);
  console.log('现场涉水',backend,actual);
  if(backend==='webgl2')expect(actual).toBe('webgl2');
  const before=await journal(page);
  await walk('w','water');
  await expect(page.locator('.co-title')).toContainText('泡汤中');
  await expect(page.locator('.co-instruction')).toContainText('43 厘米');
  await expect(game).not.toContainText('店主正在池内刷洗');
  await expect(level).toContainText('750 /');
  await spot();
  await expect(game).toHaveAttribute('data-basin','water');
  await page.waitForTimeout(700);
  await page.screenshot({path:info.outputPath('11-wading-'+backend+'.png')});
  await press('3');await expect(page.locator('.co-toast')).toContainText('走出温泉');
  await press('m');await expect(game).toHaveAttribute('data-view','map');
  await press('m');
  await page.reload();
  await expect(game).toHaveAttribute('data-basin','water',{timeout:45000});
  await expect(pool).toHaveAttribute('data-stage','closed');
  await walk('w','shore');
  await expect(level).toContainText('750 /');
  expect((await journal(page)).actions.slice(before.actions.length).map(r=>r.action.tool==='brush'&&r.action.care))
    .toEqual(['walkIn','exit']);
  await press('8');await spot();
  await expect(page.locator('.co-action')).toContainText('开栓排水');
  await press('f');await expect(pool).toHaveAttribute('data-stage','draining');
  await page.keyboard.down('w');await page.waitForTimeout(600);await page.keyboard.up('w');
  await expect(game).toHaveAttribute('data-basin','shore');
  await expect(pool).toHaveAttribute('data-stage','dry',{timeout:22000});
  await walk('w','floor');
  await expect(game).toHaveAttribute('data-basin','floor');
  await spot();
  await expect(page.locator('.co-action')).toContainText('辅助一笔');
  await press('f');
  await expect(page.locator('.co-strata span')).toHaveText(['1','2','2']);
  await press('Shift+e');
  await expect(page.locator('.co-hint')).not.toContainText('正在绕行',{timeout:12000});
  await walk('w','shore');
  await expect(pool).toHaveAttribute('data-inside','false');
  await expect(level).toContainText('0 /');
  await expect(pool).toHaveAttribute('data-plate','red');
  expect(errors).toEqual([]);
});
