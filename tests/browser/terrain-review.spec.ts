import {test,expect} from '@playwright/test';
import {dualCoastKey} from '../../src/application/coastSession';

for(const backend of ['auto','webgl2'])test(backend+' · 共用角件样地可切换、整格挖建、还原且不写经营存档',async({page},info)=>{
  const errors:string[]=[],assets:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{
    if(r.status()>=400)errors.push(r.status()+' '+r.url());
    if(r.url().includes('duo_corner-lod1.glb'))assets.push(r.url());
  });
  const slot=dualCoastKey+'-1';
  await page.addInitScript(key=>{
    if(!localStorage.getItem(key))localStorage.setItem(key,'保留原岛进度');
  },slot);
  const ui=page.locator('.co-game'),canvas=page.locator('.co-canvas');
  const review=page.getByRole('region',{name:'地形验收'});
  await page.goto('?preview=terrain&seed=1&backend='+backend);
  await expect(review).toHaveAttribute('data-site','24',{timeout:30000});
  await expect(ui).toHaveAttribute('data-view','map');
  await expect(ui).toHaveAttribute('data-grid','pole-aware');
  await expect(canvas).toHaveAttribute('data-grid','off');
  const actual=await canvas.evaluate(el=>{
    const c=el as HTMLCanvasElement;
    if(c.getContext('webgl2'))return 'webgl2';
    const gpu=c.getContext('webgpu');
    if(gpu&&'getConfiguration' in gpu&&typeof gpu.getConfiguration==='function'&&gpu.getConfiguration()?.device)return 'webgpu';
    throw Error('无图形上下文');
  });
  console.log('样地实际后端',backend,actual);
  if(backend==='webgl2')expect(actual).toBe('webgl2');
  await expect(ui).toHaveAttribute('data-backend',actual);
  const {width,height}=page.viewportSize()!;
  const center=()=>page.mouse.click(width*.5,height*.5);
  for(const [id,count] of [[24,4],[11,3],[12,5],[291,0],[64,0]]){
    await review.locator('button[data-site="'+id+'"]').click();
    await expect(review.locator('output')).toContainText('P'+id);
    if(count)await expect(review.locator('output')).toContainText(count+' 件');
    await page.mouse.move(width-1,1);
    await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    await page.screenshot({path:info.outputPath('corner-'+id+'.png')});
    if(count){
      const pieces=review.getByRole('button',{name:'分件着色'});
      await pieces.click();
      await expect(pieces).toHaveAttribute('aria-pressed','true');
      await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
      await page.screenshot({path:info.outputPath('pieces-'+id+'.png')});
      await pieces.click();
      await expect(pieces).toHaveAttribute('aria-pressed','false');
      await page.keyboard.press('1');await center();
      await expect(page.locator('.co-toast')).toContainText('0.25 米');
    }
  }
  expect(assets).toHaveLength(1);
  await page.keyboard.press('g');
  await expect(canvas).toHaveAttribute('data-grid','dual');
  await review.locator('[data-site="12"]').click();
  await review.getByRole('button',{name:'还原样地'}).click();
  await page.waitForURL(/site=12/);
  await expect(review).toHaveAttribute('data-site','12',{timeout:30000});
  await expect(canvas).toHaveAttribute('data-grid','off');
  await page.keyboard.press('7');
  await page.locator('[data-decoration="lamp"]').click();
  await center();
  await expect(page.locator('.co-toast')).toContainText('已安放');
  await page.keyboard.press('1');await center();
  await expect(page.locator('.co-toast')).toContainText('已有路或装饰');
  expect(await page.evaluate(k=>localStorage.getItem(k),slot)).toBe('保留原岛进度');
  expect(errors).toEqual([]);
});
