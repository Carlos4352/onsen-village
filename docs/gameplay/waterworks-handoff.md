# 潮见岛双会话交接

## 合并后复验

本轮从 `3e702dd` 接手。打开[开始游戏](../../开始游戏.html)，选「进入海岛」走正式新局，或选「引水与净化」从已经复业的空池试管线。旧岛的经营进度与探泉新局分开保存。以下检查只针对潮见岛和它的独立试玩。

修复分支 `fix/coast-integration-1231` 的 `a289fdd` 已合入 `main` 的 `4c78987`。合并后重新构建，常规流程和交接小样共 87 项浏览器用例一次跑完，全部通过。除版本标记外，网页入口、脚本、样式和六份离线游戏内容均与修复分支一致。

| 检查 | 本轮结果 |
|---|---|
| 类型、生产构建、离线打包、美术索引 | 全部通过。构建目录按仓库子路径本地预览，入口和文件共 60 次请求均返回 200，内容与构建文件一致 |
| 单元测试 | 主工程 81 个文件、526 项通过。独立手作图册另有 8 项规则测试通过 |
| 浏览器 | 84 项常规流程和 3 项交接小样通过。实测 WebGPU 和强制 WebGL 2。性能用例另跑 6 项，图册断网检查覆盖四张图和 41 项清单 |
| 六个离线入口 | 海雾汤庭、高差试玩、清池换水、探泉实地试玩、池畔手作各内嵌 29 个 GLB，逐件校对内容与版本。围岩探泉与构建版的 `spring.html` 逐字节相同 |

另用 `3e702dd` 的模拟代码生成 62 份进度快照，覆盖排水、在途泵送、两种购地顺序，以及地图 1、7、42 从浅泉开张到双井蓄满的过程。交给修复版重放后，逐项核对操作、余额、接待收据、水量和设施。比较时单列新加的泉种和迁移水温字段，不要求旧快照已有这些字段。

| 交接点 | 本轮复查与修复 | 可重复的用例 |
|---|---|---|
| 探泉与水务 | 第一人称开浅泉、远池提水、铺路、收首单。分别在按 Y 研究前、开完深泉后启用水务，核对研究点、视线、桥闸和重开后的两眼泉。 | [经营新局](../../tests/browser/onsen-journey.spec.ts) |
| 水量与混温 | 双泉每步共出 50 升，空井分存 30 和 16 升，余量进水道。每眼上限 500 升。桶泵共用井储。旧大桶的余水保温，瞄准哪口井就从哪口井取水，砌池保留积水的各泉占比。 | [多泉与留水](../../tests/coastSurvey.test.ts) · [水道](../../tests/watercourse.test.ts) · [共用井储](../../tests/supplyNetwork.test.ts) |
| 改管与净化 | 拖动改线、取消、按差额结算、回收复用、定量停泵和读档。装拆净水器只改变新出发客人的基础积垢，按 25、20、25 逐客核对。 | [配管与经营](../../tests/browser/coast-supply.spec.ts) · [净水器](../../tests/coastSupply.test.ts) |
| 跨版本读档 | 用 [5510ed4 生成的经营档](../../tests/fixtures/coast-5510ed4.json)重放 1,914 步、86 次接待。备份故障时保留原进度，重试成功后 268 格池水仍有 541 升。宽铲、整坡、扩站及两次购地后，2,007 文余 387 文，重开不再次扣款。 | [旧岛升级](../../tests/browser/island-extension.spec.ts) |
| 整坡与购地 | 修复扩地后旧坡引用失效、海岸定位后轻拖镜头跳格。保留道路和原地块编号，桥上可行走，新增两岸均可定位铺路。扩建途中读档，泵从 280 升继续到 500 升。 | [地形](../../tests/coastLand.test.ts) · [连续扩建](../../tests/islandIntegration.test.ts) |
| 站台与商街 | 原接待柜和扩站车厢并存，候客和返程分列。普通客回站释放摊位。药圃移动时野生花木避让，上岸不会穿进建筑。核对来信、柜前路格保护、预约、药费、茶点和浴资。 | [站台](../../src/adapters/renderer/coastStation.test.ts) · [顾客与结算](../../tests/coastMarketIsland.test.ts) · [商街](../../tests/coastMarket.test.ts) |
| 手动清池与手作 | 排水、逐笔刷洗、中途重开、提水翻牌及涉水。修复两张分味茶单只做对一杯仍扣料、补做漏查原料和茶名费用提示。撤回到左杯两口后切换越肩，拖壶中模拟失焦、调整虚拟窗口，恢复后杯量和库存不变。 | [清池](../../tests/browser/bath-maintenance.spec.ts) · [手作](../../tests/browser/workshop.spec.ts) · [留料与试卖](../../src/domain/workshopTech.test.ts) |
| 独立小样 | 松岬误凿后复查、三桶 750 升 41 ℃，手作交单与选育，科技树四条前置及 Esc 返回。 | [交接小样](../../tests/browser/handoff-prototypes.spec.ts) |

## 性能复验

Windows、Chrome 159.0.8154.113、NVIDIA RTX 5070，隔离无头环境，1920 × 1080，DPR 1。每种后端单独运行。帧率由浏览器帧回调测得，不表示显示器刷新率。

| 修复分支样本 | 网页首次切换俯视 | 首屏 JS gzip | 经营局俯视 / 第一人称 fps | 大场景 fps | 渲染提交 / GPU P95 |
|---|---:|---:|---:|---:|---:|
| WebGPU 常规 | 2.524 秒 | 474,505 字节 | 199.76 / 195.82 | 197.71 | 5.70 / 1.25 ms |
| WebGL 2 低档 | 2.521 秒 | 474,505 字节 | 199.99 / 196.49 | 199.99 | 3.20 / 2.05 ms |

- [绘制样本](../../tests/fixtures/coastLoad.ts)用两片对偶网格拼成 8,000 格，包含一座正常建成的可用汤池、100 个沿相邻地块移动的苔灵和 2,000 件庭园装饰。只为展示全部地块调整测试相机和雾。十帧预热后测 60 秒，另取 60 帧 GPU 时间戳。提交时间只计渲染调用。
- 合批前后使用同一负载。WebGPU 常规档由每帧 3,127 次绘制降到 155 次，WebGL 2 低档由 1,868 次降到 86 次。沿用 B01 苔灵部件、单独着色的 B12 光环及 G01–G03 植被，未增加运行模型。
- [经营样本](../../tests/browser/coast-load.spec.ts)从原岛档扩站、启用水务，俯视和第一人称各 30 秒，核对时钟继续推进。正式新局另测网页脚本下载和首次视角切换。绘制样本不改来客上限，不代表 100 人同时消费的经济模拟。
- 网页计时从导航开始算到首次按 **M** 成功进入俯视。脚本按首屏实际加载的 8 个响应分别 gzip 后求和，含 Three.js。独立手作入口按需加载，离线单文件另计。
- 本机另外抽样。用 Chrome 跟踪记录中相邻帧标记之间渲染主线程运行任务的时间并集估算忙时。大场景各取 12 秒，WebGPU 和 WebGL 2 的 P95 依次为 5.90 和 3.68 ms。独立启动浏览器打开正式新局，首视角运行 6 秒后读取 Windows 对该测试浏览器 GPU 进程的 `DedicatedUsage`，依次为 451.79 和 265.89 MiB。数值包括浏览器开销，只代表采样时点。常规负载脚本不采集系统进程计数器。

## 本地复验命令

在仓库根目录按[后台验收说明](../../AI_WORKFLOW.md#验证命令)准备 Node 22、Python 和 Chrome。以下为 Windows PowerShell 的顺序执行示例。每次复查使用独立输出目录，压力测试时不要并跑其他图形任务。

```powershell
$env:BROWSER_CHANNEL='chrome'
$env:SPRING_REQUIRE_WEBGPU='1'
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run build:offline
node.exe --experimental-strip-types docs/art-assets/sync.ts --check
python.exe -X utf8 scripts/test-background.py --output=test-results/coast-dist
$env:BOR_LOCAL_HTML='1'
python.exe -X utf8 scripts/test-background.py --output=test-results/coast-local
Remove-Item Env:BOR_LOCAL_HTML
$env:BOR_COAST_LOAD='1'
python.exe -X utf8 scripts/test-background.py tests/browser/coast-load.spec.ts --workers=1 --output=test-results/coast-load
Remove-Item Env:BOR_COAST_LOAD
node.exe docs/gameplay/workshop-3d/build.mjs
node.exe --experimental-strip-types --test docs/gameplay/workshop-3d/preview/model.test.ts
python.exe -X utf8 scripts/test-background.py --album
```

浏览器使用独立后台桌面，空白页通过模拟指针锁自检后才进入游戏。验收覆盖游戏对模拟锁的响应。原生锁定需独立测试机，真人视角舒适度需另外试玩。

### 扩展地图抽查

地形与探泉各取 512 个种子，分别通过 1,039 和 1,077 项检查。购地另加 `4294967295` 边界种子，513 张地图分别先买雾谷和先买枫坡，共 2,052 次接岸。逐次核对拓扑、桥头、可达性及坡口高程。以下扩展检查和常规单测有重叠，不累加为独立总数。

```powershell
$env:LAND_SEEDS='512'
npm.cmd test -- tests/coastLand.test.ts --maxWorkers=1
$env:RAMP_SEEDS=$env:DUO_SEEDS=$env:TERRACE_SEEDS='512'
npm.cmd test -- src/adapters/renderer/coastElevation.test.ts src/adapters/renderer/duoRamp.test.ts tests/duo-corner.test.ts --maxWorkers=1 --testTimeout=1800000
$env:SPRING_FLOW_SEEDS=$env:SPRING_FIELD_SEEDS=$env:SPRING_SOIL_SEEDS=$env:SPRING_SEEDS=$env:INN_SURVEY_SEEDS='512'
npm.cmd test -- src/app/coastSurvey.test.ts src/domain/springDiscovery tests/springSession.test.ts tests/springScenery.test.ts tests/springGround.test.ts tests/springSoil.test.ts tests/watercourse.test.ts tests/bridgeJourney.test.ts src/app/waterTools.test.ts tests/confluence.test.ts --maxWorkers=1 --testTimeout=1800000
Remove-Item Env:LAND_SEEDS, Env:RAMP_SEEDS, Env:DUO_SEEDS, Env:TERRACE_SEEDS, Env:SPRING_FLOW_SEEDS, Env:SPRING_FIELD_SEEDS, Env:SPRING_SOIL_SEEDS, Env:SPRING_SEEDS, Env:INN_SURVEY_SEEDS
```

## 原始交接记录

2026-12-31，两个工作树共同起点为 `a78eb49`。双方已通过 Orca 回信确认下表分工。

| 范围 | 工作树与分支 | 责任 |
|---|---|---|
| 探泉经营 | `E:/BorNew/spring-journey` · `feature/spring-journey` | 探泉新局、前台、浅泉与深泉、寻龙尺研究、原岛入口和存档兼容。由该会话先集成并负责该轮主线发布 |
| 水务经营 | `E:/BorNew/bath-maintenance` · `feature/bath-maintenance` | 管道、泵阀、净水器、手动清池解锁、经营科技树、药圃、调汤、摊位、连廊与来信。沿用已合入的探泉经营基线做后续接入 |

### 先后顺序

1. 探泉会话先交付其经营入口与存档。水务会话保留自己的工作树，不向对方的目录写入，不单独改主目录。
2. 水务会话在自己的工作树合入对方已验收的提交。以新局的 `CoastSurvey.sources`、`CoastSave.surveyMode`、`fieldLook` 和寻龙尺条件为准。保留旧局、独立手动清池与手作练习的入口及存档。
3. 新局使用 `CoastConfig.surveyMode` 和 `CoastView.field`。保留浅泉奖励一点、Y 手动研究寻龙尺，经营购买不花研究点。读 `waterway.sources` 的 `id`、`flowLPerTick` 和 `temperatureC`，`source` 表示浅泉。对每个已开泉眼，每步只产生一份水。桶、管道、井储、池水、沟渠按实际体积扣减，禁止同时执行两份泉流。手作收入、药费与浴票由同一经营账本各记一次。
4. 重跑探泉新旧局、管网、清池、手作、保存重放与隔离的双后端浏览器验收。最后统一刷新美术索引和游玩页，核对单一集成人。

### 首次对照的重叠点

以 `bf39b0d` 与水务草稿比较，有 15 处同路径改动。对方如更新，以交接提交重新计算。

- 新局入口、坐标和交互涉及 `开始游戏.html`、`src/app/coastRuntime.ts`、`src/app/coastField.ts`、`src/application/coastSession.ts`、`src/ui/coastHud.ts`。
- 产水、客流和地形涉及 `src/domain/` 下的 `coast.ts`、`coastWater.ts`、`coastGuests.ts`、`islandWorks.ts`、`terrain.ts`、`watercourse.ts`。合入时逐项检查每步流量、体积、温度、来客和重放。
- 场景涉及 `src/adapters/renderer/coastRenderer.ts` 和 `coastSea.ts`。原接待柜和扩站车厢要同时保留。
- 资产登记合并 `docs/art-assets/entries.ts` 中的条目后，用 `node --experimental-strip-types docs/art-assets/sync.ts` 重新生成 `docs/art-assets/README.md`。

### 首次交接的验证边界

当时独立水务试局的四项后台浏览器用例已通过，覆盖 WebGPU 和强制 WebGL 2 下的拉管改线、取消、净水、定量泵送、重开存档、调汤、开摊、种植、收信。测试目录为水务工作树的 `test-results/tech-village-2`。当时未测的镜头定位、整坡及购地已纳入[合并后复验](#合并后复验)。
