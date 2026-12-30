import {expect,test} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {OrthographicCamera,Vector3} from 'three/webgpu';
import {CoastSession,coastKey} from '../../../src/application/coastSession';
import coastData from '../../../data/coast.json' with {type:'json'};
import balance from '../../../data/balance.json' with {type:'json'};
import {frameMap} from '../../../src/adapters/renderer/coastCamera';
import {CoastSession as Square,squareKey} from '../../src/application/coastSession';
import squareData from '../../data/coast.json' with {type:'json'};
import squareBalance from '../../data/balance.json' with {type:'json'};
import {frameTerraceMap} from '../../src/adapters/renderer/terraceView';

test('离线双岛 · 搬移与斜切分别读档，M、V、9 按所在岛执行',async({page,context},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await context.setOffline(true);
  // Both journals use the same file URL and map number. Only the storage keys differ.
  const coast=new CoastSession({coast:coastData,balance},1);
  const square=new Square({coast:squareData,balance:squareBalance,layout:'square'},1);
  const {width,height}=page.viewportSize()!;
  const cam=new OrthographicCamera(-1,1,1,-1,.06,150);
  const xy=({x,z}:{x:number;z:number}):[number,number]=>{
    const p=new Vector3(x,0,z).project(cam);
    return [(p.x+1)*width/2,(1-p.y)*height/2];
  };
  const grid=coast.view.grid;
  for(let n=0;n<4;n++)expect(coast.perform({tool:'dig',tile:{i:69,j:0}}).ok).toBe(true);
  coast.setView('map');
  frameMap(cam,width/height,grid.width,grid.depth,1,
    {x:coast.position.x-grid.width*.5,z:coast.position.z-grid.depth*.512});
  const [from,to]=grid.cells.filter(({center,id})=>{
    const [x,y]=xy(center);
    return !coast.decorationError(id)&&x>width*.33&&x<width*.66&&y>height*.36&&y<height*.56;
  });
  expect(coast.perform({tool:'lamp',tile:from.id,decoration:'lamp',turn:0}).ok).toBe(true);
  await page.addInitScript(records=>{
    for(const [key,payload] of records)if(!localStorage.getItem(key))
      localStorage.setItem(key,JSON.stringify({schemaVersion:1,savedAt:new Date().toISOString(),payload}));
  },[[coastKey,coast.save()],[squareKey,square.save()]] as const);
  const key=(k:string)=>page.keyboard.press(k);
  const read=(k:string)=>page.evaluate(id=>JSON.parse(localStorage.getItem(id)!).payload,k);
  const view=(name:string)=>expect(page.locator('.co-game')).toHaveAttribute('data-view',name,{timeout:30000});
  const island=(name:string)=>expect(page.locator('.co-canvas')).toHaveAttribute('aria-label',name+'露天温泉',{timeout:30000});
  const swap=async()=>{
    await key('Escape');await page.locator('.tr-switch').click();
  };
  await page.goto(pathToFileURL(resolve('dist/onsen.html')).href+'?backend=webgl2&quality=low&view=shoulder');
  await island('潮见岛');await view('first');await key('v');await view('first');
  await key('m');await view('map');await key('v');await view('map');
  await key('9');await expect(page.locator('[data-act=move]')).toHaveAttribute('aria-pressed','true');
  await page.mouse.click(...xy(from.center));await key('q');await page.mouse.click(...xy(to.center));
  await expect(page.locator('.co-toast')).toContainText('石灯已移动');
  const moved=await read(coastKey);
  expect(moved.actions.at(-1).action).toMatchObject({tool:'move',from:from.id,tile:to.id,turn:1});
  expect((await read(squareKey)).actions).toEqual([]);
  await page.reload();await island('潮见岛');await view('first');
  await key('m');await view('map');await page.mouse.move(...xy(to.center));
  await expect(page.locator('.co-hint')).toContainText('石灯');
  await page.screenshot({path:info.outputPath('coast-moved.png')});
  await key('m');await view('first');await swap();await island('叠翠岛');await view('map');
  await key('m');await view('first');await key('v');await view('shoulder');await key('m');await view('map');
  await key('9');await expect(page.locator('[data-terrain=cut]')).toHaveAttribute('aria-pressed','true');
  frameTerraceMap(cam,width/height,square.view.grid,1,{x:0,z:0},0);
  const cut={i:8,j:4};
  await key('q');await page.mouse.click(...xy(square.view.grid.center(cut)));
  await expect(page.locator('[data-act=terrain-undo]')).toBeEnabled();
  const terrain=await read(squareKey);
  expect(terrain.actions).toMatchObject([{action:{tool:'terrain',op:'cut',tile:cut,turn:3}}]);
  await key('9');await key('g');await page.mouse.move(5,5);
  await page.screenshot({path:info.outputPath('square-cut.png')});
  await page.reload();await island('叠翠岛');await key('9');
  await expect(page.locator('[data-act=terrain-undo]')).toBeEnabled();
  await key('9');await swap();await island('潮见岛');await view('first');
  expect((await read(coastKey)).actions).toEqual(moved.actions);
  expect((await read(squareKey)).actions).toEqual(terrain.actions);
  expect(errors).toEqual([]);
});
