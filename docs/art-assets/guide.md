# 美术资产使用与维护

## 怎么找

- **按名字或路径查**　打开[分类索引](README.md)，按 Ctrl+F 搜“木桶”、`pail`、`icon.bucket`、`coastMotion.ts` 或“未接入”。文件链接指向实物，带行号的链接指向代码或制作需求。
- **按外观查**　在仓库根目录用 Node 22 执行 `npm ci`、`npm run dev`，在终端给出的地址后加 `/docs/art-assets/index.html`。选分类、入口和状态，点条目查看使用条件。拖动 GLB 可旋转，滚轮缩放。加 `?backend=webgl2` 可切换兼容预览。该页面依赖 Vite 开发服，不随游戏打包。
- **看实机**　默认海雾汤庭（潮见岛）用 `/?seed=1`，V 切换镜头，G 查看对偶格。工坊用 `/?mode=grid&seed=1&step=dual`，旧版经营用 `/?mode=classic`。原始模型预览使用独立灯光，不含地格变形、场景比例、程序动画和游戏状态。
- **找缺件**　筛选“未实装清单”看计划，筛选“占位”看临时替代，筛选“未接入”看已有但未使用的资产。程序造型也可以已接入，例如铲子可用但独立精模待补。一个条目可代表一组变体。

## 按分类使用

|需求|从哪里改|使用示例与边界|
|---|---|---|
|模型和内嵌材质|[加载库](../../src/adapters/renderer/coastAssets.ts) · [拼接规范](../3d-asset-list.md)|先 `await kit.load()`。活动对象用 `kit.model('moss')`，静态重复件用 `batch.model('lamp', x, y, z)` 后 `batch.build(root)`。实例共享几何、材质和贴图，统一由库释放。|
|地格与岸件|[四角模板](../../src/adapters/renderer/coastDual.ts) · [场景拼装](../../src/adapters/renderer/coastTerrain.ts)|地面读 `_CAGE_WEIGHT`，直岸和角岸按 `piece.part` 选件。梯、阶保留刚体尺寸。插口和断面改动先看拼接规范。|
|角色与动作|[当前场景](../../src/adapters/renderer/coastMotion.ts) · [旧版](../../src/adapters/renderer/motion.ts)|苔灵的轨迹、上下车、漂浮由代码驱动。模型统计中动画片段为零时也可以有动作。|
|海岛 UI|[面板](../../src/ui/coastHud.ts) · [图标](../../src/ui/coastIcons.ts) · [样式](../../src/ui/coast.css)|`icon('bucket')` 输出内联 SVG，使用 24×24 坐标和 currentColor，按钮保留中文标签。工具键与现有 `tools` 对齐。|
|旧版与工坊 UI|[旧版 HUD](../../src/ui/hud.ts) · [主格](../../src/app/gridLab.ts) · [对偶格](../../src/app/dualLab.ts)|旧版图标有系统字符，字体随设备变化。工坊使用动态 SVG。共用加载样式和旧版方向标见 [style.css](../../src/app/style.css)。|
|制作与导出|[Blender 母件](../../art-source/ground-template.blend) · [导出脚本](../../art-source/quad_template.py)|备份源文件后照[导出步骤](../3d-asset-list.md)用 Blender 4.2 导出，检查权重、中线和边界。LOD1 是轻量件的命名。|

## Shader

本次盘点未发现独立 GLSL、WGSL、TSL 或自定义 ShaderMaterial。查找页搜索 `shader` 可定位现用材质和相关效果。

|画面|实现位置|调整方式|
|---|---|---|
|池水、地表、道路|[CoastTerrain](../../src/adapters/renderer/coastTerrain.ts)|MeshStandardMaterial。rebuild 定义贴图、透明度和粗糙度，update 读快照调池水高度和颜色。|
|远海|[ocean](../../src/adapters/renderer/coastSea.ts)|MeshBasicMaterial 读取顶点色，改 palette 和分带距离。|
|喷柱、蒸汽、波圈|[CoastMotion](../../src/adapters/renderer/coastMotion.ts)|曲线管与标准材质、CanvasTexture 与 SpriteMaterial、圆环与基础材质。|
|选区、网格线、光雾|[CoastRenderer](../../src/adapters/renderer/coastRenderer.ts)|MeshBasicMaterial、LineBasicMaterial、方向光、半球光和指数雾。低档关闭阴影。|
|旧版庭院|[OnsenRenderer](../../src/adapters/renderer/index.ts)|共享 mats，池水克隆后按水质和水量更新，动画另由 SceneMotion 驱动。|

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

- 递归查 `public/` 和 `art-source/`，查 `src/ui/`、`src/adapters/renderer/` 的非测试文件和 `src/` 下常用的模型、贴图、字体、样式、Shader、工坊和图标文件。跳过隐藏路径、Markdown、缓存和 Blender 备份。具体匹配见 [catalog.ts](catalog.ts)。
- 解析静态 `modelIds`、`icons`、`tools`，核对登记、文件和代码定位，提示含 `three/tsl`、节点材质或常见自定义 Shader 标识的文件。已有文件内新增函数、材质、图标调用或动态路径仍需作者登记和核对。定位片段只检查文本是否存在。
- 现有模型的原创声明来自[制作规范](../3d-asset-list.md)。仅地表可编辑母件在库，其他九件的源工程路径、作者和逐件授权记录需补齐。项目源码一栏指仓库中的实现出处。系统字体和字符由设备提供。
- **验收记录**　改动交付时附负责人、日期、版本、截图与设备信息。执行 `npm run typecheck`、`npm test`、`npm run build`、`npm run test:e2e`。按[操作与复验](../coast.md)核对实际画布后端和资源请求，按[美术方向](../art-direction.md)另验画质，按[架构目标](../architecture.md)另验性能。
