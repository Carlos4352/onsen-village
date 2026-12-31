# BOR 温泉乡 · 美术资产索引

**[制作前必读 · 美术资产制作与验收规范](standard.md)** · [四角地块模型制作表](corner-table.md) · [使用与新增指南](guide.md) · [模型拼接规范](../3d-asset-list.md) · [美术方向](../art-direction.md) · [编辑登记表](entries.ts)

本索引收录潮见岛、叠翠岛与配套制作工具。工坊用 `?mode=grid&step=dual`。按 Ctrl+F 查中文名、ID、文件或状态。

已接入表示有代码使用位置。占位表示已有临时表现。可见条件见各行，画面质量、性能与授权需单独验收。

启动 `npm run dev` 后打开 `/docs/art-assets/index.html` 可筛选、旋转模型和预览图标。查 Shader 请看[材质与特效](#材质与特效)及[实现说明](guide.md#shader)。

[模型与内嵌贴图](#模型与内嵌贴图) · [材质与特效](#材质与特效) · [程序造型](#程序造型) · [界面与样式](#界面与样式) · [SVG 图标](#svg-图标) · [制作源与导出](#制作源与导出) · [Blender 模型库](#blender-模型库) · [未实装清单](#未实装清单) · [手作工位交接](#手作工位交接) · [叠翠岛归档](#叠翠岛归档) · [GLB 规格](#glb-规格)

214 条登记，含 29 个海岛加载 ID、18 个 SVG 定义。已接入 154 · 制作工具 32 · 占位 1 · 待制作 6 · 暂缓 17 · 未接入 4。

> 由 sync.ts 生成，请编辑 entries.ts 后同步。项目声明原创的依据见 3D 规范，项目源码表示实现出处。

## 模型与内嵌贴图

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 草地母件 `ground` | 海岛、工坊 | 已接入 | A01。工坊与海岛同取 GrassRest 的四角权重，保留两条中线。折叶草纹、法线与粗糙度共用世界坐标，同高草地连成整片。 | [ground-lod1.glb](../../public/assets/coast/ground-lod1.glb) · [coastTerrain.ts L42](../../src/adapters/renderer/coastTerrain.ts#L42) · [gridLab.ts L19](../../src/app/gridLab.ts#L19) · [coastModelUrl.ts L4](../../src/adapters/renderer/coastModelUrl.ts#L4) | 项目声明原创 · 制作源在库 |
| 对偶地块共用草岩角件 `duo_corner` | 海岛 | 已接入 | 按高差复用同一母件。草皮外鼓、圆转内外角，直壁只留一个四边形。 | [duo_corner-lod1.glb](../../public/assets/coast/duo_corner-lod1.glb) · [coastTerrain.ts L49](../../src/adapters/renderer/coastTerrain.ts#L49) | BOR 原创 · BORTA 草岩剖面与对偶地形绑定 |
| 直岸 `bank_straight` | 海岛 | 已接入 | 沿岸为 +X，向水为 +Z。分层砌面、湿线及磨圆压顶共用断面。 | [bank_straight-lod1.glb](../../public/assets/coast/bank_straight-lod1.glb) · [coastTerrain.ts L22](../../src/adapters/renderer/coastTerrain.ts#L22) · [quadFit.ts L118](../../src/domain/quadFit.ts#L118) | 项目声明原创 · 制作源在库 |
| 凹角岸 `bank_concave` | 海岛 | 已接入 | 水域标称 90°，按实际夹角圆弧过渡。实拼用直岸材质，沿弧长铺色。 | [bank_concave-lod1.glb](../../public/assets/coast/bank_concave-lod1.glb) · [coastTerrain.ts L22](../../src/adapters/renderer/coastTerrain.ts#L22) · [quadFit.ts L121](../../src/domain/quadFit.ts#L121) | 项目声明原创 · 制作源在库 |
| 凸角岸 `bank_convex` | 海岛 | 已接入 | 水域标称 270°，内侧避让草皮。实拼与直岸共用材质及接缝截面。 | [bank_convex-lod1.glb](../../public/assets/coast/bank_convex-lod1.glb) · [coastTerrain.ts L22](../../src/adapters/renderer/coastTerrain.ts#L22) · [quadFit.ts L121](../../src/domain/quadFit.ts#L121) | 项目声明原创 · 制作源在库 |
| 木梯 `bank_ladder` | 海岛 | 已接入 | 一米刚性槽口，自带封端和背板。连续拱扶手、缠绳与四级杉木踏板。 | [bank_ladder-lod1.glb](../../public/assets/coast/bank_ladder-lod1.glb) · [coastTerrain.ts L228](../../src/adapters/renderer/coastTerrain.ts#L228) | 项目声明原创 · 制作源在库 |
| 石阶 `bank_steps` | 海岛 | 已接入 | 重复点梯位切换，一体挤出倒角踏步，检查下水侧净空，禁止缩放。 | [bank_steps-lod1.glb](../../public/assets/coast/bank_steps-lod1.glb) · [coastTerrain.ts L228](../../src/adapters/renderer/coastTerrain.ts#L228) | 项目声明原创 · 制作源在库 |
| 梨灯／石灯 `lamp` | 海岛 | 已接入 | B03 自带法线与暖纸自发光。按 7 放置，等比 0.71。码头另有两盏，等比 0.68。 | [lamp-lod1.glb](../../public/assets/coast/lamp-lod1.glb) · [index.ts L10](../../src/adapters/renderer/garden/index.ts#L10) · [coastSea.ts L177](../../src/adapters/renderer/coastSea.ts#L177) | 项目声明原创 · 制作源在库 |
| 海风草 `c01` | 海岛 | 已接入 | 同高草地和石板路边的小型植被，复用实例色和 UV0 烘焙贴图。 | [c01-lod1.glb](../../public/assets/coast/c01-lod1.glb) · [coastAssets.ts L7](../../src/adapters/renderer/coastAssets.ts#L7) | 项目声明原创 · 制作源在库 |
| 米白野花 `c02` | 海岛 | 已接入 | 同高草地和石板路边的小型植被，复用实例色和 UV0 烘焙贴图。 | [c02-lod1.glb](../../public/assets/coast/c02-lod1.glb) · [coastAssets.ts L7](../../src/adapters/renderer/coastAssets.ts#L7) | 项目声明原创 · 制作源在库 |
| 金黄野花 `c03` | 海岛 | 已接入 | 同高草地和石板路边的小型植被，复用实例色和 UV0 烘焙贴图。 | [c03-lod1.glb](../../public/assets/coast/c03-lod1.glb) · [coastAssets.ts L7](../../src/adapters/renderer/coastAssets.ts#L7) | 项目声明原创 · 制作源在库 |
| 三叶草 `c14` | 海岛 | 已接入 | 同高草地和石板路边的小型植被，复用实例色和 UV0 烘焙贴图。 | [c14-lod1.glb](../../public/assets/coast/c14-lod1.glb) · [coastAssets.ts L7](../../src/adapters/renderer/coastAssets.ts#L7) | 项目声明原创 · 制作源在库 |
| 粉花树 `c04` | 海岛 | 已接入 | 远岛与远山实例，标准档和低档共用带切线法线的低模。 | [c04-lod1.glb](../../public/assets/coast/c04-lod1.glb) · [coastSea.ts L123](../../src/adapters/renderer/coastSea.ts#L123) | 项目声明原创 · 制作源在库 |
| 阔叶树 `c05` | 海岛 | 已接入 | 远岛与远山实例，标准档和低档共用带切线法线的低模。 | [c05-lod1.glb](../../public/assets/coast/c05-lod1.glb) · [coastSea.ts L123](../../src/adapters/renderer/coastSea.ts#L123) | 项目声明原创 · 制作源在库 |
| 远景松树 `c06` | 海岛 | 已接入 | 远岛与远山实例，标准档和低档共用带切线法线的低模。 | [c06-lod1.glb](../../public/assets/coast/c06-lod1.glb) · [coastSea.ts L126](../../src/adapters/renderer/coastSea.ts#L126) | 项目声明原创 · 制作源在库 |
| 离岛基座 `c07` | 海岛 | 已接入 | 远岛与远山实例，标准档和低档共用带切线法线的低模。 | [c07-lod1.glb](../../public/assets/coast/c07-lod1.glb) · [coastSea.ts L139](../../src/adapters/renderer/coastSea.ts#L139) | 项目声明原创 · 制作源在库 |
| 海松 `g01` | 海岛 | 已接入 | 整件软边低模，含内嵌底色和切线法线。按 7 摆放，Q 旋转。庭园补充库见 07 分册。 | [g01-lod1.glb](../../public/assets/coast/g01-lod1.glb) · [index.ts L12](../../src/adapters/renderer/garden/index.ts#L12) | 项目声明原创 · 制作源在库 |
| 绣球花 `g02` | 海岛 | 已接入 | 整件软边低模，含内嵌底色和切线法线。按 7 摆放，Q 旋转。庭园补充库见 07 分册。 | [g02-lod1.glb](../../public/assets/coast/g02-lod1.glb) · [index.ts L13](../../src/adapters/renderer/garden/index.ts#L13) | 项目声明原创 · 制作源在库 |
| 翠竹 `g03` | 海岛 | 已接入 | 整件软边低模，含内嵌底色和切线法线。按 7 摆放，Q 旋转。庭园补充库见 07 分册。 | [g03-lod1.glb](../../public/assets/coast/g03-lod1.glb) · [index.ts L11](../../src/adapters/renderer/garden/index.ts#L11) | 项目声明原创 · 制作源在库 |
| 苔石组 `g04` | 海岛 | 已接入 | 整件软边低模，含内嵌底色和切线法线。按 7 摆放，Q 旋转。庭园补充库见 07 分册。 | [g04-lod1.glb](../../public/assets/coast/g04-lod1.glb) · [index.ts L14](../../src/adapters/renderer/garden/index.ts#L14) | 项目声明原创 · 制作源在库 |
| 手水钵 `g05` | 海岛 | 已接入 | 整件软边低模，含内嵌底色和切线法线。按 7 摆放，Q 旋转。庭园补充库见 07 分册。 | [g05-lod1.glb](../../public/assets/coast/g05-lod1.glb) · [index.ts L15](../../src/adapters/renderer/garden/index.ts#L15) | 项目声明原创 · 制作源在库 |
| 木长凳 `g06` | 海岛 | 已接入 | 整件软边低模，含内嵌底色和切线法线。按 7 摆放，Q 旋转。庭园补充库见 07 分册。 | [g06-lod1.glb](../../public/assets/coast/g06-lod1.glb) · [index.ts L16](../../src/adapters/renderer/garden/index.ts#L16) | 项目声明原创 · 制作源在库 |
| 朱伞 `g07` | 海岛 | 已接入 | 整件软边低模，含内嵌底色和切线法线。按 7 摆放，Q 旋转。庭园补充库见 07 分册。 | [g07-lod1.glb](../../public/assets/coast/g07-lod1.glb) · [index.ts L17](../../src/adapters/renderer/garden/index.ts#L17) | 项目声明原创 · 制作源在库 |
| 竹篱 `g08` | 海岛 | 已接入 | 整件软边低模，含内嵌底色和切线法线。按 7 摆放，Q 旋转。庭园补充库见 07 分册。 | [g08-lod1.glb](../../public/assets/coast/g08-lod1.glb) · [index.ts L18](../../src/adapters/renderer/garden/index.ts#L18) | 项目声明原创 · 制作源在库 |
| 汤旗 `g09` | 海岛 | 已接入 | 整件软边低模，含内嵌底色和切线法线。按 7 摆放，Q 旋转。庭园补充库见 07 分册。 | [g09-lod1.glb](../../public/assets/coast/g09-lod1.glb) · [index.ts L19](../../src/adapters/renderer/garden/index.ts#L19) | 项目声明原创 · 制作源在库 |
| 纸灯 `g10` | 海岛 | 已接入 | 整件软边低模，含内嵌底色和切线法线。按 7 摆放，Q 旋转。庭园补充库见 07 分册。 | [g10-lod1.glb](../../public/assets/coast/g10-lod1.glb) · [index.ts L20](../../src/adapters/renderer/garden/index.ts#L20) | 项目声明原创 · 制作源在库 |
| 露天接待檐 `desk` | 海岛 | 已接入 | B04 接待檐，等比 0.66。探泉经营局位于到站栈桥侧翼，原存档和独立样地在远岛。木柱、檐口和台上物合计按整件计数。 | [desk-lod1.glb](../../public/assets/coast/desk-lod1.glb) · [coastSea.ts L188](../../src/adapters/renderer/coastSea.ts#L188) | 项目声明原创 · 制作源在库 |
| 芽冠苔灵 `moss` | 海岛 | 已接入 | B01 按原模型的部件分别合批，按真实行程候车、行走、入浴与回站。 | [moss-lod1.glb](../../public/assets/coast/moss-lod1.glb) · [coastMoss.ts L11](../../src/adapters/renderer/coastMoss.ts#L11) | 项目声明原创 · 制作源另存 |
| 木桶 `pail` | 海岛 | 已接入 | B02。按 3 持桶，换工具保留桶水。 | [pail-lod1.glb](../../public/assets/coast/pail-lod1.glb) · [coastAttendant.ts L186](../../src/adapters/renderer/coastAttendant.ts#L186) | 项目声明原创 · 制作源另存 |

## 材质与特效

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 苔灵光环 `halo` | 海岛 | 已接入 | B12 在苔灵头顶独立合批，取色由地图与来客编号确定。 | [coastMoss.ts L12](../../src/adapters/renderer/coastMoss.ts#L12) | 项目源码 |
| 桶内水面 `bucket_fill` | 海岛 | 已接入 | B07。显示实际水量，空桶隐藏，满桶液面高 0.28 米。 | [coastAttendant.ts L187](../../src/adapters/renderer/coastAttendant.ts#L187) | 项目源码 |
| 实例材质与颜色缓存 `batch` | 海岛 | 已接入 | Batch 按几何合批，植被、庭石保留顶点色与法线，其余基础件使用平面着色。 | [coastAssets.ts L52](../../src/adapters/renderer/coastAssets.ts#L52) | 项目源码 |
| 草地底色与地表材质 `grass` | 海岛 | 已接入 | 继承 ground 的底色、切线法线、遮蔽和粗糙度，地块叠加顶点色。 | [coastTerrain.ts L46](../../src/adapters/renderer/coastTerrain.ts#L46) | 项目源码 |
| 翻牌、铜排栓和折叠梯 `bath_fittings` | 海岛 | 已接入 | 高差试玩沿 A05 与 A06 的梯口放置。按本池营业、开栓和排空状态翻牌、转动排水涡纹及展开检修梯。 | [coastMaintenance.ts L64](../../src/adapters/renderer/coastMaintenance.ts#L64) | 项目源码 |
| 池底和弯墙矿垢 `bath_stains` | 海岛 | 已接入 | 手动排空后按实际污片层数显示。沿拟合内壁铺设，刷出浅纹后露出石面，最后一片靠近时闪边。 | [coastMaintenance.ts L111](../../src/adapters/renderer/coastMaintenance.ts#L111) | 项目源码 |
| 清池刷毛 `brush_tufts` | 海岛 | 已接入 | 复用原 8 号工具握点。压刷时刷毛弯曲，离开起手片或松开复位。 | [coastAttendant.ts L58](../../src/adapters/renderer/coastAttendant.ts#L58) | 项目源码 |
| 店主涉水波纹 `bath_wake` | 海岛 | 已接入 | 高差试玩从平岸入池时，依据落脚高度和真水位显示两道渐隐弧纹。离水和排空后隐藏。 | [coastMaintenance.ts L210](../../src/adapters/renderer/coastMaintenance.ts#L210) | 项目源码 |
| 池水与污损 `pool_water` | 海岛 | 已接入 | 砌池注水后按体积升降，按水质和污物变色。透明度在 rebuild 中。 | [coastTerrain.ts L67](../../src/adapters/renderer/coastTerrain.ts#L67) | 项目源码 |
| 海面渐变和碎光 `sea_water` | 海岛 | 已接入 | 按实际外环裁空海面，按到岸距离调渐变。海面与浴池各自独立。 | [coastSea.ts L74](../../src/adapters/renderer/coastSea.ts#L74) | 项目源码 |
| 涌泉水滴与回溅 `jet` | 海岛 | 已接入 | 地块泉眼按实际流量抛出三维水滴，跟随液面抬升。每泉最多 5 次绘制。 | [jet.ts L55](../../src/adapters/renderer/spring3d/jet.ts#L55) | 项目源码 |
| 温泉蒸汽贴图 `mist` | 海岛 | 已接入 | 64×64 软边热汽，围绕出水处和气孔稀疏上浮。 | [water.ts L9](../../src/adapters/renderer/spring3d/water.ts#L9) | 项目源码 |
| 落水波圈 `foam` | 海岛 | 已接入 | 水珠落点随液面更新，坑底干涸时不出波圈。 | [jet.ts L13](../../src/adapters/renderer/spring3d/jet.ts#L13) | 项目源码 |
| 坑内蓄水与草地漫流 `terrain.runoff` | 海岛 | 已接入 | 坑面共享水位，薄层在草地上淡出。按每条共边的净流量绘制方向水纹和入海落水，关闸分开液面。 | [waterline.ts L189](../../src/adapters/renderer/waterline.ts#L189) | 项目源码 |
| 动作光圈与工具摆动 `impact` | 海岛 | 已接入 | 操作后观察淡出的金环、挥铲和倾桶。 | [coastMotion.ts L174](../../src/adapters/renderer/coastMotion.ts#L174) | 项目源码 |
| 灵客行动 `travel` | 海岛 | 已接入 | 按实际路径、候客、入池与付款回程阶段驱动。 | [coastMotion.ts L56](../../src/adapters/renderer/coastMotion.ts#L56) | 项目源码 |
| 日光、天空光、阴影与海雾 `sun` | 海岛 | 已接入 | 高档启用方向光阴影。现场按 C 调整远景视距。 | [coastRenderer.ts L86](../../src/adapters/renderer/coastRenderer.ts#L86) | 项目源码 |
| 选格、描边与双网格 `overlay` | 海岛 | 已接入 | 格线默认隐藏。俯视按 G 依次显示对偶格、主格并隐藏。悬停检查真实坑口描边。 | [coastRenderer.ts L179](../../src/adapters/renderer/coastRenderer.ts#L179) | 项目源码 |
| 第一人称镜头 `field_camera` | 海岛 | 已接入 | 台阶间平滑过渡。用 C 校验角色眼高、工具和准星。 | [coastCamera.ts L84](../../src/adapters/renderer/coastCamera.ts#L84) | 项目源码 |
| 台面与立面选格 `coast_pick` | 海岛 | 已接入 | 准星、俯视沿同一射线选择最近台面或台阶立面。挖深时保留坑口目标。 | [coastPicking.ts L11](../../src/adapters/renderer/coastPicking.ts#L11) | 项目源码 |
| 俯视镜头构图 `camera` | 海岛 | 已接入 | 调整正交取景和缩放，检查全岛边界。 | [coastCamera.ts L22](../../src/adapters/renderer/coastCamera.ts#L22) | 项目源码 |
| 热汽和两层涌水 `field.water` | 潮见岛经营和探泉实地试玩 | 已接入 | 气孔冒出薄汽，深盖有高低涌水。掀盖后按实际水位更新涌泉。 | [water.ts L24](../../src/adapters/renderer/spring3d/water.ts#L24) | 项目源码 |

## 程序造型

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 庭院局部坐标与旋转 `gardenPainter` | 离线 | 制作工具 | 把源件的局部坐标转换为烘焙前的实例批次。 | [painter.ts L7](../../src/adapters/renderer/garden/painter.ts#L7) | 项目源码 |
| 翠竹原件 `garden.bamboo` | 离线 | 制作工具 | 采集新版装饰高模，重拓后再生成 UV0 图集。 | [nature.ts L10](../../src/adapters/renderer/garden/nature.ts#L10) | 项目源码 |
| 海松原件 `garden.pine` | 离线 | 制作工具 | 采集新版装饰高模，重拓后再生成 UV0 图集。 | [nature.ts L45](../../src/adapters/renderer/garden/nature.ts#L45) | 项目源码 |
| 绣球花原件 `garden.hydrangea` | 离线 | 制作工具 | 采集新版装饰高模，重拓后再生成 UV0 图集。 | [nature.ts L49](../../src/adapters/renderer/garden/nature.ts#L49) | 项目源码 |
| 苔石组原件 `garden.rockery` | 离线 | 制作工具 | 采集新版装饰高模，重拓后再生成 UV0 图集。 | [nature.ts L53](../../src/adapters/renderer/garden/nature.ts#L53) | 项目源码 |
| 手水钵原件 `garden.basin` | 离线 | 制作工具 | 采集新版装饰高模，重拓后再生成 UV0 图集。 | [nature.ts L81](../../src/adapters/renderer/garden/nature.ts#L81) | 项目源码 |
| 木长凳原件 `garden.bench` | 离线 | 制作工具 | 采集新版装饰高模，重拓后再生成 UV0 图集。 | [furniture.ts L6](../../src/adapters/renderer/garden/furniture.ts#L6) | 项目源码 |
| 朱伞原件 `garden.parasol` | 离线 | 制作工具 | 采集新版装饰高模，重拓后再生成 UV0 图集。 | [furniture.ts L153](../../src/adapters/renderer/garden/furniture.ts#L153) | 项目源码 |
| 竹篱原件 `garden.fence` | 离线 | 制作工具 | 采集新版装饰高模，重拓后再生成 UV0 图集。 | [furniture.ts L32](../../src/adapters/renderer/garden/furniture.ts#L32) | 项目源码 |
| 汤旗原件 `garden.banner` | 离线 | 制作工具 | 采集新版装饰高模，重拓后再生成 UV0 图集。 | [furniture.ts L87](../../src/adapters/renderer/garden/furniture.ts#L87) | 项目源码 |
| 纸灯原件 `garden.lantern` | 离线 | 制作工具 | 采集新版装饰高模，重拓后再生成 UV0 图集。 | [furniture.ts L62](../../src/adapters/renderer/garden/furniture.ts#L62) | 项目源码 |
| 共用草岩角件变形 `duo_pose` | 海岛 | 已接入 | 按同一角件的九个绑定点拟合转角，共享竖直接缝与连续法线。 | [duoCorner.ts L47](../../src/adapters/renderer/duoCorner.ts#L47) | 项目源码 |
| 对偶地块草皮与岩壁 `duo_surface` | 海岛 | 已接入 | 按最终高差裁去遮挡面，同高交点共用边界和颜色。探泉只给原坑底分配第二种材质。 | [duoSurface.ts L38](../../src/adapters/renderer/duoSurface.ts#L38) | 项目源码 |
| 潮见岛台地 `coast_relief` | 海岛 | 已接入 | 以站台为零，按地图种子划分 0、0.8、1.6 米三层平地，为每片台地保留通行的草坡。 | [coastElevation.ts L140](../../src/domain/coastElevation.ts#L140) | 项目源码 |
| 草坡和两侧岩肩 `duo_ramp` | 海岛 | 已接入 | 对偶格两端接平地，草面沿三角扇升高。坡肩用 duo_corner 随落差收尖，铺石和挖掘沿用同一断面。 | [duoRamp.ts L14](../../src/adapters/renderer/duoRamp.ts#L14) | 项目源码 |
| 台地野生花木 `coast_grove` | 海岛 | 已接入 | 复用 G01 海松、G02 绣球花和 G03 翠竹。避开上下坡口、施工格、经营建筑及邻格。移走建筑后按原种子恢复。 | [coastGrove.ts L66](../../src/adapters/renderer/coastGrove.ts#L66) | 项目源码 |
| 海岸收口与潮线 `duo_shore` | 海岛 | 已接入 | 海面裁切和草岩边缘共享同一条曲线，挖到潮线下时补齐断面。 | [duoShore.ts L10](../../src/adapters/renderer/duoShore.ts#L10) | 项目源码 |
| 地表分区与路肩 `surface` | 海岛 | 已接入 | 按对偶扇区重组母件，按 shoulders 调过渡色。 | [coastDual.ts L25](../../src/adapters/renderer/coastDual.ts#L25) | 项目源码 |
| 挖坑轮廓与土层 `soil_cut` | 海岛 | 已接入 | 检查直边、斜切、较急转角的过渡和连坑土壁。 | [coastExcavation.ts L15](../../src/adapters/renderer/coastExcavation.ts#L15) | 项目源码 |
| 对角坑之间的草皮 `soil_bridge` | 海岛 | 已接入 | 只共一个交点的坑分别收口，顶面沿用邻接草地材质。 | [coastDual.ts L230](../../src/adapters/renderer/coastDual.ts#L230) | 项目源码 |
| 岸件扫掠与贴图 `bank_fit` | 海岛 | 已接入 | 按实际岸线变形，逐层测弧长。梯槽由独立刚性件接管。 | [coastMasonry.ts L80](../../src/adapters/renderer/coastMasonry.ts#L80) | 项目源码 |
| 石板路与路口 `path` | 海岛 | 已接入 | 按 4 从站台拖动。圆角中心板和分缝接板避让池岸，跨层处由低侧铺石阶。 | [coastMasonry.ts L172](../../src/adapters/renderer/coastMasonry.ts#L172) | 项目源码 |
| 草簇与小花 `grass_tuft` | 海岛 | 已接入 | C01–C03、C14。在远离池沿、未开挖、无铺装的草地按地图种子散布。 | [coastTerrain.ts L197](../../src/adapters/renderer/coastTerrain.ts#L197) | 项目源码 |
| 庭园花木与石钵造型 `plant_geometry` | 离线 | 制作工具 | C01–C07、C14 和 G01–G05 的烘焙源件。用叶缘剪影、折叶和顶点色造型。 | [botany.ts L273](../../src/adapters/renderer/garden/botany.ts#L273) | 项目源码 |
| 石路土边与庭园接触暗部 `verge` | 海岛 | 已接入 | D01–D06 周围按路板外轮廓染土，沿过渡带散布短簇三叶草。拆除后还原颜色。 | [coastVerge.ts L31](../../src/adapters/renderer/coastVerge.ts#L31) | 项目源码 |
| 远岛、灌木与松树 `islets` | 海岛 | 已接入 | C04–C07。缩远俯视，低档降低远景松树数量。 | [coastSea.ts L122](../../src/adapters/renderer/coastSea.ts#L122) | 项目源码 |
| 站台、引桥与双轨 `station` | 海岛 | 已接入 | 栈桥两侧分别连接前台与候车侧台。候客和返程客分两排站，中央留出下客通道。 | [coastSea.ts L163](../../src/adapters/renderer/coastSea.ts#L163) | 项目源码 |
| 海上列车 `train_box` | 海岛 | 占位 | 按时刻表移动的占位列车，扩站后在末尾追加一节车厢。 | [coastSea.ts L196](../../src/adapters/renderer/coastSea.ts#L196) | 项目源码 |
| 斗笠苦工 `avatar` | 海岛 | 已接入 | B05。俯视显示。眼高 1.48 米，含帽约 1.8 米，第一人称切为工具挂点。 | [coastAttendant.ts L119](../../src/adapters/renderer/coastAttendant.ts#L119) | 项目源码 |
| 长柄铲 `spade` | 海岛 | 已接入 | B06。按 1 挖掘。握点为原点，铲头朝局部 +Y，三个视角共用网格。 | [coastAttendant.ts L8](../../src/adapters/renderer/coastAttendant.ts#L8) | 项目源码 |
| 沟渠木闸 `terrain.sluice` | 海岛 | 已接入 | 从共边两端起立柱，横板沿折边，手柄和板高随开度变化。 | [sluice.ts L14](../../src/adapters/renderer/sluice.ts#L14) | 项目源码 |
| 供水管与水流 `terrain.supply` | 海岛 | 已接入 | 沿实际地格和坡面布管，显示拉管预览与本步实收水流。 | [coastSupply.ts L28](../../src/adapters/renderer/coastSupply.ts#L28) | 项目源码 |
| 管道和池岸对接点 `terrain.supplyLayout` | 海岛 | 已接入 | 按池岸形状和检修梯位寻找稳定的接头位置。 | [coastSupplyLayout.ts L35](../../src/adapters/renderer/coastSupplyLayout.ts#L35) | 项目源码 |
| 商街与田畦 `terrain.street` | 海岛 | 已接入 | 分批绘制地面、廊檐、摊车与作物，俯视拆去遮挡。 | [coastStreet.ts L22](../../src/adapters/renderer/coastStreet.ts#L22) | 项目源码 |
| 茶车、团子摊与作物 `terrain.stalls` | 海岛 | 已接入 | 柜台朝向交货道路，果实显示真实成熟状态。 | [coastStreetParts.ts L132](../../src/adapters/renderer/coastStreetParts.ts#L132) | 项目源码 |
| 步廊与站台候车檐 `terrain.arcade` | 海岛 | 已接入 | 根据廊格邻接和坡面布置廊顶木柱，扩站显示候车檐。 | [coastStreetRoof.ts L20](../../src/adapters/renderer/coastStreetRoof.ts#L20) | 项目源码 |
| 引水泵阀与净水器 `terrain.supplyParts` | 海岛 | 已接入 | 杉木和铜箍构件，按桥面和石岸取样，避让梯口。 | [coastSupplyParts.ts L55](../../src/adapters/renderer/coastSupplyParts.ts#L55) | 项目源码 |
| 可通行庭园木桥 `terrain.tileBridge` | 海岛 | 已接入 | J 拖放或逐格铺设，实地作桥头，空处生成带栏杆的桥身。 | [tileBridge.ts L129](../../src/adapters/renderer/tileBridge.ts#L129) | 项目源码 |
| 木桥杉木材质 `terrain.bridgeWood` | 海岛 | 已接入 | 原创周期杉木底色、法线和粗糙度，沿板材走向采样。 | [tileBridgeWood.ts L18](../../src/adapters/renderer/tileBridgeWood.ts#L18) | 项目源码 |
| 水工设施组装 `terrain.works` | 海岛 | 已接入 | 经营局和探泉试玩共用涌泉、积水、桥、闸的组装与选边预览。 | [islandWorks.ts L20](../../src/adapters/renderer/islandWorks.ts#L20) | 项目源码 |
| 揭土与定眼现场 `field.scene` | 潮见岛经营和探泉实地试玩 | 已接入 | 热石、尺印和盖沿按当前地形放置。掀盖后保留地形，由共用水面接管。 | [index.ts L18](../../src/adapters/renderer/spring3d/index.ts#L18) | 项目源码 |
| 探泉低模几何 `field.shapes` | 潮见岛经营和探泉实地试玩 | 已接入 | 合批碎矿、板岩侧缘、双手与泉流的着色面。 | [shapes.ts L13](../../src/adapters/renderer/spring3d/shapes.ts#L13) | 项目源码 |
| 草间热石与标记木签 `field.rock` | 潮见岛经营和探泉实地试玩 | 已接入 | 在同一个地块内分簇散布半埋矿粒，浅矿脉沿石面剖切。按真实轮廓避开相邻格。 | [rock.ts L68](../../src/adapters/renderer/spring3d/rock.ts#L68) | 项目源码 |
| 探泉坑底材质 `field.soil` | 潮见岛经营和探泉实地试玩 | 已接入 | 按已揭开的地块更新底色、切线法线和粗糙度，共用原坑底三角面与世界 UV1。 | [soil.ts L158](../../src/adapters/renderer/spring3d/soil.ts#L158) | 项目源码 |
| 泥土细纹与灰白碎岩 `field.clay` | 潮见岛经营和探泉实地试玩 | 已接入 | 按岛种子和世界位置生成赭褐土、密集碎粒和成簇的灰白砾石，区外保留普通土。 | [soilClay.ts L89](../../src/adapters/renderer/spring3d/soilClay.ts#L89) | 项目源码 |
| 暖土和湿痕 `field.traces` | 潮见岛经营和探泉实地试玩 | 已接入 | 沿公开共边延续水痕，在断口保留干土。墙根的白碎石提示可继续揭土的方向，外缘只留一段断续矿屑。 | [soilClues.ts L77](../../src/adapters/renderer/spring3d/soilClues.ts#L77) | 项目源码 |
| 薄板岩与赤晶 `field.slate` | 潮见岛经营和探泉实地试玩 | 已接入 | 断面、倾角与落屑随地块变化。松动后翘起一侧，保留深泉的赤晶与涌水。 | [slate.ts L134](../../src/adapters/renderer/spring3d/slate.ts#L134) | 项目源码 |
| 松针、竹叶和卵石凹痕 `field.relief` | 潮见岛经营和探泉实地试玩 | 已接入 | 按原始凹痕深度生成板岩底色和切线空间法线，三种浅凹也用作手记拓印。 | [slateRelief.ts L130](../../src/adapters/renderer/spring3d/slateRelief.ts#L130) | 项目源码 |
| 双手寻龙尺 `field.rod` | 潮见岛经营和探泉实地试玩 | 已接入 | 研究后双手各执一根 L 形铜杆，依据方位、强度及锁定状态偏转与合拢。 | [rod.ts L36](../../src/adapters/renderer/spring3d/rod.ts#L36) | 项目源码 |
| 围岩轮廓与共边 `spring.projection` | 围岩探泉试玩 | 已接入 | 按实际对偶地块投影。共边连接，草岛留空，角点相碰的坑保持独立。 | [geometry.ts L58](../../src/app/springLab/geometry.ts#L58) | 项目源码 |
| 草地、石脉与海岸 `spring.lawn` | 围岩探泉试玩 | 已接入 | 程序绘制草坡、花木、热石与海岸。看入海路时按真实高程分层。 | [landscape.ts L154](../../src/app/springLab/landscape.ts#L154) | 项目源码 |
| 揭土、岩盖与泉溪 `spring.rock` | 围岩探泉试玩 | 已接入 | 原创 SVG 按已露线索绘白岩、暖砂、石槽、岩盖。第二铲预告溪路，第三铲沿该路出水。 | [field.ts L234](../../src/app/springLab/field.ts#L234) | 项目源码 |

## 界面与样式

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 经营探泉手记 `coastSurvey` | 海岛 | 已接入 | 随揭土、选盖、手动研究和尺尖合拢更新现场线索，未找到热石前不指路。 | [coastSurvey.ts L66](../../src/ui/coastSurvey.ts#L66) | 项目源码 |
| 营业动态 `activity` | 海岛 | 已接入 | 到站、离岛、候客原因和逐笔付款。 | [coastActivity.ts L17](../../src/ui/coastActivity.ts#L17) | 项目源码 |
| 共用角件验收 `terrain_review` | 海岛 | 已接入 | 在 ?preview=terrain 切换三、四、五角和海岸、连挖样地。 | [terrainReview.ts L8](../../src/ui/terrainReview.ts#L8) | 项目源码 |
| 地形验收面板样式 `terrain_style` | 海岛 | 已接入 | 仅用于验收入口。检查窄屏下的切换和还原按钮。 | [terrainReview.css L2](../../src/ui/terrainReview.css#L2) | 项目源码 |
| 现场镜头调节 `lens` | 海岛 | 已接入 | 按 C 实时调节视野、眼高、视距与灵敏度。用 ?preview=camera 看池畔试镜。 | [coastCameraPanel.ts L16](../../src/ui/coastCameraPanel.ts#L16) | 项目源码 |
| 心愿气泡与逐客账单 `wishes` | 海岛 | 已接入 | 跟随位置显示心愿、满意度和实际付款。 | [coastVisitors.ts L17](../../src/ui/coastVisitors.ts#L17) | 项目源码 |
| 头顶气泡和池号避让 `labels` | 海岛 | 已接入 | 先排付款和心愿，再排池号。避开准星与界面面板。 | [coastLabels.ts L23](../../src/ui/coastLabels.ts#L23) | 项目源码 |
| 庭院装饰目录 `gardenMenu` | 海岛 | 已接入 | 7 选择装饰，Q 旋转。 | [coastGarden.ts L6](../../src/ui/coastGarden.ts#L6) | 项目源码 |
| 清池换水操作提示 `bath_guide` | 海岛 | 已接入 | 高差试玩中按检修阶段显示梯口、剩余笔数、水量和开门条件。 | [coastCare.ts L19](../../src/ui/coastCare.ts#L19) | 项目源码 |
| 水况提示 `water.report` | 海岛 | 已接入 | 开泉后显示存量、入海流量和预警。 | [waterReadout.ts L5](../../src/ui/waterReadout.ts#L5) | 项目源码 |
| 水况与预警颜色 `water.style` | 海岛 | 已接入 | 适配站姿手记和经营局任务栏，临界水位及漫水分级配色。 | [waterReadout.css L1](../../src/ui/waterReadout.css#L1) | 项目源码 |
| 公共字体与加载页 `base` | 共用 | 已接入 | 使用系统中文字体回退，不分发字体文件。 | [style.css L1](../../src/app/style.css#L1) | 项目源码 |
| 潮见岛入口小景 `ui.coast-launch` | 启动页 | 已接入 | 启动页上方的潮见岛原创 SVG 插图。 | [开始游戏.html L187](../../%E5%BC%80%E5%A7%8B%E6%B8%B8%E6%88%8F.html#L187) | 项目源码 |
| 清池换水入口 `ui.bath-launch` | 启动页 | 已接入 | 原创线描池刷与水纹图标。直接进入台地红牌池，可走入温泉、刷洗和换水。 | [开始游戏.html L274](../../%E5%BC%80%E5%A7%8B%E6%B8%B8%E6%88%8F.html#L274) | 项目源码 |
| 引水与净化入口 `ui.supply-launch` | 启动页 | 已接入 | 原创管口水滴图标，进入手动清池复业后的独立存档。 | [开始游戏.html L288](../../%E5%BC%80%E5%A7%8B%E6%B8%B8%E6%88%8F.html#L288) | 项目源码 |
| 经营科技手册 `ui.waterworks` | 海岛 | 已接入 | 查看经营里程碑、工具、混水配比和泵管报价，确认后施工。 | [coastBook.ts L49](../../src/ui/coastBook.ts#L49) | 项目源码 |
| 科技路线、廊道与来信 `ui.techPaths` | 海岛 | 已接入 | 按真实进度显示四条路线、列车与来信，点击查看详细条件。 | [coastPaths.ts L11](../../src/ui/coastPaths.ts#L11) | 项目源码 |
| 科技手册样式 `ui.bookStyle` | 海岛 | 已接入 | 暖纸与深绿按钮，施工时显示路线、价格和确认栏。 | [coastBook.css L35](../../src/ui/coastBook.css#L35) | 项目源码 |
| 调香案、药圃与柜台 `ui.market` | 海岛 | 已接入 | 经营岛手作和供应管理，显示库存、条件、费用和实际订单。 | [coastMarket.ts L195](../../src/ui/coastMarket.ts#L195) | 项目源码 |
| 手作与分货样式 `ui.marketStyle` | 海岛 | 已接入 | 共用经营手册视觉，进度条按列车到站显示作物熟度。 | [coastMarket.css L1](../../src/ui/coastMarket.css#L1) | 项目源码 |
| 台地漫游入口 `ui.height-launch` | 启动页 | 已接入 | 山峰与等高线图标，打开地图 1 的台地全景。 | [开始游戏.html L298](../../%E5%BC%80%E5%A7%8B%E6%B8%B8%E6%88%8F.html#L298) | 项目源码 |
| 围岩探泉入口 `ui.spring-launch` | 启动页 | 已接入 | 打开独立的揭土、定眼与开泉练习。 | [开始游戏.html L295](../../%E5%BC%80%E5%A7%8B%E6%B8%B8%E6%88%8F.html#L295) | 项目源码 |
| 海岛操作面板与手记 `hud` | 海岛 | 已接入 | 工具栏、时刻表、资金、向导和菜单。由 CoastHud.update 刷新。 | [coastHud.ts L87](../../src/ui/coastHud.ts#L87) | 项目源码 |
| 海岛界面样式 `coast_style` | 海岛 | 已接入 | 改 .co- 系列选择器，检查俯视和第一人称。 | [coast.css L1](../../src/ui/coast.css#L1) | 项目源码 |
| 主格工坊示意图 `grid` | 工坊 | 已接入 | 第 1–4 步查看网格、权重、可用梯位和 SVG 映射图。 | [gridLab.ts L74](../../src/app/gridLab.ts#L74) | 项目源码 |
| 对偶试铺与扇区图 `dual` | 工坊 | 已接入 | 第 5 步切材料、点交点检查扇区。 | [dualLab.ts L33](../../src/app/dualLab.ts#L33) | 项目源码 |
| 工坊界面样式 `grid_style` | 工坊 | 已接入 | 调整图例、试铺面板和图形样式。 | [gridLab.css L1](../../src/app/gridLab.css#L1) | 项目源码 |
| 探泉实地试玩入口 `field.launch` | 启动页 | 已接入 | 双杆原创线图标。进入潮见岛第一人称探泉。 | [开始游戏.html L267](../../%E5%BC%80%E5%A7%8B%E6%B8%B8%E6%88%8F.html#L267) | 项目源码 |
| 探泉目标与岩盖拓印 `field.hud` | 潮见岛经营和探泉实地试玩 | 已接入 | 松、竹、石拓印与板岩共用凹痕深度。站姿只在手记里对照证据，位置标牌只在地图出现。 | [springFieldHud.ts L9](../../src/ui/springFieldHud.ts#L9) | 项目源码 |
| 站姿探泉界面样式 `field.style` | 潮见岛经营和探泉实地试玩 | 已接入 | 站姿保留准星、手持物和操作提示。H 键可以隐藏或恢复整套界面。 | [springField.css L1](../../src/ui/springField.css#L1) | 项目源码 |
| 围岩探泉入口与操作 `spring.entry` | 围岩探泉试玩 | 已接入 | 双击围岩探泉，按阶段绘制原位地块、手记和动作。 | [main.ts L38](../../src/app/springLab/main.ts#L38) | 项目源码 |
| 探泉手记与标记图标 `spring.journal` | 围岩探泉试玩 | 已接入 | 原创 24 × 24 线图标与共用海岛图标。插签、划记、确认和提示可分别操作。 | [journal.ts L13](../../src/app/springLab/journal.ts#L13) | 项目源码 |
| 探泉手记版式与动效 `spring.style` | 围岩探泉试玩 | 已接入 | 桌面左右分栏，窄屏上下排列。可减少动效。 | [spring.css L32](../../src/app/springLab/spring.css#L32) | 项目源码 |

## SVG 图标

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 挖掘 `icon.dig` | 海岛 | 已接入 | 工具栏 1 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L107](../../src/ui/coastHud.ts#L107) · [coast.ts L27](../../src/domain/coast.ts#L27) | 项目源码 |
| 砌池 `icon.build` | 海岛 | 已接入 | 工具栏 2 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L107](../../src/ui/coastHud.ts#L107) · [coast.ts L27](../../src/domain/coast.ts#L27) | 项目源码 |
| 架桥 `icon.bridge` | 海岛 | 已接入 | 工具栏 J | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L107](../../src/ui/coastHud.ts#L107) · [coast.ts L27](../../src/domain/coast.ts#L27) | 项目源码 |
| 水闸 `icon.gate` | 海岛 | 已接入 | 工具栏 K | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L107](../../src/ui/coastHud.ts#L107) · [coast.ts L27](../../src/domain/coast.ts#L27) | 项目源码 |
| 木桶 `icon.bucket` | 海岛 | 已接入 | 工具栏 3 和桶量提示 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L107](../../src/ui/coastHud.ts#L107) · [coast.ts L27](../../src/domain/coast.ts#L27) | 项目源码 |
| 铺路 `icon.road` | 海岛 | 已接入 | 工具栏 4 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L107](../../src/ui/coastHud.ts#L107) · [coast.ts L27](../../src/domain/coast.ts#L27) | 项目源码 |
| 拆填 `icon.erase` | 海岛 | 已接入 | 工具栏 5 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L107](../../src/ui/coastHud.ts#L107) · [coast.ts L27](../../src/domain/coast.ts#L27) | 项目源码 |
| 梯位 `icon.entry` | 海岛 | 已接入 | 工具栏 6 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L107](../../src/ui/coastHud.ts#L107) · [coast.ts L27](../../src/domain/coast.ts#L27) | 项目源码 |
| 庭院装饰 `icon.lamp` | 海岛 | 已接入 | 工具栏 7 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L107](../../src/ui/coastHud.ts#L107) · [coast.ts L27](../../src/domain/coast.ts#L27) | 项目源码 |
| 刷洗 `icon.brush` | 海岛 | 已接入 | 工具栏 8，手持刷由 coastAttendant.ts 的 makeTool 生成 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L107](../../src/ui/coastHud.ts#L107) · [coast.ts L27](../../src/domain/coast.ts#L27) | 项目源码 |
| 温泉 `icon.steam` | 海岛 | 已接入 | 标题标志 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L110](../../src/ui/coastHud.ts#L110) | 项目源码 |
| 铜钱 `icon.coin` | 海岛 | 已接入 | 资金栏 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L123](../../src/ui/coastHud.ts#L123) | 项目源码 |
| 列车 `icon.train` | 海岛 | 已接入 | 时刻表 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L129](../../src/ui/coastHud.ts#L129) | 项目源码 |
| 视角 `icon.eye` | 海岛 | 已接入 | V 切换按钮 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L152](../../src/ui/coastHud.ts#L152) | 项目源码 |
| 菜单 `icon.menu` | 海岛 | 已接入 | 打开手记 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L126](../../src/ui/coastHud.ts#L126) | 项目源码 |
| 关闭 `icon.close` | 海岛 | 已接入 | 手记右上角 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L149](../../src/ui/coastHud.ts#L149) | 项目源码 |
| 暂停 `icon.pause` | 海岛 | 已接入 | 运行中显示 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L398](../../src/ui/coastHud.ts#L398) | 项目源码 |
| 继续 `icon.play` | 海岛 | 已接入 | 暂停后显示 | [coastIcons.ts](../../src/ui/coastIcons.ts) · [coastHud.ts L398](../../src/ui/coastHud.ts#L398) | 项目源码 |

## 制作源与导出

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 梨灯烘焙原件 `lamp_high` | 离线 | 制作工具 | 原件和吊灯挂点，供 B03 重烘焙。 | [lamp-high.glb](../../art-source/lamp-high.glb) | 项目原创高模 |
| 接待檐烘焙原件 `desk_high` | 离线 | 制作工具 | 保留远岛 B04 原始十组材质，供重烘焙。 | [desk-high.glb](../../art-source/desk-high.glb) | 项目原创高模 |
| 草地原型 `GrassRest` | 离线 | 制作工具 | Blender 中编辑四个 CAGE 顶点组，保持水平面、UV 和中线。 | [ground-template.blend](../../art-source/ground-template.blend) | 项目声明原创 |
| 母件导出脚本 `quad_template` | 离线 | 制作工具 | 用 --export-only 导出已编辑母件，再运行 bake-tiles.mjs。 | [quad_template.py](../../art-source/quad_template.py) | 项目源码 |
| 草岩角件制作与法线烘焙 `duo_corner_source` | 离线 | 制作工具 | 用 Node 22 校验共用母件，传 --write 可重导 9 点绑定和内嵌法线图。 | [duo-corner.mjs](../../art-source/duo-corner.mjs) | 项目源码 |
| 地块制作与烘焙入口 `bake_tiles` | 离线 | 制作工具 | 生成三种池岸、两种入口和草地的运行时 GLB。 | [bake-tiles.mjs](../../art-source/bake-tiles.mjs) | 项目源码 |
| 地块材质烘焙 `tile_materials` | 离线 | 制作工具 | 生成可平铺颜色、磨损切线法线及遮蔽粗糙度贴图。 | [tile-materials.mjs](../../art-source/tile-materials.mjs) | 项目源码 |
| 地块模型打包 `tile_glb` | 离线 | 制作工具 | 封装双 UV、权重、扫掠参数、切线、锚点和内嵌贴图。 | [tile-glb.mjs](../../art-source/tile-glb.mjs) | 项目源码 |

## Blender 模型库

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 模型库说明 `edition.readme` | 离线 | 制作工具 | A–E 基础库总文件、五个编辑分册和来源说明。含 G01–G10 的庭园低模另见补充库。 | 本地 `art-source/outputs/onsen-20261226/README.md` | 项目模型及程序网格快照 |
| 模型图鉴 `edition.index` | 离线 | 制作工具 | 按编号、模型、子对象及用途检索 49 条记录，可离线查看。 | 本地 `art-source/outputs/onsen-20261226/index.html` | 项目模型及程序网格快照 |
| 模型对照表 `edition.table` | 离线 | 制作工具 | 分册、对象、挂点、顶点组、实景分层及转角复用关系。 | 本地 `art-source/outputs/onsen-20261226/model-index.xlsx` | 项目模型及程序网格快照 |
| Blender 总文件 `edition.all` | 离线 | 制作工具 | 图鉴和五个编辑场景。整个集合可在资产浏览器里按原尺寸复用。 | 本地 `art-source/outputs/onsen-20261226/00-onsen-all.blend` | 项目模型及程序网格快照 |
| 资产浏览器分类 `edition.catalogs` | 离线 | 制作工具 | 与总文件放在同一目录，按五个分类浏览集合。 | 本地 `art-source/outputs/onsen-20261226/blender_assets.cats.txt` | 项目模型及程序网格快照 |
| 01 地表与池岸 `edition.land` | 离线 | 制作工具 | A01 至 A07，含草地四边面原稿、运行网格、岸件和入口。 | 本地 `art-source/outputs/onsen-20261226/01-ground-banks.blend` | 项目模型及程序网格快照 |
| 02 角色、道具与水效 `edition.people` | 离线 | 制作工具 | B01 至 B12，含木桶、灯、接待檐和水效。B01 苔灵、B12 独立光环供核对。B05 店主、B06 长柄铲和 B07 桶内水面对应 coastAttendant.ts。 | 本地 `art-source/outputs/onsen-20261226/02-people-props.blend` | 项目模型及程序网格快照 |
| 03 植被、车站与远景 `edition.scenery` | 离线 | 制作工具 | C01 至 C13，含草簇、野花、树木、离岛、引桥和列车。 | 本地 `art-source/outputs/onsen-20261226/03-island-scenery.blend` | 项目模型及程序网格快照 |
| 04 道路、挖坑与成池 `edition.samples` | 离线 | 制作工具 | D01 至 D16，检查路口、同高草地、错层坑、两种入口和连池。 | 本地 `art-source/outputs/onsen-20261226/04-terrain-samples.blend` | 项目模型及程序网格快照 |
| 05 潮见岛实景 `edition.map` | 离线 | 制作工具 | E01，地图 1 的 284 个地块及配景，按九个集合分层。第 09 层包含 B05 与 B06。 | 本地 `art-source/outputs/onsen-20261226/05-island-map.blend` | 项目模型及程序网格快照 |

## 未实装清单

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 可互换梯槽端盖 `bank_cap_L/R` | 海岛 | 待制作 | 两种入口已封端，独立替换件预留。 | [3d-asset-list.md L35](../../docs/3d-asset-list.md#L35) | 制作计划 |
| 半段岸 `bank_short` | 海岛 | 待制作 | 当前裁配直岸。 | [3d-asset-list.md L35](../../docs/3d-asset-list.md#L35) | 制作计划 |
| 斜边收口 `bank_trim` | 海岛 | 待制作 | 当前依靠转角截面贴合。 | [3d-asset-list.md L35](../../docs/3d-asset-list.md#L35) | 制作计划 |
| 三档景石各三款 `rock_S/M/L` | 海岛 | 暂缓 | 仅作独立布景预留，池岸和泉眼不铺景石。 | [3d-asset-list.md L36](../../docs/3d-asset-list.md#L36) | 制作计划 |
| 蕨草三款 `fern` | 海岛 | 待制作 | 现有草簇不能计入交付。 | [3d-asset-list.md L36](../../docs/3d-asset-list.md#L36) | 制作计划 |
| 岛松两款 `pine` | 海岛 | 待制作 | 现有 C06 远景松树和 G01 海松使用烘焙低模。其余岛松变体另计。 | [3d-asset-list.md L36](../../docs/3d-asset-list.md#L36) | 制作计划 |
| 观景台 `deck` | 海岛 | 待制作 | 现有码头引桥另计。 | [3d-asset-list.md L36](../../docs/3d-asset-list.md#L36) | 制作计划 |
| 溢口 `bank_dry_spillway` | 海岛 | 暂缓 | 水路规则待定。 | [3d-asset-list.md L37](../../docs/3d-asset-list.md#L37) | 制作计划 |
| 水渠 `channel` | 海岛 | 暂缓 | 暂无海岛地表水路。 | [3d-asset-list.md L37](../../docs/3d-asset-list.md#L37) | 制作计划 |
| 瀑布 `fall` | 海岛 | 暂缓 | 不随泉柱或池岸交付。 | [3d-asset-list.md L37](../../docs/3d-asset-list.md#L37) | 制作计划 |

## 手作工位交接

| 名称与 ID | 入口 | 状态 | 用法与出现条件 | 文件与定位 | 来源 |
|---|---|---|---|---|---|
| 池畔手作入口茶杯 `workshop.entry` | 启动页 | 已接入 | 开始页的池畔手作入口。 | [开始游戏.html L277](../../%E5%BC%80%E5%A7%8B%E6%B8%B8%E6%88%8F.html#L277) | 项目源码 |
| 摊前与入浴路 `workshop.yard` | 池畔手作试玩 | 已接入 | 地图 1 摆四处工位，用庭院原件和短路连接药圃与摊位。 | [workshopScene.ts L8](../../src/app/workshopScene.ts#L8) | 项目源码 |
| 客人订单与工位指引 `workshop.hud` | 池畔手作试玩 | 已接入 | 四张订单、手绘 SVG 品类图标、交付状态、库存和收款。 | [workshopHud.ts L53](../../src/ui/workshopHud.ts#L53) | 项目源码 |
| 手作科技与试卖手册 `workshop.tech` | 池畔手作试玩 | 已接入 | 十二项置办、订单留料与下桌推荐。 | [workshopTech.ts L48](../../src/ui/workshopTech.ts#L48) | 项目源码 |
| 手作操作 `workshop.controls` | 池畔手作试玩 | 已接入 | 图册和试玩共用的操作、材料和反馈文字。 | [workshopControls.ts L18](../../src/ui/workshopControls.ts#L18) | 项目源码 |
| 手作提示与近景布局 `workshop.style` | 池畔手作试玩 | 已接入 | 调整画幅，给可操作物件留出空间。 | [workshop.css L76](../../src/ui/workshop.css#L76) | 项目源码 |
| 两畦药圃 `workshop.concept.garden` | 概念图 | 未接入 | 看成熟作物剪影、前侧木牌和收获篮位置。 | [garden.png](../../docs/gameplay/workshop-3d/concepts/garden.png) · [prompts.md L14](../../docs/gameplay/workshop-3d/concepts/prompts.md#L14) | BOR 原创 · 内置 ImageGen |
| 炉架与团子串 `workshop.concept.dango` | 概念图 | 未接入 | 看竹签伸出、三碟酱和刷毛分件。 | [dango.png](../../docs/gameplay/workshop-3d/concepts/dango.png) · [prompts.md L20](../../docs/gameplay/workshop-3d/concepts/prompts.md#L20) | BOR 原创 · 内置 ImageGen |
| 煮茶分杯 `workshop.concept.tea` | 概念图 | 未接入 | 看壶嘴落点、双杯水位和握柄。 | [tea.png](../../docs/gameplay/workshop-3d/concepts/tea.png) · [prompts.md L26](../../docs/gameplay/workshop-3d/concepts/prompts.md#L26) | BOR 原创 · 内置 ImageGen |
| 调香案与药包 `workshop.concept.herbs` | 概念图 | 未接入 | 看三味、研磨、试香与扎包的关系。 | [herbs.png](../../docs/gameplay/workshop-3d/concepts/herbs.png) · [prompts.md L32](../../docs/gameplay/workshop-3d/concepts/prompts.md#L32) | BOR 原创 · 内置 ImageGen |
| 药圃和作物生长 `workshop.garden` | 池畔手作试玩 | 已接入 | 两至四畦、轮种木牌、三种作物、篮及环境程序几何。 | [garden.ts L362](../../src/adapters/renderer/workshop/garden.ts#L362) | 项目源码 |
| 团子摊和酱色 `workshop.dango` | 池畔手作试玩 | 已接入 | 串、炉架、酱碟和翻串动作。 | [dango.ts L229](../../src/adapters/renderer/workshop/dango.ts#L229) | 项目源码 |
| 茶摊和茶水 `workshop.tea` | 池畔手作试玩 | 已接入 | 提梁壶、杯、茶水和倾壶动作。 | [tea.ts L304](../../src/adapters/renderer/workshop/tea.ts#L304) | 项目源码 |
| 石钵和药料 `workshop.herbs` | 池畔手作试玩 | 已接入 | 共用木案和料碟、研钵、试杯、袋口和束绳。 | [props.ts L200](../../src/adapters/renderer/workshop/props.ts#L200) | 项目源码 |
| 手作工位低模和烘焙贴图 `workshop.kit` | 池畔手作试玩 | 已接入 | 21 个部件，颜色、切线空间法线、遮蔽与粗糙度及金属度图共用一套 UV。图册和试玩共用。 | [workshop.glb](../../src/adapters/renderer/workshop/assets/workshop.glb) · [baked.ts L5](../../src/adapters/renderer/workshop/baked.ts#L5) · [bakedParts.ts L14](../../src/adapters/renderer/workshop/bakedParts.ts#L14) · [baked-url.d.ts L1](../../src/adapters/renderer/workshop/baked-url.d.ts#L1) · [tables.ts L7](../../src/adapters/renderer/workshop/tables.ts#L7) | BOR 原创 · 从手作工位程序模型重新拓扑 |
| 工位重拓扑和烘焙源 `workshop.bake` | 离线 | 制作工具 | 提取原模型、重建低模、排 UV、投射并打包 GLB。 | [bake.mjs L14](../../art-source/workshop/bake.mjs#L14) · [source.mjs L9](../../art-source/workshop/source.mjs#L9) · [retopo.mjs L8](../../art-source/workshop/retopo.mjs#L8) · [atlas.mjs L32](../../art-source/workshop/atlas.mjs#L32) · [project.mjs L111](../../art-source/workshop/project.mjs#L111) · [pack.mjs L101](../../art-source/workshop/pack.mjs#L101) · [archive.py L7](../../art-source/workshop/archive.py#L7) | 项目源码 |
| 工位拖动和研磨动作 `workshop.drag` | 池畔手作试玩 | 已接入 | 提壶倒茶、蘸酱刷串、投料和转杵。只接受拖动，松手后按规则结算。 | [drag.ts L22](../../src/adapters/renderer/workshop/drag.ts#L22) | 项目源码 |
| 工位取景与拾取 `workshop.camera` | 池畔手作试玩 | 已接入 | 固定视角、切镜和实物点选。 | [tables.ts L10](../../src/adapters/renderer/workshop/tables.ts#L10) | 项目源码 |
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
| [ground](../../public/assets/coast/ground-lod1.glb) | 288 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 172.7 | 95cd9aae904a |
| [duo_corner](../../public/assets/coast/duo_corner-lod1.glb) | 59 | 1 | 1 | 法线 | 0 | 225.1 | 98950b224442 |
| [bank_straight](../../public/assets/coast/bank_straight-lod1.glb) | 192 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 754.6 | f8cbde683b51 |
| [bank_concave](../../public/assets/coast/bank_concave-lod1.glb) | 512 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 776.4 | 2dced619939a |
| [bank_convex](../../public/assets/coast/bank_convex-lod1.glb) | 512 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 776.4 | fd1657a6ecee |
| [bank_ladder](../../public/assets/coast/bank_ladder-lod1.glb) | 4950 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 1036.8 | 8a6a7b3ac87a |
| [bank_steps](../../public/assets/coast/bank_steps-lod1.glb) | 222 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 760.4 | 73f4c8766995 |
| [lamp](../../public/assets/coast/lamp-lod1.glb) | 480 | 1 | 4 | 底色、金属粗糙度、法线、遮蔽、自发光 | 0 | 642.0 | c11a415908c9 |
| [c01](../../public/assets/coast/c01-lod1.glb) | 10 | 1 | 2 | 底色、法线 | 0 | 13.0 | 73c8c49a49b5 |
| [c02](../../public/assets/coast/c02-lod1.glb) | 24 | 1 | 2 | 底色、法线 | 0 | 26.9 | 850abed7a449 |
| [c03](../../public/assets/coast/c03-lod1.glb) | 24 | 1 | 2 | 底色、法线 | 0 | 26.4 | dd79bc6de722 |
| [c14](../../public/assets/coast/c14-lod1.glb) | 6 | 1 | 2 | 底色、法线 | 0 | 10.1 | 9b15266a0b1c |
| [c04](../../public/assets/coast/c04-lod1.glb) | 536 | 1 | 2 | 底色、法线 | 0 | 938.0 | 161f7ebbf2a6 |
| [c05](../../public/assets/coast/c05-lod1.glb) | 536 | 1 | 2 | 底色、法线 | 0 | 864.7 | 634ef1d71ef6 |
| [c06](../../public/assets/coast/c06-lod1.glb) | 328 | 1 | 2 | 底色、法线 | 0 | 105.1 | 046eb4cd401c |
| [c07](../../public/assets/coast/c07-lod1.glb) | 438 | 1 | 2 | 底色、法线 | 0 | 311.3 | 067e26bb8cda |
| [g01](../../public/assets/coast/g01-lod1.glb) | 550 | 1 | 2 | 底色、法线 | 0 | 779.9 | 8b8c9632072e |
| [g02](../../public/assets/coast/g02-lod1.glb) | 540 | 1 | 2 | 底色、法线 | 0 | 687.8 | 24cf0594e7be |
| [g03](../../public/assets/coast/g03-lod1.glb) | 460 | 2 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 183.2 | 8fa0320c277e |
| [g04](../../public/assets/coast/g04-lod1.glb) | 458 | 2 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 434.4 | 884a69a29b5a |
| [g05](../../public/assets/coast/g05-lod1.glb) | 474 | 2 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 272.7 | a3b36ff2f692 |
| [g06](../../public/assets/coast/g06-lod1.glb) | 180 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 90.1 | 9c8f71a9acca |
| [g07](../../public/assets/coast/g07-lod1.glb) | 392 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 223.8 | 459e8b8ff95e |
| [g08](../../public/assets/coast/g08-lod1.glb) | 356 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 62.7 | 816bfc61f241 |
| [g09](../../public/assets/coast/g09-lod1.glb) | 356 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 147.6 | 5bd385f454a5 |
| [g10](../../public/assets/coast/g10-lod1.glb) | 360 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 148.6 | f0205032df68 |
| [desk](../../public/assets/coast/desk-lod1.glb) | 848 | 1 | 4 | 底色、金属粗糙度、法线、遮蔽、自发光 | 0 | 1267.5 | f6f0c6a4a82f |
| [moss](../../public/assets/coast/moss-lod1.glb) | 13552 | 3 | 1 | 底色 | 0 | 546.9 | 63c9113a1ba2 |
| [pail](../../public/assets/coast/pail-lod1.glb) | 10196 | 1 | 2 | 底色、金属粗糙度 | 0 | 359.1 | bd53c8dc1013 |
| [lamp_high](../../art-source/lamp-high.glb) | 11227 | 3 | 3 | 底色、金属粗糙度、法线、自发光 | 0 | 694.3 | 6b46a360fce9 |
| [desk_high](../../art-source/desk-high.glb) | 20795 | 10 | 10 | 底色 | 0 | 1798.1 | ae6bc1011d8e |
| [workshop.kit](../../src/adapters/renderer/workshop/assets/workshop.glb) | 8768 | 1 | 3 | 底色、金属粗糙度、法线、遮蔽 | 0 | 4887.4 | 20f568c36f49 |
