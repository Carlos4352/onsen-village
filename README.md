# BOR 温泉乡

中文优先的桌面单机温泉经营原型策划基线。当前阶段只整理产品体验、数值和技术/美术接口，尚未开始实现或发布。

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

工作包开始前先在架构契约定稿 DTO；并行开发只在各自目录落文件。未实现阶段不要创建占位源码或发布配置。
