import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import { modelIds } from '../../src/adapters/renderer/coastAssets';

test('独立子目录、旧书签与两岛手记都能换岛，模型始终从站点公共目录读取', async ({ page, baseURL }) => {
  const errors:string[]=[];
  const models=new Set<string>();
  const webRoot=new URL('./',baseURL!);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{
    if(r.status()>=400)errors.push(r.status()+' '+r.url());
    const path=new URL(r.url()).pathname;
    if(path.endsWith('.glb'))models.add(path);
  });
  const canvas=page.locator('.co-canvas');
  const check=async (square:boolean)=>{
    await expect(canvas).toHaveAttribute('aria-label',(square?'叠翠岛':'潮见岛')+'露天温泉',{timeout:30000});
    const url=new URL(page.url());
    expect(url.pathname).toBe(new URL(square?'square/':'./',webRoot).pathname);
    expect(url.searchParams.get('backend')).toBe('webgl2');
    expect(url.searchParams.get('quality')).toBe('low');
    await expect(page.locator('.co-game')).toHaveAttribute('data-backend','webgl2');
  };
  await page.goto('index.html?mode=square&seed=17&backend=webgl2&quality=low#terrace');
  await check(true);
  expect(new URL(page.url()).hash).toBe('#terrace');
  expect(new URL(page.url()).searchParams.get('seed')).toBe('17');
  expect(models).toEqual(new Set(modelIds.map(id=>new URL('assets/coast/'+id+'-lod1.glb',webRoot).pathname)));
  for(const square of [false,true]){
    const dialog=page.getByRole('dialog');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await page.getByRole('button',{name:'菜单'}).click();
    await expect(dialog).toBeVisible();
    await page.getByRole('link',{name:square?/进入叠翠岛/:/返回潮见岛/}).click();
    await check(square);
    expect(new URL(page.url()).searchParams.has('seed')).toBe(false);
  }
  expect(errors).toEqual([]);
});

test('双击生产包根入口和方格子目录，断网仍能进岛并保留参数',async({page,context})=>{
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{
    if(/^https?:/.test(request.url()))errors.push(request.url());
  });
  await context.setOffline(true);
  const local=(file:string)=>pathToFileURL(resolve('dist',file)).href+'?seed=17&backend=webgl2&quality=low';
  const island=async(square:boolean)=>{
    await expect(page.locator('.co-canvas')).toHaveAttribute('aria-label',
      (square?'叠翠岛':'潮见岛')+'露天温泉',{timeout:30000});
    await expect(page.locator('.co-game')).toHaveAttribute('data-backend','webgl2');
    await expect(page.locator('meta[name=onsen-edition]')).toHaveAttribute('content',square?'square':'coast');
    expect(new URL(page.url()).searchParams.get('seed')).toBe('17');
  };
  await page.goto(local('index.html'));
  await expect(page.locator('#square')).toHaveAttribute('href',/^\.\/square\.html\?/);
  await page.getByRole('link',{name:'进入海岛'}).click();
  await island(false);
  await page.goto(local('square/index.html'));
  await island(true);
  expect(errors).toEqual([]);
});
