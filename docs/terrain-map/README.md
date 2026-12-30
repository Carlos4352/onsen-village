# 地形与地图结构交接

**分支进展｜潮见岛已改用整块对偶格挖建。** 交接基线 `db9dde8` 之后，需求转到六向三角网随机融合的潮见岛。以原格顶点为地块中心，周围各格贡献一角，合为一个可挖、可放装饰的多边形。原格和对偶格都参与松弛。打开 `/?dual=1&seed=1` 试玩，或在 `/?mode=grid&step=dual&seed=1` 比较同一地块松弛前后。详见[双网格实现与验收](dual-grid.md)。

**原交接记录**　下文「现版」指原始调查时本地 `main` 的 `7ece1e7`，含旧版的操作、数据和存档键。叠翠岛连续拖画台地的「第一轮」已暂停，`/square/?terrain=brush` 仍是提案。「后续」也未接入游戏。本轮潮见岛直接用新布局开局，旧进度不迁移。工作区 `terrain-map`，分支 `feature/terrain-map`。本机只使用 `E:\BorNew\onsen-village` 的关联工作树。

## 先从哪里看

1. 阅读[仓库规则](../../AGENTS.md)、[接手步骤](../../AI_WORKFLOW.md#接手前)、[架构](../architecture.md)、[美术方向](../art-direction.md)、[分工](../gameplay/outdoor-team.md)。涉及网格、着色器、植被、图标或模型的接入和修改，先读[资产规范](../art-assets/standard.md)与[索引](../art-assets/README.md)。
2. [双岛目录边界](../../square/README.md)、[叠翠岛实机说明](../gameplay/square-island.md)和[潮见岛网格](../quad-tilemap.md)记录当前行为。只对照主格与对偶格时，用 `?mode=grid&step=dual&seed=1`。该工坊演示潮见岛。
3. [玩法总案](../gameplay/README.md)、[泉溪与池体规则](../gameplay/spring-discovery/systems.md)、[商街](../gameplay/onsen-street.md)和[工程升级](../gameplay/onsen-works.md)是下一版设计。分清主游戏、纸面规则与[独立探泉小样](../gameplay/spring-discovery/prototype.html)。

## Tiny Glade 给我们的启发

| 有出处的行为 | 温泉乡的对应做法 |
| --- | --- |
| 开发者公开演示了逐笔画山，山丘可叠加并再调高度、陡度，陡处露出岩面，路穿岩坡会出现台阶。[地形与台阶开发日志](https://store.steampowered.com/news/app/2198150/view/3651890488940565185) | 先画轮廓，再由规则找平顶、斜切、坡脚和崖面。给玩家保留明确的入口控制。只有判定可通行时才画可走的阶面。 |
| 官方把建造描述为自由放置，周边细节随编辑变化。[游戏说明](https://store.steampowered.com/app/2198150/Tiny_Glade/) | 自由拖画负责表达意图。半格、路、梯口和面积继续按可复验的几何判定。隐藏格线后也能靠轮廓读图。 |
| 制作人谈到抬高建筑后需要处理支撑与重叠。[开发者访谈](https://80.lv/articles/exclusive-tiny-glade-developers-discuss-bevy-proceduralism-publishers-cozy-games) | 改高程时一起预览岸石支撑、坡顶净空、路口和植被落点。客人正在使用的路和梯口要受到保护。 |
| 后续更新把石路材质混合与独立楼梯工具分开讨论。[石路与楼梯开发日志](https://store.steampowered.com/news/app/2198150/view/507328875549688874) | 把「道路可通行」「坡地上的台阶外观」「下池梯子的占位」分成三件事，避免渲染效果悄悄改掉寻路。 |

**证据边界**　上述材料能说明操作与反馈。没有查到足以确定其地表网格拓扑、采样间距或存储格式的一手资料。不要把 Tiny Glade 归为 Tri → Quad、Dual Grid、SDF 或某种固定体素算法。下面的实现是针对本项目的设计，只借鉴交互和约束关系，沿用原创资产。

## 现版地图与问题

| 基线 | 潮见岛 | 叠翠岛 |
| --- | --- | --- |
| 入口 | `/?seed=1` | `/square/?seed=1` 或 `/?mode=square&seed=1`。部署在子路径时保留站点前缀 |
| 生成 | [quadGrid.ts](../../src/domain/quadGrid.ts) 从不规则海岸内的三角格出发，配对、细分、松弛，编号是父面与角 | [squareIsland.ts](../../square/src/domain/squareIsland.ts) 在 20×18 范围裁出岛岸，格边 1.5 米，编号是列、行。`initial` 单独确定台地 |
| 地图 1 的主格 / 对偶格 | 284 / 323 | 271 / 315。245 平地、7 坡道、19 斜切，出生 (6,0)，站台 (7,0) |
| 领域状态 | 共边决定邻接，格号差没有距离含义 | [SquareRelief](../../square/src/domain/squareRelief.ts) 存平地、坡道和斜切。0–3 级，每级 0.8 米。海拔和逐铲挖深单独处理 |
| 正式进度 | `bor-onsen-coast-v3` | `bor-onsen-square-v1`，载荷含 `layout: 'square'`。两岛指定种子时各加 `-<seed>` |

**实测**　在 `7ece1e7` 读取两岛 0–99 号新局快照。潮见岛有 261–312 个主格。叠翠岛有 268–276 个主格，100 张图均有 7 坡、19 斜切、同一站台，9 个探泉格都可沿完整通行边从站台抵达。岛岸有种子变化，但 `squareRelief.ts` 的 `initial({i,j})` 把台地和坡位写在固定坐标。这是新地图轮廓相似的直接原因。保留现有地图 1 和旧存档的解释器，另给新布局编号。

**重跑**　在本工作树根目录使用 Node.js 22。首次安装依赖执行 `npm ci`。下列脚本只读公共快照，无需打开游戏。它不输出暗泉坐标或写存档。

```powershell
node docs/terrain-map/inspect.mjs 1 7 42
$seeds = 0..99
node docs/terrain-map/inspect.mjs @seeds
```

[读图工具](inspect.mjs)的列 i 向右，行 j 向下，与默认俯视镜头相反。空白是外海，数字为平地级别，S 是站台，P 是出生，? 是可见探泉区，箭头朝坡顶，斜线是分割方向。可达数按 `canCross` 忽略初始道路铺设情况，只说明完整边能连通。人物在斜切半面上的移动另看 `canStep`，实际灵客路线还须铺路和设梯。

## 第一轮原提案（叠翠岛，已暂停）

建议用 `/square/?terrain=brush&seed=1` 开启实验，保留普通入口行为。此参数是拟定入口。先交付一笔可预览、确认、取消、撤销并可重放的自由台地，范围限定在空地。暂时不自动改池、迁梯或生成水流。

1. **采样。** [TerracePicker.hit](../../square/src/adapters/renderer/terraceView.ts) 已返回真实三角面的 `point`、`tile` 和 `side`。[运行时](../../square/src/app/coastRuntime.ts) 的 `Hit` 只声明格与边。补上世界坐标，统一从射线命中点取 XZ。选中首点时固定基面、目标层和笔宽。按世界弧长插值、去重、量化到毫米，避免帧率与缩放改变落笔。越海再入岛不能跨空补线。
2. **解析。** 在 `square/src/domain/` 写纯函数。用相邻采样点的线段与半径形成笔刷范围。先判整格和两个半格的覆盖，单格只输出一种合法的 `flat / cut / ramp`。平分时用固定编号和朝向决胜。在预览中明确哪些平格用于补齐拐角。第一版把高度限制为一次一级，可在落笔前调宽度。原有 Q、单格修整、连续斜切都保留。
3. **检查。** 复用 [Coast.terrainGuard、diagonalPlan](../../square/src/domain/coast.ts) 的占地检查和 [CoastSession](../../square/src/application/coastSession.ts) 的脚下、归路与行动授权。对整张候选地表一次检查站台、探泉区、坑、道路、装饰、完整梯前、活动客人和店主回程。任何一处拒绝就标出格与原因，原图、版本和命令日志都不动。不要逐格调用 `perform` 后再回滚。
4. **提交。** 推荐 `planBrush(view, stroke)` 返回稳定排序的旧形、新形及受影响格，或第一条冲突。预览和确认共用同一实现，提交前核对旧状态。一次手势记一条命令，Esc 或丢失指针取消，Z 整笔撤回。用实验专用存档键与明确版本，记录种子、算法版本、量化输入或可校验的结果。刷新和撤销都校验目标格、层级、重叠与容量。现版 v1、v3 保持可读，下一版策划预留的 v2、v4 也留给正式迁移。
5. **表现。** [地表装配](../../square/src/adapters/renderer/coastTerrain.ts) 目前按 revision 或 grid 变化重建，[拾取](../../square/src/adapters/renderer/terraceView.ts) 随 relief 更新面。先用独立预览层画轮廓与拒绝原因，确认后再刷新实体。后续可按旧新范围并集、共边邻居与共享顶点更新局部。对偶格负责外观衔接，通行和池容仍读主格与分面。量测前不宣称已实现局部重建。

## 后续地图结构工作

- **地图生成。** 先决定海岸、站台、中央探泉空地和能建池的平地，再在高地候选区生成两至三片有区分度的山脊、湾口或鞍部。以地图种子加稳定区域编号取样。每片高地留可走的坡口，坡顶、坡脚要能接路。结合地表图筛选可达出生点、取水岸、完整梯口、站台与扩建空地。有限次失败后用已验证的布局兜底。记录被拒原因与回退次数。
- **道路与池岸。** [quadGrid.trace](../../square/src/domain/quadGrid.ts) 管净面积和岸环，[quadFit](../../square/src/domain/quadFit.ts) 管梯口与段件，[squareTerrain](../../square/src/adapters/renderer/squareTerrain.ts) 管断面、路板和岸托。道路按 `canCross` 与实际坡口连接。自动补坡先显示候选并允许拒绝。草地 A01 用共享角权重，刚性木梯、石阶保留完整 1 米槽，禁止缩放踏步或拿碎石遮缝。
- **水路与经营。** 现版支持原地砌泉眼池，也支持远池提水。下一版另设泉口、入海溪道和独立池。水路需要有向面邻接，坡道只从高向低，半格只跨真正连通的同高边，外海须占一条完整边。水、客人、店主分别判通行。保护已派客的回程、踏石桥位、取水岸和池内清洁出口，避免开局依赖付费解锁。不要用画面上的水流代替领域结算。

## 原交接的回归与协作

| 操作 | 必须守住的结果 |
| --- | --- |
| 地图 1 从 (7,3) 连切至 (9,5) | 三格斜边和两格补高，转镜头后 Z 一次撤回。刷过站台或未解锁探泉区则整笔拒绝 |
| 新笔刷以不同采样密度重走相同折线 | 同一命令、同一占地、相同拒绝原因。取消、越海、掉帧、重复点、反向拖动和重放均有测试 |
| 现版 2×2 满池在 (11,9) 切角 | 水面 9 → 7.875 ㎡，容量 4500 → 3937 升，溢出 563 升，席位 4 → 3。整平不凭空补水，干半格仍属池 |
| 高台提水及首单 | 按[地图 1 路线](../gameplay/square-island.md#地图-1-怎么复验)检查实收 570、555 升，桶余 15 升。另开新局检查首单余额 240 → 261 文 |
| 双后端 | WebGPU 读实际画布配置，WebGL 2 用 `&backend=webgl2&quality=low`。关线看接缝，开线看拾取。自动截图只在隔离的无窗口环境运行，不动用户鼠标、分辨率和系统缩放 |

本次工作区已通过 `npm run typecheck` 和下列基线测试，共 9 个测试文件、72 项。此记录对应现有双岛。新增笔刷、双后端截图和 [8k 地格压力验证](../architecture.md#5-性能自动化和部署) 需随实际实现另报。

```sh
npm test -- square src/domain/quadGrid.test.ts src/domain/dualGrid.test.ts src/domain/tilemap.test.ts src/domain/coast.test.ts
```

**原提案的写入边界**　叠翠岛的笔刷工作限 `square/src/`、`square/tests/` 和 `docs/terrain-map/`，地图配置确有需要才改 `square/data/`。本轮按切换后的需求改动潮见岛 `src/`、对应测试与本目录。共用 `public/`、根入口、发布脚本与全局索引仍由集成组协调。不要另行克隆。每条命令指定当前工作树目录。已有改动原样保留，提交时按文件暂存。交接列出基线、分支提交、测试证据、未覆盖项和合入情况。主目录合入与远端推送分开处理。
