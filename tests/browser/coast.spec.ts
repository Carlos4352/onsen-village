import {expect,test,type Page,type Response} from '@playwright/test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {OrthographicCamera,Vector3} from 'three/webgpu';
import {QuadGrid,mid,offset,sub} from '../../src/domain/quadGrid';
import {entrances} from '../../src/domain/quadFit';
import {modelIds} from '../../src/adapters/renderer/coastAssets';
import {frameMap} from '../../src/adapters/renderer/coastCamera';
import {aim} from '../../src/app/coastField';
import {defaultLens,lookRate} from '../../src/ports/coastLens';
import type {Tile} from '../../src/domain/types';
import {CoastSession,coastKey} from '../../src/application/coastSession';
import {proposeRoad} from '../../src/domain/coast';
import balance from '../../data/balance.json' with {type:'json'};
import coast from '../../data/coast.json' with {type:'json'};

const grid=new QuadGrid(1,coast.grid);
const source={i:69,j:0},wrong={i:69,j:1},second={i:69,j:2},remote={i:10,j:0};
const gate={i:20,j:3};
// Map mode starts at the player's feet. Build replayable excavation fixtures
// with normal simulation commands for scenarios focused on map construction.
async function preparedMap(page:Page,holes:Tile[]){
  const game=new CoastSession({coast,balance},1);
  for(const tile of [source,...holes]){
    for(let i=0;i<(tile===source?4:2);i++)expect(game.perform({tool:'dig',tile}).ok).toBe(true);
  }
  expect(game.move(grid.width*.5,grid.depth*.512)).toBe(true);
  await page.addInitScript(({key,payload})=>{
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({schemaVersion:1,savedAt:new Date().toISOString(),payload}));
  },{key:coastKey+'-1',payload:game.save()});
}
async function screens(page:Page){
  const pos=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).payload.position,coastKey+'-1');
  const pan={x:pos.x-grid.width*.5,z:pos.z-grid.depth*.512};
  const {width:w,height:h}=page.viewportSize()!;
  const cam=new OrthographicCamera(-1,1,1,-1,.06,150);
  frameMap(cam,w/h,grid.width,grid.depth,1,pan);
  const xy=(t:Tile):[number,number]=>{
    const {x,z}=grid.center(t),p=new Vector3(x,0,z).project(cam);
    return [(p.x+1)*w/2,(1-p.y)*h/2];
  };
  const click=async(t:Tile,count=1)=>{for(let n=0;n<count;n++)await page.mouse.click(...xy(t));};
  const draw=async(a:Tile,b:Tile)=>{
    await page.mouse.move(...xy(a));await page.mouse.down();await page.mouse.move(...xy(b));await page.mouse.up();
    await page.mouse.move(318,315);
  };
  return {click,draw,cam};
}
function watchModels(page:Page){
  const assets=new Map<string,Response>();
  page.on('response',r=>{
    if(r.ok()&&new URL(r.url()).pathname.endsWith('.glb'))assets.set(r.url(),r);
  });
  return async (ids:readonly string[])=>{
    expect(assets.size).toBe(ids.length);
    for(const id of ids){
      const file='assets/coast/'+id+'-lod1.glb';
      const digest=createHash('sha256').update(readFileSync('public/'+file)).digest('hex');
      const url=new URL(file+'?v='+digest.slice(0,12),page.url()).href;
      const response=assets.get(url);
      expect(response,url).toBeDefined();
      expect(createHash('sha256').update(await response!.body()).digest('hex'),url).toBe(digest);
    }
  };
}

async function start(page:Page,backend:string,view='map') {
  const errors:string[]=[],verifyModels=watchModels(page);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  page.on('response',r=>{
    if(r.status()>=400)errors.push(r.url()+' '+r.status());
  });
  page.on('requestfailed',r=>errors.push(r.url()+' '+r.failure()?.errorText));
  // This suite pins v3 tile IDs, 483 L capacity and first-person waypoints.
  // The current playable grid has its own paired-backend journey in quad-poles.spec.ts.
  await page.goto('?grid=legacy&seed=1&backend='+backend+'&quality=low'+(view?'&view='+view:''));
  const canvas=page.locator('canvas.co-canvas');
  await expect(canvas).toBeVisible({timeout:30000});
  const rendered=await canvas.evaluate(el=>{
    const c=el as HTMLCanvasElement;
    if(c.getContext('webgl2'))return 'webgl2';
    const gpu=c.getContext('webgpu');
    if(gpu&&'getConfiguration' in gpu&&typeof gpu.getConfiguration==='function'&&gpu.getConfiguration()?.device)return 'webgpu';
    throw Error('未初始化图形后端');
  });
  await verifyModels(modelIds);
  console.log('实际后端',rendered,'成功读取 GLB',modelIds.length);
  if(backend==='webgl2')expect(rendered).toBe('webgl2');
  await expect(page.locator('.co-game')).toHaveAttribute('data-backend',rendered);
  await expect(page.locator('.co-game')).toHaveAttribute('data-view',view==='map'?'map':'first');
  await expect(page.locator('.co-title')).toHaveText(view==='map'?/先回现场探泉|布置庭院/:'寻找泉眼');
  return errors;
}
async function mouseLock(page:Page,expected:boolean){
  await expect.poll(()=>page.evaluate(()=>document.pointerLockElement===document.querySelector('.co-canvas'))).toBe(expected);
}
async function faster(page:Page){
  const field=await page.locator('.co-game').getAttribute('data-view')!=='map';
  if(field){await page.keyboard.down('Alt');await mouseLock(page,false);}
  await page.getByRole('button',{name:'切换倍速'}).click();
  await page.getByRole('button',{name:'切换倍速'}).click();
  await expect(page.locator('.co-speed')).toHaveText('6×');
  if(field){await page.keyboard.up('Alt');await mouseLock(page,true);}
}

for(const backend of ['auto','webgl2'])test(backend+' · 真实选格、断路候客、列车与首单、双视角和读档',async({page},info)=>{
  // Both old grid numbering schemes must be left untouched on the new island.
  const archived=JSON.stringify({schemaVersion:1,savedAt:'2026-01-01T00:00:00Z',
    payload:{version:2,seed:1,tick:75,actions:[],position:{x:1,z:1}}});
  await page.addInitScript(value=>{
    if(!sessionStorage.getItem('test-old-save')){
      localStorage.setItem('bor-onsen-coast-v2-1',value);
      localStorage.setItem('bor-onsen-coast-v1-1','old save');
      sessionStorage.setItem('test-old-save','1');
    }
  },archived);
  const errors=await start(page,backend);
  await expect(page.locator('.co-toast')).toContainText('保留旧海岛存档');
  await page.screenshot({path:info.outputPath('island.png')});
  const canvas=page.locator('canvas.co-canvas');
  await expect(canvas).toHaveAttribute('data-grid','off');
  await expect(canvas).toHaveAttribute('data-dual-cells',String(grid.vertices.length));
  await page.keyboard.press('g');
  await expect(canvas).toHaveAttribute('data-grid','dual');
  await page.keyboard.press('1');
  await expect(page.locator('.co-toast')).toContainText('切到第一人称');
  await expect(page.locator('[data-tool=dig]')).toBeHidden();
  await page.screenshot({path:info.outputPath('dual-excavation.png')});
  await page.keyboard.press('g');
  await expect(canvas).toHaveAttribute('data-grid','main');
  await page.keyboard.press('g');
  await expect(canvas).toHaveAttribute('data-grid','off');
  await page.keyboard.press('m');
  await expect(page.locator('.co-title')).toHaveText('寻找泉眼');
  for(let i=0;i<grid.survey.length;i++){
    await followGuide(page,true);await page.keyboard.press('f');
    await expect(page.locator('.co-toast')).toContainText('已挖');
    if((await page.locator('.co-waypoint').innerText()).includes('轰鸣处'))break;
  }
  await expect(page.locator('.co-waypoint')).toContainText('轰鸣处');
  await page.keyboard.press('f');await page.keyboard.press('f');
  await expect(page.locator('.co-instruction')).toContainText('再挖 1 铲');
  await page.keyboard.press('f');
  await expect(page.locator('.co-title')).toHaveText('砌第一座汤池');
  await page.screenshot({path:info.outputPath('discovery.png')});
  await page.keyboard.press('m');
  const {click,draw}=await screens(page);
  await page.keyboard.press('2');await click(source);
  await expect(page.locator('.co-level')).toContainText('483 升');
  await page.keyboard.press('4');await expect(page.locator('.co-dot').first()).toBeVisible();
  await faster(page);
  await expect(page.locator('.co-level')).toHaveText('483 / 483 升',{timeout:26000});
  await expect(page.locator('.co-status')).toHaveText('待铺路');
  await expect(page.locator('.co-money')).toHaveText('240');
  await page.keyboard.press('Space');
  // Trial digs can block the old hard-coded gate. Use the same dry approach as the gold markers.
  const journal=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).payload,coastKey+'-1');
  const {view}=CoastSession.restore({coast,balance},journal);
  const path=proposeRoad(view,view.pools[0]);
  expect(path.length).toBeGreaterThan(4);
  await draw(grid.station,path[1]);await draw(path[3],path.at(-1)!);
  // Keep one physical gap. Map mode cannot demolish an existing segment.
  await page.keyboard.press('5');
  await expect(page.locator('.co-toast')).toContainText('切到第一人称');
  await expect(page.locator('.co-status')).toHaveText('待铺路');
  await page.keyboard.press('4');await draw(grid.station,path.at(-1)!);
  await expect(page.locator('.co-status')).toHaveText('可入浴');
  await page.keyboard.press('Space');
  await expect(page.locator('.co-guest')).toContainText(/前往汤池|正在泡汤/,{timeout:17000});
  await page.screenshot({path:info.outputPath('guest.png')});
  await expect(page.locator('.co-money')).not.toHaveText('240',{timeout:18000});
  await page.keyboard.press('Space');
  await expect(page.locator('.co-pause')).toHaveAttribute('aria-label','继续');
  const money=await page.locator('.co-money').innerText();
  console.log('泡汤后余额',money);
  await page.keyboard.press('m');await expect(page.locator('.co-game')).toHaveAttribute('data-view','first');
  await page.screenshot({path:info.outputPath('first-person.png')});
  await page.reload();await expect(page.locator('.co-money')).toHaveText(money,{timeout:23000});
  await expect(page.locator('.co-status')).toHaveText(/可入浴|已满座/);
  expect(await page.evaluate(()=>localStorage.getItem('bor-onsen-coast-v1-1'))).toBe('old save');
  expect(await page.evaluate(()=>localStorage.getItem('bor-onsen-coast-v2-1'))).toBe(archived);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('bor-onsen-coast-v3-1')!).payload.version)).toBe(3);
  expect(errors).toEqual([]);
});

test('提桶走到远池，扩岸不造水，移动入口与重载', async({page},info)=>{
  const more={i:10,j:1};
  await preparedMap(page,[remote,more]);
  const errors=await start(page,'webgl2');
  const key=(k:string)=>page.keyboard.press(k);
  const map=await screens(page);
  await key('2');await map.click(remote);
  await expect(page.locator('.co-pool-name')).toHaveText('提水池');
  await faster(page);await key('3');
  await expect(page.locator('.co-toast')).toContainText('切到第一人称');
  await key('m');await key('3');
  await followGuide(page,true);await key('f');
  await expect(page.locator('.co-bucket span')).toHaveText('500 / 500 升',{timeout:15000});
  await followGuide(page,true);await key('f');
  await expect(page.locator('.co-level')).toHaveText('500 / 860 升',{timeout:15000});
  await expect(page.locator('.co-bucket span')).toHaveText('0 / 500 升');
  await key('m');const {click,cam}=await screens(page);
  await key('2');await click(more);
  await expect(page.locator('.co-level')).toHaveText('500 / 1831 升');
  await page.keyboard.press('6');
  const marker=page.locator('.co-entry.current').first();
  await expect(marker).toBeVisible();
  const {width,height}=page.viewportSize()!;

  // Click inside the pool face rather than the adjoining dry tile.
  const shape=grid.trace([remote,more]);
  if(!shape.ok)throw Error(shape.error);
  const landing=entrances(grid,shape.value).at(-1)!;
  const point=offset(landing.slot,sub(grid.center(landing.water),landing.slot),.18);
  const p=new Vector3(point.x,0,point.z).project(cam);
  await page.mouse.click((p.x+1)*width*.5,(1-p.y)*height*.5);
  await expect(page.locator('.co-toast')).toContainText('木梯已固定');
  await page.mouse.click((p.x+1)*width*.5,(1-p.y)*height*.5);
  await expect(page.locator('.co-toast')).toContainText('入口已固定在这里');
  const saved=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).payload,coastKey+'-1');
  const last=saved.actions.at(-1).action;
  expect(last).toMatchObject({tool:'entry',positionOnly:true});
  // Only a player standing at the pool can toggle the style or remove a tile.
  const session=CoastSession.restore({coast,balance},saved);
  expect(session.view.pools[0].entry).toBe('ladder');
  const at=grid.center(landing.dry);
  expect(session.move(at.x,at.z)).toBe(true);
  session.setView('first');
  expect(session.perform({tool:'entry',tile:last.tile,side:last.side}).ok).toBe(true);
  expect(session.view.pools[0].entry).toBe('steps');
  const beside=grid.adjacent(more).map(t=>grid.center(t));
  expect(beside.some(t=>session.move(t.x,t.z))).toBe(true);
  expect(session.perform({tool:'erase',tile:more}).ok).toBe(true);
  expect(session.view.pools[0]).toMatchObject({volume:500,capacity:860});
  await expect(page.locator('.co-entry').first()).toBeVisible();
  await page.screenshot({path:info.outputPath('remote.png')});
  await page.reload();await expect(page.locator('.co-level')).toHaveText('500 / 1831 升',{timeout:25000});
  await key('5');await expect(page.locator('.co-toast')).toContainText('切到第一人称');
  await click(more);await expect(page.locator('.co-level')).toHaveText('500 / 1831 升');
  expect(errors).toEqual([]);
});

test('网格工坊展示同一张岛的四个步骤、顶点权重和可用梯位',async({page})=>{
  const verifyModels=watchModels(page);
  await page.goto('?mode=grid&grid=legacy&seed=1');
  await expect(page.locator('[data-map] polygon')).toHaveCount(grid.cells.length);
  await verifyModels(['ground']);
  for(const [index,count] of [grid.stats.triangles,grid.stats.parents,grid.stats.quads,grid.stats.quads].entries()) {
    await page.locator('[data-step="'+index+'"]').click();
    await expect(page.locator('[data-map] polygon')).toHaveCount(count);
  }
  await page.locator('[data-map] .narrow').first().click();
  await expect(page.locator('[data-fit]')).toContainText('没有完整梯位');
  await page.locator('[data-map] .free').first().click();
  await expect(page.locator('[data-map] .slot').first()).toBeVisible();
  await page.locator('[data-u]').focus();await page.keyboard.press('Home');
  await page.locator('[data-v]').focus();await page.keyboard.press('End');
  await expect(page.locator('.lab-values b').last()).toHaveText('100.0%');
  await page.locator('[data-seed]').click();await expect(page.locator('[data-id]')).toHaveText('地图 2');
  await expect(page.locator('[data-game]')).toHaveAttribute('href',/seed=2/);
});

test('对偶工坊切换不同价数、岛边与分离岸段，试铺不修改存档',async({page},info)=>{
  await page.goto('?mode=grid&grid=legacy&seed=1&step=dual');
  const map=page.locator('[data-map]'),selected=page.locator('[data-kind]');
  await expect(map.locator('[data-vertex]')).toHaveCount(grid.vertices.length);
  await expect(map.locator('[data-piece]')).toHaveCount(grid.vertices.length);
  await expect(map.locator('[data-tile]')).toHaveCount(grid.cells.length);
  await expect(page.locator('[data-junction]')).toContainText('5 格共用');
  await expect(selected).toContainText('连岸');
  await page.screenshot({path:info.outputPath('dual-lab.png')});
  const click=(i:number)=>page.locator('button[data-sector="'+i+'"]').click();
  await page.locator('[data-clear]').click();
  await expect(selected).toContainText('草地');
  await click(0);
  await expect(selected).toContainText('岸尖');
  await click(2);
  await expect(selected).toContainText('分离岸段');
  await page.screenshot({path:info.outputPath('dual-split.png')});
  await click(1);await click(3);
  await expect(selected).toContainText('凹岸');
  await click(4);await expect(selected).toContainText('池心');
  await page.locator('[data-clear]').click();
  for(const [tool,label] of [['road','路肩'],['dug','土坡'],['land','草地']]){
    await page.locator('[data-brush="'+tool+'"]').click();
    await page.locator('svg[data-detail] [data-sector="0"]').click();
    await expect(selected).toContainText(label);
  }
  for(const n of [3,4,5]){
    await page.locator('[data-fan="'+n+'"]').click();
    await expect(page.locator('button[data-sector]')).toHaveCount(n);
  }
  await page.locator('[data-fan="edge"]').click();
  await expect(page.locator('[data-junction]')).toContainText('边界');
  await page.locator('[data-brush="pool"]').click();
  await click(0);await expect(selected).toContainText('岸尖');
  await page.locator('[data-seed]').click();
  await expect(page.locator('[data-id]')).toHaveText('地图 2');
  await expect(page.locator('[data-game]')).toHaveAttribute('href',/seed=2.*dual=1/);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('[data-step="3"]')).toHaveAttribute('aria-pressed','true');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-step="4"]')).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>Object.keys(localStorage))).toEqual([]);
});

for(const backend of ['auto','webgl2'])test(backend+' · 庭院摆设、扩池共浴、心愿和逐客结账',async({page},info)=>{
  await preparedMap(page,[wrong,second]);
  const errors=await start(page,backend);
  const {click,draw}=await screens(page);
  const press=(key:string)=>page.keyboard.press(key);
  await press('Space');
  await press('2');await click(source);
  await expect(page.locator('.co-seats')).toContainText('小池');
  for(const tile of [wrong,second]){
    await press('2');await click(tile);
  }
  await expect(page.locator('.co-seats')).toContainText('大池　0 / 2 席');
  await press('4');await draw(grid.station,gate);
  await expect(page.locator('.co-status')).toHaveText('水位不足');
  await press('7');
  const catalog=page.locator('[data-decoration]');
  await expect(catalog).toHaveCount(11);
  const garden=grid.cells.filter(c=>c.center.z>grid.depth*.55&&c.center.z<grid.depth*.8&&
    Math.abs(c.center.x-grid.width*.5)<grid.width*.32);
  expect(garden.length).toBeGreaterThanOrEqual(12);
  await press('q');
  for(let i=0;i<11;i++){
    if(i)await press('7');
    const item=catalog.nth(i),name=await item.innerText();
    await item.click();
    await click(garden[i].id);
    await expect(page.locator('.co-toast')).toHaveText(name+'已安放');
  }
  await press('7');await catalog.first().click();await click(source);
  await expect(page.locator('.co-toast')).toContainText('池里不能放置');
  await page.screenshot({path:info.outputPath('garden.png')});
  await press('9');await click(garden[0].id);await click(garden[11].id);
  await expect(page.locator('.co-toast')).toHaveText('石灯已移动');
  await press('7');await page.locator('[data-decoration="lamp"]').click();await click(garden[0].id);
  await expect(page.locator('.co-toast')).toHaveText('石灯已安放');
  await faster(page);await press('Space');
  await expect(page.locator('.co-wish').first()).toContainText(/想泡(繁华|幽静|临海)的(大池|小池)/);
  await expect(page.locator('.co-seats')).toContainText('2 / 2 席 · 2 位入浴',{timeout:55000});
  await press('Space');
  await page.screenshot({path:info.outputPath('shared.png')});
  await press('Space');
  await expect(page.locator('.co-wish.paid').first()).toContainText(/(一般|满意).*文/);
  await expect(page.locator('.co-income')).toContainText('已接待 2 位');
  await press('Space');
  const balance=await page.locator('.co-money').innerText();
  await page.getByRole('button',{name:'查看逐客账单'}).click();
  const ledger=page.locator('.co-ledger b');
  await expect(ledger).toHaveCount(2);
  const total=(await ledger.allTextContents()).reduce((sum,text)=>sum+Number(text.match(/(\d+) 文/)![1]),0);
  expect(Number(balance)).toBe(240+total);
  await page.screenshot({path:info.outputPath('ledger.png')});
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('.co-money')).toHaveText(balance,{timeout:30000});
  await expect(ledger).toHaveCount(2);
  const log=await page.evaluate(()=>JSON.parse(localStorage.getItem('bor-onsen-coast-v3-1')!).payload.actions);
  expect(log.filter((entry:{action:{tool:string;turn:number}})=>entry.action.tool==='lamp'&&entry.action.turn===1)).toHaveLength(12);
  await press('7');await catalog.first().click();await click(garden[1].id);
  await expect(page.locator('.co-toast')).toContainText('已有路或装饰');
  expect(errors).toEqual([]);
});

// Navigate using only the distance shown to a player. R changes aim but never moves.
async function followGuide(page:Page,assist=false){
  const label=page.locator('.co-waypoint span');
  const distance=async()=>Number((await label.innerText()).match(/([0-9.]+) 米/)![1]);
  await page.keyboard.press('r');
  if(assist){
    await page.keyboard.press('e');
    await expect(page.locator('.co-hint')).not.toContainText(/距离过远|正在绕行/,{timeout:12000});
  }else if(await distance()>2.1){
    await page.keyboard.down('w');
    try{
      await expect.poll(distance,{intervals:[35],timeout:6000}).toBeLessThanOrEqual(2.1);
    }finally{await page.keyboard.up('w');}
  }
  await page.keyboard.press('r');
  await expect(page.locator('.co-hint')).not.toContainText('距离过远');
}

for(const backend of ['auto','webgl2'])test(backend+' · 第一人称探泉、固定第一人称、提水铺路与营业播报',async({page},info)=>{
  const errors=await start(page,backend,'');
  const press=(key:string)=>page.keyboard.press(key);
  const hud=page.locator('.co-game');
  await expect(hud).toHaveAttribute('data-view','first');
  await press('f');await expect(page.locator('.co-toast')).toContainText('距离过远');
  await page.screenshot({path:info.outputPath('field-start.png')});
  // Follow only visible clues, including hot neighbouring tiles.
  for(let i=0;i<grid.survey.length;i++){
    if((await page.locator('.co-waypoint').innerText()).includes('轰鸣处'))break;
    await followGuide(page);
    await press('f');
    await expect(page.locator('.co-toast')).toContainText('已挖');
  }
  await expect(page.locator('.co-waypoint')).toContainText('轰鸣处');
  await press('v');
  await expect(hud).toHaveAttribute('data-view','first');
  await page.screenshot({path:info.outputPath('first-dig.png')});
  // A locked click uses the first-person crosshair without a right drag.
  await mouseLock(page,true);
  await page.mouse.down();await page.mouse.up();
  await expect(page.locator('.co-instruction')).toContainText('再挖 2 铲');
  await press('f');await press('f');
  await expect(page.locator('.co-title')).toHaveText('砌第一座汤池');
  await press('3');await followGuide(page);await press('f');
  await expect(page.locator('.co-bucket span')).toHaveText('500 / 500 升');
  await press('2');await followGuide(page);await press('f');
  await expect(page.locator('.co-pool-name')).toHaveText('泉眼池');
  await press('v');await press('3');await press('f');
  // The 483 L bath is smaller than a bucket, and the spring is already flowing.
  await expect(page.locator('.co-bucket span')).toHaveText(/^[1-4]?\d?\d \/ 500 升$/);
  expect(parseInt(await page.locator('.co-bucket span').innerText())).toBeGreaterThanOrEqual(17);
  await expect(page.locator('.co-level')).toHaveText('483 / 483 升');
  await expect(page.locator('.co-wait')).toContainText('路还没通',{timeout:10000});
  await press('4');
  for(let i=0;i<22;i++){
    if(/可入浴|已满座/.test(await page.locator('.co-status').innerText()))break;
    const clear=(await page.locator('.co-waypoint').innerText()).includes('清理');
    await followGuide(page,true);
    if(clear)await press('5');
    await press('f');
    if(clear)await press('4');
    else await expect(page.locator('.co-toast')).toContainText(/石路|连通/);
  }
  await expect(page.locator('.co-status')).toHaveText(/可入浴|已满座/);
  await expect(page.locator('.co-feed')).not.toContainText('路还没通');
  await expect(page.locator('.co-events')).toContainText('路还没通');
  await faster(page);
  await expect(page.locator('.co-income')).toContainText('已接待 1 位',{timeout:15000});
  await expect(page.locator('.co-feed [data-event=payment]').first()).toContainText('文');
  await page.screenshot({path:info.outputPath('field-paid.png')});
  await expect(page.locator('.co-traffic')).toContainText(/离岛 [1-9]/,{timeout:16000});
  await expect(page.locator('.co-events [data-event=departure]').first()).toContainText('离岛');
  await expect(page.locator('.co-events [data-event=arrival]').first()).toContainText('到站');
  await expect(page.locator('.co-wait')).toContainText('刷洗',{timeout:20000});
  await press('8');await followGuide(page,true);await press('f');
  await expect(page.locator('.co-toast')).toContainText('已清理');
  await press('m');await expect(hud).toHaveAttribute('data-view','map');
  await press('m');await expect(hud).toHaveAttribute('data-view','first');
  expect(errors).toEqual([]);
});

async function turnFromSpring(page:Page,target:Tile,pool:Tile[]=[source]){
  // Set the mouse origin, then re-align on the spring. Only read the saved
  // feet position. No game method, save injection or mouse button is used.
  const press=(key:string)=>page.keyboard.press(key);
  await mouseLock(page,true);
  await page.mouse.move(683,384);
  const position=await page.evaluate(()=>JSON.parse(localStorage.getItem('bor-onsen-coast-v3-1')!).payload.position);
  await press('3');await press('r');await press('1');
  const look=(t:Tile)=>aim(position,grid.center(t));
  const from=pool.map(look).sort((a,b)=>a.pitch-b.pitch)[0],to=look(target),angle=to.yaw-from.yaw;
  const rate=lookRate(defaultLens.look);
  const dx=Math.atan2(Math.sin(angle),Math.cos(angle))/rate,dy=(from.pitch-to.pitch)/rate;
  await page.mouse.move(683+dx,384+dy,{steps:4});
}

test('只用第一人称 · 对远处地面转向、走近开池、提两桶及处理余水',async({page},info)=>{
  const errors=await start(page,'auto','');
  const press=(key:string)=>page.keyboard.press(key);
  const hint=page.locator('.co-hint'),bucket=page.locator('.co-bucket span');
  for(let i=0;i<grid.survey.length;i++){
    if((await page.locator('.co-waypoint').innerText()).includes('轰鸣处'))break;
    await followGuide(page,true);await press('f');
  }
  await expect(page.locator('.co-waypoint')).toContainText('轰鸣处');
  for(let i=0;i<3;i++)await press('f');
  await expect(page.locator('.co-title')).toHaveText('砌第一座汤池');
  await turnFromSpring(page,remote);
  await expect(hint).toContainText('距离过远');
  await press('e');
  await expect(hint).toContainText('草地',{timeout:10000});
  await press('f');await press('f');await press('2');await press('f');
  await expect(page.locator('.co-level')).toHaveText('0 / 860 升');
  await press('3');
  for(let i=0;i<2;i++){
    await followGuide(page,true);await press('f');
    await expect(bucket).toHaveText('500 / 500 升');
    await followGuide(page,true);await press('f');
    await expect(page.locator('.co-level')).toHaveText((i?860:500)+' / 860 升');
    if(!i)await page.screenshot({path:info.outputPath('half-full.png')});
  }
  await expect(bucket).toHaveText('140 / 500 升');
  await press('Shift+f');
  await expect(bucket).toHaveText('140 / 500 升');
  await page.mouse.wheel(0,650);
  await expect(hint).toContainText('在此倒空');
  await press('Shift+f');await expect(bucket).toHaveText('0 / 500 升');
  await expect(page.locator('.co-game')).toHaveAttribute('data-view','first');
  expect(errors).toEqual([]);
});

test('只用第一人称 · 扩池、铺路、两席共浴、拒绝误拆及刷洗复业',async({page},info)=>{
  const errors=await start(page,'auto','');
  const press=(key:string)=>page.keyboard.press(key);
  const hint=page.locator('.co-hint'),toast=page.locator('.co-toast');
  await press('Space');
  for(let i=0;i<grid.survey.length;i++){
    if((await page.locator('.co-waypoint').innerText()).includes('轰鸣处'))break;
    await followGuide(page,true);await press('f');
  }
  await expect(page.locator('.co-waypoint')).toContainText('轰鸣处');
  for(let i=0;i<3;i++)await press('f');
  await press('2');await press('f');
  await expect(page.locator('.co-seats')).toContainText('小池');
  const pool=[source];
  for(const t of [wrong,second]){
    await turnFromSpring(page,t,pool);
    await press('e');
    await expect(hint).toContainText('砌好共 '+pool.length+' 席',{timeout:10000});
    await expect(hint).toContainText(pool.length===1?'席位不变':'新增 1 席');
    await press('f');await press('f');await press('2');await press('f');
    pool.push(t);
  }
  await expect(page.locator('.co-seats')).toContainText('大池　0 / 2 席');
  await press('4');
  for(let i=0;i<22;i++){
    if(await page.locator('.co-status').innerText()==='水位不足')break;
    const clear=(await page.locator('.co-waypoint').innerText()).includes('清理');
    await followGuide(page,true);
    if(clear)await press('5');
    await press('f');
    if(clear)await press('4');
  }
  await expect(page.locator('.co-status')).toHaveText('水位不足');
  await press('3');await followGuide(page,true);
  await faster(page);await press('Space');
  await expect(page.locator('.co-seats')).toContainText('2 / 2 席 · 2 位入浴',{timeout:55000});
  await press('Space');
  await press('8');await press('f');
  await expect(toast).toContainText('等灵客出浴');
  await press('5');await press('f');await press('f');
  await expect(toast).toContainText('回站再改岸');
  await press('8');
  await page.screenshot({path:info.outputPath('field-shared.png')});
  await press('Space');
  await expect(page.locator('.co-income')).toContainText('已接待 4 位',{timeout:18000});
  await expect(page.locator('.co-wait')).toContainText('刷洗');
  await followGuide(page,true);await press('f');
  await expect(toast).toContainText('已清理');
  await expect(page.locator('.co-income')).toContainText(/已接待 [56] 位/,{timeout:15000});
  await expect(page.locator('.co-game')).toHaveAttribute('data-view','first');
  expect(errors).toEqual([]);
});

for(const backend of ['auto','webgl2'])test(backend+' · 无按键转头、临时放开鼠标与实时镜头调节',async({page},info)=>{
  await page.setViewportSize({width:1280,height:720});
  const errors=await start(page,backend,'');
  const hud=page.locator('.co-game'),panel=page.locator('.co-lens'),hint=page.locator('.co-hint');
  const press=(key:string)=>page.keyboard.press(key);
  const field=(key:string)=>page.locator('[data-lens-key="'+key+'"]');
  const projection=page.locator('.co-projection');
  await expect(hud).toHaveAttribute('data-look','ready');
  await press('Space');
  // Look down at a diggable tile before activation. The very first click only
  // captures the cursor, even if the spade could reach the targeted ground.
  await page.mouse.move(640,360);await page.mouse.wheel(0,330);
  await expect(hint).toContainText('草地');
  await page.mouse.click(640,360);
  await mouseLock(page,true);
  await expect(hud).toHaveAttribute('data-look','locked');
  await expect(hint).toContainText('草地');
  await page.mouse.move(640,10,{steps:4});
  await expect(hint).toContainText('稍微低头');
  await page.mouse.move(640,360,{steps:4});
  await expect(hint).toContainText('草地');
  await page.keyboard.down('Alt');
  await mouseLock(page,false);
  await page.mouse.click(620,155);
  await page.keyboard.down('Meta');await page.keyboard.up('Alt');
  await expect(hud).toHaveAttribute('data-look','free');
  await page.mouse.move(100,605);await mouseLock(page,false);
  await page.keyboard.up('Meta');
  await mouseLock(page,true);
  await expect(hint).toContainText('草地');
  await page.keyboard.down('Meta');await mouseLock(page,false);
  await page.locator('.co-lens-toggle').click();
  await page.keyboard.up('Meta');
  await expect(panel).toBeVisible();await mouseLock(page,false);
  await expect(projection).toHaveText(/第一人称.*96\.0°/);
  await expect(field('shoulder')).toBeHidden();
  await panel.locator('[data-angle="55"]').click();
  await expect(field('fov')).toHaveValue('55');
  await expect(projection).toContainText('85.6°');
  await field('fov').press('End');
  await expect(field('fov')).toHaveValue('95');
  await field('eye').press('Home');await expect(field('eye')).toHaveValue('1.1');
  await field('distance').press('End');await expect(field('distance')).toHaveValue('120');
  await field('look').press('Home');await expect(field('look')).toHaveValue('20');
  await press('v');
  await expect(hud).toHaveAttribute('data-view','first');
  await expect(field('shoulder')).toHaveCount(0);
  await panel.locator('[data-angle="69"]').click();
  await expect(projection).toHaveText(/第一人称.*101\.4°/);
  await page.screenshot({path:info.outputPath('lens.png')});
  await panel.locator('.co-lens-footer [data-act=lens]').click();
  await mouseLock(page,true);await expect(panel).toBeHidden();
  await press('m');await mouseLock(page,false);
  await expect(page.locator('.co-lens-toggle')).toBeHidden();
  await press('m');await mouseLock(page,true);
  await expect(hud).toHaveAttribute('data-view','first');
  await press('c');await mouseLock(page,false);
  await page.reload();await expect(hud).toBeVisible({timeout:30000});
  await press('c');
  for(const [key,n] of Object.entries({fov:'69',eye:'1.1',distance:'120',look:'20'}))
    await expect(field(key)).toHaveValue(n);
  await panel.locator('[data-reset]').click();
  await page.setViewportSize({width:1280,height:800});
  await expect(projection).toHaveText(/第一人称.*90\.0°/);
  await expect(field('eye')).toHaveValue('1.48');
  await expect(field('fov')).toHaveValue('64');
  await press('c');await mouseLock(page,true);
  await page.keyboard.down('Alt');await mouseLock(page,false);
  await page.locator('[data-act=menu]').click();
  await page.keyboard.up('Alt');await mouseLock(page,false);
  await expect(page.locator('.co-dialog')).toBeVisible();
  await page.locator('[data-act=close]').click();await mouseLock(page,true);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('bor-onsen-coast-v3-1')!).payload.actions)).toEqual([]);
  expect(errors).toEqual([]);
});

for(const backend of ['auto','webgl2'])test(backend+' · 池畔试镜只带回镜头设置，保留原岛进度',async({page},info)=>{
  const errors=await start(page,backend,'');
  const press=(key:string)=>page.keyboard.press(key);
  const hud=page.locator('.co-game'),panel=page.locator('.co-lens');
  const island=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('bor-onsen-coast-v3-1')!).payload);
  const url=page.url();
  await press('Space');
  await page.mouse.move(600,340);await page.mouse.wheel(0,330);
  await expect(page.locator('.co-hint')).toContainText('草地');
  await press('f');
  const progress=await island();
  expect(progress.actions).toHaveLength(1);
  await press('c');
  await page.locator('.co-try').click();
  await expect(hud).toHaveAttribute('data-preview','camera',{timeout:30000});
  await expect(panel).toBeVisible();
  await expect(page.locator('.co-seats')).toContainText('2 / 2 席 · 2 位入浴');
  // Four more visitors are waiting at the station behind the player.
  await expect(page.locator('.co-wish:visible')).toHaveCount(2);
  await expect(page.locator('.co-pause')).toHaveAttribute('aria-label','继续');
  await expect(page.locator('[data-act=save]')).toBeHidden();
  await expect(page.locator('[data-act=new]')).toBeHidden();
  await mouseLock(page,false);
  await page.screenshot({path:info.outputPath('camera-pond.png')});
  // A real drag changes the projection while the pointer is still down.
  const slider=panel.locator('[data-lens-key=fov]'),box=(await slider.boundingBox())!;
  await page.mouse.move(box.x+box.width*.38,box.y+box.height/2);
  await page.mouse.down();
  try{
    await page.mouse.move(box.x+box.width*.72,box.y+box.height/2,{steps:5});
    expect(Number(await slider.inputValue())).toBeGreaterThan(78);
    await expect(page.locator('.co-projection')).toHaveText(/水平视野 11[0-9]/);
  }finally{await page.mouse.up();}
  await panel.locator('[data-angle="78"]').click();
  await press('v');
  await page.setViewportSize({width:1024,height:600});
  await expect(panel.locator('.co-lens-footer [data-act=lens]')).toBeInViewport({ratio:1});
  await press('c');await mouseLock(page,true);
  await press('r');await press('f');
  await expect(page.locator('.co-bucket span')).toHaveText('500 / 500 升');
  await press('m');await expect(hud).toHaveAttribute('data-view','map');
  await page.screenshot({path:info.outputPath('map-pail.png')});
  await press('m');await expect(hud).toHaveAttribute('data-view','first');await press('r');
  await page.screenshot({path:info.outputPath('first-pail.png')});
  await press('f');
  await expect(page.locator('.co-level')).toHaveText('1538 / 1538 升');
  expect(await island()).toEqual(progress);
  await page.keyboard.down('Alt');await mouseLock(page,false);
  await page.locator('.co-return').click();await page.keyboard.up('Alt');
  await expect(page).toHaveURL(url);
  await expect(page.locator('.co-title')).toHaveText('寻找泉眼',{timeout:30000});
  expect((await island()).actions).toEqual(progress.actions);
  await press('c');
  await expect(slider).toHaveValue('78');
  await expect(page.locator('.co-try')).toBeVisible();
  expect(errors).toEqual([]);
});

async function checkLabels(page:Page) {
  const collisions=await page.evaluate(()=>{
    const rects=(selector:string)=>Array.from(document.querySelectorAll(selector),e=>e.getBoundingClientRect()).filter(r=>r.width&&r.height);
    const used=rects('.co-center,.co-waypoint,.co-guide,.co-board,.co-lens,.co-tools,.co-toast');
    const errors:string[]=[];
    for(const r of rects('.co-wish,.co-pool-tag')){
      if(r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight)errors.push('文字超出窗口');
      if(used.some(q=>r.left<q.right&&r.right>q.left&&r.top<q.bottom&&r.bottom>q.top))errors.push('气泡遮住准星或面板');
      used.push(r);
    }
    return errors;
  });
  expect(collisions).toEqual([]);
}

for(const backend of ['auto','webgl2'])test(backend+' · 双池搬水，选右池、取第二桶、转送余水，原岛不变',async({page},info)=>{
  const errors=await start(page,backend,'');
  const art=page.locator('.co-game'),hint=page.locator('.co-hint');
  const name=page.locator('.co-pool-name'),guide=page.locator('.co-waypoint span');
  const bucket=page.locator('.co-bucket span'),volume=page.locator('.co-level');
  const press=(key:string)=>page.keyboard.press(key);
  const saved=()=>page.evaluate(()=>localStorage.getItem('bor-onsen-coast-v3-1'));
  const url=page.url();
  const rendered=await art.getAttribute('data-backend');
  // Use a real, nonempty island to verify that the example neither reads nor writes it.
  await press('Space');
  await followGuide(page,true);await press('f');
  await expect(page.locator('.co-toast')).toContainText('已挖');
  await page.goto(url+'&preview=water');
  await expect(art).toHaveAttribute('data-preview','water',{timeout:30000});
  const original=await saved();
  expect(JSON.parse(original!).payload.actions).toHaveLength(1);
  await expect(art).toHaveAttribute('data-backend',rendered!);
  await expect(page.locator('.co-pool-tag:visible')).toHaveCount(2);
  await expect(page.locator('[data-act=save]')).toBeHidden();
  await expect(page.locator('[data-act=new]')).toBeHidden();
  await expect(name).toHaveText('1 号提水池');
  await expect(guide).toHaveText('倒水 · 1 号提水池 · 3.6 米');
  await expect(volume).toHaveText('0 / 1366 升');
  await expect(bucket).toHaveText('500 / 500 升');
  await checkLabels(page);
  await page.screenshot({path:info.outputPath('water-choice.png')});
  await page.mouse.click(683,384);await mouseLock(page,true);
  // Aim from the opening view to the small bath, without using the map.
  const position=grid.center(gate),right=grid.center({i:32,j:0});
  const startLook=aim(position,mid(grid.center({i:26,j:3}),right)),endLook=aim(position,right);
  const rate=lookRate(defaultLens.look);
  const x=683+Math.round((endLook.yaw-startLook.yaw)/rate);
  const y=384+Math.round((startLook.pitch-endLook.pitch)/rate);
  await page.mouse.move(x,y);
  await expect(name).toHaveText('2 号提水池');
  await expect(guide).toHaveText('倒水 · 2 号提水池 · 5.8 米');
  await expect(hint).toContainText('距离过远');
  await press('f');
  await expect(page.locator('.co-toast')).toContainText('距离过远');
  await expect(bucket).toHaveText('500 / 500 升');
  await expect(volume).toHaveText('0 / 714 升');
  await press('v');await expect(page.locator('.co-game')).toHaveAttribute('data-view','first');
  await press('r');
  await expect(name).toHaveText('2 号提水池');
  await press('e');
  await page.mouse.move(x+1,y+1);
  await press('f');
  await expect(page.locator('.co-toast')).toContainText('还在走近');
  await expect(hint).toContainText('倒入 500 升后，水位达标',{timeout:10000});
  await expect(bucket).toHaveText('500 / 500 升');
  await expect(volume).toHaveText('0 / 714 升');
  await expect(guide).toHaveText('倒水 · 2 号提水池 · 2.2 米');
  await expect(page.locator('.co-pool-tag.current')).toContainText('2 号');
  await checkLabels(page);
  await page.screenshot({path:info.outputPath('water-target.png')});
  await press('f');
  await expect(volume).toHaveText('500 / 714 升');
  await expect(bucket).toHaveText('0 / 500 升');
  await expect(page.locator('.co-toast')).toContainText('2 号提水池 · 倒入 500 升');
  await expect(guide).toContainText('取水');
  // The first bucket clears the admission line. A guest may already have claimed the seat.
  await expect(name).toHaveText('2 号提水池');
  await expect(page.locator('.co-depth')).toContainText('入浴需 429 升');
  await expect(page.locator('.co-status')).toHaveText(/^(可入浴|已满座)$/);
  await expect(hint).toContainText('2 号池水位已达标');
  await expect(hint).toContainText('可取水后瞄准 1 号池');
  await page.screenshot({path:info.outputPath('water-ready.png'),animations:'disabled'});
  await followGuide(page,true);await press('f');
  await expect(bucket).toHaveText('500 / 500 升');
  await expect(name).toHaveText('2 号提水池');
  await expect(guide).toContainText('倒水 · 2 号提水池');
  await followGuide(page,true);
  await expect(hint).toContainText('倒入 214 升后，桶余 286 升');
  await press('f');
  await expect(volume).toHaveText('714 / 714 升');
  await expect(bucket).toHaveText('286 / 500 升');
  await expect(hint).toContainText('已满');
  await press('f');
  await expect(page.locator('.co-toast')).toContainText('池水已满');
  await expect(bucket).toHaveText('286 / 500 升');
  await expect(guide).toContainText('倒水 · 1 号提水池');
  await followGuide(page,true);
  await expect(volume).toHaveText('0 / 1366 升');
  await press('f');
  await expect(volume).toHaveText('286 / 1366 升');
  await expect(bucket).toHaveText('0 / 500 升');
  await expect(page.locator('.co-status')).toHaveText('水位不足');
  await expect(hint).toHaveText('对准泉眼或泉眼池取水');
  await page.screenshot({path:info.outputPath('water-remainder.png'),animations:'disabled'});
  expect(await saved()).toEqual(original);
  await page.keyboard.down('Alt');await mouseLock(page,false);
  await page.locator('.co-return').click();await page.keyboard.up('Alt');
  await expect(page).toHaveURL(url);
  await expect(art).not.toHaveAttribute('data-preview','water');
  await expect(page.locator('.co-canvas')).toBeVisible({timeout:30000});
  expect(JSON.parse((await saved())!).payload.actions).toEqual(JSON.parse(original!).payload.actions);
  expect(errors).toEqual([]);
});

for(const backend of ['auto','webgl2'])test(backend+' · 初次开张独立新岛 · 只用第一人称找到泉眼、接客、收款，刷新可重新试玩',async({page},info)=>{
  const errors=await start(page,backend,'');
  const press=(k:string)=>page.keyboard.press(k),url=page.url();
  const original=()=>page.evaluate(()=>localStorage.getItem('bor-onsen-coast-v3-1'));
  await press('Space');
  await followGuide(page,true);await press('f');
  await expect(page.locator('.co-toast')).toContainText('已挖');
  await page.goto(url+'&preview=first');
  const hud=page.locator('.co-game'),guide=page.locator('.co-waypoint'),hint=page.locator('.co-hint');
  await expect(hud).toHaveAttribute('data-preview','first',{timeout:30000});
  await expect(hud).toHaveAttribute('data-view','first');
  const saved=await original();
  expect(JSON.parse(saved!).payload.actions).toHaveLength(1);
  await expect(page.locator('.co-instruction')).toContainText('接待第一位灵客');
  await expect(page.locator('.co-funds')).toBeVisible();
  await expect(page.locator('.co-money')).toHaveText('240');
  await expect(hint).toContainText('距离过远，请先走近');
  await expect(page.locator('.co-instruction')).toContainText('按 E 走近');
  await page.screenshot({path:info.outputPath('first-visit.png')});
  await press('Space');
  await page.mouse.click(683,384);await mouseLock(page,true);
  await expect(page.locator('.co-toast')).toBeHidden();
  // E survives a tiny tremor, but a deliberate turn still releases the player.
  await press('e');await page.mouse.move(684,384);
  await expect(hint).toContainText('正在绕行');
  await page.mouse.move(710,384);
  await expect(hint).not.toContainText('正在绕行');
  await expect(page.locator('.co-instruction')).toContainText('接待第一位灵客');
  for(let i=0;i<grid.survey.length;i++){
    if((await guide.innerText()).includes('轰鸣处'))break;
    await followGuide(page,true);await press('f');
  }
  await expect(guide).toContainText('轰鸣处');
  for(let n=0;n<3;n++)await press('f');
  await press('2');await press('f');
  await expect(page.locator('.co-level')).toHaveText('0 / 483 升');
  await press('3');await press('f');await press('f');
  await expect(page.locator('.co-level')).toHaveText('483 / 483 升');
  await expect(page.locator('.co-bucket span')).toHaveText('17 / 500 升');
  await press('4');
  await expect(guide).toContainText(/待铺路|清理/);
  for(let i=0;i<22&&await guide.isVisible();i++){
    const clear=(await guide.innerText()).includes('清理');
    await followGuide(page,true);
    if(clear)await press('5');
    await press('f');
    if(clear)await press('4');
  }
  await expect(guide).toBeHidden();
  await expect(page.locator('.co-status')).toHaveText('可入浴');
  await faster(page);await press('Space');
  await expect(page.locator('.co-income')).toContainText('已接待 1 位',{timeout:18000});
  await press('Space');
  const payment=Number((await page.locator('.co-income').innerText()).match(/收入 (\d+) 文/)![1]);
  expect(payment).toBe(21);
  await expect(page.locator('.co-money')).toHaveText(String(240+payment));
  await expect(page.locator('.co-instruction')).toContainText('等灵客回站');
  await expect(hud).toHaveAttribute('data-view','first');
  await checkLabels(page);
  await page.screenshot({path:info.outputPath('first-visit-paid.png')});
  expect(await original()).toBe(saved);
  await page.reload();
  await expect(hud).toHaveAttribute('data-preview','first',{timeout:30000});
  await expect(page.locator('.co-money')).toHaveText('240');
  await expect(page.locator('.co-instruction')).toContainText('接待第一位灵客');
  expect(await original()).toBe(saved);
  await page.locator('.co-return').click();
  await expect(page).toHaveURL(url);
  await expect(page.locator('.co-canvas')).toBeVisible({timeout:30000});
  expect(JSON.parse((await original())!).payload.actions).toEqual(JSON.parse(saved!).payload.actions);
  expect(errors).toEqual([]);
});

for(const backend of ['auto','webgl2'])test(backend+' · 付款后可刷洗，回站前改岸不预先确认拆池',async({page},info)=>{
  const errors=await start(page,backend,'');
  await page.goto(page.url()+'&preview=camera');
  await expect(page.locator('.co-game')).toHaveAttribute('data-preview','camera',{timeout:30000});
  const press=(k:string)=>page.keyboard.press(k);
  const title=page.locator('.co-title'),help=page.locator('.co-instruction'),hint=page.locator('.co-hint');
  await press('c');await mouseLock(page,true);
  await press('5');
  await expect(hint).toContainText('有灵客使用这座池，等它回站再改岸');
  await expect(help).toContainText('菜单暂停迎客');
  await page.keyboard.down('Alt');await mouseLock(page,false);
  await page.locator('[data-act=menu]').click();
  await page.keyboard.up('Alt');
  await page.getByRole('button',{name:'暂停迎客'}).click();
  await mouseLock(page,true);
  await expect(help).toContainText('按空格恢复时间');
  await faster(page);await press('Space');
  await expect(page.locator('.co-income')).toContainText('已接待 2 位',{timeout:10000});
  await press('Space');
  await expect(title).toHaveText('等灵客回站');
  await expect(help).toContainText('已付款让座');
  await expect(page.locator('.co-seats')).toContainText('0 / 2 席');
  await page.screenshot({path:info.outputPath('shore-return.png')});
  await press('8');await press('f');
  await expect(page.locator('.co-toast')).toContainText('已清理');
  await press('5');await press('f');
  await expect(page.locator('.co-toast')).toContainText('回站再改岸');
  await press('Space');
  await expect(title).toHaveText('可以改岸',{timeout:10000});
  await press('Space');await press('f');
  await expect(page.locator('.co-toast')).toContainText('再点一次拆除');
  await expect(page.locator('.co-seats')).toContainText('0 / 2 席');
  // The gallery's 20 decorations move the centre, unlike the undecorated island.
  await expect(page.locator('.co-area')).toContainText('繁华');
  await expect(page.locator('.co-income')).toContainText('收入 42 文');
  await page.screenshot({path:info.outputPath('shore-unlocked.png')});
  expect(errors).toEqual([]);
});

for(const backend of ['auto','webgl2'])test(backend+' · 双客气泡避让、眼高和视野保持准星、汤旗旁旧越肩键不改视角',async({page},info)=>{
  const errors=await start(page,backend,'shoulder');
  const press=(k:string)=>page.keyboard.press(k);
  await page.goto(page.url()+'&preview=camera');
  const hud=page.locator('.co-game'),hint=page.locator('.co-hint');
  await expect(hud).toHaveAttribute('data-preview','camera',{timeout:30000});
  const range=(key:string)=>page.locator('[data-lens-key='+key+']');
  await expect(hud).toHaveAttribute('data-view','first');
  await range('eye').press('Home');
  await press('v');await expect(hud).toHaveAttribute('data-view','first');
  await range('fov').press('Home');
  await expect(range('eye')).toHaveValue('1.1');
  await expect(range('shoulder')).toHaveCount(0);
  await expect(range('fov')).toHaveValue('45');
  await expect(page.locator('.co-wish:visible')).toHaveCount(2);
  await checkLabels(page);
  await press('c');await mouseLock(page,true);
  // Neither the old V shortcut nor changing eye height should require pressing R again.
  await expect(hint).toContainText('取泉水 500 升');
  await page.screenshot({path:info.outputPath('garden-low-first.png')});
  await press('v');
  await expect(hint).toContainText('取泉水 500 升');
  await checkLabels(page);
  await press('c');await range('eye').press('End');await range('fov').press('End');await press('c');
  await expect(hint).toContainText('取泉水 500 升');
  await checkLabels(page);
  await page.screenshot({path:info.outputPath('garden-high-first.png')});
  await press('v');await press('c');await range('eye').press('Home');await range('fov').focus();
  await page.locator('[data-angle="64"]').click();
  // Leave room on the left for both relative turns without exiting the viewport.
  await page.mouse.move(873,384);await press('c');await mouseLock(page,true);
  await press('r');await press('1');
  // From the trial garden, E toward (48,1) stops on the dry cell (45,3).
  // Turn with the flag behind the right shoulder and inspect the ground.
  await page.mouse.move(727,286);
  await expect(hint).toContainText('距离过远');
  await press('e');
  await expect(hint).toContainText('1.58 ㎡',{timeout:10000});
  await page.mouse.move(97,165);
  await expect(hint).toContainText('距离过远');
  await page.screenshot({path:info.outputPath('garden-flag-before-v.png')});
  await press('v');
  await expect(hint).toContainText('距离过远');
  await page.screenshot({path:info.outputPath('garden-flag-first.png')});
  await press('e');await expect(hint).toContainText('草地',{timeout:10000});
  await press('f');await expect(page.locator('.co-toast')).toContainText('已挖 0.25 米');
  await press('v');await expect(hud).toHaveAttribute('data-view','first');
  await press('f');await expect(page.locator('.co-toast')).toContainText('已挖 0.50 米');
  expect(errors).toEqual([]);
});
