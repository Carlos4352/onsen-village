# BOR 温泉乡

**[开始游戏](https://carlos4352.github.io/onsen-village/开始游戏.html)**　进入海岛继续经营，或任选一个场景直接试玩。想看新版草地、木梯和石阶，可以先选「双池搬水」。

**[下一版玩法总案 · 从第一铲到温泉街](docs/gameplay/README.md)**　[三项设计决定](docs/gameplay/README.md#已确定的三件事) · [科技树](docs/gameplay/onsen-tech-tree.svg) · [点选前置](docs/gameplay/onsen-tech-tree.html) · [探泉试玩](docs/gameplay/spring-discovery/prototype.html) · [手作试玩](docs/gameplay/onsen-workshop.html)。这些是策划提案与独立小样，尚未接入下面的双岛游戏。HTML 可下载后双击打开。

**[叠翠岛 · 方格试验版](docs/gameplay/square-island.md)**　双击根目录的 [index.html](index.html) 选岛，或直接打开 [square/index.html](square/index.html)。网页入口为站点下的 `square/`，保留 `?mode=square`。按 **9** 进入地形工具，选图案或按 **Q** 转向，点空地或池外角修半格，沿斜线拖动可以连续修崖，按 **Z** 整笔撤回。与潮见岛分别存档。

**[双岛开发交接与 Git 分工](square/README.md)**　方格版源码、数据和测试在 `square/`。潮见岛继续用根目录的 `src/`、`data/` 和 `tests/`。入口与公共模型的改动由集成组统一合并。

**本机试玩**　双击仓库根目录的 `开始游戏.html`。已打包的副本可选「本地版」。刚拉取源码可选「在线版」，或用 Node.js 22 执行 `npm ci` 和 `npm run build:offline`，生成 `本地交付/海雾汤庭.html` 和 `本地交付/叠翠岛-方格版.html`。也会生成 `本地交付/双岛试玩/index.html`，内含潮见岛与叠翠岛两个并列文件夹。每个岛都含游戏和模型，可以单独带走。网页入口也提供「下载离线版」。不同站点和本地文件的进度分开保存。

**[发布指南](发布指南.md)**　发布后在网页入口底部核对版本号，或查看[线上版本和模型清单](https://carlos4352.github.io/onsen-village/version.json)。

**先试玩，不动原岛**　在开始页选择场景，或在游戏地址后加下表的参数。三个场景都只保存镜头偏好。刷新从场景起点重来，右上角「返回海岛」回到原岛进度。

|想试什么|参数|第一步|
|---|---|---|
|从第一铲到第一笔浴资|`?preview=first`|点画面一次，按 E 走近金色探泉区，按 F 挖。|
|两口池先给谁送水|`?preview=water`|已提满 500 升。瞄准右边的 2 号小池，按 E 走近，停下后按 F。|
|调镜头、看两位苔灵共浴|`?preview=camera`|开局暂停。拖动视野滑杆，按 V 对照越肩，按 C 收起面板。也可从自己岛的 C 面板进入。|

**[美术制作与验收规范](docs/art-assets/standard.md)** · **[美术资产索引](docs/art-assets/README.md)** · [使用与新增指南](docs/art-assets/guide.md) · [四角地块制作表](docs/art-assets/corner-table.md)

[本地美术源库说明](docs/art-assets/guide.md#本地美术源库)介绍 Blender 总文件、六个分册、离线图鉴和对照表。游戏直接加载运行模型。

启动 `npm run dev` 后，在终端显示的地址后加 `/docs/art-assets/index.html` 可筛选资产、预览 GLB 和 SVG。选中草地或池岸模型后，可以切换实拼预览，检查连片草地、单坑、连坑、错层土壁、窄口木梯、石阶和连池。加 `/docs/art-assets/corners.html` 可查角件组合、展开试铺示例并导出 CSV。

## 当前默认体验 · 海雾汤庭

[下一位负责人从这里接手](docs/gameplay/handoff.md) · [玩法循环](docs/gameplay/outdoor-loop.md) · [多人接待](docs/gameplay/outdoor-guests.md) · [第一人称复查](docs/gameplay/field-review.md) · [身高和视场角调研](docs/gameplay/camera-research.md)

在一座有凹湾的海岛上找泉、砌池、造路、等海上列车送来灵客。地图由随机配对的三角网细分成不规则四边格，池岸沿真实格边生成。暂不模拟地表自由流动。

本地需要 Node 22。运行 `npm ci` 和 `npm run dev`，打开终端显示的地址。默认优先 WebGPU。地址后加 `?backend=webgl2&quality=low` 可强制使用 WebGL 2。线上版本以实际部署为准。

**现场镜头**　点一下场景接管鼠标，直接移动就能转头。首次点击不会落铲。按住 **Alt / Option** 或 **Command** 临时操作界面，松开继续转头。按 **C** 调垂直 FOV、远景视距、眼高和灵敏度，切到越肩还能调整后距。默认垂直 64°，在 16∶9 下水平约 96°。设置在这台设备上自动保存。

**查看 Dual Grid**　草地默认隐藏格线。按 **G** 进入俯视，依次显示青色对偶格线、主格线、隐藏格线。主格负责操作，对偶格根据周围的水池、泥土、道路和草地自动选择过渡外观。地图 1 有 284 个主格和 323 个对偶格。用 `?seed=1&dual=1` 直接看游戏中的对偶格线。菜单的“对偶网格工坊”或 `?mode=grid&seed=1&step=dual` 可以试铺、切换交点、看边界和岸段，试铺不会写入存档。工坊前四步可检查配对、细分、松弛、模型权重和可装梯位。

1. 挖金色区域。土层烫手时换到共边邻格，看到轰鸣提示后在同一格继续挖。共四铲、深一米时喷泉。
2. 按 **2** 点泉眼砌池，泉会持续注水。也可在别处挖两铲砌池，按 **3** 先点泉眼后点远池，每桶至少能填满本岛任一单格池的一半。现场须走到 2.5 米内，E 可沿可走地面接近目标。
3. 按 **4** 从站台沿金点按 **F** 铺到池岸，俯视下也可按住左键拖动。灵客只沿铺好的路行走，入口前一格也要铺。入浴需 30 厘米水深，水量按面积计算。客人偏好大小与位置，每位出浴付 18、21 或 24 文。点击最近一笔看账单。
4. **1–8** 依次为挖掘、砌池、木桶、铺路、拆填、梯位、庭院装饰、刷洗。选装饰后 Q 旋转。相邻池自动合并。挖之前可看这格能多几席。选择梯位后点池内靠外岸一侧切换木梯、石阶或自动。出浴付款就让座，等人回站才能改岸。改建前可在菜单暂停迎客。
5. 默认第一人称，**V** 切换越肩，**M** 打开俯视或返回现场。**WASD** 移动，**R** 对准提示，**E** 走近，**F** 或左键操作准星。俯视时滚轮缩放、**R** 复位。空格暂停时间。新岛形存为 v3，保留 v1、v2 原档，旧指令不能直接续玩。指定 `?seed=1` 等编号会使用单独的进度。

[操作与回放](docs/coast.md) · [不规则网格技术说明](docs/quad-tilemap.md) · [3D 清单及接缝规范](docs/3d-asset-list.md) · [Blender 母件](art-source/ground-template.blend)

## 旧版经营模式

以下首日流程从菜单“旧版经营”或 `?mode=classic` 进入，继续使用原存档。下列公开站点链接指向已发布的版本。

[旧版经营](https://carlos4352.github.io/onsen-village/?mode=classic)　·　[旧版 WebGL 2 兼容模式](https://carlos4352.github.io/onsen-village/?mode=classic&backend=webgl2&quality=low)　·　[首日操作说明](docs/flows.md)

中文桌面浏览器经营原型。从汤屋前院的一把铲子开始，亲手挖出泉眼，把水挑进第一口汤池，再用灵客付的浴资雇工、接管。默认优先使用 WebGPU。

### 旧版第一笔浴资怎么赚

1. 按住 **W + D** 走向冒汽石圈。跟随标记上的方向，看到绿色对勾后按 **F**。挖四铲出泉。
2. 走到汤屋前院的「试浴池」，按两次 **F** 挖池，再按一次砌岸。
3. 回泉眼按 **F** 取水，走到池边按 **F** 倒水。每桶 20 升，开门需 300 升，建议搬 **16 桶** 给渗漏留余量。两个工作点都要走到 2.5 米内，无法原地完成取倒。
4. 按 **F** 开门。开门后第 18 个游戏分钟首客入池，第 26 分钟收到 18 mon。按提示回池边刷洗。第四单后累计收入 72 mon，可在「员工 → 管理」花 90 mon 雇用清扫灵。等它清污，再在池边花 116 mon 接通默认管线。

右键拖动环视，**1–4** 切工具，**V** 俯视建造，**Tab** 查账，空格暂停。助行默认关闭，可点底栏开关让角色先走近再操作。进度保存在当前浏览器。旧档沿用已开挖的旧池位和已有管线，想试新布局可用隐私窗口。[详细系统说明](docs/systems.md)

## 验证与开发

Chrome 生产构建实测，关闭助行、只按屏幕方向用 WASD 和 F 往返 16 次。开门后首笔收入 18 mon，第四单后现金 312 mon。清扫灵把水质从 91 恢复到 92，接管后水量从 319 升增至 354 升，刷新后升至 366 升。实玩水量、工资和时刻随操作耗时变化。[回归用例](tests/browser/first-order.spec.ts)

本地需 Node 22。运行 `npm ci`、`npm run dev` 即可启动。用 `npm run typecheck`、`npm test`、`npm run build` 复验类型、单测和生产构建。安装 Playwright Chromium 或将进程变量 `BROWSER_CHANNEL` 设为 `chrome`，运行 `npm run test:e2e` 验证实际游戏。

## 文档入口

- [挖掘与造景的玩法反馈](docs/gameplay/digging-feedback.md) · [扩池成本](docs/gameplay/digging-feedback.md#扩池成本) · [试玩计划](docs/gameplay/digging-feedback.md#试玩计划)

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

下列路径以原版为例。开发叠翠岛时使用 [独立目录与配置](square/README.md#改动落在哪里)，例如 `square/src/domain/` 和 `square/data/balance.json`。二者数值与存档独立维护。

- 模拟层：`src/domain/**`、`src/application/**`，纯 TypeScript 确定性规则；不依赖 Three、DOM 或 UI。
- 3D 美术：`src/adapters/renderer/**`、`public/assets/**`，从只读快照构建/释放视图；不得修改游戏状态。
- 交互 HUD：`src/ui/**`、`src/adapters/input/**`，输入转命令、渲染 view model；不得越过应用用例修改领域对象。
- 入口集成：`src/app/**`、`src/ports/**`、`src/adapters/persistence/**`、`src/content/**`、测试/构建配置。app 负责组合依赖、固定 tick、事件分发与存档装配。

并行开发时，先核对 [共享类型](src/ports/types.ts)、[模拟服务](src/application/simulation.ts) 和 [场景帧适配](src/app/frame.ts)。工程命令见 [协作说明](AI_WORKFLOW.md)。
