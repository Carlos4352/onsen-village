# 叠翠岛 · 方格试验版交接

**方格版的日常开发在 `square/`。** 仓库根部的 `src/` 和 `data/` 留给潮见岛与旧版经营。双方沿用同一仓库、依赖和发布流程。分出方格版时使用的潮见岛基线为 `85741c2`，后续功能各自演进。

[选岛页](../开始游戏.html) · [方格版入口](index.html) · [玩法与固定地图复验](../docs/gameplay/square-island.md) · [架构与存档](../docs/architecture.md#平行版本--叠翠岛) · [美术规范](../docs/art-assets/standard.md)

## 打开与交付

| 用途 | 潮见岛 · 原版 | 叠翠岛 · 方格试验版 |
| --- | --- | --- |
| 开发或生产网页 | 站点根目录 | 站点下的 `square/`，旧书签 `?mode=square` 也能用 |
| 拿到源码后双击 | 根目录 `index.html` 选岛 | 根目录选岛，或直接打开 `square/index.html` |
| 便携包 | `本地交付/双岛试玩/潮见岛/index.html` | `本地交付/双岛试玩/叠翠岛/index.html` |
| 保留原路径的单文件 | `本地交付/海雾汤庭.html` | `本地交付/叠翠岛-方格版.html` |
| 存档键 | `bor-onsen-coast-v3` | `bor-onsen-square-v1` |

在仓库根目录使用 Node.js 22。首次检出执行 `npm ci`。开发时执行 `npm run dev`，打开终端显示的网址下的 `square/?seed=1`。需要双击试玩时先执行 `npm run build:offline`。用 `本地交付/双岛试玩/index.html` 选岛，也可单独复制其中一座岛的目录。每个离线文件内含两座岛的代码和 28 个模型，默认岛由 `onsen-edition` 指定，断网仍能换岛。

叠翠岛运行时取其中 10 件，潮见岛取 28 件。两岛共用 [庭园新版](../docs/art-assets/garden-handoff.md) 的 A01 草地、B03 石灯和 B04 接待檐。替换后同时检查斜切断面、站台及远岛。

潮见岛按 M 往返第一人称和俯视，V 不切换镜头，9 搬移装饰。叠翠岛按 M 往返俯视和现场，V 在现场切越肩，9 修地形。潮见岛 v3 的搬移指令需保留 move 回放支持。

显式种子会给各自存档键加 `-<seed>`。两岛只共用现场镜头偏好。浏览器可能按站点或本地文件路径划分存储。需要续玩时保留原文件路径和浏览器。右上角菜单或 Esc 打开手记，换岛时保留画质与后端，回到另一岛的默认存档。三个试玩、旧版经营和网格工坊由根入口处理。

## 改动落在哪里

| 要改的内容 | 方格版的唯一写入位置 | 负责组 |
| --- | --- | --- |
| 岛形、列行编号、连通、半格、坡道、池岸轮廓 | [squareIsland.ts](src/domain/squareIsland.ts)、[quadGrid.ts](src/domain/quadGrid.ts)、[squareRelief.ts](src/domain/squareRelief.ts) | A 模拟 |
| 挖泉、砌池、铺路、接待、回放和撤销 | [coast.ts](src/domain/coast.ts)、[coastSession.ts](src/application/coastSession.ts)、[数值表](data/) | A 模拟 |
| 草皮、立面、梯槽、拾取及网格预览 | [squareTerrain.ts](src/adapters/renderer/squareTerrain.ts)、[terraceView.ts](src/adapters/renderer/terraceView.ts)、同目录渲染模块 | B 美术与渲染 |
| 地形工具、方向图、手记和输入 | [terraceTools.ts](src/ui/terraceTools.ts)、[terrace.css](src/ui/terrace.css)、[coastHud.ts](src/ui/coastHud.ts)、[输入适配器](src/adapters/input/) | C 交互 |
| 方格版启动、相机和操作分派 | [index.html](index.html)、[coastRuntime.ts](src/app/coastRuntime.ts) 的 `startSquare` | D 集成 |
| 本版验证 | `square/src/domain/*.test.ts`、[专项测试](tests/)、[浏览器测试](tests/browser/) | 本模块负责人和 QA |

两个目录的同名文件可以有不同逻辑。方格版直接按列行生成 1.5 米方格，每级高差 0.8 米。潮见岛保留 Tri → Quad。斜切后的池角按三角面积计水量，完整池格才提供梯槽与席位。修改编号、容量、坐标或回放指令前先决定迁移办法，切勿拿旧版指令重放成另一种地形。

## 预防 Git 冲突

1. 开工先核对任务、分支和已占用的路径。沿用[项目分工](../docs/gameplay/outdoor-team.md)。同一文件只交一个人写，其他人用接口或补丁说明交接。
2. 与其他组同时开发时，从最新的 `origin/main` 为本任务新建分支和工作树。下面是首次新建的例子。已在专用工作树时直接使用当前分支，检查本地改动后再同步。

   ```sh
   git status --short --branch
   git worktree list
   git fetch origin main
   git worktree add -b feature/square-shore ../onsen-square-shore origin/main
   ```

3. 平时只在上表范围工作。入口、发布、共用模型和索引涉及两版，由 D 组指定一位集成人。下表列出需要提前约定的文件。
4. 交接时列出分支、基线、改动路径、复现步骤、通过与未测项。先看 `git diff --stat origin/main...HEAD` 了解已有提交，再看 `git status --short` 找出未提交内容。集成人只暂存本次分配的路径，用 `git diff --cached --name-only` 和 `git diff --cached --check` 核对。构建目录、离线包、截图、依赖及本机配置留在本地。
5. 合入前再次获取远端。若 `main` 前进，在干净的任务分支合入最新 `origin/main`，解决冲突并复验。已经共享的提交保留历史，推送被拒时先核对新增提交，禁止强推或整目录覆盖。Git 推送与 Pages 发布分开执行。

| 共享位置 | 合并时要保留的行为 |
| --- | --- |
| [根入口](../index.html)、[选岛页](../开始游戏.html)、[启动分派](../src/app/main.ts)、两岛手记 | 网页根目录默认进潮见岛。选岛页有两个独立入口。方格旧链接、预览、种子和后端参数都有效。只有启动分派允许从根 `src` 动态加载方格入口。 |
| [构建配置](../vite.config.ts)、[单文件生成](../scripts/distribution.ts)、[离线打包](../scripts/offline.ts)、TypeScript 与 Playwright 配置 | 保留两个 HTML 输入和两套测试目录。发布在仓库子路径时，方格版仍从 `../assets/coast/` 读模型。 |
| [运行模型](../public/assets/coast/)、[资产登记](../docs/art-assets/entries.ts) | 共用 GLB 保持 ID 与挂点。替换前协调两岛，分别复验。新增资源先登记。生成的索引发生冲突时，先合并登记和源码，再运行同步命令。 |

例如两边都改了选岛页，一边新增潮见岛试玩，另一边改了方格入口。保留试玩链接和 `#square` 两个节点，逐项检查网页、源码双击和便携包的跳转。避免对整个入口文件直接选择某一边。移植跨岛修复时只取适用的逻辑与测试，分别评审。源码的相对路径导入由[隔离测试](tests/isolation.test.ts)检查。

## 合并前复验

在仓库根目录执行。浏览器自动化使用无窗口的独立测试环境，涉及指针锁定时与工作桌面隔离。保持系统鼠标、显示分辨率和缩放不变。

```sh
npm run typecheck
npm test -- square
npm test
node --experimental-strip-types docs/art-assets/sync.ts --check
npm run build
npm run build:offline
npm run test:e2e
```

只改登记或资产代码定位时，先执行 `node --experimental-strip-types docs/art-assets/sync.ts`，再检查生成差异。单独复查入口可在构建后执行 `npx playwright test square/tests/browser`。如已指定外部测试站点，先核对它确实是本次构建。

- 选固定地图 1，按 9 进入地形，Q 转向，沿对角拖动后刷新，Z 整笔撤回。遇到车站等保护格时不应只提交半笔。
- 走完探泉、砌池、铺路和首笔浴资。再到另一岛同图号检查原档，分别核对 WebGPU 和强制 WebGL 2。
- 断开网络，从便携包上层入口打开两个子文件夹。核对标题、默认视角和模型。页面元标记 `onsen-commit` 应与干净构建对应。更多复验坐标和边界见[玩法说明](../docs/gameplay/square-island.md)。
