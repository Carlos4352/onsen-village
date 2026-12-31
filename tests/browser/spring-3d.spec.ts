import {expect,test,type Page} from './guarded';
import {coastKey,dualCoastKey} from '../../src/application/coastSession';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const local=process.env.BOR_LOCAL_HTML==='1';
const field=(page:Page)=>page.locator('[aria-label="探泉现场"]');
const capture=process.env.BOR_SPRING_SHOTS==='1';
const paint=(page:Page,settleMs=0)=>page.evaluate(delay=>new Promise<void>(done=>{
  const until=performance.now()+delay;
  function frame(time:number){
    if(time<until)requestAnimationFrame(frame);
    else requestAnimationFrame(()=>done());
  }
  requestAnimationFrame(frame);
}),settleMs);

function controls(page:Page){
  const hud=field(page),key=(code:string)=>page.keyboard.press(code);
  const check=async(name:string,value:string|number,timeout=8000)=>
    expect(hud).toHaveAttribute('data-'+name,String(value),{timeout});
  const walk=async()=>{
    await key('r');await key('e');
    await paint(page); // Walking state is published on the next frame.
    await check('moving','false',20000);
    await key('r');await paint(page);
    await check('reach','true');
  };
  return {hud,key,check,walk};
}

async function backendOf(page:Page){
  return page.locator('canvas').first().evaluate(el=>{
    const canvas=el as HTMLCanvasElement;
    if(canvas.getContext('webgl2'))return 'webgl2';
    const gpu=canvas.getContext('webgpu');
    if(gpu&&'getConfiguration' in gpu&&typeof gpu.getConfiguration==='function'&&gpu.getConfiguration()?.device)return 'webgpu';
    throw Error('3D 探泉画布未初始化');
  });
}

// Use only public HUD observations and the same movement, aim, mark and dig actions as a player.
for(const backend of ['auto','webgl2'])test(backend+' · 站姿辨认两眼泉、手动揭土定眼、解锁寻龙尺和深层探测',async({page,context},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
  page.on('requestfailed',r=>errors.push(r.url()+' '+r.failure()?.errorText));
  if(local){
    await context.setOffline(true);
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  }

  const url=local?pathToFileURL(resolve('本地交付/探泉实地试玩.html')).href+'?seed=1':'?preview=spring3d&seed=1';
  await page.goto(url+(backend==='webgl2'?'&backend=webgl2&quality=low':''));
  const {hud,key,check,walk}=controls(page);
  await check('stage','dig',45000);
  const actual=await backendOf(page);
  console.log('探泉实际后端',actual,local?'离线':'预览');
  if(backend==='webgl2')expect(actual).toBe('webgl2');
  if(backend==='auto'&&process.env.SPRING_REQUIRE_WEBGPU==='1')expect(actual).toBe('webgpu');
  await check('backend',actual);
  await check('mode','first');
  await check('spring','shallow');
  await check('tool','dig');
  const lens=async()=>{
    await check('eye','1.48');await check('fov','64');
  };
  const pins=hud.locator('.sf-world > :visible');
  const shot=async(name:string)=>{
    // Let the shovel and eye height settle before taking the optional review photos.
    await paint(page,capture?700:0);
    if(await hud.getAttribute('data-mode')==='first')await expect(pins).toHaveCount(0);
    const path=capture?resolve('本地交付/验收','探泉-'+backend,name+'.png'):info.outputPath(name+'.png');
    await page.screenshot({path});
  };
  const state=()=>hud.evaluate(el=>{
    const {mode,stage,spring,tool,count,partial,marked,strokes,eye,fov}=(el as HTMLElement).dataset;
    return {mode,stage,spring,tool,count,partial,marked,strokes,eye,fov};
  });
  const cleanView=async(name:string)=>{
    const task=hud.locator('.sf-task'),cross=hud.locator('.sf-cross');
    await check('mode','first');
    await expect(task).toBeVisible();await expect(cross).toBeVisible();
    await expect(pins).toHaveCount(0);
    const before=await state();
    await key('h');await check('clean','true');await paint(page);
    await expect(task).toBeHidden();await expect(cross).toBeHidden();
    await expect(hud.locator('nav:visible,.sf-bottom:visible,.sf-look:visible,.sf-caps:visible,.sf-rod:visible')).toHaveCount(0);
    await expect(page.locator('canvas').first()).toBeVisible();
    expect(await state()).toEqual(before);
    if(capture)await shot('clean-'+name);
    await key('h');await paint(page);
    await expect(hud).not.toHaveAttribute('data-clean','true');
    await expect(task).toBeVisible();await expect(cross).toBeVisible();
    expect(await state()).toEqual(before);
  };
  const mapCheck=async()=>{
    await key('m');await check('mode','map');
    await key('f');await paint(page);await check('count',0);
    await key('m');await check('mode','first');await paint(page);await lens();
  };
  const dig=async(deep:boolean)=>{
    await check('stage','dig');
    await check('count',0);
    const photographed=new Set<string>();
    for(let i=1;i<=9;i++){
      await walk();
      await check('count',i-1);
      if(deep&&i===1){
        await key('f');
        await check('partial','true');
        await check('count',0);
        await shot('deep-soil');
        await key('r');
      }
      await key('f');
      await check('count',i);
      await expect(pins).toHaveCount(0);
      if(capture&&!deep&&i<9){
        const message=await hud.locator('[role="status"]').textContent()??'';
        const scene=/露出[松竹石]盖/.test(message)?'first-cap':message.includes('干土')?'dry-gap':
          message.includes('水痕')?'water-trace':undefined;
        if(scene&&!photographed.has(scene)){
          await cleanView(scene);
          photographed.add(scene);
        }
      }
      if(i===1){
        await lens();
        await shot(deep?'deep-first':'shallow-first');
      }
      if(i<9)await check('stage','dig');
    }
    await check('stage','choose');await lens();
  };
  const choose=async(deep:boolean)=>{
    const caps=page.getByRole('button',{name:/^查看[松竹石]盖$/});
    await expect(caps).toHaveCount(3);
    const prints=caps.locator('canvas');
    await expect(prints).toHaveCount(3);
    for(const print of await prints.all())await expect(print).toBeVisible();
    const a=page.locator(deep?'[data-evidence*="赤晶"]':'[data-evidence*="暖土内"]');
    const b=page.locator(deep?'[data-evidence*="高涌"]':'[data-evidence*="水痕连通"]');
    await expect(caps.and(a)).toHaveCount(2);await expect(caps.and(b)).toHaveCount(2);
    if(!deep){
      const clues=await caps.evaluateAll(buttons=>buttons.map(b=>b.getAttribute('data-evidence')));
      expect(clues.sort()).toEqual(['暖土内 · 水痕连通','暖土内 · 水痕中断','暖土外 · 水痕连通'].sort());
    }
    const match=caps.and(a).and(b);
    await expect(match).toHaveCount(1);
    const label=await match.getAttribute('aria-label');
    expect(label).toMatch(/^查看[松竹石]盖$/);
    const cap=label!.slice(2,3);
    await shot(deep?'deep-caps':'shallow-caps');
    if(!deep){
      await cleanView('shallow-caps');
      await expect(caps).toHaveCount(3);
      if(capture)for(let n=1;n<=3;n++){
        await key(String(n));
        await expect(caps.nth(n-1)).toHaveAttribute('data-active','true');
        await walk();await check('marked','');await check('stage','choose');
        await cleanView('cap-'+n);
      }
    }
    await match.click();
    await walk();
    await check('stage','choose');
    await key('f');await check('marked',cap);
    await check('stage','choose');await lens();
    await shot(deep?'deep-mark':'shallow-mark');
    await key('Enter');await check('stage','opening');
    await check('strokes',0);
    for(let i=1;i<=3;i++){
      await key('r');await key('f');
      if(i<3){await check('strokes',i);await check('stage','opening');}
      if(i===2)await shot(deep?'deep-creek':'shallow-creek');
    }
    await check('stage','flowing');await lens();
    await shot(deep?'deep-open':'shallow-open');
  };

  await lens();await shot('start');
  await mapCheck();
  await check('reach','true');
  await walk();await shot('hot-stone');await cleanView('hot-stone');
  await dig(false);await choose(false);
  await key('t');
  const unlock=page.getByRole('button',{name:/解锁寻龙尺/});
  await expect(unlock).toBeEnabled();await shot('tech');
  await unlock.click();
  await check('stage','search');await check('tool','rod');
  await key('r');await paint(page);await shot('rod');
  await check('turn','ahead');
  const startStrength=Number(await hud.getAttribute('data-strength'));
  expect(startStrength).toBeGreaterThan(0);
  await key('e');await paint(page);await check('moving','false');
  await key('f');await paint(page);await check('stage','search');
  // The rod can point the way. Walk manually until its public lock signal appears.
  await key('r');
  await page.keyboard.down('w');
  try{
    await page.waitForFunction(()=>document.querySelector('[aria-label="探泉现场"]')?.getAttribute('data-turn')==='locked',
      undefined,{timeout:15000,polling:'raf'});
  }finally{await page.keyboard.up('w');}
  await check('turn','locked');
  expect(Number(await hud.getAttribute('data-strength'))).toBeGreaterThan(startStrength);
  await shot('rod-locked');
  await key('f');await check('spring','deep');await check('tool','dig');
  await mapCheck();
  await dig(true);await choose(true);
  await key('m');await check('mode','map');await expect(pins.first()).toBeVisible();
  await shot('both-springs');
  await key('m');await check('mode','first');await lens();
  expect(errors).toEqual([]);
});

test('入口 · 地图禁工，回填复挖、确认前换签、失误补救和研究点留存',async({page,context},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await context.setOffline(true);
  await page.setViewportSize({width:1280,height:720});
  const launcher=pathToFileURL(resolve(local?'开始游戏.html':'dist/开始游戏.html')).href;
  await page.goto(launcher+'?backend=webgl2&quality=low');
  const menu=page.getByRole('navigation',{name:'选择试玩场景'});
  await expect(menu.getByRole('link')).toHaveCount(9);
  const link=menu.getByRole('link',{name:'探泉实地试玩'});
  await expect(link).toBeInViewport();
  const saves=()=>page.evaluate(keys=>keys.map(k=>localStorage.getItem(k)),[coastKey,dualCoastKey]);
  const original=await saves();
  await link.click();
  const {hud,key,check,walk}=controls(page);
  await check('stage','dig',45000);
  expect(await backendOf(page)).toBe('webgl2');
  expect(await saves()).toEqual(original);
  const research=async(points:number)=>{
    await key('t');
    const tech=page.getByRole('dialog',{name:'探泉科技树'});
    await expect(tech.getByText(points+' 点研究点',{exact:true})).toBeVisible();
    const learn=tech.getByRole('button',{name:/解锁寻龙尺/});
    if(points===0)await expect(learn).toBeDisabled();
    else await expect(learn).toBeEnabled();
    await key('Escape');await expect(tech).toBeHidden();
    await check('tool','dig');await check('spring','shallow');
  };

  await research(0);
  await key('r');await check('reach','true');
  await page.keyboard.down('s');
  try{await check('reach','false');}finally{await page.keyboard.up('s');}
  await key('r');await key('f');await paint(page);await check('count',0);
  for(let i=1;i<=9;i++){
    await walk();await check('count',i-1);await key('f');await check('count',i);
  }
  const cap=(clue:string)=>hud.getByRole('button',{name:/^查看[松竹石]盖$/})
    .and(page.locator('[data-evidence="'+clue+'"]'));
  const correct=cap('暖土内 · 水痕连通'),broken=cap('暖土内 · 水痕中断');
  const mark=async(button:ReturnType<typeof cap>)=>{
    await button.click();await walk();await key('f');
    await expect(button).toHaveAttribute('data-signed','true');
    await check('stage','choose');await check('strokes',0);
  };
  await mark(correct);
  const signed=await hud.getAttribute('data-marked');
  expect(signed).toMatch(/^[松竹石]$/);
  await key('m');await check('mode','map');
  await key('b');await key('Enter');await paint(page);
  await check('stage','choose');await check('count',9);await check('marked',signed!);
  await key('m');await check('mode','first');
  await key('r');await key('b');
  await check('count',8);await check('stage','dig');await check('marked','');
  await walk();await key('f');await check('count',9);await check('stage','choose');
  await mark(correct);
  await mark(broken);
  await expect(correct).toHaveAttribute('data-signed','false');
  await key('Enter');
  await expect(hud.getByRole('status')).toContainText('水痕在中途断了');
  await check('marked','');await check('stage','choose');await check('count',9);
  await page.screenshot({path:info.outputPath('wrong-cap.png')});
  await mark(correct);await key('Enter');await check('stage','opening');
  for(let i=0;i<3;i++){
    await check('strokes',i);await key('r');await key('f');
  }
  await check('stage','flowing');
  await research(1);await research(1);
  await check('stage','flowing');
  expect(await saves()).toEqual(original);
  await page.goBack();await expect(menu).toBeVisible();
  expect(await saves()).toEqual(original);
  expect(errors).toEqual([]);
});
