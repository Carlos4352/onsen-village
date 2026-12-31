# 潮见岛的草坡收口

地图 1 从 P131 站在坡脚看 P130。原来左侧平台的草皮到转角就收成尖点，坡面上下各有一条明暗分界。现在草皮顺着平台转弯，坡肩的弧面延续到坡脚。走上坡、铺路和选格仍使用原来的高度和完整共边。挖低左边的 P133 时，露出的土壁跟着坡面的高差变化。

## 哪些地方可以收圆

| 交接处 | 做法 |
| --- | --- |
| 上下坡口 | 保留高度折线。接平地的一行使用向上的法线，向坡内约 12 厘米恢复按三角形面积加权的坡面法线，短边按比例缩小。 |
| 连续坡肩 | 坡和平台共用一个草岩截面。坡面顶缘沿原三角扇向内退，退距按高差的 28% 取值，最多 6.8 厘米。跨过原三角扇的分界时再切一刀，保留坡面高度。 |
| 内凹、外凸转角 | 用六个截面接一段圆弧，目标半径 26 厘米，按短边限缩。弧内的小块草地按两端和原角点所在的平面补齐。 |
| 旁边挖坑 | 先算水平坑底与坡侧的交点。交点两边分别确定哪一侧在上，岩壁只封到交点。土色和草色各自保留，避免在交点拉出异色三角。 |
| 多层交点、池沿或过短边 | 优先保持边界和高度，局部缩窄草边并贴到共用竖线。池岸仍由原池岸模型封口。 |

## 与地形的接口

[坡面](../../src/adapters/renderer/duoRamp.ts)读取模拟域已有的格心、轮廓和高程。[地表拼接](../../src/adapters/renderer/duoSurface.ts)决定哪些扇区可共用一个转角。[草岩批次](../../src/adapters/renderer/duoCorner.ts)保留母件 UV0，草地 UV1 每 1.35 米重复，岩壁沿连续断面的累计长度和高度每 1.30 米重复。草皮顶缘与坡面共用切线方向和颜色，[石板路染色](../../src/adapters/renderer/coastVerge.ts)也覆盖倾斜的接缝。

`DuoSurface` 的最后一个参数 `splitDug` 可传 `false`、`true` 或 `ReadonlySet<number>`。默认只用主材质。传 `true` 时全部坑底进入材质 1，传地块编号集合时只分流已经挖开的对应坑底。相邻同深度、材质不同的两块土各自保留原边界。未命中时不增加材质分组。

```ts
const soil = new Set([133])
const surface = new DuoSurface(master, view.grid, view.groundTiles, paint, view.seed, false, view.ramps, soil)
const { deck, edge } = surface.build()
```

沿用项目原创 `duo_ramp`、[duo_corner](../../public/assets/coast/duo_corner-lod1.glb) 和 A01 草地材质。没有新增模型或贴图。[美术规范](../art-assets/standard.md)采用三层台地和草坡、草地与开挖、材质与变形及实机复验条款。地图 1 新局的地形从 8,183 个三角面增加到 9,167 个，仍用草面和草岩两个批次，详见[面数口径](duo-corner.md#面数口径)。

## 固定机位复验

[离线测试](../../tests/browser/slope-review.spec.ts)使用[正式渲染器与固定镜头](../../tests/browser/slopeScene.ts)。潮见岛种子 1，第一人称眼高 1.48 米，垂直视野 64°，虚拟页面 1366 × 768。机位和目标均取格心，每帧核对准星拾取的地块。测试单独建立会话，不读写玩家存档。

| 文件后缀 | 机位与目标 | 观察点 |
| --- | --- | --- |
| `approach` | P31 → P165 | 低地接坡，坡口不出现横向硬线。 |
| `shoulder` | P310 → P165 | 坡面与平台交界的草皮连续，露出的岩面随高差收窄。 |
| `mouth` | P75 → P113 | 从高处向下看，坡口贴住平台，两侧转角没有穿面。 |
| `side` | P131 → P130 | 低处正看上坡，左侧平台的外角沿草岩剖面转弯。 |
| `dig` 至 `dig4` | P131 → P130，P133 每次下挖 25 厘米 | 从浅坑到低于坡脚，土色和草色不串，坑沿在交点闭合。 |

在本工作树按[后台验收](../../AI_WORKFLOW.md#验证命令)运行。Windows 下仅使用独立无头后台桌面。隔离校验失败时停止浏览器验收。截图在 `test-results/slope-review-*/`，文件前缀是实际后端。

```powershell
node node_modules/typescript/bin/tsc --noEmit
node node_modules/vitest/vitest.mjs run src/adapters/renderer/duoRamp.test.ts tests/duo-corner.test.ts
node node_modules/vite/bin/vite.js build
python -X utf8 scripts/test-background.py tests/browser/slope-review.spec.ts tests/browser/terraces.spec.ts
```

两后端实测为 WebGPU 和强制 WebGL 2。几何检查使用上传后的 Float32 顶点，核对反向配边、法线、切线、颜色、UV1 和坡面拾取。单独检查开挖材质分组、铺路和池岸。长测参数见[共用角件复现说明](duo-corner.md#复现)。本次没有测量高客流下的持续帧率。
