// Pack the installed game bytes, independent of the Blender work files.
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { strToU8, zipSync } from 'three/addons/libs/fflate.module.js'

const root = new URL('../../../', import.meta.url)
const budget = await readFile(new URL('../budget.json', import.meta.url))
const rows = JSON.parse(budget)
const names = { base:'底色', normal:'法线', orm:'遮蔽、粗糙度、金属度', emissive:'发光' }
const files = { 'budget.json':budget }
const gallery = []
const total = key => rows.reduce((n, item) => n + item[key], 0)
const format = n => n.toLocaleString('zh-CN')
let count = 0
for(const item of rows) {
  const { id, name, key, version, source, triangles, materials, maps } = item
  const base = id + '/' + id
  const glb = await readFile(new URL('public/assets/coast/' + key + '-lod1.glb',root))
  if (createHash('sha256').update(glb).digest('hex').slice(0,12) !== version)
    throw new Error(id + ' 已更新，请先安装整套烘焙成品并更新采集图。')
  files[base + '.glb'] = glb
  const preview = new URL('本地交付/低模图鉴源件/' + id, root)
  if(!glb.equals(await readFile(new URL(preview.href + '.glb'))))
    throw new Error(id + ' 的预览原件与游戏版本不同。')
  files[base + '.jpg'] = await readFile(new URL(preview.href + '.jpg'))
  const end = 20 + glb.readUInt32LE(12)
  const doc = JSON.parse(glb.subarray(20, end))
  const pbr = doc.materials[0].pbrMetallicRoughness
  const slots = {base:pbr.baseColorTexture, normal:doc.materials[0].normalTexture,
    orm:pbr.metallicRoughnessTexture, emissive:doc.materials[0].emissiveTexture}
  const links = []
  for(const {name:slot} of maps) {
    const image = doc.images[doc.textures[slots[slot].index].source]
    const view = doc.bufferViews[image.bufferView]
    const start = end + 8 + (view.byteOffset ?? 0)
    const path = base + '-' + slot + '.png'
    files[path] = glb.subarray(start, start + view.byteLength)
    links.push('<a href="' + path + '">' + names[slot] + '</a>')
    count++
  }
  gallery.push(`<article><a href="${base}.jpg"><img src="${base}.jpg" alt="${name}" loading="lazy"></a>
    <section><h2><span>${id}</span> ${name}</h2>
    <p>${format(source)} → <strong>${triangles} 面</strong> · ${materials} 材质 · ${maps[0].width}²</p>
    <nav><a download href="${base}.glb">GLB ↓</a>${links.join(' ')}</nav></section></article>`)
}
const title = '潮见岛 · 庭园低模与贴图'
const summary = `${rows.length} 件模型，共 ${format(total('source'))} → ${format(total('triangles'))} 个三角面。每件计一次，${count} 张 PNG 从对应 GLB 直接提取。`
const guide = [
  '把编号目录内的 GLB 导入 Blender，保留文件里的法线、切线、UV 和裁切阈值。贴图已内嵌，独立 PNG 可用于绘制和复查。',
  '底色和发光用 sRGB。法线用非彩色数据，经法线贴图节点按切线空间 OpenGL +Y 接入。ORM 用非彩色数据，红为遮蔽、绿为粗糙度、蓝为金属度。缺少的通道沿用材质常量。',
  '单件按米制原尺寸交付。B03 保留灯笼挂点，庭园摆放缩放为 0.71。C07 只计岛体，场景另配六块各 76 面的礁石，岛上树木单计。G03 至 G05 每件的两个材质共用各自图集。',
  '来源为海雾汤庭的新版制作件。树木和摆件按单件少于 1,000 个三角面控制。这里的面数是本项目实测值。'
]
files['说明.txt'] = strToU8('\uFEFF' + [title, summary, '解压后打开 index.html 查看全图和单件链接。', ...guide].join('\r\n\r\n'))
files['index.html'] = strToU8(`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f1e8;color:#213f38;font:16px/1.6 system-ui,sans-serif}
main{max-width:1410px;margin:auto;padding:4vw}h1{font-size:clamp(24px,4vw,48px);margin:.4em 0 0}header{max-width:900px}
details{font-size:15px}summary{cursor:pointer}div{display:grid;gap:20px;grid-template-columns:repeat(auto-fit,minmax(min(270px,100%),1fr));margin:32px 0}
article{background:#fffdf7;border-radius:16px;overflow:hidden;border:1px solid #deded1}img{display:block;width:100%;aspect-ratio:32/27;object-fit:cover}
section{padding:16px}h2{font-size:20px;margin:0}span{font:700 15px monospace;color:#8d5a2c}article p{margin:6px 0 12px;color:#50645d;font-size:14px}
nav{display:flex;flex-wrap:wrap;gap:6px}a{color:#11634c;text-underline-offset:3px}nav a{font-size:13px;background:#e1ede4;padding:5px 10px;border-radius:7px;text-decoration:none}
nav a:first-child,nav a:hover{background:#225c4c;color:white}a:focus-visible{outline:3px solid #ca7637}
</style><main><header><small>海雾汤庭　/　游戏运行资产</small><h1>${title}</h1>
<p>${summary}</p><details><summary>如何导入和接线</summary>${guide.map(s=>'<p>'+s+'</p>').join('')}</details>
</header><div>${gallery.join('\n')}</div><a href="budget.json">查看版本、顶点与贴图明细</a></main></html>`)
const zip = zipSync(files, {level:0})
await writeFile(new URL('本地交付/潮见岛低模与贴图.zip',root),zip)
console.log(summary, zip.length + ' 字节')
