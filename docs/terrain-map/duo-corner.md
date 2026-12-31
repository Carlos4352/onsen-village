# 共用草岩角件与地形验收

在本地游戏地址后加 `?preview=terrain&seed=1`。右侧切换样地，点「分件着色」数角件，按 G 叠加格线。这个入口直接使用潮见岛的地图、工具和渲染器，启动时暂停时间，不读写经营进度。右键拖动平移，滚轮可以放大到 9 倍。点「还原样地」重建整张样图，保留当前验收位置。要继续自己的进度，点「返回海岛」。

## 接手复验

| 定位参数 | 观察位置 | 通过条件 |
| --- | --- | --- |
| `&site=11` | P11 三角 | 三件从格心延伸到外轮廓。转角不能相互穿透。 |
| `&site=24` | P24 四角，默认位置 | 四件围成一块台地。接缝竖直，关掉分色后高光连续。 |
| `&site=12` | P12 五角 | 五件归同一格。按 7 在一角放灯，按 1 从另一角下铲会被占用检查拦下。 |
| `&site=291` | P291 海岸 | 只沿海侧收口。两旁挖到潮线以下时看不到背景。 |
| `&site=64` | P64 连挖 | 同时检查内凹角、相邻坑深不同的支壁及上方的连续草边。 |

[样地脚本](../../src/app/coastTerrainScene.ts)用地图 1 的普通下铲命令打开泉眼，并挖低四块样地周围的邻格及对角格。重复邻格只挖一遍。共 31 个已挖地块，地表高程来自实际快照。再点一个未挖地块，整块下挖 0.25 米。切换位置保留试挖，刷新还原。普通游戏 `?seed=1` 从正常进度开始，使用相同模型。固定旧布局试玩和 `?grid=legacy` 保留旧地表供对照。

## 复用方式

- [三层台地](README.md#台地如何影响玩法)沿用本页的角件。草坡由 [RampDeck](../../src/adapters/renderer/duoRamp.ts) 按对偶格的格心和轮廓点生成，坡侧用同一套草岩剖面收口。独立样地保留平地起点，便于复查固定面数和开挖深度。正式地图的面数随坡口、挖深和池岸变化。
- [duo_corner](../../public/assets/coast/duo_corner-lod1.glb) 是唯一的草岩角件母件。米制、Y 向上，1 个网格、1 个材质、9 个控制点、45 个顶点，内嵌 512 × 512 切线法线贴图。用 [制作源](../../art-source/duo-corner.mjs) 修改剖面、烘焙和绑定。直壁与转角不按格子的角数另建模型。
- [DuoCorner](../../src/adapters/renderer/duoCorner.ts) 读取六个截面、一个平顶中心和两个岩面控制点。弯角以 0.32 米为目标半径，内外角共用三段弧，短边限缩。草皮平面法线朝上，从内收 8 厘米过渡到外鼓 6.5 厘米，沿圆弧收回竖壁。两点岩面仅沿水平外法线偏出最多 32 和 15 毫米，左右变化取决于种子和原格编号。直壁保留一个四边形，第三种高度在接缝处结束时才切分接缝。
- [DuoSurface](../../src/adapters/renderer/duoSurface.ts) 按原四边形中心读取相邻四个扇区的高度。平地合并，内侧岩壁省去，露出的角件在 CPU 上按共边变形，汇入一个索引批次。平顶另成一批。仅共点的两个坑各自收圆。多级地面在较高的草皮下共用竖直接缝。[海岸](../../src/adapters/renderer/duoShore.ts)与海面裁切共用同一条平面轮廓。
- 「分件着色」只给实际生成的角件顶点分色，邻件区分开，远处的颜色会复用。同高时被合并的平地没有内墙。G 切换逻辑格线，选格、蓄水面积、通路与装饰占地始终由[对偶地块](dual-grid.md)决定。

## 面数口径

统计地形索引数除以 3，不含海面、道路、池岸、植被、角色、特效、辅助线及界面。底部没补不可见封面。地块共边会消去被遮挡的面，不能按全岛格数乘以母件面数。

| 对象 | 三角面 | 构成 |
| --- | ---: | --- |
| 一件完整母件 | 59 | 平顶 5、草边 40、石壁 14 |
| 一段直边 | 10 | 草边 8、石壁 2 |
| 地图 1 三层台地新局 | 9,167 | 含九条[圆角草坡](slope-joins.md)的草面批次 2,782，草岩批次 6,385 |
| 地图 1 平地对照，未挖 | 5,589 | 平顶批次 2,403，草岩批次 3,186 |
| 地图 1 平地对照，单挖 P24 一米 | 5,829 | 平顶批次 2,427，草岩批次 3,402 |
| 地图 1 验收样地 | 8,611 | 平顶批次 2,605，草岩批次 5,982，低于潮线的断面 24 |

## 复现

在工作树根目录使用 Node 22。第一条命令只检查制作源重建结果和模型是否逐字节相同，明确重导时才追加 `--write`。

```powershell
node art-source/duo-corner.mjs
node --experimental-strip-types docs/art-assets/sync.ts --check
node node_modules/vitest/vitest.mjs run tests/duo-corner.test.ts
$env:RAMP_SEEDS='512'
node node_modules/vitest/vitest.mjs run src/adapters/renderer/duoRamp.test.ts
Remove-Item Env:RAMP_SEEDS
$env:DUO_SEEDS='512'
node node_modules/vitest/vitest.mjs run tests/duo-corner.test.ts
Remove-Item Env:DUO_SEEDS
```

[几何检查](../../tests/duo-corner.test.ts)按实际上传的 Float32 坐标检查。长测使用种子 0–511，每个种子检查平地、两种密度的等深坑、十二档深度混挖以及加入池格的组合。无池的 2,048 组核对边的反向配对与海岸投影面积。含池的 512 组保留池岸开口，仅查几何朝向、退化与切线基。池体和经营另由 [对偶格回归](../../tests/dual-parcels.test.ts) 检查。

构建后在 Windows 按[后台验收流程](../../AI_WORKFLOW.md#验证命令)运行以下命令。确认独立后台桌面后才执行浏览器操作。隔离失败时停止画面测试。

```powershell
python -X utf8 scripts/test-background.py tests/browser/terrain-review.spec.ts tests/browser/quad-poles.spec.ts
```

[美术规范](../art-assets/standard.md)采用岛形与网格、草地与开挖、池岸与入口、材质与变形条款。新角件的五行剖面和九点绑定由专用测试校验。旧 A01 的四角权重、13 个采样点和六件试拼保留在原有对照测试中。[坡道检查](../../src/adapters/renderer/duoRamp.test.ts)覆盖草坡、侧挖、浅挖、深挖和池岸，核对缝合、顶点色、纹理坐标和切线。大地图与高客流的持续帧率需另行验收。
