# BOR 温泉乡：架构与并行开发契约

## 当前入口与两套存档

本地默认入口已经切到海雾汤庭。露天地图以 [不规则四边网格](quad-tilemap.md) 为准。[操作与复验](coast.md) 和 [模型接口](3d-asset-list.md) 分别定义新版的玩法、资源约定。后文第 1 至 4 节里固定泉位、1 米方格、首日前台开门、16 桶、雇工和管网均属于 `?mode=classic`。第 5 节质量目标继续适用。

|模块|公开接口及边界|
|---|---|
|`data/coast.json`，`content/load.ts`|注入六边区半径、三角边长、松弛轮数、探泉范围和列车周期。水量、质量、范围、单价等仍取 `balance.json`。|
|`domain/quadGrid.ts`，`tilemap.ts`|用种子构造 `QuadGrid`，`at` 拾取地格，`adjacent` 确认共边，`stroke` 补拖动路径，`trace` 生成岸环。此处 Tile 是父面与角的组合编号，绝不能用加减一推邻格。|
|`domain/dualGrid.ts`|每个主顶点构造一个对偶格。按共边遍历有序扇区，开放边界在岛边截断。`resolve` 全量选件，`around` 查一格的四个交点，`update` 针对变更重算选件。详见[调用示例](quad-tilemap.md#dual-grid)。|
|`domain/quadFit.ts`，`quadCage.ts`|计算净空、切向与水侧、生成入口与石岸分段。通过四角权重绑定母件，明确定义可变形与刚性部分。|
|`domain/coast.ts`，`coastGuests.ts`|纯模拟 `act`、`step`、`snapshot`。复用 Terrain 的高度与指定格发现、Bath 的污损和清理、Economy 的结算。站点唯一，每趟车最多送来一位新灵客。|
|`application/coastSession.ts`|统一现场距离检查、角色行走、回放已授权命令，提供只读视图。|
|`app/coastRuntime.ts`，`ui/coastHud.ts`|装配输入、状态提示、固定步进时钟、本地存档、两种镜头。命令通过 Session 执行。|
|`adapters/renderer/coast*.ts`|渲染来源为模拟快照，地表和岸石在拓扑变化时重建，水位和灵客每帧采样，模型和材质由资源库缓存。|
|`adapters/renderer/coastDual.ts`|读取 GLB 四角权重和中线，按照 `dualTiles` 的扇区顺序重组地表批次，复用同一主格的中线顶点。渲染不反推选件类别。|
|`app/gridLab.ts`，`app/dualLab.ts`|通过 `?mode=grid&seed=1` 读取网格生成回调及地块 GLB。第五步用同一份领域规则做临时试铺，无存档写入。|

**视图兼容**　`Coast.snapshot().dualTiles` 为只读派生结果，按主顶点编号索引。渲染按地形版次更新，游戏时钟、付费和水量变化不会触发对偶网格重建。试铺和游戏均不将扇区、掩码、颜色或调试线写入存档。旧版潮见岛命令继续使用原有主格编号，按原命令回放后生成显示状态，无需迁移。选中、道路、入浴、入口判定与池面积沿用主格。

默认进度键为 `bor-onsen-coast-v1`，显式地图编号单独加 `-<seed>`。载荷包括 version、seed、tick、已接受的命令及其时刻、玩家位置。旧存档键 `bor-onsen-save-v1` 保持原格式。两个入口的坐标语义不同，未做跨模式迁移。生成算法或影响格编号的参数改变时必须升级存档版本或保留原生成器回放，禁止直接重解释旧命令。发现异常档时保留原数据，另开临时局，界面提示后停写该档。

## 1. 旧版经营的策划基线

第一人称负责探泉、挖池、搬水和清洁，俯视负责整地、自由画池、摆放岛台和树木。首日按主动开门的时刻计客流。开门前可以自由施工，水量仍会因渗漏和蒸发变化。

### 可回放的基线

- 时间用整数游戏分钟，体积用 L，长度用 m，面积用 m²，流量用 L/min，温度用摄氏度，货币用 mon，水质指数范围为 0–100。每秒默认推进 1 游戏分钟，可切换 3 倍速。场景表的 `clockOrigin` 为 `frontDeskOpened`，准备时间单独计算。
- 每格边长 1 m，整数索引为 `(i,j)`。右手世界坐标 X 东、Y 上、Z 北，XZ 表示水平面，原点在场地西南角。新档泉眼位于 (12,13)，试浴池在汤屋前院 (12,7)。泉眼格心到最近池岸 5.5 m，两个 2.5 m 操作范围间留出 0.5 m。这个限制只校验默认布局，玩家自绘池保留选址自由。
- 试浴池面积 1 m²，深 0.5 m，容量 500 L。营业最低水深 0.3 m，最低水质 45。无损耗时 15 桶共 300 L 刚好开门。首客入池也会检查水量，默认引导建议 16 桶。实际最低量和等候余量由 `minimumWaterL` 与 `suggestedWaterL` 从池面积和损耗率计算。
- 开门后第 18 分钟首客到店，以后每 8 分钟到一位。单池正常接待时每位泡浴 8 分钟、结账 18 mon，前四笔结算分别在第 26、34、42、50 分钟。污染取自 `water.contaminationPerGuestMinute`，每客每分钟 0.15。污物负荷达到 55 或水质低于 45 时暂停新客入池。
- 初始现金 240 mon。第四单后累计营业收入 72 mon、现金 312 mon，达到清扫灵解锁条件。雇佣费 90 mon。默认管线含首尾共 7 格，每格 8 mon，泵 60 mon，合计 116 mon。引导顺序为先招聘再铺管。自绘池与旧池按实际路线计费。
- 确定性回放在前四次结算后按需手动清洁，第 50 分钟同一 tick 内清污、招聘和接管，余款 106 mon。首次供水在第 51 分钟，管道送达 11.916 L。清扫灵先捞污物，随后每分钟清理 2.5 单位负荷，营业时每分钟工资 0.12 mon。等待员工清污或延后操作会改变实玩时刻和余款。
- `src/domain/scenario.ts` 在启动及单测中核对四份 JSON、最短岸距、时间线与采购。场景步骤使用稳定的动作名，`src/app/scenario.test.ts` 逐步执行并核对模拟事件。改动规则时一并更新数据、测试和[玩法说明](systems.md)。

## 2. 渲染与美术管线

用锁定版本的 Three.js `three/webgpu` `WebGPURenderer`，默认 WebGPU，不支持时用内置 WebGL 2 backend；双路径测试用 `forceWebGL: true`。它不是旧 `WebGLRenderer`。保持材质在两 backend 支持子集，优先 TSL/标准材质；先不依赖仅 WebGPU 特性。renderer 异步 init 后启动 `setAnimationLoop`，状态栏显示 backend。源：[Three.js WebGPURenderer 手册](https://threejs.org/manual/pages/webgpurenderer)。

地形为 tile 高程快照；静态可见块 chunk mesh、重复灯/石/树 InstancedMesh。水和灵客状态由领域数据派生视图，动画只表现状态。自由池用简单闭合多边形作为权威边界；领域几何校验面积、越界、自交、最小宽度、岛台相交，renderer 将边界样条/约束三角化为外岸湿润带、内池壁和水面。生成失败明确返回错误，不存渲染顶点。美术按 `art-direction.md` 的细腻非低模材质和可读轮廓验收。

水流 MVP 是确定性离散体积转移，不做流体粒子。固定 tick 中按稳定格/边排序计算自由液面差出流，单边有限流，每格总出流不超过可用量；源汇显式列账：泉/管输入、桶搬运、蒸发、管漏、边界溢流。封闭无源水量守恒至 1e-6 L 或累计舍入阈值。水面波纹不影响模拟。

## 3. TypeScript 模块接口

统一公共基础类型：

```ts
type Tile = Readonly<{ i: number; j: number }>;
type Vec2 = Readonly<{ x: number; z: number }>; // 世界水平米
type PoolId = string;
type Tick = number; // 从新档开始的整数游戏分钟 tick
type Result<T, E extends string> = { ok: true; value: T } | { ok: false; error: E };
type Event = Readonly<{ type: string; tick: Tick; entityId?: string; data: Readonly<Record<string, unknown>> }>;
```

### 模拟层（`src/domain`, `src/application`）

当前可调用接口见 [`GameSimulation`](../src/application/simulation.ts)，命令与返回值以 [`src/ports/types.ts`](../src/ports/types.ts) 为准。以下独立端口是后续拆分建议。

```ts
interface TerrainPort {
  snapshot(): TerrainSnapshot;
  dig(tile: Tile, depthM: number): Result<{ soilM3: number; events: Event[] }, "OUT_OF_BOUNDS" | "BEDROCK" | "INVALID_DEPTH">;
  restore(tile: Tile, volumeM3: number): Result<{ restoredM3: number; events: Event[] }, "OUT_OF_BOUNDS" | "NO_SOIL">;
}
interface WaterPort {
  snapshot(): WaterSnapshot;
  step(tick: Tick, commands: readonly WaterCommand[]): WaterStepReport;
  fillBucket(sourceId: string, bucketId: string, maxL: number): Result<{ filledL: number }, "NO_SOURCE" | "EMPTY_SOURCE" | "INVALID_AMOUNT">;
  pour(bucketId: string, poolId: PoolId, amountL: number): Result<{ acceptedL: number; spilledL: number }, "NO_BUCKET" | "NO_POOL">;
}
interface PoolPort {
  createPolygon(vertices: readonly Vec2[], islands: readonly (readonly Vec2[])[]): Result<{ id: PoolId; areaM2: number; capacityL: number; events: Event[] }, "SELF_INTERSECTION" | "OUT_OF_BOUNDS" | "TOO_NARROW" | "ISLAND_OVERLAP" | "INVALID_POLYGON">;
}
interface BathPort {
  snapshot(poolId: PoolId): BathSnapshot;
  clean(poolId: PoolId, load: number): Result<{ removedLoad: number; quality: number }, "NO_POOL" | "INVALID_AMOUNT">;
  addGuestUse(poolId: PoolId, guestId: string, minutes: number): Event[];
}
interface EconomyPort {
  snapshot(): EconomySnapshot;
  transact(id: string, deltaMon: number, reason: string): Result<EconomySnapshot, "INSUFFICIENT_CASH" | "INVALID_AMOUNT">;
  hire(roleId: string): Result<{ staffId: string; events: Event[] }, "LOCKED" | "INSUFFICIENT_CASH" | "UNKNOWN_ROLE">;
}
interface PipePort {
  connect(sourceId: string, poolId: PoolId, tiles: readonly Tile[]): Result<{ connected: boolean; flowLPerMinute: number }, "NO_SOURCE" | "NO_POOL" | "DISCONNECTED" | "INSUFFICIENT_CASH">;
}
```

`TerrainSnapshot`, `WaterSnapshot`, `BathSnapshot`, `EconomySnapshot` 是只读、无渲染引用、可 JSON 序列化的 DTO，带 `schemaVersion: 1`。坐标和单位按本文件约定；应用层 `GameCommands` 负责授权、扣款顺序和跨域协调，领域端口只接收已校验的原子操作。所有随机行为须注入 seed/random port，tick 和命令顺序相同则快照 hash 相同。领域模块不得读 wall clock。

### 3D 美术组（`src/adapters/renderer`）

```ts
interface RendererAdapter {
  init(canvas: HTMLCanvasElement, opts: { forceWebGL: boolean; quality: "low" | "high" }): Promise<{ backend: "webgpu" | "webgl2" }>;
  render(frame: RenderFrame): void;
  projectTarget(point: Vec2): { x: number; y: number } | undefined;
  resize(width: number, height: number, dpr: number): void;
  dispose(): void;
}
type RenderFrame = import("../src/adapters/renderer").RenderFrame;
```

`frameFor(app)` 提供 `water.sources[].tile`，石圈、取水判定和指引共用同一格心。入浴灵客的 `bathPosition` 和管线目标都由实际浴池生成。`poolFocus` 在池形的中间横截线上取最宽水段的中点，避开凹口和内岛。`projectTarget` 把泉眼或最近池岸投影到画布 CSS 像素，视野外返回 `undefined`，入口改用方向指引。renderer 只消费快照/视图并发出渲染事件（如加载错误），不调用 `dig/pour/clean/hire`。相机/地形/池岸/水面/角色各自 renderer 子模块，资源创建和 dispose 归 renderer。3D 组可在 renderer 目录内拆分，不改 DTO。

### 交互 HUD 组（`src/ui`, `src/adapters/input`）

现场输入和引导动作共用 `src/app/runtime.ts` 的命令入口。`src/app/reach.ts` 按当前玩家位置和命令携带的格子、泉源、池编号计算水平距离。池岸按点到多边形各边的最短距离计算，避免大池或凹池中心不可达。距离超过 `balance.player.interactionRangeM` 会返回 `OUT_OF_REACH` 和方向提示，不提交模拟或写入命令记录。只有玩家主动开启助行才先行走后执行，落地后再次检查距离。俯视建造不受现场距离限制，重放历史存档时沿用已经获准的操作。

```ts
interface GameCommandBus { dispatch(command: GameCommand): Promise<Result<CommandReceipt, CommandError>>; }
interface ViewModelPort { subscribe(listener: (vm: HudViewModel) => void): () => void; getSnapshot(): HudViewModel; }
interface InputAdapter { attach(canvas: HTMLCanvasElement, bus: GameCommandBus): () => void; setMode(mode: "firstPerson" | "build" | "ledger"): void; }
```

入口将经校验的首单、雇工与试浴池提示传给 `mountHud(root, vmPort, bus, guide)`。HUD 只读视图并派发命令。建造预览仅在确认后提交 `CreatePool`、`Dig` 或 `PlaceDecoration`。方向指引在相邻扇区边缘保留少量缓冲，距离计算和操作授权始终按实际坐标执行。

### 入口集成组（`src/app`, `src/ports`, `src/adapters/persistence`, `src/content`）

入口 `start(root)` 装配各适配器与固定步进时钟。`createGameApp(saved?: SaveGame | null): Promise<GameApp>` 验证内容并新建或恢复模拟。`GameApp.save()` 生成 v1 命令日志，新增可选 `starterTile`。旧档按原顶点和管线逐条恢复，未砌岸且已开挖旧池位的存档沿用旧目标。没有旧池施工记录的空档采用新布局。

## 4. 目录与并行边界

```text
src/app/                         # 入口集成/组合根
src/domain/{terrain,water,bath,guest,economy,pipes}/
src/application/                 # 用例、命令总线、DTO 转换
src/ports/                       # 稳定公开接口与 DTO
src/adapters/renderer/           # 3D 美术
src/adapters/input/              # 输入适配
src/adapters/persistence/        # 存档
src/ui/                          # HUD 与建造面板
src/content/                     # JSON schema / 加载
data/{balance,scenario,items,staff}.json
docs/{experience,flows,architecture,art-direction}.md
```

并行包由 A 负责模拟层（domain/application），B 负责 3D 美术（renderer/assets），C 负责交互 HUD（ui/input），D 负责入口集成（app/ports/persistence/content/测试构建）。实际接口以源码和 [系统说明](systems.md) 为准。接口变更需要同步通知依赖组。

## 5. 性能、自动化和部署

桌面 1080p 基线：常态 60 fps、低档 ≥30 fps；CPU 主线程 P95 <12 ms，GPU P95 <16 ms；首屏可交互 <8 s；JS 初始 gzip <2 MB（含 Three.js）；首场景显存目标 <512 MB。测试场景 8k tiles、100 灵客、2k 装饰实例、一池；两后端各跑 60 秒，记录设备/浏览器/分辨率。低档 DPR ≤1、关闭反射和软阴影、降低远景装饰，模拟 tick 不变。用 chunk mesh、实例化、LOD、视锥裁剪和显式 dispose 控预算。

单测覆盖挖掘、池形、守恒与溢流、清洁、经济、距离、布局、存档回放和场景结算时点。Playwright 在生产构建执行真实键鼠操作，验证 16 桶往返、远距拒绝、双视角、首单、清扫灵、引泉和读档。WebGPU 以画布实际配置为准，强制 WebGL 2 单独回归。性能指标属于后续压力测试目标。

GitHub Pages 采用 Vite 相对资源基址 `./`，使同一份 dist 能在本地预览和仓库子路径加载。通过手动工作流 pages.yml 执行安装、测试、构建和发布，再用公开 URL 验证两种后端和刷新恢复。

## 6. 官方技术来源

- [Three.js WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer)：WebGPU 默认、WebGL 2 后备、forceWebGL、异步 init/TSL。
- [Vite 静态部署](https://vite.dev/guide/static-deploy)：GitHub Pages project site 设置 `/<REPO>/` base。
