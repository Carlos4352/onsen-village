import {expect,test,type Page} from '@playwright/test';
import {OrthographicCamera,Vector3} from 'three/webgpu';
import {QuadGrid,offset,sub} from '../../src/domain/quadGrid';
import {entrances} from '../../src/domain/quadFit';
import {frameMap} from '../../src/adapters/renderer/coastCamera';
import type {Tile} from '../../src/domain/types';
import coast from '../../data/coast.json' with {type:'json'};

const grid=new QuadGrid(1,coast.grid);
const source={i:10,j:2},wrong={i:8,j:1},remote={i:0,j:1};
const gate={i:10,j:3};
function screens(page:Page){
  const {width:w,height:h}=page.viewportSize()!;
  const cam=new OrthographicCamera(-1,1,1,-1,.06,150);
  frameMap(cam,w/h,grid.width,grid.depth,1,{x:0,z:0});
  const xy=(t:Tile):[number,number]=>{
    const {x,z}=grid.center(t),p=new Vector3(x,0,z).project(cam);
    return [(p.x+1)*w/2,(1-p.y)*h/2];
  };
  const click=async(t:Tile,count=1)=>{for(let n=0;n<count;n++)await page.mouse.click(...xy(t));};
  const draw=async(a:Tile,b:Tile)=>{
    await page.mouse.move(...xy(a));await page.mouse.down();await page.mouse.move(...xy(b));await page.mouse.up();
    await page.mouse.move(318,315);
  };
  return {click,draw};
}
async function start(page:Page,backend:string) {
  const errors:string[]=[],assets=new Set<string>();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  page.on('response',r=>{
    if(r.status()>=400)errors.push(r.url()+' '+r.status());
    if(r.ok()&&r.url().endsWith('.glb'))assets.add(r.url());
  });
  page.on('requestfailed',r=>errors.push(r.url()+' '+r.failure()?.errorText));
  await page.goto('?seed=1&backend='+backend+'&quality=low');
  const canvas=page.locator('canvas.co-canvas');
  await expect(canvas).toBeVisible({timeout:30000});
  const rendered=await canvas.evaluate(el=>{
    const c=el as HTMLCanvasElement;
    if(c.getContext('webgl2'))return 'webgl2';
    const gpu=c.getContext('webgpu');
    if(gpu&&'getConfiguration' in gpu&&typeof gpu.getConfiguration==='function'&&gpu.getConfiguration()?.device)return 'webgpu';
    throw Error('未初始化图形后端');
  });
  console.log('实际后端',rendered,'成功读取 GLB',assets.size);
  expect(assets.size).toBe(10);
  if(backend==='webgl2')expect(rendered).toBe('webgl2');
  await expect(page.locator('.co-game')).toHaveAttribute('data-backend',rendered);
  await expect(page.locator('.co-title')).toHaveText('寻找泉眼');
  return errors;
}
async function faster(page:Page){
  await page.getByRole('button',{name:'切换倍速'}).click();
  await page.getByRole('button',{name:'切换倍速'}).click();
  await expect(page.locator('.co-speed')).toHaveText('6×');
}

for(const backend of ['auto','webgl2'])test(backend+' · 真实选格、断路拒客、列车与首单、双视角和读档',async({page},info)=>{
  const errors=await start(page,backend);
  const {click,draw}=screens(page);
  await page.screenshot({path:info.outputPath('island.png')});
  const canvas=page.locator('canvas.co-canvas');
  await expect(canvas).toHaveAttribute('data-dual-cells',String(grid.vertices.length));
  await page.keyboard.press('g');
  await expect(canvas).toHaveAttribute('data-grid','dual');
  await click(wrong);
  await expect(page.locator('.co-toast')).toContainText('土层烫手');
  await page.screenshot({path:info.outputPath('dual-excavation.png')});
  await page.keyboard.press('g');
  await expect(canvas).toHaveAttribute('data-grid','main');
  await page.keyboard.press('5');await click(wrong);
  await page.keyboard.press('1');await click(source,3);
  await expect(page.locator('.co-instruction')).toContainText('再挖 1 铲');
  await click(source);
  await expect(page.locator('.co-title')).toHaveText('砌第一座汤池');
  await page.screenshot({path:info.outputPath('discovery.png')});
  await page.keyboard.press('2');await click(source);
  await expect(page.locator('.co-level')).toContainText('711 升');
  await page.keyboard.press('4');await expect(page.locator('.co-dot').first()).toBeVisible();
  await faster(page);
  await expect(page.locator('.co-level')).toHaveText('711 / 711 升',{timeout:26000});
  await expect(page.locator('.co-status')).toHaveText('待铺路');
  await expect(page.locator('.co-money')).toHaveText('240');
  await page.keyboard.press('Space');
  const path=grid.stroke(grid.station,gate);
  await draw(grid.station,path[1]);await draw(path[2],gate);
  // The start of an isolated stroke is paved. Remove one tile and leave a physical gap.
  await page.keyboard.press('5');
  await click(path[2]);
  await expect(page.locator('.co-status')).toHaveText('待铺路');
  await page.keyboard.press('4');await draw(grid.station,gate);
  await expect(page.locator('.co-status')).toHaveText('可入浴');
  await page.keyboard.press('Space');
  await expect(page.locator('.co-guest')).toContainText(/前往汤池|正在泡汤/,{timeout:17000});
  await page.screenshot({path:info.outputPath('guest.png')});
  await expect(page.locator('.co-money')).not.toHaveText('240',{timeout:18000});
  await page.keyboard.press('Space');
  await expect(page.locator('.co-pause')).toHaveAttribute('aria-label','继续');
  const money=await page.locator('.co-money').innerText();
  console.log('泡汤后余额',money);
  await page.keyboard.press('v');await expect(page.locator('.co-mode')).toHaveText('俯视造园');
  await page.screenshot({path:info.outputPath('first-person.png')});
  await page.reload();await expect(page.locator('.co-money')).toHaveText(money,{timeout:23000});
  await expect(page.locator('.co-status')).toHaveText('可入浴');
  expect(errors).toEqual([]);
});

test('提桶走到远池，扩岸不造水，移动入口与重载', async({page},info)=>{
  const errors=await start(page,'webgl2');
  const {click}=screens(page);
  await click(source,4);
  await click(remote,2);await page.keyboard.press('2');await click(remote);
  await expect(page.locator('.co-pool-name')).toHaveText('提水池');
  await faster(page);await page.keyboard.press('3');
  await click(source);await expect(page.locator('.co-bucket span')).toHaveText('20 / 20 升',{timeout:15000});
  await click(remote);
  await expect(page.locator('.co-level')).toHaveText('20 / 654 升',{timeout:15000});
  await expect(page.locator('.co-bucket span')).toHaveText('0 / 20 升');
  const more={i:1,j:3};
  await page.keyboard.press('1');await click(more,2);await page.keyboard.press('2');await click(more);
  await expect(page.locator('.co-level')).toHaveText('20 / 1315 升');
  await page.keyboard.press('6');
  const marker=page.locator('.co-entry.current').first();
  await expect(marker).toBeVisible();
  const {width,height}=page.viewportSize()!;
  const cam=new OrthographicCamera(-1,1,1,-1,.06,150);
  frameMap(cam,width/height,grid.width,grid.depth,1,{x:0,z:0});
  // Click inside the pool face rather than the adjoining dry tile.
  const shape=grid.trace([remote,more]);
  if(!shape.ok)throw Error(shape.error);
  const landing=entrances(grid,shape.value).at(-1)!;
  const point=offset(landing.slot,sub(grid.center(landing.water),landing.slot),.18);
  const p=new Vector3(point.x,0,point.z).project(cam);
  await page.mouse.click((p.x+1)*width*.5,(1-p.y)*height*.5);
  await expect(page.locator('.co-toast')).toContainText('木梯已固定');
  await page.mouse.click((p.x+1)*width*.5,(1-p.y)*height*.5);
  await expect(page.locator('.co-toast')).toContainText('石阶已固定');
  await expect(page.locator('.co-entry').first()).toBeVisible();
  await page.screenshot({path:info.outputPath('remote.png')});
  await page.reload();await expect(page.locator('.co-level')).toHaveText('20 / 1315 升',{timeout:25000});
  await page.keyboard.press('5');await click(more);
  await expect(page.locator('.co-toast')).toContainText('再点一次');
  await click(more);await expect(page.locator('.co-level')).toHaveText('20 / 654 升');
  expect(errors).toEqual([]);
});

test('网格工坊展示同一张岛的四个步骤、顶点权重和可用梯位',async({page})=>{
  await page.goto('?mode=grid&seed=1');
  await expect(page.locator('[data-map] polygon')).toHaveCount(118);
  for(const [index,count] of [54,32,118,118].entries()) {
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
  await page.goto('?mode=grid&seed=1&step=dual');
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
