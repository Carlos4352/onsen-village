# BOR 温泉乡 · 美术资产索引

**[制作前必读 · 美术资产制作与验收规范](standard.md)** · [四角地块模型制作表](corner-table.md) · [使用与新增指南](guide.md) · [模型拼接规范](../3d-asset-list.md) · [美术方向](../art-direction.md) · [编辑登记表](entries.ts)

海岛指默认的海雾汤庭（潮见岛）。旧版经营用 `?mode=classic`，工坊用 `?mode=grid&step=dual`。按 Ctrl+F 查中文名、ID、文件或状态。

已接入表示有代码使用位置。占位表示已有临时表现。可见条件见各行，画面质量、性能与授权需单独验收。

启动 `npm run dev` 后打开 `/docs/art-assets/index.html` 可筛选、旋转模型和预览图标。查 Shader 请看[材质与特效](#材质与特效)及[实现说明](guide.md#shader)。

[模型与内嵌贴图](#模型与内嵌贴图) · [材质与特效](#材质与特效) · [程序造型](#程序造型) · [界面与样式](#界面与样式) · [SVG 图标](#svg-图标) · [旧版经营](#旧版经营) · [制作源与导出](#制作源与导出) · [Blender 模型库](#blender-模型库) · [未实装清单](#未实装清单) · [手作工位交接](#手作工位交接) · [叠翠岛归档](#叠翠岛归档) · [GLB 规格](#glb-规格)

150 条登记，含 11 个海岛加载 ID、16 个 SVG 定义。已接入 102 · 未接入 6 · 占位 1 · 制作工具 18 · 待制作 6 · 暂缓 17。

> 由 sync.ts 生成，请编辑 entries.ts 后同步。项目声明原创的依据见 3D 规范，项目源码表示实现出处。

## 模型与内嵌贴图

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 草地母件 `ground` | 海岛、工坊 | 已接入 | 四角权重变形，保留两条中线。草纹、法线与粗糙度共用世界坐标，同高草地连成整片。 | [ground-lod1.glb](../../public/assets/coast/ground-lod1.glb) · [coastTerrain.ts L34](../../src/adapters/renderer/coastTerrain.ts#L34) · [gridLab.ts L19](../../src/app/gridLab.ts#L19) · [coastModelUrl.ts L4](../../src/adapters/renderer/coastModelUrl.ts#L4) | 项目声明原创 · 制作源在库 |
| 对偶地块共用草岩角件 `duo_corner` | 海岛 | 已接入 | 按高差复用同一母件。草皮外鼓、圆转内外角，直壁只留一个四边形。 | [duo_corner-lod1.glb](../../public/assets/coast/duo_corner-lod1.glb) · [coastTerrain.ts L41](../../src/adapters/renderer/coastTerrain.ts#L41) | BOR 原创 · BORTA 草岩剖面与对偶地形绑定 |
| 直岸 `bank_straight` | 海岛 | 已接入 | 沿岸为 +X，向水为 +Z。分层砌面、湿线及磨圆压顶共用断面。 | [bank_straight-lod1.glb](../../public/assets/coast/bank_straight-lod1.glb) · [coastTerrain.ts L17](../../src/adapters/renderer/coastTerrain.ts#L17) · [quadFit.ts L118](../../src/domain/quadFit.ts#L118) | 项目声明原创 · 制作源在库 |
| 凹角岸 `bank_concave` | 海岛 | 已接入 | 水域标称 90°，按实际夹角圆弧过渡，沿弧长铺色。 | [bank_concave-lod1.glb](../../public/assets/coast/bank_concave-lod1.glb) · [coastTerrain.ts L17](../../src/adapters/renderer/coastTerrain.ts#L17) · [quadFit.ts L121](../../src/domain/quadFit.ts#L121) | 项目声明原创 · 制作源在库 |
| 凸角岸 `bank_convex` | 海岛 | 已接入 | 水域标称 270°，内侧避让草皮，与直岸共用接缝截面。 | [bank_convex-lod1.glb](../../public/assets/coast/bank_convex-lod1.glb) · [coastTerrain.ts L17](../../src/adapters/renderer/coastTerrain.ts#L17) · [quadFit.ts L121](../../src/domain/quadFit.ts#L121) | 项目声明原创 · 制作源在库 |
| 木梯 `bank_ladder` | 海岛 | 已接入 | 一米刚性槽口，自带封端和背板。连续拱扶手、缠绳与四级杉木踏板。 | [bank_ladder-lod1.glb](../../public/assets/coast/bank_ladder-lod1.glb) · [coastTerrain.ts L164](../../src/adapters/renderer/coastTerrain.ts#L164) | 项目声明原创 · 制作源在库 |
| 石阶 `bank_steps` | 海岛 | 已接入 | 重复点梯位切换，一体挤出倒角踏步，检查下水侧净空，禁止缩放。 | [bank_steps-lod1.glb](../../public/assets/coast/bank_steps-lod1.glb) · [coastTerrain.ts L164](../../src/adapters/renderer/coastTerrain.ts#L164) | 项目声明原创 · 制作源在库 |
| 梨灯／石灯 `lamp` | 海岛 | 已接入 | 用 7 放置，等比 0.71。码头另有两盏，等比 0.68。 | [lamp-lod1.glb](../../public/assets/coast/lamp-lod1.glb) · [index.ts L10](../../src/adapters/renderer/garden/index.ts#L10) · [coastSea.ts L146](../../src/adapters/renderer/coastSea.ts#L146) | 项目声明原创 · 制作源另存 |
| 露天接待檐 `desk` | 海岛 | 已接入 | 远岛布景，等比 0.66，无室内或前台操作。 | [desk-lod1.glb](../../public/assets/coast/desk-lod1.glb) · [coastSea.ts L150](../../src/adapters/renderer/coastSea.ts#L150) | 项目声明原创 · 制作源另存 |
| 芽冠苔灵 `moss` | 海岛 | 已接入 | 当前来客使用 B01，按真实行程候车、行走、入浴与回站。 | [moss-lod1.glb](../../public/assets/coast/moss-lod1.glb) · [coastMotion.ts L17](../../src/adapters/renderer/coastMotion.ts#L17) | 项目声明原创 · 制作源另存 |
| 木桶 `pail` | 海岛 | 已接入 | 按 3 持桶，桶内水面跟随水量，换工具保留桶水。 | [pail-lod1.glb](../../public/assets/coast/pail-lod1.glb) · [coastAttendant.ts L169](../../src/adapters/renderer/coastAttendant.ts#L169) | 项目声明原创 · 制作源另存 |

## 材质与特效

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 苔灵光环 `halo` | 海岛 | 已接入 | B12 在苔灵头顶独立绘制，取色由地图与来客编号确定。 | [coastMotion.ts L18](../../src/adapters/renderer/coastMotion.ts#L18) | 项目源码 |
| 实例材质与颜色缓存 `batch` | 海岛 | 已接入 | Batch.draw 使用平面着色，material(color) 缓存标准材质。 | [coastAssets.ts L57](../../src/adapters/renderer/coastAssets.ts#L57) | 项目源码 |
| 备用基础材质 `light` | 海岛 | 未接入 | 仅找到创建和释放，未见绘制调用。 | [coastAssets.ts L59](../../src/adapters/renderer/coastAssets.ts#L59) | 项目源码 |
| 草地底色与地表材质 `grass` | 海岛 | 已接入 | 继承 ground 的底色、切线法线、遮蔽和粗糙度，地块叠加顶点色。 | [coastTerrain.ts L38](../../src/adapters/renderer/coastTerrain.ts#L38) | 项目源码 |
| 池水与污损 `pool_water` | 海岛 | 已接入 | 砌池注水后按体积升降，按水质和污物变色。透明度在 rebuild 中。 | [coastTerrain.ts L56](../../src/adapters/renderer/coastTerrain.ts#L56) | 项目源码 |
| 海面渐变和碎光 `sea_water` | 海岛 | 已接入 | 按实际外环裁空海面，按到岸距离调渐变。海面与浴池各自独立。 | [coastSea.ts L31](../../src/adapters/renderer/coastSea.ts#L31) | 项目源码 |
| 喷柱与水滴 `jet` | 海岛 | 已接入 | 挖出泉后出现，喷流由曲线管和水滴组成。 | [coastMotion.ts L92](../../src/adapters/renderer/coastMotion.ts#L92) | 项目源码 |
| 蒸汽贴图 `mist` | 海岛 | 已接入 | 64×64 径向渐变生成精灵贴图，调 vapor 控制透明度。 | [coastMotion.ts L105](../../src/adapters/renderer/coastMotion.ts#L105) | 项目源码 |
| 水面波圈 `foam` | 海岛 | 已接入 | 泉上砌池且有水后显示，跟随液面。 | [coastMotion.ts L90](../../src/adapters/renderer/coastMotion.ts#L90) | 项目源码 |
| 动作光圈与工具摆动 `impact` | 海岛 | 已接入 | 操作后观察淡出的金环、挥铲和倾桶。 | [coastMotion.ts L135](../../src/adapters/renderer/coastMotion.ts#L135) | 项目源码 |
| 灵客行动 `travel` | 海岛 | 已接入 | 按实际路径、候客、入池与付款回程阶段驱动。 | [coastMotion.ts L46](../../src/adapters/renderer/coastMotion.ts#L46) | 项目源码 |
| 日光、天空光、阴影与海雾 `sun` | 海岛 | 已接入 | 高档启用方向光阴影。现场按 C 调整远景视距。 | [coastRenderer.ts L57](../../src/adapters/renderer/coastRenderer.ts#L57) | 项目源码 |
| 选格、描边与双网格 `overlay` | 海岛 | 已接入 | 格线默认隐藏。俯视按 G 依次显示对偶格、主格并隐藏。悬停检查真实坑口描边。 | [coastRenderer.ts L155](../../src/adapters/renderer/coastRenderer.ts#L155) | 项目源码 |
| 第一人称与越肩镜头 `field_camera` | 海岛 | 已接入 | 共享地面交点，切换 V 校验角色眼高、工具和准星。 | [coastCamera.ts L65](../../src/adapters/renderer/coastCamera.ts#L65) | 项目源码 |
| 俯视镜头构图 `camera` | 海岛 | 已接入 | 调整正交取景和缩放，检查全岛边界。 | [coastCamera.ts L5](../../src/adapters/renderer/coastCamera.ts#L5) | 项目源码 |

## 程序造型

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 庭院局部坐标与旋转 `gardenPainter` | 海岛 | 已接入 | 把整件庭院装饰的局部坐标转换为实例批次。 | [painter.ts L7](../../src/adapters/renderer/garden/painter.ts#L7) | 项目源码 |
| 短角灵客草案 `visitor` | 海岛 | 未接入 | 人形方案待单独讨论，当前沿用苔灵。 | [visitor.ts L30](../../src/adapters/renderer/garden/visitor.ts#L30) | 项目源码 |
| 翠竹 `garden.bamboo` | 海岛 | 已接入 | 按 7 选择，空地预览或放置，Q 旋转。 | [nature.ts L12](../../src/adapters/renderer/garden/nature.ts#L12) | 项目源码 |
| 海松 `garden.pine` | 海岛 | 已接入 | 按 7 选择，空地预览或放置，Q 旋转。 | [nature.ts L47](../../src/adapters/renderer/garden/nature.ts#L47) | 项目源码 |
| 绣球花 `garden.hydrangea` | 海岛 | 已接入 | 按 7 选择，空地预览或放置，Q 旋转。 | [nature.ts L77](../../src/adapters/renderer/garden/nature.ts#L77) | 项目源码 |
| 苔石组 `garden.rockery` | 海岛 | 已接入 | 按 7 选择，空地预览或放置，Q 旋转。 | [nature.ts L102](../../src/adapters/renderer/garden/nature.ts#L102) | 项目源码 |
| 手水钵 `garden.basin` | 海岛 | 已接入 | 按 7 选择，空地预览或放置，Q 旋转。 | [nature.ts L129](../../src/adapters/renderer/garden/nature.ts#L129) | 项目源码 |
| 木长凳 `garden.bench` | 海岛 | 已接入 | 按 7 选择，空地预览或放置，Q 旋转。 | [furniture.ts L6](../../src/adapters/renderer/garden/furniture.ts#L6) | 项目源码 |
| 朱伞 `garden.parasol` | 海岛 | 已接入 | 按 7 选择，空地预览或放置，Q 旋转。 | [furniture.ts L153](../../src/adapters/renderer/garden/furniture.ts#L153) | 项目源码 |
| 竹篱 `garden.fence` | 海岛 | 已接入 | 按 7 选择，空地预览或放置，Q 旋转。 | [furniture.ts L32](../../src/adapters/renderer/garden/furniture.ts#L32) | 项目源码 |
| 汤旗 `garden.banner` | 海岛 | 已接入 | 按 7 选择，空地预览或放置，Q 旋转。 | [furniture.ts L87](../../src/adapters/renderer/garden/furniture.ts#L87) | 项目源码 |
| 纸灯 `garden.lantern` | 海岛 | 已接入 | 按 7 选择，空地预览或放置，Q 旋转。 | [furniture.ts L62](../../src/adapters/renderer/garden/furniture.ts#L62) | 项目源码 |
| 共用草岩角件变形 `duo_pose` | 海岛 | 已接入 | 按同一角件的九个绑定点拟合转角，共享竖直接缝与连续法线。 | [duoCorner.ts L46](../../src/adapters/renderer/duoCorner.ts#L46) | 项目源码 |
| 对偶地块草皮与岩壁 `duo_surface` | 海岛 | 已接入 | 按高差裁去遮挡面，检查内外角、对角坑和不同坑深的接缝。 | [duoSurface.ts L35](../../src/adapters/renderer/duoSurface.ts#L35) | 项目源码 |
| 海岸收口与潮线 `duo_shore` | 海岛 | 已接入 | 海面裁切和草岩边缘共享同一条曲线，挖到潮线下时补齐断面。 | [duoShore.ts L10](../../src/adapters/renderer/duoShore.ts#L10) | 项目源码 |
| 地表分区与路肩 `surface` | 海岛 | 已接入 | 按对偶扇区重组母件，按 shoulders 调过渡色。 | [coastDual.ts L25](../../src/adapters/renderer/coastDual.ts#L25) | 项目源码 |
| 挖坑轮廓与土层 `soil_cut` | 海岛 | 已接入 | 检查直边、斜切、较急转角的过渡和连坑土壁。 | [coastExcavation.ts L15](../../src/adapters/renderer/coastExcavation.ts#L15) | 项目源码 |
| 对角坑之间的草皮 `soil_bridge` | 海岛 | 已接入 | 只共一个交点的坑分别收口，顶面沿用邻接草地材质。 | [coastDual.ts L191](../../src/adapters/renderer/coastDual.ts#L191) | 项目源码 |
| 岸件扫掠与贴图 `bank_fit` | 海岛 | 已接入 | 按实际岸线变形，逐层测弧长。梯槽由独立刚性件接管。 | [coastMasonry.ts L59](../../src/adapters/renderer/coastMasonry.ts#L59) | 项目源码 |
| 石板路与路口 `path` | 海岛 | 已接入 | 按 4 从站台拖动。六类路口共用圆角中心板和分缝接板，接板避让池岸。 | [coastMasonry.ts L146](../../src/adapters/renderer/coastMasonry.ts#L146) | 项目源码 |
| 草簇与小花 `grass_tuft` | 海岛 | 已接入 | 在远离池沿、未开挖、无铺装的普通草地观察。 | [coastTerrain.ts L136](../../src/adapters/renderer/coastTerrain.ts#L136) | 项目源码 |
| 远岛、灌木与松树 `islets` | 海岛 | 已接入 | 缩远俯视，低档减少远景松树。 | [coastSea.ts L78](../../src/adapters/renderer/coastSea.ts#L78) | 项目源码 |
| 站台、引桥与双轨 `station` | 海岛 | 已接入 | 沿海侧查看 pier 木栈桥和 rail 轨枕，站位跟随地图。 | [coastSea.ts L131](../../src/adapters/renderer/coastSea.ts#L131) | 项目源码 |
| 海上列车 `train_box` | 海岛 | 占位 | 按时刻表移动的单盒体，供到站和路线验证。 | [coastSea.ts L153](../../src/adapters/renderer/coastSea.ts#L153) | 项目源码 |
| 斗笠苦工 `avatar` | 海岛 | 已接入 | 俯视和越肩显示。眼高 1.48 米，含帽约 1.8 米，第一人称切为工具挂点。 | [coastAttendant.ts L105](../../src/adapters/renderer/coastAttendant.ts#L105) | 项目源码 |
| 长柄铲 `spade` | 海岛 | 已接入 | 按 1 挖掘，第一人称与越肩共用八种手持工具。 | [coastAttendant.ts L8](../../src/adapters/renderer/coastAttendant.ts#L8) | 项目源码 |

## 界面与样式

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 营业动态 `activity` | 海岛 | 已接入 | 到站、离岛、候客原因和逐笔付款。 | [coastActivity.ts L15](../../src/ui/coastActivity.ts#L15) | 项目源码 |
| 共用角件验收 `terrain_review` | 海岛 | 已接入 | 在 ?preview=terrain 切换三、四、五角和海岸、连挖样地。 | [terrainReview.ts L8](../../src/ui/terrainReview.ts#L8) | 项目源码 |
| 地形验收面板样式 `terrain_style` | 海岛 | 已接入 | 仅用于验收入口。检查窄屏下的切换和还原按钮。 | [terrainReview.css L2](../../src/ui/terrainReview.css#L2) | 项目源码 |
| 现场镜头调节 `lens` | 海岛 | 已接入 | 按 C 实时调节视野、眼高、视距、越肩后距与灵敏度。用 ?preview=camera 看池畔试镜。 | [coastCameraPanel.ts L15](../../src/ui/coastCameraPanel.ts#L15) | 项目源码 |
| 心愿气泡与逐客账单 `wishes` | 海岛 | 已接入 | 跟随位置显示心愿、满意度和实际付款。 | [coastVisitors.ts L17](../../src/ui/coastVisitors.ts#L17) | 项目源码 |
| 头顶气泡和池号避让 `labels` | 海岛 | 已接入 | 先排付款和心愿，再排池号。避开准星与界面面板。 | [coastLabels.ts L23](../../src/ui/coastLabels.ts#L23) | 项目源码 |
| 庭院装饰目录 `gardenMenu` | 海岛 | 已接入 | 7 选择装饰，Q 旋转。 | [coastGarden.ts L6](../../src/ui/coastGarden.ts#L6) | 项目源码 |
| 公共字体与加载页 `base` | 共用 | 已接入 | 使用系统中文字体回退，不分发字体文件。 | [style.css L1](../../src/app/style.css#L1) | 项目源码 |
| 潮见岛入口小景 `ui.coast-launch` | 启动页 | 已接入 | 启动页上方的潮见岛原创 SVG 插图。 | [开始游戏.html L181](../../%E5%BC%80%E5%A7%8B%E6%B8%B8%E6%88%8F.html#L181) | 项目源码 |
| 海岛操作面板与手记 `hud` | 海岛 | 已接入 | 工具栏、时刻表、资金、向导和菜单。由 CoastHud.update 刷新。 | [coastHud.ts L74](../../src/ui/coastHud.ts#L74) | 项目源码 |
| 海岛界面样式 `coast_style` | 海岛 | 已接入 | 改 .co- 系列选择器，检查俯视和第一人称。 | [coast.css L1](../../src/ui/coast.css#L1) | 项目源码 |
| 主格工坊示意图 `grid` | 工坊 | 已接入 | 第 1–4 步查看网格、权重、可用梯位和 SVG 映射图。 | [gridLab.ts L74](../../src/app/gridLab.ts#L74) | 项目源码 |
| 对偶试铺与扇区图 `dual` | 工坊 | 已接入 | 第 5 步切材料、点交点检查扇区。 | [dualLab.ts L33](../../src/app/dualLab.ts#L33) | 项目源码 |
| 工坊界面样式 `grid_style` | 工坊 | 已接入 | 调整图例、试铺面板和图形样式。 | [gridLab.css L1](../../src/app/gridLab.css#L1) | 项目源码 |
| 旧版面板、账本与字符图标 `classic_hud` | 旧版经营 | 已接入 | Tab 查账，图标用文字和系统字形。 | [hud.ts L20](../../src/ui/hud.ts#L20) | 项目源码 |
| 旧版面板样式 `classic_style` | 旧版经营 | 已接入 | 主入口也导入此表，旧版 HUD 使用其组件。 | [hud.css L1](../../src/ui/hud.css#L1) | 项目源码 |
| 旧版方向标与动作条 `waypoint` | 旧版经营 | 已接入 | 方向、助行、建造按钮和距离提示，样式在 style.css。 | [runtime.ts L29](../../src/app/runtime.ts#L29) | 项目源码 |

## SVG 图标

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 挖掘 `icon.dig` | 海岛 | 已接入 | 工具栏 1 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L89](../../src/ui/coastHud.ts#L89) · [coast.ts L17](../../src/domain/coast.ts#L17) | 项目源码 |
| 砌池 `icon.build` | 海岛 | 已接入 | 工具栏 2 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L89](../../src/ui/coastHud.ts#L89) · [coast.ts L17](../../src/domain/coast.ts#L17) | 项目源码 |
| 木桶 `icon.bucket` | 海岛 | 已接入 | 工具栏 3 和桶量提示 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L89](../../src/ui/coastHud.ts#L89) · [coast.ts L17](../../src/domain/coast.ts#L17) | 项目源码 |
| 铺路 `icon.road` | 海岛 | 已接入 | 工具栏 4 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L89](../../src/ui/coastHud.ts#L89) · [coast.ts L17](../../src/domain/coast.ts#L17) | 项目源码 |
| 拆填 `icon.erase` | 海岛 | 已接入 | 工具栏 5 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L89](../../src/ui/coastHud.ts#L89) · [coast.ts L17](../../src/domain/coast.ts#L17) | 项目源码 |
| 梯位 `icon.entry` | 海岛 | 已接入 | 工具栏 6 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L89](../../src/ui/coastHud.ts#L89) · [coast.ts L17](../../src/domain/coast.ts#L17) | 项目源码 |
| 庭院装饰 `icon.lamp` | 海岛 | 已接入 | 工具栏 7 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L89](../../src/ui/coastHud.ts#L89) · [coast.ts L17](../../src/domain/coast.ts#L17) | 项目源码 |
| 刷洗 `icon.brush` | 海岛 | 已接入 | 工具栏 8，无独立手持刷模型 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L89](../../src/ui/coastHud.ts#L89) · [coast.ts L17](../../src/domain/coast.ts#L17) | 项目源码 |
| 温泉 `icon.steam` | 海岛 | 已接入 | 标题标志 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L92](../../src/ui/coastHud.ts#L92) | 项目源码 |
| 铜钱 `icon.coin` | 海岛 | 已接入 | 资金栏 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L102](../../src/ui/coastHud.ts#L102) | 项目源码 |
| 列车 `icon.train` | 海岛 | 已接入 | 时刻表 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L108](../../src/ui/coastHud.ts#L108) | 项目源码 |
| 视角 `icon.eye` | 海岛 | 已接入 | V 切换按钮 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L125](../../src/ui/coastHud.ts#L125) | 项目源码 |
| 菜单 `icon.menu` | 海岛 | 已接入 | 打开手记 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L105](../../src/ui/coastHud.ts#L105) | 项目源码 |
| 关闭 `icon.close` | 海岛 | 已接入 | 手记右上角 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L127](../../src/ui/coastHud.ts#L127) | 项目源码 |
| 暂停 `icon.pause` | 海岛 | 已接入 | 运行中显示 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L252](../../src/ui/coastHud.ts#L252) | 项目源码 |
| 继续 `icon.play` | 海岛 | 已接入 | 暂停后显示 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L252](../../src/ui/coastHud.ts#L252) | 项目源码 |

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
| 草地原型 `GrassRest` | 离线 | 制作工具 | Blender 中编辑四个 CAGE 顶点组，保持水平面、UV 和中线。 | [ground-template.blend](../../art-source/ground-template.blend) | 项目声明原创 |
| 母件导出脚本 `quad_template` | 离线 | 制作工具 | 用 --export-only 导出已编辑母件，再运行 bake-tiles.mjs。 | [quad_template.py](../../art-source/quad_template.py) | 项目源码 |
| 草岩角件制作与法线烘焙 `duo_corner_source` | 离线 | 制作工具 | 用 Node 22 校验共用母件，传 --write 可重导 9 点绑定和内嵌法线图。 | [duo-corner.mjs](../../art-source/duo-corner.mjs) | 项目源码 |
| 地块制作与烘焙入口 `bake_tiles` | 离线 | 制作工具 | 生成三种池岸、两种入口和草地的运行时 GLB。 | [bake-tiles.mjs](../../art-source/bake-tiles.mjs) | 项目源码 |
| 地块材质烘焙 `tile_materials` | 离线 | 制作工具 | 生成可平铺颜色、磨损切线法线及遮蔽粗糙度贴图。 | [tile-materials.mjs](../../art-source/tile-materials.mjs) | 项目源码 |
| 地块模型打包 `tile_glb` | 离线 | 制作工具 | 封装双 UV、权重、扫掠参数、切线、锚点和内嵌贴图。 | [tile-glb.mjs](../../art-source/tile-glb.mjs) | 项目源码 |

## Blender 模型库

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 模型库说明 `edition.readme` | 离线 | 制作工具 | 总文件、六个编辑分册和来源说明。 | 本地 `art-source/outputs/onsen-20261226/README.md` | 项目模型及程序网格快照 |
| 模型图鉴 `edition.index` | 离线 | 制作工具 | 按编号、模型、子对象及用途检索 64 条记录，可离线查看。 | 本地 `art-source/outputs/onsen-20261226/index.html` | 项目模型及程序网格快照 |
| 模型对照表 `edition.table` | 离线 | 制作工具 | 分册、对象、挂点、顶点组、实景分层及转角复用关系。 | 本地 `art-source/outputs/onsen-20261226/model-index.xlsx` | 项目模型及程序网格快照 |
| Blender 总文件 `edition.all` | 离线 | 制作工具 | 图鉴和六个编辑场景。整个集合可在资产浏览器里按原尺寸复用。 | 本地 `art-source/outputs/onsen-20261226/00-onsen-all.blend` | 项目模型及程序网格快照 |
| 资产浏览器分类 `edition.catalogs` | 离线 | 制作工具 | 与总文件放在同一目录，按六个分类浏览集合。 | 本地 `art-source/outputs/onsen-20261226/blender_assets.cats.txt` | 项目模型及程序网格快照 |
| 01 地表与池岸 `edition.land` | 离线 | 制作工具 | A01 至 A07，含草地四边面原稿、运行网格、岸件和入口。 | 本地 `art-source/outputs/onsen-20261226/01-ground-banks.blend` | 项目模型及程序网格快照 |
| 02 角色、道具与水效 `edition.people` | 离线 | 制作工具 | B01 至 B12，含木桶、灯、接待檐和水效。B01 苔灵、B12 独立光环供核对。B05、B06 是旧比例店主与工具的历史静帧。 | 本地 `art-source/outputs/onsen-20261226/02-people-props.blend` | 项目模型及程序网格快照 |
| 03 植被、车站与远景 `edition.scenery` | 离线 | 制作工具 | C01 至 C13，含草簇、野花、树木、离岛、引桥和列车。 | 本地 `art-source/outputs/onsen-20261226/03-island-scenery.blend` | 项目模型及程序网格快照 |
| 04 道路、挖坑与成池 `edition.samples` | 离线 | 制作工具 | D01 至 D16，检查路口、同高草地、错层坑、两种入口和连池。 | 本地 `art-source/outputs/onsen-20261226/04-terrain-samples.blend` | 项目模型及程序网格快照 |
| 05 潮见岛实景 `edition.map` | 离线 | 制作工具 | E01，地图 1 的 284 个地块及配景，按九个集合分层。 | 本地 `art-source/outputs/onsen-20261226/05-island-map.blend` | 项目模型及程序网格快照 |
| 06 旧版经营模型 `edition.classic` | 离线 | 制作工具 | F01 至 F15，旧版汤屋、庭院、环石泉眼和自由形池等独立归档。 | 本地 `art-source/outputs/onsen-20261226/06-classic.blend` | 项目模型及程序网格快照 |

## 未实装清单

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 可互换梯槽端盖 `bank_cap_L/R` | 海岛 | 待制作 | 两种入口已封端，独立替换件预留。 | [3d-asset-list.md L32](../../docs/3d-asset-list.md#L32) | 制作计划 |
| 半段岸 `bank_short` | 海岛 | 待制作 | 当前裁配直岸。 | [3d-asset-list.md L32](../../docs/3d-asset-list.md#L32) | 制作计划 |
| 斜边收口 `bank_trim` | 海岛 | 待制作 | 当前依靠转角截面贴合。 | [3d-asset-list.md L32](../../docs/3d-asset-list.md#L32) | 制作计划 |
| 三档景石各三款 `rock_S/M/L` | 海岛 | 暂缓 | 仅作独立布景预留，池岸和泉眼不铺景石。 | [3d-asset-list.md L33](../../docs/3d-asset-list.md#L33) | 制作计划 |
| 蕨草三款 `fern` | 海岛 | 待制作 | 现有草簇不能计入交付。 | [3d-asset-list.md L33](../../docs/3d-asset-list.md#L33) | 制作计划 |
| 岛松两款 `pine` | 海岛 | 待制作 | 现有远景为程序松树。 | [3d-asset-list.md L33](../../docs/3d-asset-list.md#L33) | 制作计划 |
| 观景台 `deck` | 海岛 | 待制作 | 现有码头引桥另计。 | [3d-asset-list.md L33](../../docs/3d-asset-list.md#L33) | 制作计划 |
| 溢口 `bank_dry_spillway` | 海岛 | 暂缓 | 水路规则待定。 | [3d-asset-list.md L34](../../docs/3d-asset-list.md#L34) | 制作计划 |
| 水渠 `channel` | 海岛 | 暂缓 | 暂无海岛地表水路。 | [3d-asset-list.md L34](../../docs/3d-asset-list.md#L34) | 制作计划 |
| 瀑布 `fall` | 海岛 | 暂缓 | 不随泉柱或池岸交付。 | [3d-asset-list.md L34](../../docs/3d-asset-list.md#L34) | 制作计划 |

## 手作工位交接

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 池畔手作入口茶杯 `workshop.entry` | 启动页 | 已接入 | 开始页第四个试玩入口。 | [开始游戏.html L278](../../%E5%BC%80%E5%A7%8B%E6%B8%B8%E6%88%8F.html#L278) | 项目源码 |
| 摊前与入浴路 `workshop.yard` | 池畔手作试玩 | 已接入 | 地图 1 摆四处工位，用庭院原件和短路连接药圃与摊位。 | [workshopScene.ts L8](../../src/app/workshopScene.ts#L8) | 项目源码 |
| 备货单与工位指引 `workshop.hud` | 池畔手作试玩 | 已接入 | 显示库存、工位名称、备货进度和实物操作提示。 | [workshopHud.ts L10](../../src/ui/workshopHud.ts#L10) | 项目源码 |
| 手作操作 `workshop.controls` | 池畔手作试玩 | 已接入 | 图册和试玩共用的操作、材料和反馈文字。 | [workshopControls.ts L14](../../src/ui/workshopControls.ts#L14) | 项目源码 |
| 手作提示与近景布局 `workshop.style` | 池畔手作试玩 | 已接入 | 调整画幅，给可操作物件留出空间。 | [workshop.css L51](../../src/ui/workshop.css#L51) | 项目源码 |
| 两畦药圃 `workshop.concept.garden` | 概念图 | 未接入 | 看成熟作物剪影、前侧木牌和收获篮位置。 | [garden.png](../../docs/gameplay/workshop-3d/concepts/garden.png) · [prompts.md L14](../../docs/gameplay/workshop-3d/concepts/prompts.md#L14) | BOR 原创 · 内置 ImageGen |
| 炉架与团子串 `workshop.concept.dango` | 概念图 | 未接入 | 看竹签伸出、三碟酱和刷毛分件。 | [dango.png](../../docs/gameplay/workshop-3d/concepts/dango.png) · [prompts.md L20](../../docs/gameplay/workshop-3d/concepts/prompts.md#L20) | BOR 原创 · 内置 ImageGen |
| 煮茶分杯 `workshop.concept.tea` | 概念图 | 未接入 | 看壶嘴落点、双杯水位和握柄。 | [tea.png](../../docs/gameplay/workshop-3d/concepts/tea.png) · [prompts.md L26](../../docs/gameplay/workshop-3d/concepts/prompts.md#L26) | BOR 原创 · 内置 ImageGen |
| 调香案与药包 `workshop.concept.herbs` | 概念图 | 未接入 | 看三味、研磨、试香与扎包的关系。 | [herbs.png](../../docs/gameplay/workshop-3d/concepts/herbs.png) · [prompts.md L32](../../docs/gameplay/workshop-3d/concepts/prompts.md#L32) | BOR 原创 · 内置 ImageGen |
| 药圃与试拍庭院 `workshop.garden` | 池畔手作试玩 | 已接入 | 两畦、三种作物、木牌、篮及环境程序几何。 | [garden.ts L362](../../src/adapters/renderer/workshop/garden.ts#L362) | 项目源码 |
| 团子摊试拍 `workshop.dango` | 池畔手作试玩 | 已接入 | 串、炉架、酱碟和翻串动作。 | [dango.ts L198](../../src/adapters/renderer/workshop/dango.ts#L198) | 项目源码 |
| 茶摊试拍 `workshop.tea` | 池畔手作试玩 | 已接入 | 提梁壶、杯、茶水和倾壶动作。 | [tea.ts L297](../../src/adapters/renderer/workshop/tea.ts#L297) | 项目源码 |
| 调香案与台面试拍 `workshop.herbs` | 池畔手作试玩 | 已接入 | 共用木案和料碟、研钵、试杯、袋口和束绳。 | [props.ts L200](../../src/adapters/renderer/workshop/props.ts#L200) | 项目源码 |
| 工位取景与拾取 `workshop.camera` | 池畔手作试玩 | 已接入 | 固定视角、切镜和实物点选。 | [tables.ts L8](../../src/adapters/renderer/workshop/tables.ts#L8) | 项目源码 |
| 手作交接图册 `workshop.album` | 独立图册 | 制作工具 | 参考图、标注和工位试操作，与海岛存档分开。 | [index.html L7](../../docs/gameplay/workshop-3d/index.html#L7) | 项目源码 |

## 叠翠岛归档

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 台地场景与共享模型 `terrace_scene` | 叠翠岛 | 暂缓 | 从站点公共目录加载模型，独立相机、海面、场景装配和批次。 |  | 项目源码 · f0392cb:square/src/adapters/renderer/coastRenderer.ts |
| 方格坑口与池岸 `terrace_shore` | 叠翠岛 | 暂缓 | 按实际挖深、半格形状和台地高度定位草皮、石岸与梯槽。 |  | 项目源码 · f0392cb:square/src/adapters/renderer/coastTerrain.ts |
| 店主、灵客与庭院 `terrace_cast` | 叠翠岛 | 暂缓 | 沿用店主、苔灵与庭院设计，角色站位和景物根部跟随方格地表。 |  | 项目源码 · f0392cb:square/src/adapters/renderer/coastMotion.ts |
| 方格版手记、镜头与标注 `terrace_hud` | 叠翠岛 | 暂缓 | 独立手记和工具栏，引导、客人标签与账单读取方格版快照。 |  | 项目源码 · f0392cb:square/src/ui/coastHud.ts |
| 斜切草皮与干池角 `terrace_turf` | 叠翠岛 | 暂缓 | 复用 A01 顶点权重。沿对角线拆成两个等面积面，池角保留干侧草皮。 |  | 项目源码 · f0392cb:square/src/adapters/renderer/squareTerrain.ts |
| 台地断面与坡道 `terrace_walls` | 叠翠岛 | 暂缓 | 相邻两岸按真实高差补墙。坡面石板顺坡抬升，保留连接口。 |  | 项目源码 · f0392cb:square/src/adapters/renderer/squareTerrain.ts |
| 临崖池岸托脚 `terrace_support` | 叠翠岛 | 暂缓 | 沿悬空的岸段底部增加窄阶托脚，避开水面与刚性梯槽。 |  | 项目源码 · f0392cb:square/src/adapters/renderer/squareTerrain.ts |
| 台地松竹与花丛 `terrace_garden` | 叠翠岛 | 暂缓 | 按种子沿高台疏植，避开坡道、斜崖、池边、站台和探泉区。 |  | 项目源码 · f0392cb:square/src/adapters/renderer/squareTerrain.ts |
| 方格俯视镜头与拾取 `terrace_camera` | 叠翠岛 | 暂缓 | 八向正交镜头。射线可选高低半格与斜切断面。 |  | 项目源码 · f0392cb:square/src/adapters/renderer/terraceView.ts |
| 半格与池角预览 `terrace_preview` | 叠翠岛 | 暂缓 | 标明高低侧或水陆侧，按 Q 轮换方向。方格与对偶格线均跟随台地。 |  | 项目源码 · f0392cb:square/src/adapters/renderer/terraceView.ts |
| 叠翠岛入口小景 `ui.square-launch` | 叠翠岛 | 暂缓 | 启动页的方格台地入口与原创 SVG 小景。 |  | 项目源码 · f0392cb:开始游戏.html |
| 斜切、坡道与方向图 `terrace_tools` | 叠翠岛 | 暂缓 | 地形工具与四方向选择，图案朝向随镜头旋转。 |  | 项目源码 · f0392cb:square/src/ui/terraceTools.ts |
| 叠翠岛工具与版本标识 `terrace_style` | 叠翠岛 | 暂缓 | 半格双色预览图、独立进度标记、选岛与缩放控件。 |  | 项目源码 · f0392cb:square/src/ui/terrace.css |

## GLB 规格

按网格原语统计，贴图按文件内图像计数，槽位可能复用同一图像。请求参数 `v` 取文件 SHA-256 前 12 位。

| ID | 三角面 | 材质 | 图像 | 贴图槽 | 动画片段 | KiB | 版本 |
|---|---:|---:|---:|---|---:|---:|---|
| [ground](../../public/assets/coast/ground-lod1.glb) | 288 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 179.6 | 284d4aa65b89 |
| [duo_corner](../../public/assets/coast/duo_corner-lod1.glb) | 59 | 1 | 1 | 法线 | 0 | 225.1 | 98950b224442 |
| [bank_straight](../../public/assets/coast/bank_straight-lod1.glb) | 192 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 754.6 | f8cbde683b51 |
| [bank_concave](../../public/assets/coast/bank_concave-lod1.glb) | 512 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 776.4 | 2dced619939a |
| [bank_convex](../../public/assets/coast/bank_convex-lod1.glb) | 512 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 776.4 | fd1657a6ecee |
| [bank_ladder](../../public/assets/coast/bank_ladder-lod1.glb) | 4950 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 1036.8 | 8a6a7b3ac87a |
| [bank_steps](../../public/assets/coast/bank_steps-lod1.glb) | 222 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 760.4 | 73f4c8766995 |
| [lamp](../../public/assets/coast/lamp-lod1.glb) | 11227 | 3 | 3 | 底色、金属粗糙度、法线、自发光 | 0 | 694.3 | 6b46a360fce9 |
| [desk](../../public/assets/coast/desk-lod1.glb) | 20795 | 10 | 10 | 底色 | 0 | 1798.1 | ae6bc1011d8e |
| [moss](../../public/assets/coast/moss-lod1.glb) | 13552 | 3 | 1 | 底色 | 0 | 546.9 | 63c9113a1ba2 |
| [pail](../../public/assets/coast/pail-lod1.glb) | 10196 | 1 | 2 | 底色、金属粗糙度 | 0 | 359.1 | bd53c8dc1013 |
