# BOR 温泉乡

[开始试玩](https://carlos4352.github.io/onsen-village/)　·　[WebGL 2 兼容模式](https://carlos4352.github.io/onsen-village/?backend=webgl2&quality=low)　·　[首日操作说明](docs/flows.md)

中文桌面浏览器经营原型。从汤屋前院的一把铲子开始，亲手挖出泉眼，把水挑进第一口汤池，再用灵客付的浴资雇工、接管。默认优先使用 WebGPU。

## 第一笔浴资怎么赚

1. 按住 **W + D** 走向冒汽石圈。跟随标记上的方向，看到绿色对勾后按 **F**。挖四铲出泉。
2. 走到汤屋前院的「试浴池」，按两次 **F** 挖池，再按一次砌岸。
3. 回泉眼按 **F** 取水，走到池边按 **F** 倒水。每桶 20 升，开门需 300 升，建议搬 **16 桶** 给渗漏留余量。两个工作点都要走到 2.5 米内，无法原地完成取倒。
4. 按 **F** 开门。开门后第 18 个游戏分钟首客入池，第 26 分钟收到 18 mon。按提示回池边刷洗。第四单后累计收入 72 mon，可在「员工 → 管理」花 90 mon 雇用清扫灵。等它清污，再在池边花 116 mon 接通默认管线。

右键拖动环视，**1–4** 切工具，**V** 俯视建造，**Tab** 查账，空格暂停。助行默认关闭，可点底栏开关让角色先走近再操作。进度保存在当前浏览器。旧档沿用已开挖的旧池位和已有管线，想试新布局可用隐私窗口。[详细系统说明](docs/systems.md)

## 验证与开发

Chrome 生产构建实测，关闭助行、只按屏幕方向用 WASD 和 F 往返 16 次。开门后首笔收入 18 mon，第四单后现金 312 mon。清扫灵把水质从 91 恢复到 92，接管后水量从 319 升增至 354 升，刷新后升至 366 升。实玩水量、工资和时刻随操作耗时变化。[回归用例](tests/browser/first-order.spec.ts)

本地需 Node 22。运行 `npm ci`、`npm run dev` 即可启动。用 `npm run typecheck`、`npm test`、`npm run build` 复验类型、单测和生产构建。安装 Playwright Chromium 或将进程变量 `BROWSER_CHANNEL` 设为 `chrome`，运行 `npm run test:e2e` 验证实际游戏。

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
