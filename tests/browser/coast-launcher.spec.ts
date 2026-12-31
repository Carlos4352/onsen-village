import {expect,test} from './guarded';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {dualCoastKey} from '../../src/application/coastSession';

const local=process.env.BOR_LOCAL_HTML==='1';
const file=(name:string)=>pathToFileURL(resolve(name)).href;

for(const mode of ['离线','网页'])test(mode+'首页直达清池换水，第一人称走进红牌池',async({page,context},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const offline=mode==='离线';
  if(offline){
    await context.setOffline(true);
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  }
  const base=offline?file(local?'index.html':'dist/index.html'):'./开始游戏.html';
  const backend=offline?'webgl2':'auto';
  await page.setViewportSize({width:1280,height:720});
  await page.goto(base+'?backend='+backend+'&quality=low&view=map&seed=9');
  const link=page.getByRole('link',{name:'清池换水',exact:true});
  await expect(link).toBeInViewport();
  await page.screenshot({path:info.outputPath('bath-launcher.png'),fullPage:true});
  const target=async()=>new URL(await link.evaluate(el=>(el as HTMLAnchorElement).href));
  if(offline){
    await page.getByRole('button',{name:'在线版'}).click();
    const online=await target();
    expect(online.protocol).toBe('https:');
    expect(online.searchParams.get('bath')).toBe('red');
    await page.getByRole('button',{name:'本地版'}).click();
    const path=local?'本地交付/潮见岛清池换水.html':'dist/onsen.html';
    expect((await target()).pathname).toBe(new URL(file(path)).pathname);
  }else{
    expect((await target()).origin).toBe(new URL(page.url()).origin);
    await page.setViewportSize({width:390,height:844});
    await expect(link).toBeInViewport();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.setViewportSize({width:1280,height:720});
  }
  expect(Object.fromEntries((await target()).searchParams)).toEqual({preview:'heights',bath:'red',backend,quality:'low'});
  await link.click();
  const game=page.locator('.co-game');
  await expect(game).toHaveAttribute('data-bath','red',{timeout:45000});
  await expect(game).toHaveAttribute('data-view','first');
  await expect(page.locator('.co-pool')).toHaveAttribute('data-plate','red');
  await expect(page.locator('.co-action')).toContainText('开栓排水');
  if(offline)await expect(game).toHaveAttribute('data-backend','webgl2');
  console.log(mode+'清池换水',await game.getAttribute('data-backend'));
  await page.keyboard.down('w');
  try{await expect(game).toHaveAttribute('data-basin','water',{timeout:8000});}
  finally{await page.keyboard.up('w');}
  await expect(page.locator('.co-title')).toContainText('泡汤中');
  expect(errors).toEqual([]);
});

for(const mode of ['离线','网页'])test(mode+'游玩首页首排直达池畔手作，显示四张客单',async({page,context},info)=>{
  const offline=mode==='离线';
  const backend=offline?'webgl2':'auto';
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  if(offline){
    await context.setOffline(true);
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  }
  const base=offline?file(local?'index.html':'dist/index.html'):'./开始游戏.html';
  await page.setViewportSize({width:1280,height:720});
  await page.goto(base+'?backend='+backend+'&quality=low&view=map&seed=9');
  const menu=page.getByRole('navigation',{name:'选择试玩场景'});
  const link=menu.getByRole('link',{name:'池畔手作',exact:true});
  await expect(link).toBeInViewport();
  expect((await link.boundingBox())?.y).toBe((await menu.getByRole('link',{name:'探泉实地试玩'}).boundingBox())?.y);
  const target=new URL(await link.evaluate(el=>(el as HTMLAnchorElement).href));
  const path=offline?file(local?'本地交付/池畔手作.html':'dist/onsen.html'):new URL('./',page.url()).href;
  expect(target.pathname).toBe(new URL(path).pathname);
  expect(Object.fromEntries(target.searchParams)).toEqual({preview:'workshop',backend,quality:'low'});
  await page.screenshot({path:info.outputPath('workshop-launcher.png'),fullPage:true});
  await link.click();
  await expect(page.locator('.ws-ticket')).toHaveCount(4,{timeout:45000});
  await expect(page.locator('.ws')).toHaveAttribute('data-goal','garden');
  if(offline)await expect(page.locator('.ws')).toHaveAttribute('data-backend','webgl2');
  console.log(mode+'池畔手作',await page.locator('.ws').getAttribute('data-backend'));
  expect(errors).toEqual([]);
});

test('离线开始页进入高差图初次开张，第一人称接待首客后回到独立经营新局',async({page,context},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await context.setOffline(true);
  await page.setViewportSize({width:1280,height:720});
  await page.goto(file(local?'开始游戏.html':'dist/开始游戏.html')+'?quality=low&backend=webgl2');
  const menu=page.getByRole('navigation',{name:'选择试玩场景'});
  await expect(menu.getByRole('link')).toHaveCount(9);
  for(const name of ['探泉实地试玩','清池换水','围岩探泉','台地漫游'])await expect(menu.getByRole('link',{name})).toBeInViewport();
  const shot=(label:string)=>page.screenshot({path:info.outputPath(label+'.png'),fullPage:true});
  await shot('launcher');
  await menu.getByRole('link',{name:'初次开张'}).click();
  const game=page.locator('.co-game'),canvas=page.locator('.co-canvas');
  const key=(k:string)=>page.keyboard.press(k);
  const save=()=>page.evaluate(k=>localStorage.getItem(k),dualCoastKey);
  await expect(game).toHaveAttribute('data-preview','first',{timeout:45000});
  await expect(game).toHaveAttribute('data-view','first');
  await expect(game).toHaveAttribute('data-grid','pole-aware');
  await expect(game).toHaveAttribute('data-backend','webgl2');
  await expect(canvas).toHaveAttribute('data-dual-cells','321');
  await key('Space');await key('m');
  await expect(canvas).toHaveAttribute('data-grid','off');
  await shot('station-map');
  for(let i=0;i<2;i++)await page.getByRole('button',{name:'切换倍速'}).click();
  await key('m');
  const guide=page.locator('.co-waypoint'),hint=page.locator('.co-hint');
  const approach=async()=>{
    await key('r');await key('e');
    await expect(hint).not.toContainText(/距离过远|正在绕行/,{timeout:20000});
    await key('r');
  };
  for(let n=0;n<9&&!(await guide.innerText()).includes('轰鸣处');n++){
    await approach();await key('f');
  }
  await expect(guide).toContainText('轰鸣处');
  for(const k of ['f','f','f','2','f','3','f','f'])await key(k);
  await expect(page.locator('.co-level')).toHaveText('541 / 541 升');
  await key('4');
  for(let n=0;n<24&&await guide.isVisible();n++){
    const fill=(await guide.innerText()).includes('清理');
    await approach();
    if(fill)await key('5');
    await key('f');
    if(fill)await key('4');
  }
  await expect(guide).toBeHidden();
  await expect(page.locator('.co-status')).toHaveText('可入浴');
  await key('Space');
  await expect(page.locator('.co-money')).not.toHaveText('240',{timeout:35000});
  await key('Space');await key('m');
  await shot('starter-income');
  expect(await save()).toBeNull();
  await page.getByRole('button',{name:'返回海岛'}).click();
  await expect(game).toHaveAttribute('data-view','first',{timeout:45000});
  await expect(game).not.toHaveAttribute('data-preview');
  await expect(page.locator('.co-money')).toHaveText('240');
  expect(JSON.parse((await save())!).payload).toMatchObject({layout:'slopes',actions:[]});
  expect(errors).toEqual([]);
});
