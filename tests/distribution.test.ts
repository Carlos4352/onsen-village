import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { coastModels, commitId, offlinePage } from '../scripts/distribution.ts';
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

it('离线版内嵌同一入口、样式和全部原始 GLB，模型版本与网页版逐件对应', async () => {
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
  expect(html.includes('<style>')).toBe(true);
  expect(html.match(/<script type="module">/g)?.length).toBe(1);
  expect(/<script\b[^>]*\bsrc=|<link\b[^>]*\brel="(?:stylesheet|modulepreload)"|\bimport\s*\(/.test(html)).toBe(false);
},30000);
