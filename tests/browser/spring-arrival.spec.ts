import {test,expect} from './guarded';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {CoastSession,dualCoastKey,type CoastSave} from '../../src/application/coastSession';
import {lookRate,defaultLens} from '../../src/ports/coastLens';
import coast from '../../data/coast.json' with {type:'json'};
import balance from '../../data/balance.json' with {type:'json'};

const config={balance,coast:{...coast,grid:{...coast.grid,quality:'pole-aware-v1' as const}},surveyMode:true};
const local=process.env.BOR_LOCAL_HTML==='1';

for(const backend of ['webgpu','webgl2'])test(backend+' · 前台徒步找热石，第一铲后才有引导，读档保留原坑',async({page},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
  if(local){
    await page.context().setOffline(true);
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  }
  const model=new CoastSession(config,1),{grid,field}=model.view;
  const hot=grid.cells[field!.shallow.hotStone],point=hot.center;
  const url=local?pathToFileURL(resolve('本地交付/海雾汤庭.html')).href:'./';
  const ui=page.locator('.co-game');
  const key=(k:string)=>page.keyboard.press(k);
  const get=(k:string)=>ui.getAttribute('data-'+k).then(Number);
  const check=(k:string,value:string|number)=>expect(ui).toHaveAttribute('data-'+k,String(value),{timeout:16000});
  const save=()=>page.evaluate<CoastSave,string>(key=>JSON.parse(localStorage.getItem(key)!).payload,dualCoastKey+'-1');
  const frame=()=>page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const inspect=async(label:string)=>{
    if(process.env.BOR_SPRING_SHOTS==='1')await page.screenshot({path:info.outputPath(label+'.png')});
  };
  await page.goto(url+'?seed=1'+(backend==='webgl2'?'&backend=webgl2&quality=low':''));
  await expect(ui).toHaveAttribute('data-backend',backend,{timeout:45000});
  const actual=await page.locator('.co-canvas').evaluate(e=>(e as HTMLCanvasElement).getContext('webgl2')?'webgl2':'webgpu');
  console.log('前台找热石',backend,actual,local?'离线':'网页');
  expect(actual).toBe(backend);
  await check('survey-stage','dig');
  await check('survey-source',0);
  await check('survey-count',0);
  await expect(page.locator('.co-instruction')).toContainText('热石');
  await expect(page.locator('.co-waypoint')).toBeHidden();
  const start=(await save()).position;
  expect(start.x).toBeCloseTo(model.position.x,8);
  expect(start.z).toBeCloseTo(model.position.z,8);
  expect(model.tooFar(hot.id)).toBe(true);
  await inspect('front');
  await key('m');await check('view','map');
  await expect(page.locator('.co-source:visible')).toHaveCount(0);
  await key('f');await key('y');await key('m');await check('view','first');
  await key('r');await key('e');await frame();
  await check('survey-moving','false');
  expect((await save()).actions).toEqual([]);
  expect(await get('x')).toBeCloseTo(model.position.x,3);
  expect(await get('z')).toBeCloseTo(model.position.z,3);

  // A real walk from the station on island 1. No game input is drafted
  // from hidden page state, and the test never writes to the save.
  let mx=660,my=370;
  await page.keyboard.down('Alt');
  await page.mouse.move(mx,my);
  await page.keyboard.up('Alt');
  const face=async()=>{
    const x=await get('x'),z=await get('z'),yaw=await get('yaw'),pitch=await get('pitch');
    const angle=Math.atan2(point.x-x,z-point.z)-yaw;
    const tilt=-Math.atan2(defaultLens.eye-.03,Math.hypot(point.x-x,point.z-z));
    mx+=Math.round(Math.atan2(Math.sin(angle),Math.cos(angle))/lookRate(defaultLens.look));
    my+=Math.round((pitch-tilt)/lookRate(defaultLens.look));
    await page.mouse.move(mx,my);await frame();
  };
  await face();
  await page.keyboard.down('w');
  try{
    await page.waitForFunction(z=>Number(document.querySelector<HTMLElement>('.co-game')?.dataset.z)>z,point.z-2.13,{timeout:13000});
  }finally{await page.keyboard.up('w');}
  await frame();await face();
  await check('sight',hot.id.i);
  await expect(page.locator('.co-hint')).toContainText('热石');
  await inspect('stone');
  await key('f');await check('survey-count',1);
  expect((await save()).actions.at(-1)?.action).toMatchObject({tool:'dig',tile:hot.id,survey:{type:'reveal',id:hot.id.i}});
  await expect(page.locator('.co-waypoint')).toBeVisible();
  await page.reload();
  await expect(ui).toHaveAttribute('data-survey-count','1',{timeout:45000});
  const resumed=CoastSession.restore(config,await save());
  expect(resumed.view.holes.find(h=>h.i===hot.id.i)?.height).toBe(-.25);
  expect(resumed.view.arrived).toBe(0);
  await key('r');await key('e');await frame();await check('survey-moving','false');
  await key('r');await key('f');await check('survey-count',2);
  await inspect('first-edge');
  expect(errors).toEqual([]);
});

test('原岛可另开探泉经营，两个进度分别续玩，不覆盖原有单泉',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const slot=dualCoastKey+'-1';
  const old=new CoastSession({...config,surveyMode:false},1);
  const tile=old.view.grid.cells[268].id;
  for(let i=0;i<4;i++)expect(old.perform({tool:'dig',tile}).ok).toBe(true);
  await page.addInitScript(({slot,payload})=>{
    if(!localStorage.getItem(slot))localStorage.setItem(slot,JSON.stringify({
      schemaVersion:1,savedAt:new Date().toISOString(),payload,
    }));
  },{slot,payload:old.save()});
  const ui=page.locator('.co-game');
  const read=(key:string)=>page.evaluate<CoastSave,string>(k=>JSON.parse(localStorage.getItem(k)!).payload,key);
  const url=(local?pathToFileURL(resolve('本地交付/海雾汤庭.html')).href:'./')+'?seed=1&backend=webgl2&quality=low';
  if(local)await page.context().setOffline(true);
  const switchTo=async(label:string)=>{
    await page.locator('[data-act="menu"]').click();
    const button=page.getByRole('button',{name:label,exact:true});
    await expect(button).toBeVisible();
    await Promise.all([page.waitForEvent('domcontentloaded',{timeout:45000}),button.click()]);
    await expect(ui).toHaveAttribute('data-view','first',{timeout:45000});
  };
  await page.goto(url);
  await expect(page.locator('.co-title')).toHaveText('砌第一座汤池',{timeout:45000});
  await switchTo('另开探泉经营');
  await expect(ui).toHaveAttribute('data-survey-count','0');
  await expect(ui).toHaveAttribute('data-survey-source','0');
  await expect(page.locator('.co-title')).toHaveText('寻找泉眼');
  const current=slot+'-springs';
  expect((await read(current)).surveyMode).toBe(true);
  expect((await read(slot)).actions).toEqual(old.save().actions);
  await switchTo('回到原岛');
  await expect(page.locator('.co-title')).toHaveText('砌第一座汤池');
  expect(CoastSession.restore(config,await read(slot)).view.source).toEqual(tile);
  await switchTo('继续探泉经营');
  await expect(ui).toHaveAttribute('data-survey-count','0');
  await page.goto(url);
  await expect(ui).toHaveAttribute('data-survey-count','0',{timeout:45000});
  expect((await read(slot)).actions).toEqual(old.save().actions);
  expect(errors).toEqual([]);
});
