# BOR 温泉乡 · 潮见岛模型库

双击[模型图鉴](index.html)，按编号、中文名、用途或对象名搜索。图鉴包含 A–E 系列。点缩略图查看模型与分册的对应关系。[模型对照表](model-index.xlsx)还列出子对象、挂点、顶点组、岛屿分层和转角组合。图鉴和表格都可离线使用。

## 从哪里打开

[00-onsen-all.blend](00-onsen-all.blend) 包含图鉴场景 00 和下面五个编辑场景，内嵌 25 张贴图。00 以展示尺寸陈列本版单件及拼装样例。用 Blender 顶栏的场景菜单切换到 01 至 05，按原尺寸编辑。总文件与各分册是独立副本，修改其中一份不会联动其他文件。

|分册|编号|内容|
|---|---|---|
|[01 地表与池岸](01-ground-banks.blend)|A01–A07|草地、直岸、凹凸转角、木梯、石阶、草地四边面原稿|
|[02 角色、道具与水效](02-people-props.blend)|B01–B12|苔灵、苦工、桶、梨灯、接待檐、铲子和水效静帧|
|[03 植被、车站与远景](03-island-scenery.blend)|C01–C13|草簇、花木、离岛、引桥、站台和列车|
|[04 道路、挖坑与成池](04-terrain-samples.blend)|D01–D16|路口、连片草地、单坑、连坑、错层开挖、两种入口和四格连池|
|[05 潮见岛实景](05-island-map.blend)|E01|地图 1 在第 65 个模拟时刻的 284 格地形，分九层，可分别隐藏|

共 49 条海岛模型与场景记录。表中 CT 编号另指 64 种地块组合，同一段岸件可以反复使用。地块组合已去掉临海选项，海岸岩壁留待单独制作。

## 怎样找到和复用模型

- 在大纲视图输入编号或根对象名，例如 `A05_bank_ladder`。选中后按小键盘句点聚焦，按小键盘 0 查看全图。每个文件的文本编辑器都有中文索引。
- 隐藏「展示辅助」集合可收起编号、相机、灯光和拓扑示意。C01 至 C03 上方是十倍放大展示，原件在下方。
- 单位为米，Z 轴向上。游戏坐标 (X, Y, Z) 在 Blender 中对应 (X, −Z, Y)。把单件复制到新场景后，只选其根对象按 Alt+G 即可清除陈列位移。整岛保留原世界坐标。
- 在 Blender 偏好设置的「文件路径 → 资产库」添加本目录，保留总文件旁的 [blender_assets.cats.txt](blender_assets.cats.txt)。在资产浏览器中按分类拖入原尺寸集合。
- 检查地表可对照 A01 的四组变形权重和 A07 的 144 个四边面。A02 至 A04 保留 `_SWEEP` 截面参数。检查木梯可从 A05 的 17 个顶点组选中踏板或扶手，再到 D14 和 D16 看拼装结果。

## 文件来源和回写

苔灵、桶、梨灯和接待檐由游戏 GLB 还原，保留运行网格、材质与挂点。库外高模、原始修改器及角色动作未随包提供。程序生成的地形、角色姿态和水效保存为可编辑的静态样本，动态表现以游戏为准。

B05 店主、B06 长柄铲和 B07 桶内水面对应项目的 src/adapters/renderer/coastAttendant.ts。店主眼高 1.48 米，含帽约 1.80 米。B06 的原点是手握点，铲头指向 Blender 局部 +Z。E01 第 09 层保留人物原位，工具跟随店主。

分册用于编辑和查阅，游戏不会自动读取分册。草地制作源是项目里的 `art-source/ground-template.blend`，对应 A07 的 `GrassRest`。在项目根目录备份好已有资源后，使用 Blender 4.2 和 Node 22 运行下列命令，导出草地并重建五个岸件。修改岸件截面时需同步调整制作脚本。

```sh
blender -b art-source/ground-template.blend --python-exit-code 1 --python art-source/quad_template.py -- --export-only
node --experimental-strip-types art-source/bake-tiles.mjs
npm test -- tests/coast-assets.test.ts tests/coast-terrain.test.ts
```
