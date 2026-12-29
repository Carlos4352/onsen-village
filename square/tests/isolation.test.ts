import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { preProcessFile } from 'typescript';
import { expect, it } from 'vitest';
import { CoastSession as Coast, coastKey } from '../../src/application/coastSession';
import { coastConfig as coast } from '../../src/content/load';
import { CoastSession as Square, squareKey } from '../src/application/coastSession';
import { coastConfig as square } from '../src/content/load';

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
