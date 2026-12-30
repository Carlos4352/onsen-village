/**
 * 为 garden_archive.py 生成的独立暂存目录补齐图鉴、说明与对照表。
 * 运行环境为已装 @oai/artifact-tool 的 Node。可把这个脚本复制到工作目录，
 * 让该目录的 node_modules 指向工具包目录，不需要改动游戏的依赖。
 * node garden-catalog.mjs SOURCE STAGE [PREVIEWS]
 */
import { strict as assert } from 'node:assert';
import { readFile, writeFile, mkdir, copyFile, mkdtemp, stat } from 'node:fs/promises';
import { join, resolve, relative, isAbsolute } from 'node:path';
import { tmpdir } from 'node:os';
import { FileBlob, SpreadsheetFile, Workbook } from '@oai/artifact-tool';

const [sourceArg, stageArg, previewArg] = process.argv.slice(2);
assert(sourceArg && stageArg, '需要源件和暂存目录');
const source = resolve(sourceArg), stage = resolve(stageArg);
const work = previewArg ? resolve(previewArg) : await mkdtemp(join(tmpdir(), 'onsen-catalog-'));
const data = JSON.parse(await readFile(join(stage, 'archive.json'), 'utf8'));
const { catalog, models, master, live = false } = data;
const liveFields = (...items) => live ? items : [];
const edition = live ? '低模版' : '模型库增补版';
const gardenCloseup = models.some(m => m.id === 'E01' && m.frame);
const chapters = {
  B: '梨灯按原件尺寸展示，保留灯罩挂点。露天接待檐供离岛远景使用。',
  C: '草簇、花木与远景植被。选编号对应的视图层，检查枝叶与树冠。',
  D: models.some(m => m.id === 'D13')
    ? 'D01–D06 查看铺装，D08 查看草皮。D09–D13 对比浅挖、深坑、对角双坑、连挖和错层。'
    : '按编号比较地表与铺装。样例保留采集时的几何和纹理坐标。',
  E: '展开集合可分别开关各层。' + (gardenCloseup ? '第 1 帧看庭园近景，第 2 帧看主岛全景。两帧共用相同的网格。' : '主岛机位可对照道路与庭院的关系。'),
  G: '以格心为原点，游戏正面朝 +Z，对应 Blender 的 −Y。放置标识见模型对照。'
};
data.books = [
  ['总文件', master, catalog.map(c => c.id).join('、'),
    '先看庭园总览，再从场景菜单选分册。右上角的视图层菜单可切到单件原尺寸网格。'],
  ...catalog.map(c => [c.file.slice(0, 2) + '  ' + c.name, c.file,
    models.filter(m => m.file === c.file).map(m => m.id).join('、'), chapters[c.id]])
];
for (const [, file] of data.books) assert((await stat(join(stage, file))).size > 0, file);
data.pics = {};
for (const model of models) {
  const file = resolve(source, model.image), rel = relative(source, file);
  assert(!rel.startsWith('..') && !isAbsolute(rel), '缩略图必须位于源件目录');
  const bytes = await readFile(file);
  const mime = bytes.readUInt16BE(0) === 0xffd8 ? 'jpeg'
    : bytes.readUInt32BE(0) === 0x89504e47 ? 'png' : null;
  assert(mime, '请使用 JPEG 或 PNG 图片');
  data.pics[model.id] = 'data:image/' + mime + ';base64,' + bytes.toString('base64');
}

const sheets = [
  {
    name: '模型对照', table: 'GardenModels',
    headers: ['编号', '中文名称', 'Blender 根对象名', '游戏用途', '类型', '分册文件', '总文件场景', '编辑提示',
              '网格对象数', '三角面数', '宽 X（米）', '深 Y（米）', '高 Z（米）', '项目来源', '放置标识',
              ...liveFields('运行标识', '带切线网格数', '烘焙前源件', '低模成品')],
    rows: models.map(m => [m.id, m.name, m.object, m.use, m.type, m.file, m.scene, m.edit,
                           m.n, m.t, ...m.size, m.source, m.key ?? null, ...liveFields(m.runtime ?? null, m.tangents, m.original ?? null, m.baked ?? null)]),
    widths: [84, 164, 222, 321, 124, 232, 208, 426, 128, 118, 128, 128, 128, 364, 165, ...liveFields(134, 162, 218, 218)],
    counts: [8, 9, ...liveFields(16)], sizes: [10, 11, 12]
  },
  {
    name: '分册用途', table: 'GardenFiles', headers: ['分册', 'Blender 文件', '所含编号', '内容与查找方法'],
    rows: data.books, widths: [211, 247, 392, 462]
  },
  {
    name: '独立模型部件', table: 'GardenParts',
    headers: ['编号', '模型', 'Blender 子对象或挂点', '部件含义', '类型', '顶点数', '三角面数', 'UV 层数', '网格数据名'],
    rows: data.parts, widths: [84, 172, 282, 268, 120, 112, 120, 118, 250], counts: [5, 6, 7]
  },
  {
    name: '顶点组', table: 'GardenSelections',
    headers: ['编号', '名称', 'Blender 对象名', '顶点组名', '作用', '编辑提示'],
    rows: data.groups, widths: [84, 168, 253, 224, 174, 356]
  },
  {
    name: '整岛分层', table: 'GardenLayers',
    headers: ['编号', '实景集合名', '合并前实例数', '网格对象数', '三角面数', '顶点数'],
    rows: data.layers, widths: [84, 256, 158, 140, 140, 140], counts: [2, 3, 4, 5]
  },
  {
    name: '材质与贴图', table: 'GardenMaterials',
    headers: ['编号', 'Blender 材质名', '读取顶点色', '贴图数', '内嵌贴图和颜色空间',
              ...liveFields('切线法线图', '透明模式', '裁切阈值')],
    rows: data.materials, widths: [84, 304, 148, 130, 408, ...liveFields(140, 126, 126)], counts: [3]
  }
].filter(s => s.rows.length);

function lines(value, width) {
  if (typeof value !== 'string') return 1;
  return value.split('\n').reduce((n, part) => {
    const widthPx = [...part].reduce((sum, c) => sum + (c.charCodeAt(0) > 255 ? 15 : 8), 0);
    return n + Math.max(1, Math.ceil(widthPx / (width - 20)));
  }, 0);
}

const font = 'Helvetica Neue';
const workbook = Workbook.create({ defaultFont: font });
for (const spec of sheets) {
  const { name, table, headers, rows, widths, counts = [], sizes = [] } = spec;
  assert.equal(widths.length, headers.length);
  const sheet = workbook.worksheets.add(name);
  const all = sheet.getRangeByIndexes(0, 0, rows.length + 1, headers.length);
  all.values = [headers, ...rows];
  const native = sheet.tables.add(all, true, table);
  native.style = 'TableStyleLight1';
  native.showFilterButton = true;
  sheet.freezePanes.freezeRows(1);
  sheet.freezePanes.freezeColumns(2);
  sheet.showGridLines = true;
  all.format.font = { name: font, size: 10, color: '#263F39' };
  all.format.wrapText = true;
  all.format.verticalAlignment = 'center';
  all.format.horizontalAlignment = 'left';
  all.format.fill = '#FFFFFF';
  const head = sheet.getRangeByIndexes(0, 0, 1, headers.length);
  head.format.fill = '#D6E9E4';
  head.format.font = { name: font, size: 10, bold: true, color: '#164C45' };
  head.format.horizontalAlignment = 'center';
  head.format.borders = { bottom: { style: 'thin', color: '#6C988E' } };
  head.format.rowHeight = 28;
  sheet.getRangeByIndexes(1, 0, rows.length, 1).format.font = {
    name: font, size: 10, bold: true, color: '#155C54'
  };
  widths.forEach((width, i) => {
    const col = sheet.getRangeByIndexes(1, i, rows.length, 1);
    col.format.columnWidthPx = width;
    if (sizes.includes(i - 1) && !sizes.includes(i)) {
      col.format.borders = { left: { style: "thin", color: "#D6E9E4" } };
    }
    if (counts.includes(i) || sizes.includes(i)) {
      col.format.horizontalAlignment = 'right';
      col.setNumberFormat(sizes.includes(i) ? '0.0000' : '#,##0');
    }
  });
  rows.forEach((row, i) => {
    assert.equal(row.length, headers.length);
    const h = Math.max(...row.map((v, j) => lines(v, widths[j])));
    const range = sheet.getRangeByIndexes(i + 1, 0, 1, headers.length);
    if (i % 2) range.format.fill = '#F1F7F5';
    range.format.rowHeight = Math.min(405, 9 + 16 * h);
  });
}

workbook.recalculate();
const out = join(work, 'outputs');
await mkdir(out, { recursive: true });
const bundle = await mkdtemp(join(out, 'garden-'));
const target = join(bundle, 'model-index.xlsx');
const saved = await SpreadsheetFile.exportXlsx(workbook);
await saved.save(target);
const reopened = await SpreadsheetFile.importXlsx(await FileBlob.load(target));
console.log((await reopened.inspect({kind: 'sheet', include: 'id,name', maxChars: 1600})).ndjson);
const errors = await reopened.inspect({kind: 'match', searchTerm: '#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A|#NUM!|#NULL!|#SPILL!|#CALC!',
  options: {useRegex: true, maxResults: 20}, summary: '保存后的公式错误检查'});
console.log(errors.ndjson);
for (const [i, spec] of sheets.entries()) {
  const { name, headers, rows, table, widths } = spec;
  const sheet = reopened.worksheets.getItemAt(i);
  assert.equal(sheet.name, name);
  assert(sheet.tables.items.some(t => t.name === table), name + ' 缺少筛选表');
  const values = sheet.getRangeByIndexes(0, 0, rows.length + 1, headers.length).values;
  assert.deepEqual(values, [headers, ...rows], name + ' 保存后数据不一致');
  console.log((await reopened.inspect({kind: 'table', sheetId: name, range: 'A1:D3', include: 'values,formulas',
    tableMaxRows: 3, tableMaxCols: 4, maxChars: 420})).ndjson);
  // Keep review images outside the delivery. Split very wide lists at column boundaries.
  for (let start = 0; start < widths.length;) {
    let end = start, w = 0;
    while (end < widths.length && w + widths[end] < 1400) w += widths[end++];
    const range = String.fromCharCode(65 + start) + '1:' + String.fromCharCode(64 + end) + Math.min(rows.length + 1, 12);
    const png = await reopened.render({sheetName: name, range, scale: 1, format: 'png'});
    await writeFile(join(work, table + start + '.png'), new Uint8Array(await png.arrayBuffer()));
    start = end;
  }
}
await copyFile(target, join(stage, 'model-index.xlsx'));
console.log('对照表已复核', target);

const guide = [
  '# 海雾汤庭 · 潮见岛庭园 · ' + edition,
  '',
  '这是 20261226 模型库的独立增补版，收录本轮采集的 ' + models.length + ' 项模型与场景。原册和其他版本另存。',
  '',
  '双击 [离线图鉴](index.html)，可按编号、名称、标识、用途或对象名检索。打开 [模型对照表](model-index.xlsx) 查分册、部件、三角面数、米制尺寸、图层和材质。',
  '',
  ...liveFields(
    '## 原件、烘焙和归档目录',
    '',
    '本目录可单独使用。下表中的相邻目录在项目的「本地交付」下，按编号查找即可。图鉴与 Blender 文件都已内嵌所需图片。',
    '',
    '|目录|用途|',
    '|---|---|',
    '|庭园源件|B、C、G 在重拓和投射前的高模。B03、B04 在项目中另存为 art-source/lamp-high.glb、art-source/desk-high.glb。|',
    '|低模烘焙|与高模同编号的低模 GLB 和烘焙记录。B03 对应游戏中的 lamp，B04 对应 desk，C 和 G 使用小写编号。|',
    '|低模图鉴源件|从游戏资源逐件复制的 B、C、G 成品，以及本轮采集的 D、E 静态样例、缩略图和清单。|',
    '|潮见岛庭园低模|本册。可在模型对照表最右侧核对运行标识、烘焙前源件与低模成品。|',
    '|潮见岛庭园|原版高模增补图鉴，延续当时的收录范围。完整初版总册另存于项目 art-source/outputs/onsen-20261226。|',
    ''
  ),
  '## 查看和编辑',
  '',
  '|分册|编号|内容|',
  '|---|---|---|',
  ...data.books.map(([name, file, codes, notes]) => '|[' + name + '](' + file + ')|' + codes + '|' + notes + '|'),
  '',
  '1. 用 Blender ' + data.blender + ' 或兼容版本打开总文件。上方的场景菜单用于选分册，右上角的视图层菜单用于选模型。图鉴总览只调整展示实例的大小。',
  '2. 选择单件视图层后，按小键盘句点聚焦网格。没有小键盘时使用「视图 → 框选所选」。按小键盘 0 回到总览相机。点右上角「显示叠加层」可查看挂点和网格线。',
  '3. 选择网格按 Tab 进入编辑模式。米制原点与源件相同，游戏坐标 (X, Y, Z) 在 Blender 中是 (X, −Z, Y)。E01 保留主岛世界坐标，按集合分层。',
  '4. 在 Blender 的「偏好设置 → 文件路径 → 资产库」添加本目录，保留 [资产分类文件](blender_assets.cats.txt)。从总文件拖入原尺寸集合，分册保留独立编辑副本。',
  '',
  '## 制作来源与限制',
  '',
  ...liveFields(
    'B、C、G 分册按实际运行资源编号归档。模型对照表中的「运行标识」对应游戏资源名，放置标识用于查找庭院装饰。D 册保留逐格开挖的五种样例，E 册保留采集时的场景。',
    '',
    '在「对象数据属性 → 属性」中可查看原 GLB 切线。_GLTF_TANGENT_XYZ 记录 Y 向上的原始方向，_GLTF_TANGENT_W 记录手性。Blender 材质预览用 UV 和自定义法线计算切线。带透明裁切的材质保留 MASK 阈值，可在「材质与贴图」页核对。',
    ''
  ),
  '模型由自包含 GLB 还原。逐件来源和编辑提示见对照表。材质预览使用 Blender 的环境光，实机光照和动态表现以游戏为准。分册中的修改不会自动写回总文件或游戏。',
  '',
  '重建时在项目中查看 docs/art-assets/archive/garden_archive.py 和 garden-catalog.mjs。使用相同的采集清单、GLB 和预览图，在空目录中依次生成分册、打包图鉴并复核。',
  ''
].join('\n');
await writeFile(join(stage, 'README.md'), guide);

const template = String.raw`<!doctype html>
<html lang="zh-Hans">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>潮见岛庭园图鉴 ｜ 海雾汤庭</title>
<style>
:root{color-scheme:light;--ink:#193c36;--muted:#52675f;--line:#d6dcd3;--paper:#fcfbf7;--green:#15574c;--red:#a7462a}
*{box-sizing:border-box}body{margin:0;background:#f3f4ee;color:var(--ink);font:15px/1.65 "Microsoft YaHei","PingFang SC",sans-serif}
main{margin:auto;width:min(1280px,92vw);padding:22px 0 60px}
button,input,a{font:inherit;color:inherit}button,a{cursor:pointer}button{border:none;background:none;padding:0}a{text-underline-offset:.26em;text-decoration-thickness:1px}
:focus-visible{outline:3px solid var(--red);outline-offset:3px}
header,nav,.tools,.tabs,.nav,.actions,.legend{display:flex;align-items:center;gap:18px;flex-wrap:wrap}header,.tools,.nav{justify-content:space-between}
header{padding:0 0 20px;font-size:14px}header strong{letter-spacing:.1em;font-size:18px}header small{font-size:13px;color:var(--muted)}
nav a:hover,.actions a:hover{color:var(--red)}
.hero{display:grid;grid-template-columns:43% 57%;background:#133f37;color:#fffcf1;overflow:hidden;border-radius:12px}
.intro{padding:clamp(24px,4vw,60px);align-self:center}.intro p{color:#dcf0e6;margin:12px 0 26px;max-width:32em}.intro small{color:#e1bf80;font:600 14px/1.5 monospace;letter-spacing:.12em}
h1,h2{margin:.27em 0;font:600 clamp(33px,4vw,55px)/1.22 "STSong","SimSun",serif;letter-spacing:.055em}
.hero button{position:relative;min-height:260px;text-align:left;overflow:hidden}.hero img{display:block;position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.hero button span{position:absolute;bottom:15px;right:15px;background:#11352fe0;padding:6px 14px;border-radius:5px;color:white;font-size:13px}
.cta,.actions a,.actions button{display:inline-block;border-radius:6px;padding:9px 18px;text-decoration:none;font-weight:600;font-size:14px}
.cta{background:#f6dfb5;color:#153b34}.cta:hover{background:#ffeecf}
.tools{margin:30px 0 14px}.tabs{gap:5px}.tabs button,.nav button{border-radius:6px;padding:8px 14px;font-size:15px}
.tabs button[aria-pressed=true],.actions a{background:var(--green);color:white}.tabs button:hover:not([aria-pressed=true]),.nav button:hover{background:#e0e7dc}
input{border:1px solid #b7c7bd;width:min(100%,310px);border-radius:6px;background:var(--paper);padding:9px 14px}
.legend{color:var(--muted);font-size:13px;justify-content:space-between;padding:0 0 17px}
#grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr));gap:19px}
article{background:var(--paper);border-radius:9px;overflow:hidden;border:1px solid var(--line)}
article>button{width:100%;height:100%;display:flex;flex-direction:column;text-align:left;padding:0}
article:hover,article:focus-within{border-color:#6c9385;box-shadow:0 6px 20px #173b3410}
article img{display:block;width:100%;aspect-ratio:3/2;object-fit:contain;background:#e9eee8}
article strong,article span,article code{display:block;padding:0 16px}
article strong{font-size:18px;padding-top:14px;letter-spacing:.025em}
article em{font:600 14px/1.4 Consolas,monospace;color:var(--red);padding-right:10px}
article span{font-size:14px;color:var(--muted);padding-top:5px;padding-bottom:15px}
code{font:14px/1.55 Consolas,monospace;overflow-wrap:anywhere}article code{font-size:13px;color:var(--green);margin-top:auto;padding-bottom:15px}
footer{margin-top:24px;padding:20px 0;border-top:1px solid var(--line);color:var(--muted);font-size:14px}
dialog{width:min(1090px,95vw);max-height:93dvh;overflow:auto;padding:0;border:none;border-radius:12px;color:var(--ink);background:var(--paper)}
dialog::backdrop{background:#0c211f99}body:has(dialog[open]){overflow:hidden}.nav{padding:10px 18px;background:var(--paper);position:sticky;top:0;border-bottom:1px solid var(--line);gap:4px}
.nav span{display:flex;gap:4px}.nav button{font-size:14px}#position{font:15px Consolas,monospace}
.detail{display:grid;grid-template-columns:1.1fr 1fr;align-items:start}.detail>img{align-self:stretch;display:block;width:100%;height:100%;min-height:320px;object-fit:contain;background:#e8ede7}
.side{padding:24px 28px 30px}h2{font-size:30px}.side p{margin-top:6px}.side small{color:var(--red);font-size:14px;letter-spacing:.03em}
dl{display:grid;grid-template-columns:6em 1fr;gap:10px 12px;font-size:14px;padding-top:16px;border-top:1px solid var(--line)}
dt{color:var(--muted)}dd{margin:0;overflow-wrap:anywhere}details{margin-top:12px;font-size:14px}summary{cursor:pointer;color:var(--green)}
ul{margin:6px 0 10px;padding-left:20px;overflow-wrap:anywhere}.actions{gap:10px;margin-top:22px}.actions button{border:1px solid var(--line)}
.actions a:hover{color:white;background:#206b60}#none{padding:40px 0;text-align:center}
@media(max-width:760px){.hero,.detail{grid-template-columns:1fr}.hero button{min-height:210px;aspect-ratio:1.75}.intro{padding:26px}.tools{gap:13px;margin-top:22px}.tabs button{padding:7px 10px;font-size:14px}input{width:100%}.legend{gap:6px}header{gap:10px}.side{padding:16px 18px 25px}.detail>img{min-height:0;max-height:36dvh}.nav{padding:8px}.nav button{padding:7px 9px}dl{grid-template-columns:5em 1fr}.actions a,.actions button{padding:9px 12px}}
</style>
<main>
  <header><div><strong>海雾汤庭</strong>&emsp;<small id="edition">模型库增补版</small></div>
    <nav><a href="model-index.xlsx" download>模型对照表</a><a href="README.md">编辑说明</a></nav>
  </header>
  <section class="hero">
    <div class="intro"><small>潮见岛　／　庭园分册</small><h1>庭园图鉴</h1>
      <p id="lead"></p>
      <a class="cta" id="all" download>下载 Blender 总文件</a>
    </div>
    <button id="hero"><img id="island" alt=""><span id="goto"></span></button>
  </section>
  <div class="tools"><div class="tabs" id="tabs" role="group" aria-label="分册筛选"></div>
    <input id="search" type="search" placeholder="搜编号、名称、用途或根对象" aria-label="搜索模型">
  </div>
  <div class="legend"><strong id="count" aria-live="polite"></strong><span>单击查看尺寸与分册　/ 键搜索　方向键翻页</span></div>
  <div id="grid"></div><p id="none" hidden>没有匹配的模型。换个关键词，或切换到全部分册。</p>
  <footer>本图鉴收录模型与场景静帧。实际尺寸以米计。总览按展示尺寸陈列，切换到分册的单件视图层可编辑原尺寸网格。</footer>
</main>
<dialog id="panel" aria-labelledby="name">
  <div class="nav"><span><button id="prev">上一件</button><button id="next">下一件</button></span>
    <strong id="position"></strong><button id="close">关闭</button></div>
  <div class="detail"><img id="large" alt="">
    <div class="side"><small id="ref"></small><h2 id="name"></h2><p id="use"></p>
      <dl id="facts"></dl><div id="more"></div>
      <div class="actions"><a id="get" download></a><button id="copy">复制根对象名</button></div>
    </div>
  </div>
</dialog>
<script>
'use strict';
const data=__DATA__;
const $=id=>document.getElementById(id);
const el=(tag,text)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;return node};
const number=n=>n.toLocaleString('zh-CN');
const titles={B:'灯具与接待檐',C:'花草树木',D:data.live?'铺装与开挖':'地表铺装',E:'主岛实景',G:'庭院装饰'};
const {models,catalog,pics,master}=data;
const featured=models.find(m=>m.id==='E01')||models[0];
const panel=$('panel');
let group='',visible=[],current=null;
if(data.live){
  $('edition').textContent='低模版';
  document.querySelector('footer').textContent='本册为游戏低模和场景静帧。庭园源件保留烘焙前模型，低模烘焙保存同编号成品，原版图鉴保留在潮见岛庭园。目录与运行标识可查编辑说明。';
  document.title='潮见岛庭园低模图鉴 ｜ 海雾汤庭';
}
$('island').src=pics[featured.id];
$('island').alt=featured.name;
$('goto').textContent='查看 '+featured.id+' '+featured.name;
$('hero').onclick=()=>{if(!visible.includes(featured)){group='';$('search').value='';refresh()}show(featured)};
$('all').href=master;
$('lead').textContent='从一簇草到整座岛，查看 '+models.length+' 件模型与场景。按编号打开对应分册，核对原尺寸、材质和放置位置。';
for(const id of ['',...catalog.map(c=>c.id)]){
  const b=el('button',id?id+'  '+titles[id]:'全部');
  b.dataset.id=id;b.onclick=()=>{group=id;refresh()};$('tabs').append(b);
}
function refresh(){
  const terms=$('search').value.trim().toLowerCase().split(/\s+/);
  for(const b of $('tabs').children)b.setAttribute('aria-pressed',String(group===b.dataset.id));
  visible=models.filter(m=>(!group||m.id[0]===group)&&
    terms.every(t=>[m.id,m.name,m.object,m.key,m.runtime,m.type,m.original,m.baked,m.book,m.use,m.edit,m.source,m.file].join(' ').toLowerCase().includes(t)));
  $('grid').replaceChildren();
  for(const m of visible){
    const card=el('article'),open=el('button'),img=el('img'),title=el('strong');
    img.src=pics[m.id];img.alt='';img.loading='lazy';
    title.append(el('em',m.id),m.name);
    open.append(img,title,el('span',m.use),el('code',m.object));
    open.onclick=()=>show(m);card.append(open);$('grid').append(card);
  }
  $('count').textContent='显示 '+visible.length+' / '+models.length+' 件';
  $('none').hidden=visible.length>0;
}
function row(k,v){
  const dd=el('dd');
  if(v instanceof Node)dd.append(v);else dd.textContent=v;
  $('facts').append(el('dt',k),dd);
}
function detail(k,values){
  if(!values.length)return;
  const section=el('details'),list=el('ul');
  for(const s of values)list.append(el('li',s));
  section.append(el('summary',k+'（'+values.length+'）'),list);$('more').append(section);
}
function show(m){
  if(!m)return;
  current=m;
  $('name').textContent=m.name;$('ref').textContent=m.id+'　'+m.type;$('use').textContent=m.use;
  $('large').src=pics[m.id];$('large').alt=m.name;
  $('position').textContent=(visible.indexOf(m)+1)+' / '+visible.length;
  $('prev').disabled=$('next').disabled=visible.length<2;
  $('facts').replaceChildren();$('more').replaceChildren();
  const root=el('code',m.object);
  row('场景',m.scene);row('根对象',root);
  if(m.key)row(m.key===m.runtime?'运行标识':'放置标识',el('code',m.key));
  if(m.runtime && m.runtime!==m.key)row('运行标识',el('code',m.runtime));
  if(m.original)row('烘焙前',el('code',m.original));
  if(m.baked)row('低模成品',el('code',m.baked));
  if(m.tangents)row('原始切线',number(m.tangents)+' 个网格');
  row('宽×深×高',m.size.join(' × ')+' 米');
  row('网格',number(m.n)+' 个对象，'+number(m.t)+' 个三角面');
  if(m.frame)row('切换相机','第 1 帧看庭园近景，第 2 帧看主岛全景。');
  row('编辑提示',m.edit);row('来源',el('code',m.source));
  const here=r=>r[0]===m.id;
  detail('实景分层',data.layers.filter(here).map(r=>r[1]+'　'+number(r[3])+' 个网格'));
  detail('子对象与挂点',data.parts.filter(here).map(r=>r[2]+'　'+r[4]));
  detail('顶点组',data.groups.filter(here).map(r=>r[2]+'　'+r[3]));
  detail('材质',data.materials.filter(here).map(r=>r[1]+(r[2]==='是'?'　顶点色':'')+(r[3]?'　'+r[3]+' 张贴图':'')
    +(r[5]==='是'?'　切线法线图':'')+(r[6]==='MASK'?'　透明裁切 '+r[7]:'')));
  $('get').href=m.file;$('get').textContent='下载 '+m.file.slice(0,2)+' 分册';
  $('copy').textContent='复制根对象名';
  $('copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(m.object);$('copy').textContent='已复制'}
    catch{const r=document.createRange();r.selectNodeContents(root);getSelection().removeAllRanges();getSelection().addRange(r);$('copy').textContent='已选中，可复制'}
  };
  if(!panel.open)panel.showModal();
  panel.scrollTop=0;
  if(location.hash!=='#'+m.id)history.replaceState(null,'','#'+m.id);
}
const move=n=>show(visible[(visible.indexOf(current)+n+visible.length)%visible.length]);
$('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);
$('close').onclick=()=>panel.close();panel.onclick=e=>{if(e.target===panel)panel.close()};
panel.onclose=()=>{current=null;history.replaceState(null,'',location.href.split('#')[0])};
$('search').oninput=refresh;
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(panel.open){if(e.key==='ArrowLeft')move(-1);if(e.key==='ArrowRight')move(1)}
  else if(e.key==='/'&&e.target!==$('search')){e.preventDefault();$('search').focus()}
});
function fromHash(){
  const m=models.find(m=>m.id===location.hash.slice(1));
  if(m){if(!visible.includes(m)){group='';$('search').value='';refresh()}show(m)}
  else if(panel.open)panel.close();
}
window.addEventListener('hashchange',fromHash);
refresh();fromHash();
</script>
</html>
`;
const packed = JSON.stringify(data).replaceAll('<', '\\u003c');
await writeFile(join(stage, 'index.html'), template.replace('__DATA__', () => packed));
console.log('已生成离线图鉴', stage);
