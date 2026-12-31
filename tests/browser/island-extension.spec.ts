import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {test,expect} from './guarded';
import {CoastSession,dualCoastKey,type CoastSave} from '../../src/application/coastSession';
import coast from '../../data/coast.json' with {type:'json'};
import balance from '../../data/balance.json' with {type:'json'};
import careUpgrade from '../../data/maintenance.json' with {type:'json'};
import previous from '../fixtures/coast-5510ed4.json' with {type:'json'};

// Recorded by 5510ed4 in 1,914 ticks with a spring pool, road and repeated
// cleaning. No cash or unlocks are injected into the simulation.
const config={balance,careUpgrade,coast:{...coast,grid:{...coast.grid,quality:'pole-aware-v1' as const}},surveyMode:true};
const slot=dualCoastKey+'-1',backup=slot+'-before-waterworks-1';
const file=process.env.BOR_LOCAL_HTML==='1'?'本地交付/海雾汤庭.html':'dist/onsen.html';
const replay=(save:CoastSave)=>CoastSession.restore(config,save).view;

for(const backend of ['webgpu','webgl2'])test(backend+' · 原岛水务备份、扩站整坡、两岸定位铺路与重开',async({page,context},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await context.setOffline(true);
  await page.addInitScript(({slot,backup,previous})=>{
    if(localStorage.getItem(slot))return;
    localStorage.setItem(slot,JSON.stringify({schemaVersion:1,savedAt:new Date().toISOString(),payload:previous}));
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key===backup){
        Storage.prototype.setItem=write;
        throw new DOMException('测试备份失败','QuotaExceededError');
      }
      write.call(this,key,value);
    };
  },{slot,backup,previous});
  const read=(id=slot)=>page.evaluate<CoastSave,string>(k=>JSON.parse(localStorage.getItem(k)!).payload,id);
  const key=(k:string)=>page.keyboard.press(k);
  const game=page.locator('.co-game'),book=page.locator('.wu-book');
  const cmd=(id:string)=>book.locator((id.startsWith('tab-')?'nav ':'')+'[data-book="'+id+'"]');
  const order=async(id:string)=>{
    await cmd(id).click();
    await expect(book.locator('footer')).not.toHaveClass(/warn/);
  };
  const ready=async(active:boolean)=>{
    await expect(game).toHaveAttribute('data-backend',backend,{timeout:45000});
    await expect(game).toHaveAttribute('data-waterworks',String(active));
    await key('Space');
    await expect(game.locator('[data-paused]')).toHaveAttribute('data-paused','true');
  };
  const shot=async(name:string)=>page.screenshot({path:info.outputPath(name+'.png')});
  await page.goto(pathToFileURL(resolve(file)).href+'?seed=1&progress=previous&view=map&dual=1&backend='+backend);
  await ready(false);
  await expect(page.locator('.co-money')).toHaveText('2007');
  await key('p');
  await expect(book).toContainText('保留原 268 格上的汤池');
  await cmd('commission').click();
  await expect(book.locator('footer.warn')).toContainText('无法备份旧进度');
  await expect(game).toHaveAttribute('data-waterworks','false');
  expect((await read()).actions).toEqual(previous.actions);
  expect(await page.evaluate(k=>localStorage.getItem(k),backup)).toBeNull();
  await order('commission');
  await expect(game).toHaveAttribute('data-waterworks','true');
  const stored=await read(backup);
  expect(stored.actions).toEqual(previous.actions);
  const before=replay(stored);
  expect(before.paid).toBe(86);
  expect(before.pools[0].volume).toBe(541);
  const commissioned=replay(await read());
  expect(commissioned.source?.i).not.toBe(268);
  expect(commissioned.pools[0].volume).toEqual(before.pools[0].volume);
  await order('tab-tools');
  await expect(cmd('buy-grade')).toBeDisabled();
  await order('buy-wide');
  await order('buy-grade');
  await order('grade');
  await order('buy-station');
  await order('train3');
  await order('land-vale');
  await order('land-maple');
  await expect(book.locator('.wu-money b')).toHaveText('387');
  const expanded=replay(await read());
  expect(expanded.districts.map(d=>d.kind)).toEqual(['vale','maple']);
  expect(expanded.supply?.train).toBe(3);
  expect(expanded.ramps.filter(Boolean).length).toBeGreaterThan(before.ramps.filter(Boolean).length);
  await shot('districts');
  for(const district of expanded.districts){
    if(!await book.isVisible()){await key('b');await order('tab-tools');}
    await cmd('locate-'+district.outlet).click();
    await expect(game).toHaveAttribute('data-view','map');
    await expect(game.locator('.co-toast')).toContainText('已定位到 '+district.outlet+' 格');
    await key('4');
    const box=await page.locator('.co-canvas').boundingBox();
    if(!box)throw Error('游戏画布已消失');
    // A slight drag at the new coastline must not snap back to the old map limits.
    const x=box.x+box.width/2,y=box.y+box.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down({button:'right'});
    await page.mouse.move(x+6,y+4,{steps:3});
    await page.mouse.up({button:'right'});
    await page.mouse.click(x,y);
    expect((await read()).actions.at(-1)?.action).toMatchObject({tool:'road',tile:{i:district.outlet}});
    await shot(district.kind);
  }
  const snapshot=await read();
  await page.reload();
  await ready(true);
  const loaded=await read();
  expect(loaded.actions).toEqual(snapshot.actions);
  expect(await read(backup)).toEqual(stored);
  const restored=replay(loaded);
  expect(restored.districts).toEqual(expanded.districts);
  expect(restored.money.cashMon).toBe(387);
  expect(restored.roads.map(t=>t.i)).toEqual(expect.arrayContaining(expanded.districts.map(d=>d.outlet)));
  await key('b');await order('tab-tools');
  await expect(book.getByRole('button',{name:'查看海岸'})).toHaveCount(2);
  await cmd('close').click();
  await key('g');await key('g'); // Hide the grid and inspect the expanded pier.
  await key('r');
  await page.mouse.move(683,384);await page.mouse.wheel(0,-780);
  await expect(game.locator('.co-guest')).toContainText('/6');
  await game.getByRole('button',{name:'切换倍速'}).click();
  await key('Space');
  await expect(game.locator('.co-guest')).toContainText('候客 6/6',{timeout:30000});
  await shot('station');
  expect(errors).toEqual([]);
});
