import {expect,test,type Page} from './guarded';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {OrthographicCamera,Vector3} from 'three/webgpu';
import {frameMap,mapHome} from '../../src/adapters/renderer/coastCamera';
import {aim} from '../../src/app/coastField';
import {approach,CoastSession,dualCoastKey,type CoastSave} from '../../src/application/coastSession';
import {proposeRoad} from '../../src/domain/coast';
import {baseY,surfaceY} from '../../src/domain/coastElevation';
import {gap,mid,offset,standingPoint,sub} from '../../src/domain/quadGrid';
import {passageKey} from '../../src/domain/sluice';
import {defaultLens,lookRate} from '../../src/ports/coastLens';
import coast from '../../data/coast.json' with {type:'json'};
import balance from '../../data/balance.json' with {type:'json'};
import careUpgrade from '../../data/maintenance.json' with {type:'json'};

test.use({screenshot:'off'});
const config={coast:{...coast,grid:{...coast.grid,quality:'pole-aware-v1'}},balance,careUpgrade} as const;
const slot=dualCoastKey+'-1';
const file=pathToFileURL(resolve(process.env.BOR_LOCAL_HTML==='1'?'本地交付/海雾汤庭.html':'dist/onsen.html')).href;
const paint=(page:Page)=>page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
const saved=(page:Page)=>page.evaluate<CoastSave,string>(k=>JSON.parse(localStorage.getItem(k)!).payload,slot);
const replay=async(page:Page)=>CoastSession.restore(config,await saved(page));

// 从前台按可走路径移动，只存位置。第一次揭草、后续铲土与经营操作都留给页面。
function startOnGrass(){
  const s=new CoastSession({...config,surveyMode:true},1);
  s.setView('first');
  const heat=s.view.grid.cells[s.view.field!.shallow.hotStone].id;
  const path=approach(s.view,s.position,heat,s.reach)!;
  expect(path.length).toBeGreaterThan(0);
  for(const end of path){
    const start=s.position,n=Math.ceil(gap(start,end)/.075);
    for(let i=1;i<=n;i++){
      const p=offset(start,sub(end,start),i/n);
      if(!s.move(p.x,p.z))throw Error('从前台走向热石时受阻');
    }
  }
  expect(s.save().actions).toHaveLength(0);
  return s;
}

async function projection(page:Page){
  const {view,position}=await replay(page),{grid}=view;
  const {width,height}=page.viewportSize()!,camera=new OrthographicCamera(-1,1,1,-1,.06,150);
  const pan=mapHome(grid.width,grid.depth,position,surfaceY(view,grid.at(position),position),true);
  frameMap(camera,width/height,grid.width,grid.depth,1,pan,true);
  return (id:number,side?:number):[number,number]=>{
    const q=grid.cells[id],center=standingPoint(q);
    const edge=side===undefined?undefined:mid(q.points[side],q.points[(side+1)%q.points.length]);
    const p=edge?mid(edge,mid(edge,center)):center;
    const t=new Vector3(p.x,baseY(view,q.id),p.z).project(camera);
    return [width*(1+t.x)/2,height*(1-t.y)/2];
  };
}

for(const backend of ['webgpu','webgl2'])for(const early of [true,false])
test(backend+' · 远池首单、架桥装闸、研究寻龙尺开深泉 · '+(early?'研究前':'双泉后')+'启用水务',async({page,context},info)=>{
  test.setTimeout(360000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await context.setOffline(true);
  const start=startOnGrass(),{grid}=start.view,shallow=start.view.field!.shallow;
  await page.addInitScript(({key,payload})=>{
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({schemaVersion:1,savedAt:new Date().toISOString(),payload}));
  },{key:slot,payload:start.save()});
  const key=(s:string)=>page.keyboard.press(s);
  const game=page.locator('.co-game');
  const check=(k:string,v:string|number|boolean,timeout=20000)=>expect(game).toHaveAttribute('data-'+k,String(v),{timeout});
  const book=game.locator('.wu-book');
  const backup=()=>page.evaluate<CoastSave,string>(k=>JSON.parse(localStorage.getItem(k)!).payload,slot+'-before-waterworks-1');
  const commission=async()=>{
    await check('waterworks',false);
    await key('p');
    await book.locator('[data-book=commission]').click();
    await check('waterworks',true);
    const old=await backup(),current=await saved(page);
    expect(old.surveyMode).toBe(true);
    expect(old.fieldLook).toBeDefined();
    expect(current.fieldLook).toEqual(old.fieldLook);
    expect(current.channelPlan).toEqual(old.channelPlan);
    expect(current.actions.slice(0,-1)).toEqual(old.actions);
    expect(current.actions.at(-1)?.action).toMatchObject({tool:'project',order:{kind:'commission'}});
    const a=CoastSession.restore(config,old).view,b=CoastSession.restore(config,current).view;
    expect(b.money.cashMon).toBe(a.money.cashMon);
    expect(b.pools[0].volume).toBe(a.pools[0].volume);
    expect(b.field!.points).toBe(early?1:0);
    expect(b.supply!.wells.map(w=>w.id)).toEqual(a.waterway!.sources.map(s=>s.id));
    await expect(book.locator('select[name=well] option')).toHaveCount(early?1:2);
    await expect(book.locator('[data-book=filter]')).toBeDisabled();
    await book.locator('nav [data-book=tab-spring]').click();
    const deep=book.locator('[data-book=well-ember]');
    if(early)await expect(deep).toBeDisabled();
    else await expect(deep).toBeEnabled();
    await page.screenshot({path:info.outputPath('waterworks.png')});
    await book.locator('[data-book=close]').click();
    await page.reload();await check('waterworks',true,45000);
    await check('survey-points',early?1:0);
    return old;
  };
  const walk=async()=>{
    await key('r');await key('e');await paint(page);
    await check('survey-moving',false);
    await key('r');await check('survey-reach',true);
  };
  const open=async(deep:boolean)=>{
    const site=deep?(await replay(page)).view.field!.deep!:shallow;
    if(deep){
      await walk();await key('f');
      await check('survey-count',0);
      expect((await replay(page)).view.field!.partial).toBe(site.hotStone);
    }
    for(let i=deep?0:1;i<site.total;i++){
      await walk();await key('f');await check('survey-count',i+1);
    }
    await check('survey-stage','choose');
    const caps=game.locator('button[data-cap]'),note=deep?'赤晶 · 高涌':'暖土内 · 水痕连通';
    await expect(caps).toHaveCount(3);
    const match=game.locator('button[data-evidence="'+note+'"]');
    await expect(match).toBeVisible();
    await expect(match).toContainText(note);
    for(let i=0;i<3&&await match.getAttribute('aria-pressed')!=='true';i++)await key('Tab');
    await expect(match).toHaveAttribute('aria-pressed','true');
    await walk();
    if(!deep){
      await key('x');await expect(match).toHaveAttribute('data-excluded','true');
      await key('x');await expect(match).toHaveAttribute('data-excluded','false');
    }
    await key('f');
    await expect(match).toHaveAttribute('data-marked','true');
    await key('Enter');await check('survey-stage','opening');
    for(let i=0;i<3;i++){await key('r');await key('f');}
    await check('survey-stage','flowing');
    await check('survey-source',deep?2:1);
  };

  await page.goto(file+'?seed=1&quality=low'+(backend==='webgl2'?'&backend=webgl2':''));
  await check('backend',backend,45000);
  await check('view','first');await check('survey-stage','dig');
  await check('survey-count',0);await check('survey-points',0);
  const actual=await page.locator('.co-canvas').evaluate(el=>{
    const canvas=el as HTMLCanvasElement;
    if(canvas.getContext('webgl2'))return 'webgl2';
    const gpu=canvas.getContext('webgpu');
    if(gpu&&'getConfiguration' in gpu&&typeof gpu.getConfiguration==='function'&&gpu.getConfiguration()?.device)return 'webgpu';
  });
  expect(actual).toBe(backend);
  await key('1');
  const {width,height}=page.viewportSize()!,heat=grid.cells[shallow.hotStone],pos=start.position;
  const target=aim(pos,heat.center,defaultLens.eye+surfaceY(start.view,grid.at(pos),pos)-baseY(start.view,heat.id));
  const angle=target.yaw-Number(await game.getAttribute('data-yaw')),rate=lookRate(defaultLens.look);
  const dx=Math.atan2(Math.sin(angle),Math.cos(angle))/rate,dy=(Number(await game.getAttribute('data-pitch'))-target.pitch)/rate;
  await page.mouse.move(width/2-dx/2,height/2-dy/2);
  await key('r');await check('look','locked');await check('survey-reach',false);
  await page.mouse.move(width/2+dx/2,height/2+dy/2,{steps:4});
  await check('sight',shallow.hotStone);
  await key('f');await check('survey-count',1);
  await open(false);
  await check('survey-points',1);await check('survey-unlocked',false);
  await expect(page.locator('.co-title')).toHaveText('砌第一座汤池');
  const opened=await saved(page),source=(await replay(page)).view.source!;
  expect(opened.surveyMode).toBe(true);
  await page.reload();await check('survey-points',1,45000);await check('survey-unlocked',false);

  // 用沟线给独立的远池选址，再回第一人称实际挖两铲。等待浅泉自然蓄水。
  const bath=143;
  await key('m');await check('view','map');
  for(let n=0;n<2;n++)await page.getByRole('button',{name:'切换倍速'}).click();
  await key('n');await page.mouse.click(...(await projection(page))(bath));await check('planned',1);
  await key('m');await check('view','first');
  await walk();await check('sight',bath);await key('f');await check('planned',0);await key('f');
  expect((await replay(page)).view.holes.find(h=>h.i===bath)?.height).toBe(-.5);
  await key('m');await key('2');await page.mouse.click(...(await projection(page))(bath));
  await expect(page.locator('.co-level')).toHaveText(/^0 \/ /);
  await key('m');await key('3');await walk();await check('sight',source.i);
  await expect(page.locator('.co-hint')).toContainText('取水 '+start.view.bucketCapacity+' 升',{timeout:90000});
  await key('f');
  const carrying=(await replay(page)).view;
  expect(carrying.bucket).toBe(carrying.bucketCapacity);
  expect(carrying.bucketTemperatureC).toBe(carrying.field!.shallow.temperatureC);
  await walk();await check('sight',bath);await key('f');
  const filled=(await replay(page)).view;
  expect(filled.bucket).toBe(0);
  expect(filled.pools[0].volume).toBeGreaterThanOrEqual(filled.pools[0].minimum);
  const route=proposeRoad(filled,filled.pools[0]);
  await key('m');await key('4');
  const xy=await projection(page);
  for(const t of route.slice(1))await page.mouse.click(...xy(t.i));
  expect((await replay(page)).view.pools[0].route).toEqual(route);
  await expect(page.locator('.co-money')).not.toHaveText(String(filled.money.cashMon),{timeout:60000});
  expect((await replay(page)).view.paid).toBeGreaterThan(0);

  await key('j');await page.mouse.move(...xy(34));await page.mouse.down();
  await page.mouse.move(...xy(266));await paint(page);await page.mouse.up();
  const side=grid.cell(source).sides.findIndex(t=>t?.i===311);
  await key('k');await page.mouse.click(...xy(source.i,side));
  await page.reload();await check('survey-source',1,45000);
  const restored=(await replay(page)).view;
  expect(restored.paid).toBeGreaterThan(0);
  expect(restored.bridges!.tiles.find(t=>t.id===268)?.kind).toBe('span');
  expect(restored.waterway!.edges.find(e=>e.key===passageKey(source.i,311))?.setting).toBe('half');

  const original=early?await commission():undefined;
  await key('y');await check('survey-points',0);await check('survey-unlocked',true);await check('survey-stage','search');
  const rod=game.locator('button[data-act=survey-rod]');
  await expect(rod).toHaveAttribute('aria-pressed','true');
  await key('q');await expect(rod).toHaveAttribute('aria-pressed','false');
  await key('q');await expect(rod).toHaveAttribute('aria-pressed','true');
  await key('r');await page.keyboard.down('w');
  try{await check('survey-locked',true,30000);}finally{await page.keyboard.up('w');}
  await key('f');await check('survey-stage','dig');
  await open(true);
  await page.reload();await check('survey-source',2,45000);
  if(!early)await commission();
  else expect(await backup()).toEqual(original);
  const end=(await replay(page)).view;
  expect(end.waterway!.sources).toHaveLength(2);
  expect(end.supply!.wells.map(w=>w.id)).toEqual(end.waterway!.sources.map(s=>s.id));
  expect(end.rechargePerTick).toBe(46);
  expect(end.waterway!.edges.find(e=>e.key===passageKey(source.i,311))?.setting).toBe('half');
  await key('p');
  await expect(book.locator('select[name=well] option')).toHaveCount(2);
  await book.locator('select[name=well]').selectOption(String(end.supply!.wells[1].id));
  await expect(book).toContainText('每步回储 16 升');
  expect(end.pools[0].route).toEqual(route);
  expect(end.money.cashMon).toBeGreaterThan(filled.money.cashMon);
  expect(errors).toEqual([]);
});
