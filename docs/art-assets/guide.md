# 美术资产使用与维护

制作或替换前必读[美术资产制作与验收规范](standard.md)。其中包括实机对照图、各类资产的制作要求和交付检查项。

庭院装饰按[制作单](../gameplay/outdoor-art.md)与[程序拆分](../gameplay/outdoor-code.md)更新稳定标识及绘制注册表。

种植、烤团子、煮茶和调汤先看[四个工位的近景](../gameplay/workshop-3d/README.md)。按[美术清单](../gameplay/workshop-3d/art.md)拆活动件，和[程序](../gameplay/workshop-3d/systems.md)一起试固定镜头。用 `/?preview=workshop` 在岛上走近模型，按 F 试动作。换模型前看[部件、贴图和重烘步骤](../gameplay/workshop-3d/lowpoly.md)。概念图只在图册里，常规经营暂不摆这四个工位。

## 怎么找

叠翠岛暂停开发。旧条目在[叠翠岛归档](README.md#叠翠岛归档)里保留原编号，同步时不扫描 `square/`。要找旧入口插图，可以用 `git show f0392cb:开始游戏.html`。要查当时各条目的完整文件和行号，用 `git show f0392cb:docs/art-assets/README.md`。

- **查 Blender 模型**　见[本地美术源库](#本地美术源库)。离线图鉴按编号显示缩略图、用途和根对象名，对照表列出分册、挂点及可选顶点组。
- **按名字或路径查**　打开[分类索引](README.md)，按 Ctrl+F 搜“木桶”、`pail`、`icon.bucket`、`coastMotion.ts` 或“桶内水面”。文件链接指向实物，带行号的链接指向代码或制作需求。
- **按外观查**　在仓库根目录用 Node 22 执行 `npm ci`、`npm run dev`，在终端给出的地址后加 `/docs/art-assets/index.html`。选分类、入口和状态，点条目查看使用条件。拖动 GLB 可旋转，滚轮缩放。加 `?backend=webgl2` 可切换兼容预览。该页面依赖 Vite 开发服，不随游戏打包。
- **看实机**　默认海雾汤庭（潮见岛）用 `/?seed=1`，V 切换第一人称和越肩，C 调视野，M 进俯视，G 查看对偶格。工坊用 `/?mode=grid&seed=1&step=dual`。原始模型预览使用独立灯光，不含地格变形、场景比例、程序动画和游戏状态。
- **看角色和道具**　用 `/?preview=camera` 打开有灵客、石岸、纸灯、竹篱和木桶的同一机位。按 V 看越肩，按 C 收起面板后可以走动。要复现固定画面，刷新后点「恢复默认」。试镜只保存镜头偏好。
- **看对偶地块**　打开 `/?preview=terrain&seed=1`，切换「分件着色」检查 [duo_corner 的三至五件拼合、连挖及海岸收口](../terrain-map/duo-corner.md)。
- **看地面**　打开 `/docs/art-assets/index.html?model=ground&fit=grass` 并压低镜头，检查是否出现网格状亮边或阴影。把 `fit` 改为 `soil`、`trench` 或 `tier`，依次检查单坑斜边、连坑转角和不同开挖深度的衔接。
- **看实拼**　选草地或任一池岸、入口模型，切换“连片草地”“单格土坑”“转弯连坑”“错层开挖”“窄口木梯”“同口石阶”“连池与石路”。用 `/docs/art-assets/index.html?model=bank_ladder&fit=ladder` 可直达窄口，末尾加 `&backend=webgl2` 可强制兼容后端。预览使用独立的地图 1，按真实指令施工，复用游戏地形和池水，省去人物、蒸汽与界面，不读写进度。拖动检查侧缝，滚轮放大查看板底和入水口。
- **找缺件**　筛选“未实装清单”看计划，筛选“占位”看临时替代，存在尚未使用的资产时，状态列表才会出现“未接入”。程序造型也可以已接入，例如铲子可用但独立精模待补。一个条目可代表一组变体。

基础图鉴的 B01、B12 对应现用苔灵和独立光环。B05 店主、B06 长柄铲、B07 桶内水面均对应 [coastAttendant.ts](../../src/adapters/renderer/coastAttendant.ts)。基础库 E01 第 09 层展示店主握铲。补充库 E01 只看庭园布置，未导出人物。制作新资产时以[角色与布景规范](standard.md#角色与布景)中的当前比例和挂点为准。

## 本地美术源库

游戏和 GitHub Pages 使用 `public/assets/coast/` 中的 29 个 GLB（含对偶地块的共用草岩角件）。工坊读取同一 A01 的 GrassRest 四角权重，A07 只供编辑。开发图鉴的原件与实拼共用游戏的[模型地址](../../src/adapters/renderer/coastModelUrl.ts)。地址中的 `v` 对应[模型版本表](README.md#glb-规格)。表中另有两份仅用于重烘焙的高模 `lamp_high` 和 `desk_high`。同名换件后重新构建，核对实际请求和版本表。

- **现用庭园**　打开 `本地交付/潮见岛庭园拆解台.html` 查看高模、软边低模和成品，或在开发服务中打开[拆解台](study.html)。`本地交付/潮见岛庭园低模/` 独立收录 33 项。用 `00-garden-all.blend` 查看总览，用 02、03、04、05 分册看灯具与接待檐、植被、地形、庭园快照，用 `07-garden.blend` 查 G01–G10。可导入的 20 件游戏 GLB 与 52 张提取贴图集中在 `本地交付/潮见岛低模与贴图.zip`。面数和烘焙方法见[风格研究](style-study.md)。
- **基础库**　A–E 的 49 项位于 `art-source/outputs/onsen-20261226/`，在该目录打开 `index.html` 查离线图鉴，`model-index.xlsx` 查对照表，`README.md` 查总文件、五个分册和资产分类的用法。美术库页面在检测到图鉴时提供入口。
- 仓库已包含 A07 草地母件、导出脚本及三份烘焙脚本。按[重建步骤](../3d-asset-list.md#05重建地块与烘焙)可独立重建 A01–A06，无需安装离线模型库。
- 运行 `node --experimental-strip-types docs/art-assets/sync.ts --check` 校验登记。每次都检查草地母件、导出和烘焙脚本、运行模型、代码与图标。离线模型库按需安装，检测到任一登记文件就检查整套资料。

## 核对 Blender 分册

下列脚本只核对 12 月 26 日基础库的 00–05 册。补充库另按[庭园归档步骤](style-study.md#打包与归档)核对。遇到 B03、B04、C01–C07 等重号时，现行庭园模型以 [budget.json](budget.json) 和游戏 GLB 为准。

在配有源库及 `tests/blender_library.py` 的美术工作区执行本节检查。

在项目根目录用 Blender 4.2 或 5.3 执行下列命令。脚本会核对 7 张表、离线图鉴、总文件和 5 个分册中的根对象、挂点、顶点组、三角面数、实景集合、资产分类和内嵌贴图。检查时不会保存文件。

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python tests/blender_library.py
```

## 按分类使用

|需求|从哪里改|使用示例与边界|
|---|---|---|
|模型和内嵌材质|[加载库](../../src/adapters/renderer/coastAssets.ts) · [拼接规范](../3d-asset-list.md)|先 `await kit.load()`。灵客用 `createMoss(kit, 地图编号, 来客编号)`，静态重复件用 `batch.model('lamp', x, y, z)` 后 `batch.build(root)`。实例共享几何、材质和贴图，统一由库释放。|
|地格与岸件|[四角模板](../../src/adapters/renderer/coastDual.ts) · [场景拼装](../../src/adapters/renderer/coastTerrain.ts)|地面读 `_CAGE_WEIGHT`，直岸和角岸按 `piece.part` 选件，通过 [Surface](../../src/adapters/renderer/coastMasonry.ts) 读取 `_SWEEP`。实拼时凹凸岸取各自几何，共用直岸材质。梯、阶保留刚体尺寸。插口和断面改动先看拼接规范。|
|角色与动作|[店主与工具](../../src/adapters/renderer/coastAttendant.ts) · [苔灵与水效](../../src/adapters/renderer/coastMotion.ts)|灵客的轨迹、上下车、漂浮由代码驱动。模型统计中动画片段为零时也可以有动作。|
|海岛 UI|[面板](../../src/ui/coastHud.ts) · [图标](../../src/ui/coastIcons.ts) · [样式](../../src/ui/coast.css)|`icon('bucket')` 输出内联 SVG，使用 24×24 坐标和 currentColor，按钮保留中文标签。工具键与现有 `tools` 对齐。|
|工坊 UI|[主格](../../src/app/gridLab.ts) · [对偶格](../../src/app/dualLab.ts)|工坊使用动态 SVG。共用加载样式见 [style.css](../../src/app/style.css)。|
|制作与导出|[Blender 母件](../../art-source/ground-template.blend) · [导出脚本](../../art-source/quad_template.py)|备份源文件后照[导出步骤](../3d-asset-list.md)用 Blender 4.2 导出，检查权重、中线和边界。运行[地块烘焙入口](../../art-source/bake-tiles.mjs)打包地表和五件岸件。LOD1 是轻量件的命名。|

## Shader

本次盘点未发现独立 GLSL、WGSL、TSL 或自定义 ShaderMaterial。查找页搜索 `shader` 可定位现用材质和相关效果。

|画面|实现位置|调整方式|
|---|---|---|
|池水、地表、道路|[CoastTerrain](../../src/adapters/renderer/coastTerrain.ts)|MeshStandardMaterial。rebuild 定义贴图、透明度和粗糙度，update 读快照调池水高度和颜色。|
|草皮、开挖|[地表分区](../../src/adapters/renderer/coastDual.ts) · [轮廓与土壁](../../src/adapters/renderer/coastExcavation.ts)|同高草地使用统一切线框架和世界 UV1，改坑口轮廓看 digProfile，改草根厚度和土色看 ExcavationWalls。|
|远海|[ocean](../../src/adapters/renderer/coastSea.ts)|MeshBasicMaterial 读取到岸距离生成的 DataTexture，改 palette 和分带距离。|
|喷柱、蒸汽、波圈|[CoastMotion](../../src/adapters/renderer/coastMotion.ts)|曲线管与标准材质、CanvasTexture 与 SpriteMaterial、圆环与基础材质。|
|选区、网格线、光雾|[CoastRenderer](../../src/adapters/renderer/coastRenderer.ts)|MeshBasicMaterial、LineBasicMaterial、方向光、半球光和指数雾。低档关闭阴影。|

新增着色逻辑优先使用两后端均可用的 Three.js 材质或 TSL。渲染只消费模拟快照，不在 Shader 或 UI 推算水量、经营结果。修改材质、贴图或动画后，分别验证默认后端和强制 WebGL 2。

## 登记和同步

四角地块的后续优化以[角件制作表](corner-table.md)为准。每个模型可用 `corners` 绑定一个或多个编号，参见[选件规则与制作要求](corner-guide.md)。同步命令同时更新资产索引和角件表。

[entries.ts](entries.ts) 是人工登记表，查找页直接读取它。[README.md](README.md) 由工具生成，手改会在下次同步时被覆盖。文件按用途保留原路径，避免破坏运行时加载、工坊、导出脚本和接缝测试。

1. 把制作源放在 `art-source/`，海岛运行模型放在 `public/assets/coast/<ID>-lod1.glb`。UI、渲染代码仍在各自模块。新文件先补来源、作者、许可依据和用途。无明确授权的外来资源不得入库。
2. 在登记表相应分组添加记录。稳定 ID 不重复。已有计划落地时更新原记录，删除替代项前核对实际使用位置。未被加载器使用的文件先标“未接入”。
3. 运行同步命令，查看新增或变化的行。发现未登记文件、加载 ID 或图标时会列入“待登记”并返回非零。原文件丢失、引用失效或存在重复 ID 时，工具保留旧索引并报告错误。
4. 补齐登记后重新同步，把条目、索引、资产和引用改动一起交付。现有 `npm test` 会只读检查索引是否过期。

在根目录使用 Node 22.16 或同系列支持类型擦除的版本。项目已包含所需的 TypeScript 依赖。

```powershell
node --experimental-strip-types docs/art-assets/sync.ts
node --experimental-strip-types docs/art-assets/sync.ts --check
npm.cmd test -- tests/art-catalog.test.ts tests/coast-assets.test.ts
```

在 Windows 上连续制作时，可在另一个终端开启监听，按 Ctrl+C 停止。保存文件后自动重新扫描并写索引。日常启动游戏不会修改仓库。

```powershell
node --experimental-strip-types --watch-path=public --watch-path=art-source --watch-path=src --watch-path=docs/art-assets/entries.ts --watch-path=docs/art-assets/corners.ts --watch-path=data/coast.json docs/art-assets/sync.ts
```

### 登记示例

以下仅示范字段。填入实际路径、名称与凭据，获得明确许可后再入库。

```ts
{
  id: 'prop.sign', name: '指路牌', group: '模型与内嵌贴图',
  mode: '海岛', status: '未接入', file: 'public/assets/coast/sign-lod1.glb',
  use: '预备用于站台出口，尚未放入场景。',
  origin: '作者、授权记录、源工程位置和导出版本'
}
```

- **新增已接入模型**　在 `modelIds` 和场景中接入后设置 `model: 'sign'`、`status: '已接入'`，填写 `refs: [['src/adapters/renderer/coastSea.ts', "base.model('sign'"]]`。加入加载清单只说明会请求文件。声明为已接入前要确认有实际使用点。不要把外部授权件套用现有原创模型的来源描述。
- **新增图标**　在 `coastIcons.ts` 加键，HUD 调用后用 `icon('新键', '中文名', '使用位置')` 登记。第四参为 true 表示经工具栏的 `icon(tool)` 使用。未用的图标填完整记录，带 `icon` 键和“未接入”状态。
- **程序造型和特效**　在对应模块实现后用 `code(fx, '唯一ID', '名称', motion, '可定位的源码片段', '触发条件')`。自定义着色器分组使用 `Shader`，外置文件填 `file`，内联代码用 `refs` 指向所在文件及符号。一个条目可有多个定位点。
- **替换或移除**　同 ID 重导 GLB 后核对[规格表](README.md#glb-规格)的版本、三角面、材质、贴图槽和动画数。改名时同步所有调用、加载器、工坊和测试。删除文件也要移除登记或改为带需求出处的计划项。

### 自动检查的边界

- 递归查 `public/` 和 `art-source/`，查 `src/ui/`、`src/adapters/renderer/` 的非测试文件和 `src/` 下常用的模型、贴图、字体、样式、Shader、工坊和图标文件。跳过隐藏路径、Markdown、缓存和 Blender 备份。兼容入口专用的两个渲染模块和两个 HUD 文件按精确路径单独检查。具体匹配见 [catalog.ts](catalog.ts)。
- 解析静态 `modelIds`、`icons`、`tools`，核对登记、文件和代码定位，提示含 `three/tsl`、节点材质或常见自定义 Shader 标识的文件。已有文件内新增函数、材质、图标调用或动态路径仍需作者登记和核对。定位片段只检查文本是否存在。
- 现有模型的原创声明来自[制作规范](../3d-asset-list.md)。地表可编辑母件、五件池岸与入口的生成源码及地块材质烘焙脚本均在库。灯、接待檐、苔灵和桶四件的源工程路径、作者和逐件授权记录仍需补齐。项目源码一栏指仓库中的实现出处。系统字体和字符由设备提供。
- **验收记录**　改动交付时附负责人、日期、版本、截图与设备信息。执行 `npm run typecheck`、`npm test`、`npm run build`、`npm run test:e2e`。按[操作与复验](../coast.md)核对实际画布后端和资源请求，按[美术方向](../art-direction.md)另验画质，按[架构目标](../architecture.md)另验性能。
