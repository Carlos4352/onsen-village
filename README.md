# BOR 温泉乡

**[探泉经营](docs/coast.md)**　打开 [开始游戏.html](开始游戏.html)，选「进入海岛」。从前台出发，在草地上自己找一小簇暖色碎石。走近按 **F** 揭土，沿白碎石挖，找暖土和连通水痕都对得上的板岩。浅泉开出后即可经营，按 **Y** 才会花 1 点研究点解锁寻龙尺。旧岛可在菜单选「另开探泉经营」，两份进度分开存。

**[引水与净化](docs/gameplay/water-supply.md)**　想直接试泵和管道，在开始页选「引水与净化」。按 **P** 选泉与池，俯视拖动改线，确认报价后开阀。正式经营中收到首笔浴资后，按 **B** 看科技树、扩站、整坡或购地。按 **P** 免费启用水务，启用前自动另存进度。[合并验收记录](docs/gameplay/waterworks-handoff.md)

**独立探泉练习**　打开 [开始游戏.html](开始游戏.html)，选「探泉实地试玩」。先对准热石按 F，沿灰白碎砾揭土。开出浅泉后按 T，花 1 点研究点解锁寻龙尺，去找没有地表热石的深泉。[操作和两道题](docs/gameplay/spring-discovery/field-3d.md)

**开泉后自己修水路**　经营局与探泉实地试玩都能按 **M → N** 拖出整条沟线，按 **M** 回地面，逐格 **R** 对准、**E** 走近、**F** 挖。**J** 拖动架桥，**K** 沿沟边或海口装闸。[水位、取水和回填](docs/gameplay/spring-discovery/waterworks.md) · [桥头和桥身](docs/gameplay/spring-discovery/bridges.md) · [坡面收口](docs/terrain-map/slope-joins.md)

**平面练习**　打开 [开始游戏.html](开始游戏.html)，选「围岩探泉」。点热石，沿坑边的白岩揭土。等九格岩面全部露出，结合暖砂和水槽选盖，插签后单独确认。选错可以重试。首眼用[策划例题](docs/gameplay/spring-discovery/excavation.md)，「换一局」可试其他岛。练习独立运行，不写经营进度。

**看三层台地**　选「台地漫游」俯瞰地图 1。低地、中地和高地分别为 0、0.8、1.6 米，九条草坡可以走人和铺路。指向地块查看高度，按 G 看双重网格，M 回第一人称。「进入海岛」用同一套地形开局或继续经营，单独保存进度，原档保留。台地漫游独立存档，可在菜单重开。

**[自己刷洗和换水](docs/gameplay/bath-maintenance.md)**　打开 [开始游戏.html](开始游戏.html)，直接点「清池换水」，也可双击 `本地交付/潮见岛清池换水.html`。按 W 直接走入中层台地的温泉，沿平岸走出。换水时在红牌池的梯前按 F 排水，到 0 升走进去或按 F 下池。R 对准污迹，按住左键横刷后松开，每片刷两笔。上岸关栓后，用 3 提水，用 8 翻牌。

**[潮见岛庭园美术交接](docs/art-assets/garden-handoff.md)**　2026-12-28 更新。加上[对偶地块草岩角件](docs/terrain-map/duo-corner.md)，当前游戏加载 29 个 GLB，含 20 件法线烘焙低模。草地、路肩和开挖边缘同时更新。并行接入时按[逐件预算](docs/art-assets/budget.json)核对版本。

**[开始游戏](https://carlos4352.github.io/onsen-village/开始游戏.html)**　进入海岛继续经营，或任选一个场景直接试玩。想看新版草地、木梯和石阶，可以先选「双池搬水」。

**想试种植和手作**　双击 [index.html](index.html)，在「独立试玩」第一排点「池畔手作」。也可以直接打开 `本地交付/池畔手作.html`。先按 E 走到药圃，停下按 F，点竹篮收菜。点上方四张客单带路，提壶倒茶、蘸酱刷团子、转杵调汤，做好后再点客单收钱。[试玩步骤和后续接口](docs/gameplay/workshop-3d/systems.md)

**[下一版玩法总案与系统关系](docs/gameplay/README.md)**　[三项设计决定](docs/gameplay/README.md#已确定的三件事) · [科技树](docs/gameplay/onsen-tech-tree.svg) · [点选前置](docs/gameplay/onsen-tech-tree.html) · [旧版探泉三案](docs/gameplay/spring-discovery/prototype.html) · [旧版手作小样](docs/gameplay/onsen-workshop.html)。这些是策划提案和早期小样。HTML 可下载后双击打开。

**当前只开发潮见岛。** 玩法、地形、测试和新交付都以潮见岛为准。[叠翠岛](docs/gameplay/square-island.md)暂停开发，保留源码和原来的独立存档。工作分工看[仓库规则](AGENTS.md#当前只开发潮见岛)。

**本机试玩**　双击根目录的 [开始游戏.html](开始游戏.html)，选「本地版」。第一次使用源码时，用 Node.js 22 执行 `npm ci` 和 `npm run build:offline`。生成的 `本地交付/` 中有「海雾汤庭」「潮见岛高差试玩」「潮见岛清池换水」「围岩探泉」「探泉实地试玩」「池畔手作」六个 HTML，均可单独双击打开。在线版以实际发布为准。不同站点和本地文件的进度分开保存。

**[发布指南](发布指南.md)**　发布后在网页入口底部核对版本号，或查看[线上版本和模型清单](https://carlos4352.github.io/onsen-village/version.json)。

**先试玩，不动原岛**　在开始页选择场景。台地漫游和清池换水各自续玩。第一人称镜头偏好会保留。

|想试什么|参数|第一步|
|---|---|---|
|第一人称探两眼泉|`?preview=spring3d` 或独立文件 `探泉实地试玩.html`|站在热石前按 F，E 走近、R 对准。按 T 研究寻龙尺。|
|沿白岩找泉眼|独立文件 `围岩探泉.html`，发布包为 `spring.html`|点冒气的热石，按「看可揭处」可重看白岩伸入草下的方向。|
|看整岛高差|`?preview=heights`|滚轮缩放，指向草地看高度。试其他岛可加 `&seed=7`。|
|给红牌池换水|`?preview=heights&bath=red`|站在梯口按 F 开栓，排空再下池。|
|从第一铲到第一笔浴资|`?preview=first`|点画面一次，按 E 走近金色探泉区，按 F 挖。|
|两口池先给谁送水|`?preview=water`|已提满 500 升。瞄准右边的 2 号小池，按 E 走近，停下后按 F。|
|调镜头、看两位苔灵共浴|`?preview=camera`|开局暂停。拖动视野滑杆，按 C 收起面板，按 M 切换到俯视。也可从自己岛的 C 面板进入。|
|收菜，做茶点和药包|`?preview=workshop`|E 去推荐工位，或按 1–4 自选。停下按 F。提壶、蘸刷、投料和研磨都要拖动实物。Esc 退回现场。|

**[美术制作与验收规范](docs/art-assets/standard.md)** · **[美术资产索引](docs/art-assets/README.md)** · [使用与新增指南](docs/art-assets/guide.md) · [四角地块制作表](docs/art-assets/corner-table.md)

[本地美术源库说明](docs/art-assets/guide.md#本地美术源库)介绍 Blender 总文件、五个分册、离线图鉴和对照表。游戏直接加载运行模型。

启动 `npm run dev` 后，在终端显示的地址后加 `/docs/art-assets/index.html` 可筛选资产、预览 GLB 和 SVG。选中草地或池岸模型后，可以切换实拼预览，检查连片草地、单坑、连坑、错层土壁、窄口木梯、石阶和连池。加 `/docs/art-assets/corners.html` 可查角件组合、展开试铺示例并导出 CSV。

## 当前默认体验 · 海雾汤庭

[下一位负责人从这里接手](docs/gameplay/handoff.md) · [玩法循环](docs/gameplay/outdoor-loop.md) · [多人接待](docs/gameplay/outdoor-guests.md) · [第一人称复查](docs/gameplay/field-review.md) · [身高和视场角调研](docs/gameplay/camera-research.md)

在一座有凹湾的海岛上找泉、砌池、造路、等海上列车送来灵客。地图由随机配对的三角网细分成不规则四边格，再生成有高差的对偶地块。池岸沿真实格边生成，同一池的边沿与梯口前要同高。新局从接待檐出发，找热石、辨岩盖。开泉后原坑蓄水，满了会漫到草地。

本地需要 Node 22。运行 `npm ci` 和 `npm run dev`，打开终端显示的地址。默认优先 WebGPU。地址后加 `?backend=webgl2&quality=low` 可强制使用 WebGL 2。线上版本以实际部署为准。

**现场镜头**　点一下场景接管鼠标，直接移动就能转头。首次点击不会落铲。按住 **Alt / Option** 或 **Command** 临时操作界面，松开继续转头。按 **C** 调垂直 FOV、远景视距、眼高和灵敏度。默认垂直 64°，在 16∶9 下水平约 96°。设置在这台设备上自动保存。

**查看 Dual Grid**　用 `?seed=1&dual=1` 进入俯视，按 **G** 切换对偶线、原格线和隐藏格线。地图 1 从 282 个原四边形生成 321 个可编辑对偶地块。挖掘与装饰按整块操作。`?mode=grid&seed=1&step=dual` 打开[对偶网格工坊](docs/terrain-map/dual-grid.md)。

**地形验收**　在游戏地址后加 `?preview=terrain&seed=1`，选择三角、四角、五角、海岸或连挖。点「分件着色」查看[同一款角件的拼接](docs/terrain-map/duo-corner.md)。样地可直接俯视试挖，不写入经营存档。

1. 找到热石后亲手揭开第一格，再按 **R** 看向碎石边缘、**E** 走近、**F** 挖。揭完九格按 **Tab** 选盖，近身按 **F** 插签、**Enter** 确认，再挖三铲出水。
2. 按 **2** 点泉眼砌池，泉会持续注水。也可在别处挖两铲砌池，在第一人称按 **3**，分别走近泉眼和远池，按 **F** 取水和倒水，每桶至少能填满本岛任一单格池的一半。现场须走到 2.5 米内，E 可沿可走地面接近目标。
3. 按 **4** 从站台沿金点按 **F** 铺到池岸，俯视下也可按住左键拖动，松开铺设。灵客只沿铺好的路行走，入口前一格也要铺。入浴需 30 厘米水深，水量按面积计算。客人偏好大小与位置，每位出浴付 18、21 或 24 文。点击最近一笔看账单。
4. **1–9** 依次为挖掘、砌池、木桶、铺路、拆填、梯位、建造、刷洗、移动。出泉后，两边都能按 7 选木长凳、石灯等装饰，或按 9 选取原物。Q 旋转，左键或 F 确认，Esc 取消。同高共边的池子自动合并。挖之前可看这格能多几席。俯视下 6 只能固定或移动梯位，保留原样式。切换木梯、石阶或恢复自动选岸需要第一人称。出浴付款就让座，等人回站才能改岸。改建前可在菜单暂停迎客。
5. 默认第一人称，**M** 在第一人称与固定下倾 45° 的俯视之间切换，取消未提交的操作。**WASD** 移动，**R** 对准提示，**E** 走近，**F** 或左键操作准星。挖掘、打水、倒水、**5** 拆除或回填、刷洗和 **T** 查看设施仅限第一人称近身操作。俯视时右键拖动或 WASD 平移镜头，滚轮缩放、**R** 回到店主。空格暂停时间。默认高差图使用 `bor-onsen-coast-slopes`，旧平地图不迁移。`?grid=legacy` 沿用 `bor-onsen-coast-v3`。指定 `?seed=1` 等编号会使用单独的进度。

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

本地需 Node 22。运行 `npm ci`、`npm run dev` 即可启动。用 `npm run typecheck`、`npm test`、`npm run build` 复验类型、单测和生产构建。运行 `npm run test:e2e` 自动启用仓库内的模拟指针锁。Windows 还需要 Python 3 来创建独立后台桌面，已有构建时可直接运行 `python -X utf8 scripts/test-background.py`。[验证命令](AI_WORKFLOW.md#验证命令)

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

下面是潮见岛的分工。多人同时改入口、公共模型或打包流程时，先在[协作分工](docs/gameplay/outdoor-team.md)里确认谁负责合并。

- 模拟层：`src/domain/**`、`src/application/**`，纯 TypeScript 确定性规则；不依赖 Three、DOM 或 UI。
- 3D 美术：`src/adapters/renderer/**`、`public/assets/**`，从只读快照构建/释放视图；不得修改游戏状态。
- 交互 HUD：`src/ui/**`、`src/adapters/input/**`，输入转命令、渲染 view model；不得越过应用用例修改领域对象。
- 入口集成：`src/app/**`、`src/ports/**`、`src/adapters/persistence/**`、`src/content/**`、测试/构建配置。app 负责组合依赖、固定 tick、事件分发与存档装配。

并行开发时，先核对 [共享类型](src/ports/types.ts)、[模拟服务](src/application/simulation.ts) 和 [场景帧适配](src/app/frame.ts)。工程命令见 [协作说明](AI_WORKFLOW.md)。
