import {expect,test,type Page} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const file=(name:string)=>pathToFileURL(resolve(name)).href;
const local=process.env.BOR_LOCAL_HTML==='1';
const demo=()=>file(local?'本地交付/围岩探泉.html':'dist/spring.html');

async function offline(page:Page) {
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await page.context().setOffline(true);
  return errors;
}

test('对照用的三案推演仍可独立打开、浅探和切换题目',async({page})=>{
  const errors=await offline(page);
  await page.goto(file('docs/gameplay/spring-discovery/prototype.html'));
  await expect(page.locator('#title')).toHaveText('追热脉');
  await page.locator('#siteB2').click();
  await expect(page.locator('#ledger')).toContainText('B2');
  await page.locator('#siteA2').click();
  await page.locator('#dig').click();
  await page.locator('#siteA1').click();
  await expect(page.locator('#finding')).toBeVisible();
  for(const i of [1,2,0]){
    await page.locator('.method').nth(i).click();
    await expect(page.locator('.method').nth(i)).toHaveAttribute('aria-pressed','true');
  }
  await page.locator('#change').click();
  await expect(page.locator('#area')).toContainText('枫湾');
  expect(errors).toEqual([]);
});

test('围岩探泉离线首局可改签、回填、纠错，三铲开泉后可看拓印与入海路',async({page},info)=>{
  const errors=await offline(page);
  await page.goto(file(local?'开始游戏.html':'dist/开始游戏.html'));
  await page.getByRole('link',{name:'围岩探泉'}).click();
  await expect(page).toHaveURL(demo());
  const stage=(name:string)=>page.locator('[data-stage="'+name+'"]').first();
  const action=(name:string)=>page.locator('button[data-action="'+name+'"]').first();
  const spot=(name:string,id:number)=>page.locator('#board [data-action="'+name+'"][data-id="'+id+'"]').first();
  const shot=(label:string)=>page.screenshot({path:info.outputPath(label+'.png'),animations:'disabled'});
  await expect(stage('dig')).toBeVisible();
  await expect(page.locator('#board [data-action="mark"]')).toHaveCount(0);
  await shot('hot-stone');
  const reveal=async(id:number)=>spot('reveal',id).click();
  await reveal(183);
  await expect(page.locator('#drawing use[href="#map-stone"]')).toBeVisible();
  await expect(page.locator('.stone-marker')).toHaveCount(0);
  await shot('white-seams');
  await reveal(181);
  await action('fillMode').click();
  await spot('fill',181).click();
  if(await action('fillMode').filter({hasText:'收起'}).count())await action('fillMode').click();
  for(const id of [181,182,46,91,311,184,268])await reveal(id);
  await expect(stage('dig')).toBeVisible();
  await expect(action('confirm')).toHaveCount(0);
  await shot('one-gap');
  await reveal(45);
  await expect(stage('choose')).toBeVisible();
  await expect(action('confirm')).toBeDisabled();
  await spot('mark',182).click();
  await spot('mark',183).click();
  await expect(action('confirm')).toContainText('竹');
  await shot('three-caps');
  await action('confirm').click();
  await expect(page.locator('#notice')).toContainText('没接上');
  await expect(stage('choose')).toBeVisible();
  await spot('mark',91).click();
  await action('confirm').click();
  await expect(stage('opening')).toBeVisible();
  for(const step of ['挑土','撬石','掀盖']){
    await expect(action('open')).toContainText(step);
    if(step==='掀盖')await shot('creek-plan');
    await action('open').click();
  }
  await expect(stage('flowing')).toBeVisible();
  await expect(page.locator('#journal')).toContainText('6 文');
  await shot('spring-open');
  await action('print').click();
  await expect(action('print')).toHaveAttribute('aria-pressed','true');
  await action('print').click();
  await action('zoom').click();
  await shot('creek');
  await action('next').click();
  await expect(stage('dig')).toBeVisible();
  await expect(page.locator('#island')).toContainText('2');
  expect(await page.evaluate(()=>Object.keys(localStorage))).toEqual([]);
  expect(errors).toEqual([]);
});

test('窄屏换岛后可用键盘揭土，依手记找出唯一符合两条线索的盖，放大后可继续开泉',async({page},info)=>{
  const errors=await offline(page);
  await page.setViewportSize({width:390,height:844});
  await page.goto(demo()+'?seed=7');
  const root=page.locator('#spring-lab');
  const action=(name:string)=>page.locator('button[data-action="'+name+'"]').first();
  const shot=(name:string)=>page.screenshot({path:info.outputPath(name+'.png'),animations:'disabled',fullPage:true});
  const fits=async()=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await expect(root).toHaveAttribute('data-stage','dig');
  await action('motion').click();
  await fits();await shot('spring-phone');
  for(let i=0;i<9;i++){
    const spot=page.locator('#board [data-action="reveal"]').first();
    await spot.focus();
    await page.keyboard.press(i%2?'Space':'Enter');
    if(i===0)await shot('spring-phone-edge');
  }
  await expect(root).toHaveAttribute('data-stage','choose');
  await action('help').click();
  const observations=page.locator('#journal button[data-action="pin"]');
  await expect(observations).toHaveCount(3);
  const warm=observations.filter({hasText:'暖砂里'});
  const joined=observations.filter({hasText:'槽相通'});
  await expect(warm).toHaveCount(2);
  await expect(joined).toHaveCount(2);
  const answer=warm.and(joined);
  await expect(answer).toHaveCount(1);
  await action('exclude').click();
  await expect(action('exclude')).toHaveText('撤销');
  await action('exclude').click();
  await answer.click();
  await expect(action('confirm')).toBeEnabled();
  await fits();await shot('spring-phone-mark');
  await page.setViewportSize({width:1920,height:1080});
  await expect(answer).toHaveAttribute('aria-pressed','true');
  await fits();await shot('spring-wide');
  await action('confirm').click();
  await expect(root).toHaveAttribute('data-stage','opening');
  for(let i=0;i<3;i++)await page.locator('#board [data-action="strike"]').press('Enter');
  await expect(root).toHaveAttribute('data-stage','flowing');
  await expect(page.locator('#journal')).toContainText('6 文');
  await page.setViewportSize({width:320,height:640});
  await fits();await shot('spring-small');
  await action('sample').click();
  await expect(page.locator('#island')).toContainText('例题 01');
  await fits();
  expect(errors).toEqual([]);
});
