# 地形与地图结构交接

**当前只开发潮见岛。** 以不规则四边形生成可编辑的对偶地块，顶点周围的扇区共用一个地块编号。详见[双网格实现与验收](dual-grid.md)。用 `/?preview=terrain&seed=1` 直接进入[共用角件验收](duo-corner.md)，右侧「分件着色」可检查三至五件如何拼成一格。原来排给叠翠岛的自由笔刷、修坡和斜切试验都先停下，也不用把这些功能搬过来。[叠翠岛的资料](../gameplay/square-island.md)保留，暂停前的笔刷方案和测试记录可以用 `git show f0392cb:docs/terrain-map/README.md` 查看。

## 先从哪里看

1. 阅读[仓库规则](../../AGENTS.md)、[接手步骤](../../AI_WORKFLOW.md#接手前)、[架构](../architecture.md)、[美术方向](../art-direction.md)、[分工](../gameplay/outdoor-team.md)。涉及网格、着色器、植被、图标或模型的接入和修改，先读[资产规范](../art-assets/standard.md)与[索引](../art-assets/README.md)。
2. [潮见岛网格](../quad-tilemap.md)说明地图怎么生成。想看主格和对偶格怎么对应，用 `?mode=grid&step=dual&seed=1` 打开工坊。
3. [玩法总案](../gameplay/README.md)、[泉溪与池体规则](../gameplay/spring-discovery/systems.md)、[商街](../gameplay/onsen-street.md)和[工程升级](../gameplay/onsen-works.md)是下一版设计。[围岩探泉](../gameplay/spring-discovery/excavation.md)现有独立练习，旧的[三案推演](../gameplay/spring-discovery/prototype.html)保留作对照。

## 怎么核对潮见岛的地图

用 `/?seed=1` 打开 1 号地图，或用 `/?preview=heights` 在独立会话中俯瞰全岛。[quadGrid.ts](../../src/domain/quadGrid.ts) 在海岸内把三角格配对、细分，再调整顶点的位置。每个原格用父面和角编号。可编辑的对偶地块用原格顶点编号。要判断两格能不能直接相通，查它们有没有共边，不能拿编号相减。普通进度用 `bor-onsen-coast-terraces`，指定地图另加 `-<seed>`。

### 台地如何影响玩法

[原始高度](../../src/domain/coastElevation.ts)用西坡、岬角、东侧三段山脊到各格的共边距离生成。探区周边保留四圈平地。站台通往探区的路和探区通往海边的出口两侧各留两圈低地，入海路避开站台。每条共边两侧的天然高差不超过 0.25 米。地图 1 有 321 个地块，189 格高于站台，最高 1.50 米。

- **挖掘**　开局没有人工坑。P123 在 1.50 米的西坡顶，一铲之后坑底为 1.25 米。继续挖会降低坑底，回填恢复到 1.50 米。选格按原台面和最近可见立面判定，连挖时沿用坑口。
- **砌池**　按原台面向下量挖深。池内各格与梯口前的一格要同高，预览与施工共用检查。水量由实际面积和水深决定。P123 单格池装满需要 887 升，达到 533 升即可入浴。P209 可放梯口前的石路。
- **通行**　天然台阶可走。第一人称镜头随落脚高度过渡，深坑、池格、已放装饰仍阻挡通行。铺路跨层时在低侧接台阶。灵客只走已建的路，按同一条路径返回。
- **探泉**　独立练习用同一组高度与对偶共边。沿平地或向下寻找出海路径，不经过站台。试放后保留一处能从站台走到的取水岸。经营中的热土和轰鸣提示不读取练习答案。

[读图工具](inspect.mjs)只读潮见岛新局的公开数据。它列出格数、站台、出生位置、探区格数、高程范围和层数。不会显示暗泉位置，也不会读写存档。用 Node.js 22 在仓库根目录运行，第一次先执行 `npm ci`。

```powershell
node docs/terrain-map/inspect.mjs 1 7 42
$seeds = 0..99
node docs/terrain-map/inspect.mjs @seeds
```

`?grid=legacy&seed=1` 可对照旧布局。对照地形改动时，用相同的编号分别跑 WebGPU 和强制 WebGL 2，开格线检查选中的格子，关格线检查地表和岸边接缝。具体操作见[潮见岛复验](../coast.md)。

## 之前看过的地形交互

下面是做笔刷试验时整理的参考，先留着，不排进本轮开发。

| 有出处的行为 | 温泉乡的对应做法 |
| --- | --- |
| 开发者公开演示了逐笔画山，山丘可叠加并再调高度、陡度，陡处露出岩面，路穿岩坡会出现台阶。[地形与台阶开发日志](https://store.steampowered.com/news/app/2198150/view/3651890488940565185) | 先画轮廓，再由规则找平顶、斜切、坡脚和崖面。给玩家保留明确的入口控制。只有判定可通行时才画可走的阶面。 |
| 官方把建造描述为自由放置，周边细节随编辑变化。[游戏说明](https://store.steampowered.com/app/2198150/Tiny_Glade/) | 自由拖画负责表达意图。半格、路、梯口和面积继续按可复验的几何判定。隐藏格线后也能靠轮廓读图。 |
| 制作人谈到抬高建筑后需要处理支撑与重叠。[开发者访谈](https://80.lv/articles/exclusive-tiny-glade-developers-discuss-bevy-proceduralism-publishers-cozy-games) | 改高程时一起预览岸石支撑、坡顶净空、路口和植被落点。客人正在使用的路和梯口要受到保护。 |
| 后续更新把石路材质混合与独立楼梯工具分开讨论。[石路与楼梯开发日志](https://store.steampowered.com/news/app/2198150/view/507328875549688874) | 把「道路可通行」「坡地上的台阶外观」「下池梯子的占位」分成三件事，避免渲染效果悄悄改掉寻路。 |

**证据边界**　上述材料能说明操作与反馈。没有查到足以确定其地表网格拓扑、采样间距或存储格式的一手资料。不要把 Tiny Glade 归为 Tri → Quad、Dual Grid、SDF 或某种固定体素算法。
