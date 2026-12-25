# BOR 温泉乡 · 美术资产索引

[四角地块模型制作表](corner-table.md) · [使用与新增指南](guide.md) · [模型拼接规范](../3d-asset-list.md) · [美术验收标准](../art-direction.md) · [编辑登记表](entries.ts)

海岛指默认的海雾汤庭（潮见岛）。旧版经营用 `?mode=classic`，工坊用 `?mode=grid&step=dual`。按 Ctrl+F 查中文名、ID、文件或状态。

已接入表示有代码使用位置。占位表示已有临时表现。可见条件见各行，画面质量、性能与授权需单独验收。

启动 `npm run dev` 后打开 `/docs/art-assets/index.html` 可筛选、旋转模型和预览图标。查 Shader 请看[材质与特效](#材质与特效)及[实现说明](guide.md#shader)。

[模型与内嵌贴图](#模型与内嵌贴图) · [程序造型](#程序造型) · [材质与特效](#材质与特效) · [界面与样式](#界面与样式) · [SVG 图标](#svg-图标) · [旧版经营](#旧版经营) · [制作源与导出](#制作源与导出) · [未实装清单](#未实装清单) · [GLB 规格](#glb-规格)

82 条登记，含 10 个海岛加载 ID、16 个 SVG 定义。已接入 68 · 占位 1 · 未接入 1 · 制作工具 2 · 待制作 7 · 暂缓 3。

> 由 sync.ts 生成，请编辑 entries.ts 后同步。项目声明原创的依据见 3D 规范，项目源码表示实现出处。

## 模型与内嵌贴图

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 草地母件 `ground` | 海岛、工坊 | 已接入 | 四角权重变形，保留两条中线。工坊仅读权重。 | [ground-lod1.glb](../../public/assets/coast/ground-lod1.glb) · [coastTerrain.ts L129](../../src/adapters/renderer/coastTerrain.ts#L129) · [gridLab.ts L18](../../src/app/gridLab.ts#L18) | 项目声明原创 · 源在库 |
| 直岸 `bank_straight` | 海岛 | 已接入 | 砌池后按两端截面变形，沿岸为 +X，向水为 +Z。 | [bank_straight-lod1.glb](../../public/assets/coast/bank_straight-lod1.glb) · [coastTerrain.ts L57](../../src/adapters/renderer/coastTerrain.ts#L57) · [quadFit.ts L62](../../src/domain/quadFit.ts#L62) | 项目声明原创 · 源在库外 |
| 凹角岸 `bank_concave` | 海岛 | 已接入 | 水域标称 90°，两臂贴合实际夹角。 | [bank_concave-lod1.glb](../../public/assets/coast/bank_concave-lod1.glb) · [coastTerrain.ts L57](../../src/adapters/renderer/coastTerrain.ts#L57) · [quadFit.ts L65](../../src/domain/quadFit.ts#L65) | 项目声明原创 · 源在库外 |
| 凸角岸 `bank_convex` | 海岛 | 已接入 | 水域标称 270°，与直岸共用接缝截面。 | [bank_convex-lod1.glb](../../public/assets/coast/bank_convex-lod1.glb) · [coastTerrain.ts L57](../../src/adapters/renderer/coastTerrain.ts#L57) · [quadFit.ts L65](../../src/domain/quadFit.ts#L65) | 项目声明原创 · 源在库外 |
| 木梯 `bank_ladder` | 海岛 | 已接入 | 梯位工具选岸边，保留整米槽口，禁止缩放。 | [bank_ladder-lod1.glb](../../public/assets/coast/bank_ladder-lod1.glb) · [coastTerrain.ts L234](../../src/adapters/renderer/coastTerrain.ts#L234) | 项目声明原创 · 源在库外 |
| 石阶 `bank_steps` | 海岛 | 已接入 | 重复点梯位切换，检查下水侧净空，禁止缩放。 | [bank_steps-lod1.glb](../../public/assets/coast/bank_steps-lod1.glb) · [coastTerrain.ts L234](../../src/adapters/renderer/coastTerrain.ts#L234) | 项目声明原创 · 源在库外 |
| 梨灯／石灯 `lamp` | 海岛 | 已接入 | 用 7 放置，等比 0.71。码头另有两盏，等比 0.68。 | [lamp-lod1.glb](../../public/assets/coast/lamp-lod1.glb) · [coastTerrain.ts L199](../../src/adapters/renderer/coastTerrain.ts#L199) · [coastSea.ts L126](../../src/adapters/renderer/coastSea.ts#L126) | 项目声明原创 · 源在库外 |
| 露天接待檐 `desk` | 海岛 | 已接入 | 远岛布景，等比 0.66，无室内或前台操作。 | [desk-lod1.glb](../../public/assets/coast/desk-lod1.glb) · [coastSea.ts L130](../../src/adapters/renderer/coastSea.ts#L130) | 项目声明原创 · 源在库外 |
| 芽冠苔灵 `moss` | 海岛 | 已接入 | 等车到站，看下车、行走、入浴。正面 +Z，等比 1.41。 | [moss-lod1.glb](../../public/assets/coast/moss-lod1.glb) · [coastMotion.ts L205](../../src/adapters/renderer/coastMotion.ts#L205) | 项目声明原创 · 源在库外 |
| 木桶 `pail` | 海岛 | 已接入 | 选 3 或桶中有水时显示。V 换视角，桶内水面单独控制。 | [pail-lod1.glb](../../public/assets/coast/pail-lod1.glb) · [coastMotion.ts L95](../../src/adapters/renderer/coastMotion.ts#L95) | 项目声明原创 · 源在库外 |

## 程序造型

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 地表分区与路肩 `surface` | 海岛 | 已接入 | 按对偶扇区重组母件，按 shoulders 调过渡色。 | [coastDual.ts L22](../../src/adapters/renderer/coastDual.ts#L22) | 项目源码 |
| 挖坑剖面与池底 `soil_cut` | 海岛 | 已接入 | 逐铲查看高差，土层与池底用顶点色。精模待补。 | [coastTerrain.ts L165](../../src/adapters/renderer/coastTerrain.ts#L165) | 项目源码 |
| 压顶石与苔斑 `bank_crown` | 海岛 | 已接入 | 调岸尖、连岸、凹岸和分离段，避开梯口、灯与路。 | [coastTerrain.ts L45](../../src/adapters/renderer/coastTerrain.ts#L45) | 项目源码 |
| 玄武岩原型 `basalt` | 海岛 | 已接入 | 用于岸顶与苔斑。改轮廓时检查批量实例。 | [coastAssets.ts L9](../../src/adapters/renderer/coastAssets.ts#L9) | 项目源码 |
| 石板路与路口 `path` | 海岛 | 已接入 | 按 4 从站台拖动。path_single / end / line / bend / tee / cross 共用中心板和接板。 | [coastTerrain.ts L80](../../src/adapters/renderer/coastTerrain.ts#L80) | 项目源码 |
| 草簇与小花 `grass_tuft` | 海岛 | 已接入 | 在未开挖、无铺装的普通草地观察。 | [coastTerrain.ts L183](../../src/adapters/renderer/coastTerrain.ts#L183) | 项目源码 |
| 岸礁、远岛、灌木与松树 `islets` | 海岛 | 已接入 | 缩远俯视，低档减少远景松树。 | [coastSea.ts L59](../../src/adapters/renderer/coastSea.ts#L59) | 项目源码 |
| 站台、引桥与双轨 `station` | 海岛 | 已接入 | 沿海侧查看 pier 木栈桥和 rail 轨枕，站位跟随地图。 | [coastSea.ts L111](../../src/adapters/renderer/coastSea.ts#L111) | 项目源码 |
| 海上列车 `train_box` | 海岛 | 占位 | 按时刻表移动的单盒体，供到站和路线验证。 | [coastSea.ts L133](../../src/adapters/renderer/coastSea.ts#L133) | 项目源码 |
| 斗笠苦工 `avatar` | 海岛 | 已接入 | 俯视显示，第一人称切为工具挂点。 | [coastMotion.ts L94](../../src/adapters/renderer/coastMotion.ts#L94) | 项目源码 |
| 长柄铲 `spade` | 海岛 | 已接入 | 按 1 挖掘，俯视和第一人称各一套挂点。精模待补。 | [coastMotion.ts L103](../../src/adapters/renderer/coastMotion.ts#L103) | 项目源码 |
| 泉口石圈 `spring_lip` | 海岛 | 已接入 | 发现泉眼且尚未在泉上砌池时出现。精模待补。 | [coastMotion.ts L122](../../src/adapters/renderer/coastMotion.ts#L122) | 项目源码 |

## 材质与特效

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 实例材质与颜色缓存 `batch` | 海岛 | 已接入 | Batch.draw 使用平面着色，material(color) 缓存标准材质。 | [coastAssets.ts L33](../../src/adapters/renderer/coastAssets.ts#L33) | 项目源码 |
| 备用基础材质 `light` | 海岛 | 未接入 | 仅找到创建和释放，未见绘制调用。 | [coastAssets.ts L34](../../src/adapters/renderer/coastAssets.ts#L34) | 项目源码 |
| 草地底色与地表材质 `grass` | 海岛 | 已接入 | 底色读 ground 贴图，地块叠加顶点色。 | [coastTerrain.ts L131](../../src/adapters/renderer/coastTerrain.ts#L131) | 项目源码 |
| 池水与污损 `pool_water` | 海岛 | 已接入 | 砌池注水后按体积升降，按水质和污物变色。透明度在 rebuild 中。 | [coastTerrain.ts L140](../../src/adapters/renderer/coastTerrain.ts#L140) | 项目源码 |
| 海面渐变和碎光 `sea_water` | 海岛 | 已接入 | 改 bands 和 palette 调近岸渐变，海面与浴池各自独立。 | [coastSea.ts L17](../../src/adapters/renderer/coastSea.ts#L17) | 项目源码 |
| 喷柱与水滴 `jet` | 海岛 | 已接入 | 挖出泉后出现，喷流由曲线管和水滴组成。 | [coastMotion.ts L69](../../src/adapters/renderer/coastMotion.ts#L69) | 项目源码 |
| 蒸汽贴图 `mist` | 海岛 | 已接入 | 64×64 径向渐变生成精灵贴图，调 vapor 控制透明度。 | [coastMotion.ts L127](../../src/adapters/renderer/coastMotion.ts#L127) | 项目源码 |
| 水面波圈 `foam` | 海岛 | 已接入 | 泉上砌池且有水后显示，跟随液面。 | [coastMotion.ts L67](../../src/adapters/renderer/coastMotion.ts#L67) | 项目源码 |
| 动作光圈与工具摆动 `impact` | 海岛 | 已接入 | 操作后观察淡出的金环、挥铲和倾桶。 | [coastMotion.ts L153](../../src/adapters/renderer/coastMotion.ts#L153) | 项目源码 |
| 苔灵动作与光环 `travel` | 海岛 | 已接入 | 读取访客路径和阶段驱动位姿，光环在创建实例时添加。 | [coastMotion.ts L21](../../src/adapters/renderer/coastMotion.ts#L21) | 项目源码 |
| 日光、天空光、阴影与海雾 `sun` | 海岛 | 已接入 | 高档启用方向光阴影。V 切换雾密度。 | [coastRenderer.ts L44](../../src/adapters/renderer/coastRenderer.ts#L44) | 项目源码 |
| 选格、描边与双网格 `overlay` | 海岛 | 已接入 | 俯视按 G 切换网格线，悬停检查工具高亮。 | [coastRenderer.ts L104](../../src/adapters/renderer/coastRenderer.ts#L104) | 项目源码 |
| 俯视镜头构图 `camera` | 海岛 | 已接入 | 调整正交取景和缩放，检查全岛边界。 | [coastCamera.ts L4](../../src/adapters/renderer/coastCamera.ts#L4) | 项目源码 |

## 界面与样式

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 公共字体与加载页 `base` | 共用 | 已接入 | 使用系统中文字体回退，不分发字体文件。 | [style.css L1](../../src/app/style.css#L1) | 项目源码 |
| 海岛操作面板与手记 `hud` | 海岛 | 已接入 | 工具栏、时刻表、资金、向导和菜单。由 CoastHud.update 刷新。 | [coastHud.ts L45](../../src/ui/coastHud.ts#L45) | 项目源码 |
| 海岛界面样式 `coast_style` | 海岛 | 已接入 | 改 .co- 系列选择器，检查俯视和第一人称。 | [coast.css L1](../../src/ui/coast.css#L1) | 项目源码 |
| 主格工坊示意图 `grid` | 工坊 | 已接入 | 第 1–4 步查看网格、权重、可用梯位和 SVG 映射图。 | [gridLab.ts L69](../../src/app/gridLab.ts#L69) | 项目源码 |
| 对偶试铺与扇区图 `dual` | 工坊 | 已接入 | 第 5 步切材料、点交点检查扇区。 | [dualLab.ts L33](../../src/app/dualLab.ts#L33) | 项目源码 |
| 工坊界面样式 `grid_style` | 工坊 | 已接入 | 调整图例、试铺面板和图形样式。 | [gridLab.css L1](../../src/app/gridLab.css#L1) | 项目源码 |
| 旧版面板、账本与字符图标 `classic_hud` | 旧版经营 | 已接入 | Tab 查账，图标用文字和系统字形。 | [hud.ts L20](../../src/ui/hud.ts#L20) | 项目源码 |
| 旧版面板样式 `classic_style` | 旧版经营 | 已接入 | 主入口也导入此表，旧版 HUD 使用其组件。 | [hud.css L1](../../src/ui/hud.css#L1) | 项目源码 |
| 旧版方向标与动作条 `waypoint` | 旧版经营 | 已接入 | 方向、助行、建造按钮和距离提示，样式在 style.css。 | [runtime.ts L29](../../src/app/runtime.ts#L29) | 项目源码 |

## SVG 图标

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 挖掘 `icon.dig` | 海岛 | 已接入 | 工具栏 1 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L58](../../src/ui/coastHud.ts#L58) · [coast.ts L13](../../src/domain/coast.ts#L13) | 项目源码 |
| 砌池 `icon.build` | 海岛 | 已接入 | 工具栏 2 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L58](../../src/ui/coastHud.ts#L58) · [coast.ts L13](../../src/domain/coast.ts#L13) | 项目源码 |
| 木桶 `icon.bucket` | 海岛 | 已接入 | 工具栏 3 和桶量提示 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L58](../../src/ui/coastHud.ts#L58) · [coast.ts L13](../../src/domain/coast.ts#L13) | 项目源码 |
| 铺路 `icon.road` | 海岛 | 已接入 | 工具栏 4 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L58](../../src/ui/coastHud.ts#L58) · [coast.ts L13](../../src/domain/coast.ts#L13) | 项目源码 |
| 拆填 `icon.erase` | 海岛 | 已接入 | 工具栏 5 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L58](../../src/ui/coastHud.ts#L58) · [coast.ts L13](../../src/domain/coast.ts#L13) | 项目源码 |
| 梯位 `icon.entry` | 海岛 | 已接入 | 工具栏 6 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L58](../../src/ui/coastHud.ts#L58) · [coast.ts L13](../../src/domain/coast.ts#L13) | 项目源码 |
| 石灯 `icon.lamp` | 海岛 | 已接入 | 工具栏 7 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L58](../../src/ui/coastHud.ts#L58) · [coast.ts L13](../../src/domain/coast.ts#L13) | 项目源码 |
| 刷洗 `icon.brush` | 海岛 | 已接入 | 工具栏 8，无独立手持刷模型 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L58](../../src/ui/coastHud.ts#L58) · [coast.ts L13](../../src/domain/coast.ts#L13) | 项目源码 |
| 温泉 `icon.steam` | 海岛 | 已接入 | 标题标志 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L61](../../src/ui/coastHud.ts#L61) | 项目源码 |
| 铜钱 `icon.coin` | 海岛 | 已接入 | 资金栏 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L68](../../src/ui/coastHud.ts#L68) | 项目源码 |
| 列车 `icon.train` | 海岛 | 已接入 | 时刻表 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L74](../../src/ui/coastHud.ts#L74) | 项目源码 |
| 视角 `icon.eye` | 海岛 | 已接入 | V 切换按钮 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L87](../../src/ui/coastHud.ts#L87) | 项目源码 |
| 菜单 `icon.menu` | 海岛 | 已接入 | 打开手记 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L71](../../src/ui/coastHud.ts#L71) | 项目源码 |
| 关闭 `icon.close` | 海岛 | 已接入 | 手记右上角 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L89](../../src/ui/coastHud.ts#L89) | 项目源码 |
| 暂停 `icon.pause` | 海岛 | 已接入 | 运行中显示 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L144](../../src/ui/coastHud.ts#L144) | 项目源码 |
| 继续 `icon.play` | 海岛 | 已接入 | 暂停后显示 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L144](../../src/ui/coastHud.ts#L144) | 项目源码 |

## 旧版经营

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 地表与远山 `backdrop` | 旧版经营 | 已接入 | 开局远景，方格地形批次在 syncTerrain。 | [index.ts L87](../../src/adapters/renderer/index.ts#L87) | 项目源码 |
| 汤屋、门帘与灯笼 `house` | 旧版经营 | 已接入 | 前院看双层檐、门窗与石灯。 | [index.ts L93](../../src/adapters/renderer/index.ts#L93) | 项目源码 |
| 庭石、树木与泉眼 `garden` | 旧版经营 | 已接入 | 找冒汽石圈，玩家放置的树由 syncDecorations 生成。 | [index.ts L112](../../src/adapters/renderer/index.ts#L112) | 项目源码 |
| 手臂、铲与桶 `hands` | 旧版经营 | 已接入 | 第一人称挖掘和倒水，使用旧版程序模型。 | [index.ts L125](../../src/adapters/renderer/index.ts#L125) | 项目源码 |
| 自由形池、岸石与岛台树 `pools` | 旧版经营 | 已接入 | 俯视画池，池水按水质变色、按水量改变透明度。 | [index.ts L149](../../src/adapters/renderer/index.ts#L149) | 项目源码 |
| 胶囊灵客 `guests` | 旧版经营 | 已接入 | 开门迎客后出现，按入浴状态切换颜色。 | [index.ts L166](../../src/adapters/renderer/index.ts#L166) | 项目源码 |
| 管线 `pipes` | 旧版经营 | 已接入 | 接通后在相邻格之间画圆柱管段。 | [index.ts L170](../../src/adapters/renderer/index.ts#L170) | 项目源码 |
| 木、漆、石、苔、纸、瓦、水与汽 `materials` | 旧版经营 | 已接入 | 共享标准材质及半透明蒸汽，灯光和雾在 init。 | [index.ts L34](../../src/adapters/renderer/index.ts#L34) | 项目源码 |
| 建造预览 `preview` | 旧版经营 | 已接入 | 画池时检查有效与无效轮廓填色。 | [index.ts L175](../../src/adapters/renderer/index.ts#L175) | 项目源码 |
| 蒸汽、池波、灵客和工具动画 `animation` | 旧版经营 | 已接入 | 登记对象后由 update 驱动，释放时注销。 | [motion.ts L4](../../src/adapters/renderer/motion.ts#L4) | 项目源码 |

## 制作源与导出

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 草地原型 `GrassRest` | 离线 | 制作工具 | Blender 中编辑四个 CAGE 顶点组，保留 UV。 | [ground-template.blend](../../art-source/ground-template.blend) | 项目声明原创 |
| 母件导出脚本 `quad_template` | 离线 | 制作工具 | 用 --export-only 导出已编辑母件，详见拼接规范。 | [quad_template.py](../../art-source/quad_template.py) | 项目源码 |

## 未实装清单

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 梯槽左右端盖 `bank_cap_L/R` | 海岛 | 待制作 | 当前靠斜接和梯后衬板收口。 | [3d-asset-list.md L25](../../docs/3d-asset-list.md#L25) | 制作计划 |
| 半段岸 `bank_short` | 海岛 | 待制作 | 当前裁配直岸。 | [3d-asset-list.md L25](../../docs/3d-asset-list.md#L25) | 制作计划 |
| 斜边收口 `bank_trim` | 海岛 | 待制作 | 当前依靠转角截面贴合。 | [3d-asset-list.md L25](../../docs/3d-asset-list.md#L25) | 制作计划 |
| 三档景石各三款 `rock_S/M/L` | 海岛 | 待制作 | 已有程序石块，缺少专用变体。 | [3d-asset-list.md L26](../../docs/3d-asset-list.md#L26) | 制作计划 |
| 蕨草三款 `fern` | 海岛 | 待制作 | 现有草簇不能计入交付。 | [3d-asset-list.md L26](../../docs/3d-asset-list.md#L26) | 制作计划 |
| 岛松两款 `pine` | 海岛 | 待制作 | 现有远景为程序松树。 | [3d-asset-list.md L26](../../docs/3d-asset-list.md#L26) | 制作计划 |
| 观景台 `deck` | 海岛 | 待制作 | 现有码头引桥另计。 | [3d-asset-list.md L26](../../docs/3d-asset-list.md#L26) | 制作计划 |
| 溢口 `bank_dry_spillway` | 海岛 | 暂缓 | 水路规则待定。 | [3d-asset-list.md L27](../../docs/3d-asset-list.md#L27) | 制作计划 |
| 水渠 `channel` | 海岛 | 暂缓 | 暂无海岛地表水路。 | [3d-asset-list.md L27](../../docs/3d-asset-list.md#L27) | 制作计划 |
| 瀑布 `fall` | 海岛 | 暂缓 | 不随泉柱或池岸交付。 | [3d-asset-list.md L27](../../docs/3d-asset-list.md#L27) | 制作计划 |

## GLB 规格

按网格原语统计，贴图按文件内图像计数，槽位可能复用同一图像。版本取文件 SHA-256 前 12 位。

| ID | 三角面 | 材质 | 图像 | 贴图槽 | 动画片段 | KiB | 版本 |
|---|---:|---:|---:|---|---:|---:|---|
| [ground](../../public/assets/coast/ground-lod1.glb) | 288 | 1 | 1 | 底色 | 0 | 65.1 | ba75cdf64457 |
| [bank_straight](../../public/assets/coast/bank_straight-lod1.glb) | 304 | 1 | 2 | 底色、金属粗糙度 | 0 | 84.8 | 1b7a1046651f |
| [bank_concave](../../public/assets/coast/bank_concave-lod1.glb) | 96 | 1 | 2 | 底色、金属粗糙度 | 0 | 71.2 | 3cb6f3149a70 |
| [bank_convex](../../public/assets/coast/bank_convex-lod1.glb) | 96 | 1 | 2 | 底色、金属粗糙度 | 0 | 71.2 | a6193915983a |
| [bank_ladder](../../public/assets/coast/bank_ladder-lod1.glb) | 4514 | 1 | 2 | 底色、金属粗糙度 | 0 | 401.0 | 464bca54bbe7 |
| [bank_steps](../../public/assets/coast/bank_steps-lod1.glb) | 478 | 1 | 2 | 底色、金属粗糙度 | 0 | 97.1 | d0d4143d2fee |
| [lamp](../../public/assets/coast/lamp-lod1.glb) | 11227 | 3 | 3 | 底色、金属粗糙度、法线、自发光 | 0 | 694.3 | 6b46a360fce9 |
| [desk](../../public/assets/coast/desk-lod1.glb) | 20795 | 10 | 10 | 底色 | 0 | 1798.1 | ae6bc1011d8e |
| [moss](../../public/assets/coast/moss-lod1.glb) | 13552 | 3 | 1 | 底色 | 0 | 546.9 | 63c9113a1ba2 |
| [pail](../../public/assets/coast/pail-lod1.glb) | 10196 | 1 | 2 | 底色、金属粗糙度 | 0 | 359.1 | bd53c8dc1013 |
