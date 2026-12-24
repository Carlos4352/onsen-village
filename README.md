# BOR 温泉乡

中文桌面温泉经营原型。用铲子探泉、在前院挖池、搬水开门，接待灵客并用营业收入雇人和搭管。浏览器优先使用 WebGPU，并提供 WebGL 2 兼容模式。

## 开始游玩

打开[网页版温泉乡](https://carlos4352.github.io/onsen-village/)即可从第一人称庭院开局。浏览器无法启用 WebGPU 时可直接打开 [WebGL 2 兼容模式](https://carlos4352.github.io/onsen-village/?backend=webgl2&quality=low)。新档从现场开始，存档会记住上次的视角。

按住 W 和 D 向右前方的泉眼走，底栏出现绿色对勾后按 F 或点动作按钮。每次现场劳动须在目标 2.5 米内。若想由角色先走到目标再操作，可主动点「助行关」切换为「助行开」。鼠标瞄准，1–4 切换工具，V 切换俯视，Tab 查账，空格暂停。进度保存在当前浏览器和站点。详见 [系统与操作](docs/systems.md)。

本地运行需要 Node 22。在仓库根目录运行 `npm ci` 和 `npm run dev`，打开终端显示的本地地址。

## 复核

`npm run typecheck` 检查接口，`npm test` 运行单测，`npm run build` 输出到 dist。安装 Playwright 的 Chromium 或将进程变量 `BROWSER_CHANNEL` 设为 `chrome` 后运行 `npm run test:e2e`，用生产构建验证双视角、首单和刷新恢复。

## 文档入口

- [`docs/experience.md`](docs/experience.md)：玩家承诺、循环、操作、恢复和验收。
- [`docs/flows.md`](docs/flows.md)：首日脚本与阶段节奏。
- [`docs/architecture.md`](docs/architecture.md)：统一规则、工程分层、接口、性能和测试约定。
- [`docs/art-direction.md`](docs/art-direction.md)：原创汤屋、灵客、材质和视觉验收。
- [`data/balance.json`](data/balance.json)：单位、模拟、地形、水、服务和经济权威数值。
- [`data/scenario.json`](data/scenario.json)：首日确定性场景、采购解锁和回放步骤。
- [`data/items.json`](data/items.json)、[`data/staff.json`](data/staff.json)：物品、员工定义；须与 balance/scenario 保持一致。

## 基线约定

世界坐标为右手系，X 东、Y 上、Z 北；地面水平面为 XZ，原点为场地左下西南角。整数 tile `(i,j)` 中心位于 `((i+0.5)*tileSizeM, heightM, (j+0.5)*tileSizeM)`。距离米、面积平方米、体积升、时间游戏分钟、货币 mon；渲染坐标从领域快照转换，不反向写领域状态。

规则与冲突优先级：本 README 规定目录和团队边界；`architecture.md` 规定系统接口；`balance.json` 是连续模拟与单位的唯一数值来源；`items.json`/`staff.json` 是物品员工静态定义；`scenario.json` 是首日剧本参数与可复现步骤；experience/flows 解释玩家体验，不重复创设另一套数字。跨文件同字段必须相等，变更数值时在一次提交内同步 JSON、文档引用和回放期望。

## 分工

- 模拟层：`src/domain/**`、`src/application/**`，纯 TypeScript 确定性规则；不依赖 Three、DOM 或 UI。
- 3D 美术：`src/adapters/renderer/**`、`public/assets/**`，从只读快照构建/释放视图；不得修改游戏状态。
- 交互 HUD：`src/ui/**`、`src/adapters/input/**`，输入转命令、渲染 view model；不得越过应用用例修改领域对象。
- 入口集成：`src/app/**`、`src/ports/**`、`src/adapters/persistence/**`、`src/content/**`、测试/构建配置。app 负责组合依赖、固定 tick、事件分发与存档装配。

并行开发时，先核对 [共享类型](src/ports/types.ts)、[模拟服务](src/application/simulation.ts) 和 [场景帧适配](src/app/frame.ts)。工程命令见 [协作说明](AI_WORKFLOW.md)。
