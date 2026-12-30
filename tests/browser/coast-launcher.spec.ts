import {expect,test} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {dualCoastKey} from '../../src/application/coastSession';

const local=process.env.BOR_LOCAL_HTML==='1';
const file=(name:string)=>pathToFileURL(resolve(name)).href;

test('离线开始页进入高差图初次开张，第一人称接待首客后回到独立经营新局',async({page,context},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await context.setOffline(true);
  await page.setViewportSize({width:1280,height:720});
  await page.goto(file(local?'开始游戏.html':'dist/开始游戏.html')+'?quality=low&backend=webgl2');
  const menu=page.getByRole('navigation',{name:'选择试玩场景'});
  await expect(menu.getByRole('link')).toHaveCount(6);
  for(const name of ['围岩探泉','台地漫游'])await expect(menu.getByRole('link',{name})).toBeInViewport();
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
  expect(JSON.parse((await save())!).payload).toMatchObject({layout:'terraces',actions:[]});
  expect(errors).toEqual([]);
});
