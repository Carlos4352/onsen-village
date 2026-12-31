import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {expect,test,type Page} from './guarded';

// These small, self-contained design examples are linked by the handoff.
// A practice session must never create or replace an island journal.
async function openDemo(page:Page,file:string){
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(resolve('docs/gameplay',file)).href);
  return async()=>{
    expect(await page.evaluate(()=>Object.keys(localStorage))).toEqual([]);
    expect(errors).toEqual([]);
  };
}

test('松岬推演 · 误凿后续查、开泉与三桶混水',async({page})=>{
  const done=await openDemo(page,'spring-discovery/prototype.html');
  const click=(id:string)=>page.locator('#'+id).click();
  for(const id of ['siteB2','siteC2','dig','siteC3'])await click(id);
  await expect(page.locator('#ledger')).toContainText('已排除 C3');
  await expect(page.locator('#finding')).toBeHidden();
  for(const id of ['siteA2','siteA1','dig','siteA1'])await click(id);
  for(const liters of [250,500,750]){
    await click('bucket');
    await expect(page.locator('#bucket')).toContainText('倒入西南池');
    await click('bucket');
    await expect(page.locator('#pool')).toContainText(liters+' 等效升');
  }
  await expect(page.locator('#pool')).toContainText('41 ℃ · 水位达标');
  await done();
});

test('早期手作 · 挂药、分茶、烤团子和药圃选育只在交付时扣料',async({page})=>{
  const done=await openDemo(page,'onsen-workshop.html');
  const stock=async(amounts:number[])=>expect(page.locator('#basket span')).toHaveText(
    ['月柚','风铃叶','赤穗姜'].map((name,i)=>name+' × '+amounts[i]));
  const act=async(...orders:string[])=>{
    for(const id of orders)await page.locator('[data-do="'+id+'"]').click();
  };
  await act('grind1');
  await stock([3,3,3]);
  await act('serve','tab1','pour0','pour0','pour0','flavor0');
  await stock([2,2,3]);
  await act('serve','tab2','fire','flip','fire','flavor0');
  await stock([1,2,3]);
  await act('serve','tab3','next');
  await stock([0,2,3]);
  await expect(page.locator('#game')).toContainText('已收录「铃月柚」');
  await act('pick');
  await stock([3,5,3]);
  await page.reload();
  await stock([3,3,3]);
  await done();
});

test('科技树 · 四条前置路线可点选，Esc 恢复全图',async({page})=>{
  const done=await openDemo(page,'onsen-tech-tree.html');
  for(const [id,...terms] of [
    ['doubleBrush','双面刷','亲手清池复业'],
    ['herbalist','接待草药客','调香案','折笺来信','三格连廊'],
    ['deliver','自动配送','分货架','任两处营业'],
    ['yuzu','柚香风铃汤','风铃泉并亮纹','手作晚风汤','点过并出浴'],
  ]){
    const node=page.locator('[data-id="'+id+'"]');
    await node.click();
    await expect(node).toHaveAttribute('aria-pressed','true');
    for(const text of terms)await expect(page.locator('#help')).toContainText(text);
    await page.keyboard.press('Escape');
    await expect(page.locator('#reset')).toBeHidden();
    await expect(page.locator('[aria-pressed=true]')).toHaveCount(0);
  }
  await done();
});
