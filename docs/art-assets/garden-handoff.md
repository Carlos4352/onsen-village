# 露天-10 · 庭园低模与地面交接

**2026-12-28 · 海雾汤庭 / 潮见岛**　以 `85741c2` 的游戏和新版制作件为起点。当时加载 **28 个 GLB**。现版另加载[草岩角件](../terrain-map/duo-corner.md)，共 29 件。本批替换草地、石灯、接待檐，新增 18 个独立低模文件。另 7 个运行文件沿用。模型、贴图、渲染接入与测试一起交接。

[逐件面数与版本](budget.json) · [全部 GLB 规格](README.md#glb-规格) · [11 件装饰与存档标识](../gameplay/garden-delivery.md#庭院交付表) · [同机位对照与重建方法](style-study.md) · [制作规范](standard.md)

## 怎样确认拿到新版

先在开发服务查看 [模型拆解台](study.html#models)。C05 切换高模、软边低模和烘焙成品时，面数应分别为 9,396、536、536。D09–D13 依次展示浅挖、深坑、对角、连挖与错层。E01 是固定时刻的展示布景，正式新档仍由游戏生成。

| 核对对象 | 游戏文件 | 单件三角面 | 本批 SHA-256 前 12 位 |
| --- | --- | ---: | --- |
| A01 草地 | [ground-lod1.glb](../../public/assets/coast/ground-lod1.glb) | 288 | `95cd9aae904a` |
| B03 梨灯，游戏显示石灯 | [lamp-lod1.glb](../../public/assets/coast/lamp-lod1.glb) | 480 | `c11a415908c9` |
| B04 接待檐 | [desk-lod1.glb](../../public/assets/coast/desk-lod1.glb) | 848 | `f6f0c6a4a82f` |
| C05 阔叶树 | [c05-lod1.glb](../../public/assets/coast/c05-lod1.glb) | 536 | `634ef1d71ef6` |
| G08 竹篱 | [g08-lod1.glb](../../public/assets/coast/g08-lod1.glb) | 356 | `816bfc61f241` |

构建后查 `dist/version.json` 的 `models`。应有 29 件。若仍只有 10 件，检查工作目录、启动服务的仓库及网页所用版本，再重启对应开发服务或更新单文件包。制作索引另列两件高模 `lamp_high` 与 `desk_high`，它们放在 `art-source/`。拆解台只装入需要展示的 26 个游戏模型，游戏还加载苔灵、木桶与草岩角件。

## 各组如何接入

| 负责组 | 沿用的约定 | 本次变化 |
| --- | --- | --- |
| A · 模拟和存档 | [装饰目录](../../src/domain/decorations.ts)、四向角度、v3 存档、拾取与蓄水 | 继续写入 `pine`、`fence`、`lamp` 等键。资源编号只在渲染侧使用，无需迁移玩家数据。 |
| B · 美术和渲染 | [庭院注册表](../../src/adapters/renderer/garden/index.ts) 的 `drawDecoration` 与 `blocksCamera` | [CoastAssets](../../src/adapters/renderer/coastAssets.ts) 默认载入全套。C01–C03、C14 为草花，C04–C07 为远景和岛体，G01–G10 与 B03 为可摆件，B04 用于远岛。两档画质与摆放预览共用成品。 |
| C · UI 和交互 | 石灯 `lamp` 和纸灯 `lantern` 是两个选项，工具 7 选装饰，Q 转向 | [第一人称](study-shots/after-game.jpg)、[庭院](study-shots/after-garden.jpg)、[开挖](study-shots/after-dig.jpg)可作界面取景依据。继续以游戏投影确定准星和人物气泡。 |
| D · 工程集成 | 保留 `coastModelUrl` 的文件版本和相对基址 | 连同 `public/assets/coast/`、渲染器、索引、测试、制作源一起接入。引入单件时核对 [budget.json](budget.json) 与成品 SHA。不要用旧的十件清单覆盖。 |

A01 保留四角权重与世界 UV，草土过渡来自 [coastVerge.ts](../../src/adapters/renderer/coastVerge.ts)。开挖后的顶面由 [coastDual.ts](../../src/adapters/renderer/coastDual.ts) 与 [coastExcavation.ts](../../src/adapters/renderer/coastExcavation.ts) 生成三段弧面，半径上限 6.8 厘米，浅挖和狭窄相交处收小。原有 A02–A06、B01 苔灵、B02 手持木桶继续沿用。

## 接手制作时

- 20 件烘焙低模逐件各算一次，共 7,356 面，单件最多 848 面。树与摆件单件上限 999 面。使用米制、Y 朝上、UV0、平滑法线和切线，保留灯笼挂点及轮廓。法线按 OpenGL +Y 读取，底色与发光为 sRGB，法线与 ORM 为线性。
- 本批为项目原创。遵循制作规范中的通用要求、草地与开挖、池岸与入口、材质与变形、庭园低模和烘焙、角色与布景、交付与验收条款。参考图只用于分析。旧基础册仍有原有制作件和历史静帧，遇到同编号时先核对运行文件和当前补充册。
- 运行文件在 `public/assets/coast/`。程序高模来自 [garden](../../src/adapters/renderer/garden/)，两件保留高模在 `art-source/`。高模采集使用 `capture.mjs --source`，普通采集读取当前成品。改完制作源须重烘、安装、重建索引。详见[分组说明](style-study.md#6从制作源重建交付包)。
- 本地交付目录中，`潮见岛庭园低模/` 含总册、分册、图鉴和对照表，`潮见岛低模与贴图.zip` 含 20 个 GLB 和 52 张 PNG。编辑副本与打包成品分开保存。只拉取 Git 时可按重建步骤生成，离线交付物不进版本库。

## 复验范围

在项目根目录使用 Node 22。索引内容随分支中的代码位置变化，合并时保留该工程自己的目录规则和已有清理，再按需重建。

```powershell
node --experimental-strip-types docs/art-assets/sync.ts --check
npm.cmd run typecheck
npm.cmd test -- tests/art-catalog.test.ts tests/coast-assets.test.ts tests/coast-terrain.test.ts src/adapters/renderer/garden
npm.cmd run build
npm.cmd run build:offline
```

浏览器核对地图 1 的 WebGPU 和 `?seed=1&backend=webgl2&quality=low`。Windows 上的自动化预览遵循本机指针保护规则，隔离上下文先在空白页确认模拟保护完整，再进入游戏，结束释放并关闭。原生锁定另用独立测试机。

美术工作区 223 项单元测试通过。海岛浏览器首轮通过 21 项，另两项在模拟锁下补发相同相对位移后通过。新版本的实际整合验证以目标工程的本地记录为准。未进行原生锁定与 8,000 格压力验收，模型减面比例不可直接当作帧率提升。
