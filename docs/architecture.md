# BOR 温泉乡：架构与并行开发契约

## 1. 统一策划基线

采用体验文档的核心承诺：第一人称探泉、逐铲挖掘、逐桶搬水、迎客、清洁；俯视模式整地、画自由形池并放岛台/树；收入逐步换来清洁员工与管线。首日流程是引导目标而非硬性时间锁。玩家开门才启动经营客流；未开门可探索施工且不扣员工工资。第一位客人脚本目标在游戏分钟 18 到店，完成服务结算目标为分钟 26；真实世界节奏由 balance 的 `realSecondsPerGameMinute` 控制。

### 跨文档/数值统一

- 唯一单位：游戏分钟、L、m、m²、mon、L/min、摄氏度、水质指数 0–100。固定步进 `tickMinutes=1`，1 游戏分钟对应 1 真实秒（可暂停/减速，但模拟只在 tick 边界推进）。
- 网格：`tileSizeM=1`，格索引整数 `(i,j)`；右手世界 X 东、Y 上、Z 北，地面 XZ，场地原点西南角。池面积 1 m²、目标水深 0.5 m，体积 500 L；最低营业深度 0.3 m，即至少 300 L。旧流程提到 250/260 L 的首客脚本与此门槛冲突，统一为首客最低 300 L；13 桶可搬 260 L，不满足开门，故剧本改为至少 15 桶=300 L，或者有泉水直接导入。策划 UI 需展示达标容量。
- balance 的 `firstOrderMinute=18` 表示首客到店/点单；服务 8 分钟，首笔结账为 minute 26。文档里“18 分钟开门”调整成 minute 18 点单目标，开门需玩家可提前准备，具体首日开门引导仍建议 minute 15 左右。
- 污染参数只由 `water.contaminationPerGuestMinute` 驱动，去掉 guests 中同义重复源。客人泡浴持续 8 分钟，基础污染负荷 0.15/客分钟；水质 index 由污物负荷和水量推导，`minimumQuality=45`、`dirtyThreshold=55`。视觉反馈不写回数值。
- 现金：opening 240 mon；清洁工解锁收入阈值 72 mon，雇佣费 90 mon；泵 60 + 3 管格×8 = 84 mon。 scenario 的“累计营业收入 72”不是现金余额；购买 84 和雇员 90 是不同阶段选项，不能同一笔 72 收入同时支付。第一阶段先允许买泵管，清洁工延后至可负担；招聘条件为已解锁且当前现金足够。
- 开门、首客时点和员工门槛必须使用同一游戏时钟。scenario 旧回放中 minute 0 挖掘、minute 3 发现泉、minute 18 开门互相冲突；改为 minute 0 可探索/施工，开门后 18 分钟触发首客的脚本表述，确定性 fixture 可直接以 tick 18 注入首客事件，不假装这是开门时点。
- 员工 `workMinutesPerDay=600` 只在营业/排班工作分钟累计；关闭营业不计工资/工作分钟。工资 0.12 mon/工作分钟，清洁工清洁速率 2.5 load/min；通用手刷 3 load/min。数值若需调整只能改权威 JSON 并更新回放断言。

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
  resize(width: number, height: number, dpr: number): void;
  dispose(): void;
}
type RenderFrame = Readonly<{ terrain: TerrainSnapshot; water: WaterSnapshot; baths: readonly BathSnapshot[]; guests: readonly GuestView[]; selection?: SelectionView; tick: Tick }>;
```

renderer 只消费快照/视图并发出渲染事件（如加载错误），不调用 `dig/pour/clean/hire`。相机/地形/池岸/水面/角色各自 renderer 子模块，资源创建和 dispose 归 renderer。3D 组可在 renderer 目录内拆分，不改 DTO。

### 交互 HUD 组（`src/ui`, `src/adapters/input`）

现场输入和引导动作共用 `src/app/runtime.ts` 的命令入口。`src/app/reach.ts` 按当前玩家位置和命令携带的格子、泉源、池编号计算水平距离。池岸按点到多边形各边的最短距离计算，避免大池或凹池中心不可达。距离超过 `balance.player.interactionRangeM` 会返回 `OUT_OF_REACH` 和方向提示，不提交模拟或写入命令记录。只有玩家主动开启助行才先行走后执行，落地后再次检查距离。俯视建造不受现场距离限制，重放历史存档时沿用已经获准的操作。

```ts
interface GameCommandBus { dispatch(command: GameCommand): Promise<Result<CommandReceipt, CommandError>>; }
interface ViewModelPort { subscribe(listener: (vm: HudViewModel) => void): () => void; getSnapshot(): HudViewModel; }
interface InputAdapter { attach(canvas: HTMLCanvasElement, bus: GameCommandBus): () => void; setMode(mode: "firstPerson" | "build" | "ledger"): void; }
```

HUD 只读 view model、派发命令；建造预览是临时 UI 状态，确认后才发 `CreatePool`/`SetTileHeight`/`PlaceDecoration`，取消和撤销只影响未结算编辑或提交明确反向命令。所有失败原因映射到可见中文提示。

### 入口集成组（`src/app`, `src/ports`, `src/adapters/persistence`, `src/content`）

组合根 `createGameApp(deps: AppDependencies): Promise<GameApp>` 注入各 port、固定 tick 时钟、命令总线、存档和事件总线；`GameApp.start/stop/save/load` 管生命周期。集成组维护 JSON schema 校验与数据加载，生成领域快照和 HUD view model，定义 `GameCommand` discriminated union、事件契约及跨域事务顺序。不可偷偷修改策划数值或在 app 中复制领域规则。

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

测试：领域单元测挖掘边界、池多边形、守恒/溢流、污染清洁、现金门槛与管线流量；属性测多边形三角化、状态存档往返、seed 重放 hash。Playwright 首日流程断言首客 18、结账 26、最低水量 300 L、UI 反馈。renderer smoke 测默认 backend 与 forceWebGL；无 WebGPU 设备标注未运行，不冒充通过。CI 性能回归稳定后 >15% 阻断。

GitHub Pages 采用 Vite 相对资源基址 `./`，使同一份 dist 能在本地预览和仓库子路径加载。通过手动工作流 pages.yml 执行安装、测试、构建和发布，再用公开 URL 验证两种后端和刷新恢复。

## 6. 官方技术来源

- [Three.js WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer)：WebGPU 默认、WebGL 2 后备、forceWebGL、异步 init/TSL。
- [Vite 静态部署](https://vite.dev/guide/static-deploy)：GitHub Pages project site 设置 `/<REPO>/` base。
