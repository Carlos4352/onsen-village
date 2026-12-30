import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { preProcessFile } from 'typescript';
import { expect, it } from 'vitest';
import { CoastSession as Coast, coastKey } from '../../src/application/coastSession';
import { coastConfig as coast } from '../../src/content/load';
import { CoastSession as Square, squareKey } from '../src/application/coastSession';
import { coastConfig as square } from '../src/content/load';
import { modelIds as shared } from '../../src/adapters/renderer/coastAssets';
import { modelIds as terraceModels } from '../src/adapters/renderer/coastAssets';
import { coastModelUrl } from '../../src/adapters/renderer/coastModelUrl';
import { coastModelUrl as terraceUrl } from '../src/adapters/renderer/coastModelUrl';
import { startMode as squareMode } from '../src/app/coastField';

it('方格版现场仍能用越肩，十件模型按内容版本复用主目录资源',()=>{
  expect(squareMode(new URLSearchParams('view=shoulder'))).toBe('shoulder');
  expect(shared).toHaveLength(28);
  expect(terraceModels).toHaveLength(10);
  expect(terraceModels).toEqual(expect.arrayContaining(['ground','lamp','desk']));
  const site='https://example.org/onsen-village/';
  for(const id of terraceModels){
    expect(shared).toContain(id);
    expect(new URL(terraceUrl(id),site+'square/').href).toBe(new URL(coastModelUrl(id),site).href);
  }
});

it('潮见岛 v3 搬移后从目标格继续操作，同图号方格岛拒绝该日志',()=>{
  const session=new Coast(coast,1);
  for(let i=0;i<4;i++)expect(session.perform({tool:'dig',tile:{i:69,j:0}}).ok).toBe(true);
  session.setView('map');
  const [a,b]=session.view.grid.cells.filter(c=>!session.decorationError(c.id));
  expect(session.perform({tool:'lamp',tile:a.id,decoration:'lamp',turn:0}).ok).toBe(true);
  expect(session.perform({tool:'move',from:a.id,tile:b.id,turn:1}).ok).toBe(true);
  const saved=JSON.parse(JSON.stringify(session.save()));
  expect(saved.version).toBe(3);
  expect(()=>Square.restore(square,saved)).toThrow(/存档/);
  const restored=Coast.restore(coast,saved);
  expect(restored.view.lamps).toEqual([{...b.id,decoration:'lamp',turn:1}]);
  restored.setView('map');
  expect(restored.perform({tool:'move',from:b.id,tile:a.id,turn:2}).ok).toBe(true);
  expect(restored.view.lamps).toEqual([{...a.id,decoration:'lamp',turn:2}]);
});

it('两岛源码各自引用本版代码与数据，只有统一入口可以懒加载叠翠岛', () => {
  const leaks: string[] = [];
  for (const root of ['src', 'square/src']) {
    for (const path of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      const file = posix.join(root, path.replaceAll('\\', '/'));
      if (!/\.[cm]?[jt]sx?$/.test(file) || /\.(test|spec)\./.test(file)) continue;
      const code = readFileSync(file, 'utf8');
      // 同时检查静态引用、转导出、import() 和 require()，不匹配注释中的示例。
      for (const { fileName, pos } of preProcessFile(code, true, true).importedFiles) {
        const spec = fileName.split(/[?#]/, 1)[0].replaceAll('\\', '/');
        if (!spec.startsWith('.') && !spec.startsWith('/')) continue;
        const target = posix.resolve('/', posix.dirname(file), spec).toLowerCase();
        const cross = root === 'src' ? target.startsWith('/square/') : /^\/(src|data)\//.test(target);
        if (!cross) continue;
        if (file === 'src/app/main.ts' && target.startsWith('/square/src/app/') &&
            /\bimport\s*\(\s*$/.test(code.slice(0, pos))) continue;
        leaks.push(`${file} → ${fileName}`);
      }
    }
  }
  expect(leaks).toEqual([]);
});

it('同图号的两岛独立加载配置，真实存档各自能重放且互相拒绝', () => {
  expect(coast.coast).not.toBe(square.coast);
  expect(coast.balance).not.toBe(square.balance);
  expect(coastKey).not.toBe(squareKey);
  const original = JSON.parse(JSON.stringify(new Coast(coast, 1).save()));
  const terrace = JSON.parse(JSON.stringify(new Square(square, 1).save()));
  expect(Coast.restore(coast, original).save()).toEqual(original);
  expect(Square.restore(square, terrace).save()).toEqual(terrace);
  expect(() => Coast.restore(coast, terrace)).toThrow(/存档/);
  expect(() => Square.restore(square, original)).toThrow(/存档/);
});
