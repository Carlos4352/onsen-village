import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { coastModels, commitId, offlinePage, packagedLauncher, squarePage, webEntry } from '../scripts/distribution.ts';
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

it('生产入口先选打开方式，再加载网页资源，双击使用同目录两份独立游戏', () => {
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
  const portable=packagedLauncher(process.cwd(),'folders');
  expect(portable).toContain('<html lang="zh-CN" data-folders>');
  expect(portable).toContain("setLinks('./潮见岛/index.html', './叠翠岛/index.html')");
  for (const href of ['./','./square/','./?preview=first','./?preview=water','./?preview=camera','./onsen.html','./square.html']) {
    expect(launcher).toContain('href="'+href+'"');
  }
});

it('源码和构建后的方格子目录均有入口，文件模式按所在目录定位单文件', () => {
  const root=readFileSync('index.html','utf8');
  expect(root).toContain('href="./square/index.html"');
  const source=readFileSync('square/index.html','utf8');
  expect(source).toContain('name="onsen-edition" content="square"');
  expect(source).not.toContain('<html lang="zh-CN" data-packaged>');
  expect(source).toContain('../本地交付/叠翠岛-方格版.html');
  const built=webEntry(source);
  expect(built).toContain('<html lang="zh-CN" data-packaged>');
  expect(built).toContain('../square.html');
});

it('两版默认进入各自岛屿，内嵌同一入口、样式和全部原始 GLB，模型版本与网页版逐件对应', async () => {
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
  const square=squarePage(html);
  expect(html.includes('name="onsen-edition" content="coast"')).toBe(true);
  expect(square.includes('name="onsen-edition" content="square"')).toBe(true);
  expect(square.includes('<title>叠翠岛 · 方格试验版</title>')).toBe(true);
  expect(()=>squarePage('<html></html>')).toThrow('离线版本标记');
  expect(square.replace('name="onsen-edition" content="square"','name="onsen-edition" content="coast"')
    .replace('<title>叠翠岛 · 方格试验版</title>','<title>BOR 温泉乡</title>')===html).toBe(true);
  expect(/id="(?:file-launcher|game-files)"/.test(html)).toBe(false);
  expect(html.includes('<style>')).toBe(true);
  expect(html.match(/<script type="module">/g)?.length).toBe(1);
  expect(/<script\b[^>]*\bsrc=|<link\b[^>]*\brel="(?:stylesheet|modulepreload)"|\bimport\s*\(/.test(html)).toBe(false);
},30000);
