import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { coastModels, commitId, offlinePage, packagedLauncher, webEntry } from '../scripts/distribution.ts';
import { springLabPage } from '../scripts/build-spring-lab.ts';
import { modelIds } from '../src/adapters/renderer/coastAssets';

it('解包源码不冒用上级仓库提交，CI 版本只接受完整的非零 SHA', () => {
  const root=mkdtempSync(join(tmpdir(),'onsen-release-'));
  try {
    const sha='1234567890abcdef'.repeat(2)+'12345678';
    expect(commitId(root,sha.toUpperCase())).toBe(sha);
    for(const bad of ['',sha.slice(0,7),'0'.repeat(40),'development'])expect(commitId(root,bad)).toBeNull();
  } finally {
    rmSync(root,{recursive:true,force:true});
  }
});

it('生产入口先选打开方式，再加载网页资源，双击使用同目录的潮见岛单文件', () => {
  const assets=[
    '<script type="module" crossorigin src="./assets/app.js"></script>',
    '<link rel="modulepreload" crossorigin href="./assets/scene.js">',
    '<link rel="stylesheet" crossorigin href="./assets/app.css">',
  ];
  const template='<template id="game-files"></template>';
  const entry=webEntry('<head>'+assets.join('')+'</head>'+template);
  expect(entry).toBe('<head></head><template id="game-files">\n'+assets.join('\n')+'</template>');
  expect(()=>webEntry(assets[0])).toThrow('加载模板');
  expect(()=>webEntry(assets[2]+template)).toThrow('资源');
  const launcher=packagedLauncher(process.cwd());
  expect(launcher).toContain('<html lang="zh-CN" data-packaged>');
  expect(launcher).not.toMatch(/叠翠岛|双岛试玩|\.\/square[./]|data-folders/);
  for (const href of ['./','./?preview=spring3d','./?preview=heights&amp;bath=red','./?preview=heights&amp;bath=supply','./?preview=heights','./?preview=first','./?preview=water','./?preview=camera','./?preview=workshop','./onsen.html']) {
    expect(launcher).toContain('href="'+href+'"');
  }
  for(const file of ['./spring.html','./本地交付/围岩探泉.html','./本地交付/探泉实地试玩.html','./本地交付/潮见岛清池换水.html','./本地交付/池畔手作.html','./src/app/springLab/index.html'])expect(launcher).toContain(file);
});

it('探泉练习独立打包，脚本、图形和样式齐全，断网无需主游戏或模型',async()=>{
  const page=await springLabPage();
  expect(page).toContain('id="spring-lab"');
  expect(page).toContain('围岩探泉');
  expect(page).toContain('<style>');
  expect(page.match(/<script type="module">/g)).toHaveLength(1);
  expect(page).not.toMatch(/<script\b[^>]*\bsrc=|<link\b[^>]*\bhref=|\bimport\s*\(|\.glb\b|__embeddedGLBs/);
});

it('源码和生产入口都能从本地进入开始页，保留查询参数与锚点', () => {
  const source=readFileSync('index.html','utf8');
  const built=webEntry(source);
  expect(source).not.toContain('<html lang="zh-CN" data-packaged>');
  expect(built).toContain('<html lang="zh-CN" data-packaged>');
  for (const entry of [source,built]) {
    expect(entry).toContain('./开始游戏.html');
    expect(entry).toContain('location.search + location.hash');
    expect(entry).not.toMatch(/叠翠岛|\.\/square[./]|mode=square/);
  }
});

it('离线包只内嵌潮见岛主工程、样式和全部原始 GLB，模型版本与网页版逐件对应', async () => {
  const models=coastModels(process.cwd());
  const commit='a'.repeat(40);
  const html=await offlinePage(process.cwd(),commit,models);
  const source=html.match(/const __embeddedGLBs=(\{[^\n]+\});\n/);
  expect(Boolean(source)).toBe(true);
  const urls:Record<string,string>=JSON.parse(source![1]);
  expect(Object.keys(urls).sort()).toEqual(modelIds.map(id=>id+'-lod1.glb').sort());
  for(const {file,version} of models){
    const prefix='data:model/gltf-binary;base64,';
    expect(urls[file].startsWith(prefix),file).toBe(true);
    const bytes=Buffer.from(urls[file].slice(prefix.length),'base64');
    expect(bytes.equals(readFileSync(join('public/assets/coast',file))),file).toBe(true);
    expect(createHash('sha256').update(bytes).digest('hex').slice(0,12)).toBe(version);
  }
  expect(html.includes('name="onsen-commit" content="'+commit+'"')).toBe(true);
  expect(html.includes('name="onsen-edition" content="coast"')).toBe(true);
  expect(html.includes('<meta name="onsen-preview"')).toBe(false);
  expect(html.includes('bor-onsen-coast-v3')).toBe(true);
  expect(/bor-onsen-square-v1|叠翠岛|name="onsen-edition" content="square"/.test(html)).toBe(false);
  expect(/id="(?:file-launcher|game-files)"/.test(html)).toBe(false);
  expect(html.includes('<style>')).toBe(true);
  expect(html.match(/<script type="module">/g)?.length).toBe(1);
  expect(/<script\b[^>]*\bsrc=|<link\b[^>]*\brel="(?:stylesheet|modulepreload)"|\bimport\s*\(/.test(html)).toBe(false);
},30000);
