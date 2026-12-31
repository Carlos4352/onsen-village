import {expect,test} from './guarded';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {CoastSession,coastKey,dualCoastKey} from '../../src/application/coastSession';
import coast from '../../data/coast.json' with {type:'json'};
import balance from '../../data/balance.json' with {type:'json'};

test('离线主页默认对偶图，旧图可重放搬移，两图现场作业互不串档',async({page,context})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await context.setOffline(true);
  const old=new CoastSession({coast,balance},1);
  for(let n=0;n<4;n++)expect(old.perform({tool:'dig',tile:{i:69,j:0}}).ok).toBe(true);
  const [a,b]=old.view.grid.cells.filter(q=>!old.decorationError(q.id));
  expect(old.perform({tool:'lamp',tile:a.id,decoration:'lamp',turn:0}).ok).toBe(true);
  expect(old.perform({tool:'move',from:a.id,tile:b.id,turn:1}).ok).toBe(true);
  await page.addInitScript(({key,payload})=>{
    if(location.pathname.endsWith('onsen.html')&&!localStorage.getItem(key)){
      localStorage.setItem(key,JSON.stringify({schemaVersion:1,savedAt:new Date().toISOString(),payload}));
      localStorage.setItem('bor-onsen-square-v1','保留方格岛存档');
      localStorage.setItem('bor-onsen-coast-dual-v1','原平地档不参与重放');
      localStorage.setItem('bor-onsen-coast-terraces','原台地档不参与重放');
    }
  },{key:coastKey,payload:old.save()});
  await page.goto(pathToFileURL(resolve('dist/index.html')).href);
  await page.locator('a.enter').click();
  const game=page.locator('.co-game');
  const load=async(layout:string)=>{
    await expect(game).toHaveAttribute('data-grid',layout,{timeout:45000});
    await expect(game).toHaveAttribute('data-view','first');
    await expect(page.locator('.co-toast')).not.toContainText('读档异常');
  };
  const read=(key:string)=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).payload,key);
  await load('pole-aware');
  const initial=await read(dualCoastKey);
  expect(initial.layout).toBe('slopes');
  expect(initial.surveyMode).toBe(true);
  await expect(game).toHaveAttribute('data-survey-stage','dig');
  expect(initial.actions).toHaveLength(0);
  const url=page.url();
  await page.goto(url+'?grid=legacy&backend=webgl2&quality=low');
  await load('legacy');
  await expect(page.locator('.co-title')).toHaveText('砌第一座汤池');
  for(const layout of ['legacy','pole-aware']){
    if(layout==='pole-aware'){await page.goto(url);await load(layout);}
    await page.keyboard.press('m');
    await expect(game).toHaveAttribute('data-view','map');
    for(const key of ['1','3','5','8']){
      await page.keyboard.press(key);
      await expect(page.locator('.co-toast')).toContainText('切到第一人称');
      await page.mouse.click(683,384);
      await page.keyboard.press('f');
    }
    await page.reload();await load(layout);
    expect((await read(coastKey)).actions).toEqual(old.save().actions);
    expect((await read(dualCoastKey)).seed).toBe(initial.seed);
    expect((await read(dualCoastKey)).actions).toHaveLength(0);
    expect(await page.evaluate(()=>localStorage.getItem('bor-onsen-square-v1'))).toBe('保留方格岛存档');
    expect(await page.evaluate(()=>localStorage.getItem('bor-onsen-coast-dual-v1'))).toBe('原平地档不参与重放');
    expect(await page.evaluate(()=>localStorage.getItem('bor-onsen-coast-terraces'))).toBe('原台地档不参与重放');
  }
  expect(errors).toEqual([]);
});
