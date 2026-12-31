# BOR 温泉乡：架构与并行开发契约

## 当前入口与独立存档

[潮见岛水务和经营](gameplay/water-supply.md)由 CoastSession 记录 project 指令。CoastTech 从成交和手动操作解锁，CoastSupply 接手已发现的泉眼，每步只结算一次井储和外溢。CoastVillage 管理商街、调汤、种植与来信。界面以 CoastView 为准。存档按开局版本与 surveyMode 重放，容量在重放后校验，启用水务前另存备份。

- 水道可用 `Inlet.kind` 标明泉种。取水时 `Watercourse.take` 的 `parts` 给出各泉的实际升数，砌池时连同温度交给水务。供水快照中的 `migrationTemperatureC` 用于计算暂存水和新取井水的混温。取水预览和执行共用 `tapAt`、`wellDraw`。这些量由操作记录重建，无需增加存档字段。
- `coastLand` 在既有编号后追加地块，重建双网格和桥闸，保留水量。坡道顶点按新格的轮廓重新关联，旧格编号与道路保持不变。购地和读档时，俯视镜头按新增地块更新平移范围，海岸定位与道路使用同一格内落脚点。

[池畔手作](gameplay/workshop-3d/systems.md)用 `?preview=workshop` 进入。`app/main.ts` 只在这个入口加载 `workshopRuntime.ts`。玩家在潮见岛上走动，进工位换相机，场景和物件不换。试玩自己开一局，既不读写经营存档，也不改镜头偏好。独立美术图册复用相同的模型和规则，概念图只随图册交付。

双击根目录的 `index.html` 打开潮见岛开始页。网页主入口仍进入海雾汤庭的潮见岛，默认露天地图从[不规则四边网格](quad-tilemap.md)生成[可编辑对偶地块](terrain-map/dual-grid.md)。[操作与复验](coast.md) 和 [模型接口](3d-asset-list.md) 分别定义新版的玩法、资源约定。后文第 1 至 4 节里固定泉位、1 米方格、首日前台开门、16 桶、雇工和管网均属于 `?mode=classic`。第 5 节质量目标继续适用。

|模块|公开接口及边界|
|---|---|
|`data/coast.json`，`content/load.ts`|注入岛形采样尺度 `radius`、三角边长、松弛轮数、探泉范围和列车周期。席位、赏钱、桶容量取整和营业记录由此配置。水质、基础浴资、操作距离等仍取 `balance.json`。|
|`domain/quadGrid.ts`、`dualIsland.ts`、`tilemap.ts`|`coastGrid(seed,rules)` 依据规则选择布局。普通游戏用 `pole-aware-v1`，原格顶点 P 的编号对应一个可编辑地块 `{i:P,j:0}`。`at` 拾取，`adjacent` 查共边，`stroke` 补路径，`trace` 生成岸环。|
|`domain/coastElevation.ts`|`islandRelief(grid)` 按对偶格 i 生成 `elevations` 和 `ramps`。平地标高为 0、0.8、1.6 米，坡格记录下口标高与完整坡面。`islandElevations(grid)` 供探泉练习读取标高。`baseY(view,t)` 取格心，`groundY(view,t,p)` 按三角扇插值，`surfaceY(view,t,p?)` 再计入开挖或水面。挖深相对于本层，池底和水面以站台为零。旧布局及角件样地两数组均空。|
|`domain/coast.ts`、`domain/quadGrid.ts`|`grid.stroke(start,end,(to,from)=>…)` 为每条共边传入两端。`canCross(view,from,to)` 检查相邻格的同高平地及双向坡口。`roadAllowed` 只查占地，`roadStroke`、道路接头、灵客寻路和铺路建议还要查共边。`roadWork(view,focus?)` 在没有绕行路线时给出待清理地块及 `blockedByPool`。|
| `domain/coastSurvey.ts`、`domain/coastWater.ts` | 正式新局用 `new CoastSession({...terraceConfig,surveyMode:true},seed)`。领域层 `CoastSurvey` 将两眼泉的揭土、鉴定和研究写回同一块 `Terrain`。每次开泉才在 `sources` 中追加一条按格计量的入流。用 `view.waterway?.sources` 读各眼的 `id`、`flowLPerTick` 和 `temperatureC`，`view.source` 保留第一眼。开出浅泉前不派客。 |
| `app/coastSurvey.ts`、`ui/coastSurvey.ts` | `view.field` 提供可见线索与研究点。第一铲前无自动寻路目标。此后 `surveyDestination` 只用已露边缘、选中的盖或探定的尺印。`session.dig(tile)` 生成现场操作，交给 `session.perform` 验距离与视角。寻龙尺通过 `session.signal(yaw)` 读数。 |
| `app/coastRuntime.ts`、`application/coastSession.ts` | 重放由 `CoastSave.surveyMode` 决定。缺省值沿用单泉规则。若原槽有单泉旧档，玩家选择「另开探泉经营」后，在含可选种子后缀的键末尾追加 `-springs`。通过菜单在两份进度间切换。`fieldLook` 只恢复现场视角和持尺状态。 |
|`domain/springDiscovery/field.ts`、`deep.ts`|[实地探泉](gameplay/spring-discovery/field-3d.md)用 `new SpringField(grid,{manualDrainage:true})` 组合两次 `SpringDiscovery`。`act` 增加 `research`、`probe`，`snapshot()` 只公开已发现的岩面，`signal(position,yaw)` 给出双尺偏角和强度，合拢才有入口编号。旧练习的单泉接口和存档不变。|
|`application/springSession.ts`、`app/springRuntime.ts`、`ui/springFieldHud.ts`|`?preview=spring3d` 用 `new SpringSession(terraceConfig,1)` 创建独立地形与步行会话。`approach`、`advance` 只移动，`act` 限第一人称近身操作。`view` 从公开岩面重建坑和对偶地块，`survey` 提供线索及手记。独立计时，`step()` 推进一个水工分钟。`construct` 处理木桥、木闸，`bucket` 只在地面近身取倒。试挖区域的原坑由会话保留到玩家回填。无营业和持久化。|
|`adapters/renderer/spring3d/`|`CoastRenderer.prepareGround` 按地形修订号生成坑沿并避开已知物件，`rim` 提供圆角轮廓。`SpringScenery(grid,elevations,outline?,seed?)` 在状态变化后按地块放置碎矿、板岩与未开盖的细涌，`tick` 更新尺尖和水汽。`slatePrint(cap)` 与石面法线共享深度函数，手记据此制图。`action(tile,height,showRing=true)` 保留原经营局的落点反馈。试玩只挥铲，H 可隐藏界面。|
|`adapters/renderer/spring3d/soil.ts`、`duoSurface.ts`|`const soil=new SpringSoil(grid,seed)`，`soil.update(fieldView,minerals)` 只按公开线索生成坑底材质。可选集合保留出水后仍未回填的浅、深泉碎砾，移去辨盖线索。可选的 `soil.prepare(fieldView)` 返回迭代器。每帧有余量时调用一次 `next()`，只缓存可挖地块的普通土纹。快照变更时丢弃旧迭代器，跳过准备也得到相同贴图。调用 `prepareGround(view,clear,soil,minerals)` 时由 `DuoSurface` 的可选 `splitDug` 把原坑底索引归入同一材质组，保留世界 UV1、轮廓和切线。经营局用 `soil.survey(view.survey,view.holes)` 生成探区土，仅对 `splitDug` 集合中的坑底分组。区外普通土和深泉第一铲的硬泥沿用地面材质。逐帧渲染复用已建地面。退出时试玩分别调用 `soil.dispose()` 和 `scenery.dispose()`。|
|`domain/springDiscovery/`、`app/springLab/`|[围岩探泉](gameplay/spring-discovery/excavation.md)独立使用 `terraceConfig` 和 `SpringDiscovery`。`act` 处理揭土、回填、划记、插签、定眼和开泉，`snapshot` 仅公开当前可见的岩面和水路。`SpringSite` 提供高程、占地与步行查询。界面只读快照，无经营时钟、存档或营业结算。|
|`domain/dualGrid.ts`|每个主顶点构造一个对偶格。按共边遍历有序扇区，开放边界在岛边截断。`resolve` 全量选件，`around` 查相邻扇区集合，`update` 针对变更重算选件。详见[调用示例](quad-tilemap.md#dual-grid)。|
|`domain/quadFit.ts`，`quadCage.ts`|计算净空、切向与水侧、生成入口与石岸分段。`mapSquare` 读取四角权重，`mapSweep(piece,t,depth)` 以共享截面和二次曲线拟合岸件。木梯、石阶独占 1 米刚性槽。|
|`domain/coast.ts`，`coastGuests.ts`|纯模拟 `act`、`step`、`snapshot`。Terrain 管相对挖深和指定格发现，Bath 管污损和清理，Economy 管结算。`constructionSite` 与实际施工共用台地检查，`constructionPreview` 仍返回席位预估。池岸和梯前必须同层。站点唯一，每趟车最多送来两位新灵客。分配锁座，付款让座，回站解除路线保护。|
|`domain/coastHospitality.ts`、`coastWater.ts`|纯函数生成心愿、比较候选池、计算席位、寻找空位和结账。`bucketCapacity` 管容量，`bucketPreview(view, tile)` 与 `CoastWater.transfer` 共用实收、可取量计算。只需方向时仍可用 `bucketIntent`。|
|`domain/watercourse.ts`、`sluice.ts`|[坑道蓄水](gameplay/spring-discovery/waterworks.md)以真实共边为通路。`terrain(holes,sources,blocked)` 同步坑深、泉源和占用。`step(surplusL?)` 是一个游戏分钟，`take` / `pour` 转移实测体积和温度，`gate` 按唯一边编号调节。`snapshot()` 输出 `WaterView`，包括水量、温度、水位、方向、出海流量、连通容量及预警。`receding` 根据本分钟高出地表的水量变化判定，水面仍覆盖草地时也能给出退水反馈。|
|`domain/islandWorks.ts`、`tileBridge.ts`、`tileBridgeShape.ts`|两个 3D 入口共用 `new IslandWorks(grid,elevations,ramps)`。`terrain` 在地形变更后重算桥头与桥身。`preview(ids)` 无副作用，`act(order)` 以整笔为单位建桥或改闸。`bridgeCrossing` / `bridgeFooting` 用共边开口和真实桥面限制通行，`lostDecks` 保护脚下的桥身与灵客路线。|
|`app/waterTools.ts`、`ui/waterReadout.ts`|`WaterTools` 从地格、边号和命中点选择预览与下单的同一条边。`ChannelSketch` 用 `grid.stroke` 接续玩家拖过的点。`commit(view)` 只留标记，`trim(view)` 移除已挖格，`next` 交给原步行引导。`waterReadout` 只显示公开水量与警报。|
|`adapters/renderer/islandWorks.ts`、`waterline.ts`、`sluice.ts`、`tileBridge.ts`|`CoastRenderer.previewWorks` 传入沟线与桥闸预览，有 `waterway` 时启用 `WorksRenderer`。用真实水位拼合批次，在共用顶点共享水面高度，采样实际净流量驱动水纹。粒子只画泉花。施工修订变化时重建实物，退出调用 `dispose()`。|
|`adapters/renderer/duoRamp.ts`、`duoSurface.ts`、`duoCorner.ts`|[坡肩收口](terrain-map/slope-joins.md)按地形共边和原三角扇插值，使用草岩母件。邻坑按实际高差在交点裁切。行走、铺路和选格仍读 `islandRelief`。|
|`domain/decorations.ts`、`adapters/renderer/garden/`|稳定资源编号、中文目录和绘制注册表。操作记录只含编号和方向，替换模型无需重写旧命令。|
|`app/coastField.ts`、`ui/coastActivity.ts`、`ui/coastVisitors.ts`、`ui/coastLabels.ts`|`waypoint` 提供现场方向，`poolName` 统一池号。营业播报和账单读快照。`labelSlot` 依次避让准星、面板、人物及已占位置。|
|`application/coastSession.ts`|统一现场距离检查、角色行走和指令回放。`walkable(view, reserved?)` 和 `approach(view, from, target, range, reserved?)` 可传入临时禁行格集合。步行和自动走近沿坡口通行，手动操作还要检查可达距离与中间崖壁。仅独立样地用 `CoastSession.restore(config,save,true)`。|
|`app/workshopScene.ts`、`application/workshopFloor.ts`|`workshopScene()` 用地图 1 的现有双客场景摆路和庭院。`trialPlaces` 定四个位置、朝向。`WorkshopFloor` 根据这些坐标算占地、走法和能上手的一面。移动或拆除工位后需重建占地。|
|`domain/workshop.ts`、`application/workshopSession.ts`|`new WorkshopSession(island, places, state?)` 管一次试玩。`enter(yaw)` 和 `perform(yaw, cmd, input)` 检查距离与朝向。`input` 默认 `click`，只有成功拖放才传 `drag`。`workAt` 核对工位和输入方式，确认后从 `product` 取数量、做法和花费。成品已自动分配，调用方不用再入库。`step()` 只在现场推进岛上时钟，按实际靠站事件长作物。|
|`domain/workshopOrders.ts`、`ui/workshopHud.ts`|`game.orders` 记录餐桌、客人号、预留状态、柜中余货和收款。`select(id)` 选单，`serve([id])` 只收已预留的份数，返回本次收入，`nextTable()` 在交齐后开下一桌。原来的 `trialGoal` 只检查制作数量。界面用 `orderGuide` 取下一步。|
|`adapters/input/tablePointer.ts`、`adapters/renderer/workshop/drag.ts`|试玩和图册共用。茶壶、刷子、药材、研磨棒仅可拖动。壶沿用 `spout` 拾取名，杯子固定，只作目标。`beginWorkshopDrag` 返回移动、结束、取消三个动作。松手后最多发一条指令。取消、失焦、退镜或调整窗口都复原。|
|`adapters/renderer/workshop/baked.ts`|`loadWorkshopKit()` 加载内嵌 GLB，把套件作为 `WorkshopTables` 的可选第三参。静态件共用网格与贴图，原来的挂点和动态件不变。销毁时先释放工位，再释放套件。见[低模与重烘](gameplay/workshop-3d/lowpoly.md)。|
|`adapters/renderer/workshop/tables.ts`|`WorkshopTables` 负责实物、镜头、动画和射线。`CoastRenderer.props` 接它的 `root`，由挂载方释放。`render` 的工具可传 `null` 表示空手，末尾可传近景相机 `detail` 隐藏店主。旧调用不变。通过 `perform` 接收操作。`data-act` 供按钮使用，`data-part` 只显示读数或标出实物位置。|
|`ports/coastLens.ts`、`adapters/persistence/coastLens.ts`|现场镜头的范围、默认值、读写与校验。设置独立于地图，键为 `bor-onsen-field-camera-v1`。无设置或格式无效时逐项回退。|
|`app/coastCameraScene.ts`、`app/coastWaterScene.ts`|按参数动态载入。`cameraScene(coastConfig)` 从双客共浴开始，暂停并展开 C 面板。`waterScene(coastConfig)` 从两池缺水、玩家已提满桶开始。两者保留固定布局与地块编号。`?preview=first` 默认用地图 1 的台地新局，`?preview=heights` 俯看台地全岛。|
|`domain/coastMaintenance.ts`、`coastStains.ts`、`coastWashFloor.ts`|[高差试玩清池](gameplay/bath-maintenance.md)。`BathCare` 管一池排栓、污迹分层和开门条件。`planBathAccess` 按真实岸石截面、内岛和梯口生成可达污片及返程。积垢和座位归 `CoastGuests`，废水归 `CoastWater`。|
|`application/coastBrush.ts`、`app/coastMaintenanceScene.ts`、`ui/coastCare.ts`|准星接触和单笔拖刷在应用层判定，`CoastSession` 复查第一人称、站位和距离。红牌起点通过正常指令和四次接待生成。HUD 读取动作与拦截原因，`adapters/renderer/coastMaintenance.ts` 只投影牌面、排栓和污迹。|
|`adapters/input/coastLook.ts`、`ui/coastCameraPanel.ts`|原生锁鼠与转向、镜头读数及预设。C 面板只上报参数，运行入口同步投影和本地偏好。|
|`adapters/renderer/coastCamera.ts`、`coastPicking.ts`|`stepEyeLevel` 平滑第一人称脚下的高差。`aimAtGround(pose, targetY)` 保持换眼高前后的瞄准点。`CoastPicking.pick(ray)` 比较各高度台面、坡面三角形与可见立面，连续挖掘以原始坑口选格。坡地图的 `mapHome` 和 `frameMap` 传 `inland=true`，从站台朝向内陆。|
|`adapters/renderer/coastAttendant.ts`、`coastMotion.ts`|店主、八种工具、手持和越肩避让由 `CoastAttendant` 持有。`CoastMotion` 装配店主、灵客、列车及泉水表现。`sprayVisibility` 只影响越肩镜头与店主之间的喷流和蒸汽。|
|`app/coastRuntime.ts`，`ui/coastHud.ts`|装配输入、状态提示、固定步进时钟、本地存档、两种镜头。命令通过 Session 执行。|
|`adapters/renderer/coast*.ts`|渲染来源为模拟快照，地表和岸石在拓扑变化时重建，水位和灵客每帧采样，模型和材质由资源库缓存。|
|`adapters/renderer/duoCorner.ts`、`duoSurface.ts`、`duoShore.ts`|同一 `duo_corner` 按 `groundTiles` 拟合转角、直段和海岸。`DuoSurface.build()` 输出地表与角件几何、选中轮廓和面数。`setCornerPreview` 仅切换验收分色。[验收入口](terrain-map/duo-corner.md)通过 `terrainScene(config)` 重放普通挖掘命令。|
|`adapters/renderer/duoRamp.ts`、`coastGrove.ts`|`RampDeck` 将同一坡面的三角形分给各相邻原格。挖穿坡肩时在共边交点切开两侧草面及岩壁。`groveSites(view)` 按种子在坡口外布置 G01–G03，野生花木跟随施工避让，不占地、不写入装饰清单。|
|`adapters/renderer/coastDual.ts`|旧布局和原件试拼读取 GLB 四角权重和中线，按照 `groundTiles` 的扇区顺序重组地表批次。`build(tiles, paint, previous?, seed=0)` 按不可变快照更新位置、UV1 和颜色。游戏传入地图编号，旧调用仍可用。池格增减时由调用方释放被替换的几何。`edge(mesh,tile,side)` 返回该格按边序排列的实际采样点。|
|`adapters/renderer/coastModelUrl.ts`、`vite.config.ts`|Vite 按每件 GLB 计算 SHA-256 前 12 位。游戏和工坊调用 `coastModelUrl('ground')`，开发图鉴原件与实拼传第二个参数 `'../../'`。文件名和模型 ID 不变，内容变化时请求参数 `v` 随之更新。|
|`adapters/renderer/coastAssets.ts`，`docs/art-assets/assembly.js`|游戏用 `await kit.load()` 加载 29 件 GLB，同时至多读取 4 件。开发库用 `load(ids, read)` 注入六件地块与四件地表植被，试拼使用独立的 `Coast` 与 `CoastTerrain`。`kit.has(id)` 查询可用模板。`Batch.herb()` 放置 C01–C03、C14 实例，`drawDecoration()` 复用 B03 与 G01–G10。未加载低模的制作上下文可生成原件，运行版两档共用成品。装饰 ID、四向旋转和存档格式不变。|
|`adapters/renderer/coastMasonry.ts`|由 `Surface.bank(geometry,piece)` 消费岸件 `_SWEEP`。局部 UV0 读法线和遮蔽粗糙度，米制 UV1 读底色。变形后重算法线、切线。土壁、铺装只依照快照处理可视高差及避让。|
|`adapters/renderer/coastExcavation.ts`|旧布局的 `digProfile(tile,paint,seed)` 只在高差处确定轮廓，`cutPoint` 用同一轮廓调整两侧顶点。`ExcavationWalls.add(points,lo,hi,turf,top?)` 接收坑底边线与可选上沿索引。`geometry(ground?)` 沿共用截面生成三段圆边和土壁，保留旧调用方式。`coastDual.ts` 按扇区实际面积限制拐角位移，`TurfBridges` 补齐对角草面。|
|`adapters/renderer/coastVerge.ts`|`LawnDetail` 读取同一份路板轮廓，按世界距离写草地过渡色并放置三叶草。只修改表现层的正常草皮。拆路和回填随地面重建，不引入新的地块类型。|
|`docs/art-assets/archive/collection.js` 与 `archive/bake/`|`createCollection(kit)` 用共享渲染器建立单件、D09–D13 开挖案例与 E01 固定时刻样本。`capture.mjs --source` 导出制作源，默认采集游戏成品。`install.mjs` 将 20 件烘焙模型安装到 `public/assets/coast` 并同步 [预算表](art-assets/budget.json)。[拆解台](art-assets/study.html)和烘焙器均独立于游戏入口。|
|`adapters/renderer/coastSea.ts`|按全岛 `trace` 外环裁空海面，按到岸距离着色。地块库仅分土地、挖土、温泉池和道路，开放边界的专用外观单独制作。|
|`art-source/bake-tiles.mjs`|读取母件导出的草地 GLB 及领域扫掠函数，生成六个含内嵌 PBR 图集的 GLB。更换岸件时同步提供 `_SWEEP`，重新烘焙并按[接口规范](3d-asset-list.md)复验。|
|`app/gridLab.ts`，`app/dualLab.ts`|通过 `?mode=grid&seed=1` 读取网格生成回调及地块 GLB。第五步用同一份领域规则做临时试铺，无存档写入。|

**地表显示**　俯视模式用 `CoastRenderer.setGridOverlay(mode)` 切换 `dual`、`main` 和 `off`。新布局默认显示对偶线，`dual=0` 可直接关线。`CoastTerrain.outline(tile)` 为已开挖地块提供高亮轮廓。草边偏移限于渲染层，拾取坐标、坑深、面积和指令仍由领域层决定。

**视图兼容**　`Coast.snapshot().dualTiles` 按地块提供只读状态，`groundTiles` 在原格中心重组四个扇区。格号始终指向完整对偶地块，挖掘、道路、装饰、入浴、入口和容量都使用它。地形版次变化才重建批次，时钟和水位变化无需重建。`grid=legacy` 和旧布局固定试玩沿用原格操作。

**并行接入**　[低模与地面交接](art-assets/garden-handoff.md)说明了资产版本、存档标识与脚本分工。构建用 `public/assets/coast/`，高模制作源留在 `art-source/` 和庭园生成代码中。新增的制作源不进入游戏默认加载清单。

## 平行版本 · 叠翠岛

**已暂停。** [旧版玩法](gameplay/square-island.md)、`square/` 下的源码、数据和测试留存。主工程不再导入它们，也不读写 `bor-onsen-square-v1` 或带地图编号的旧存档。原有接口和快照见 `git show f0392cb:docs/architecture.md`。

根入口收到旧的 `?mode=square` 时会进入潮见岛。本地开发和预览服务也会把旧的 `/square/` 入口转回根目录。静态发布包里没有这个子目录。

## 现场镜头与输入

调用示例为 `const lens = loadLens()`，`const pose = {position, ...aim(position, target, lens.eye), lens}`，`frameField(camera, pose)`。旧的 `aim(from, to)`、`FieldPose` 参数缺省时沿用 1.48 米眼高和新默认镜头。创建 `CoastCameraState` 的调用方需传入 `lens: defaultLens` 或当前偏好。`CoastRenderer.pose` 更新相机与拾取，镜头变化不写入模拟、移动速度和施工距离。

- **投影**　按 [Three.js 透视相机](https://threejs.org/docs/pages/PerspectiveCamera.html)的垂直角传入 `lens.fov`，水平读数由实际窗口宽高比换算。手持组在镜头空间补偿 X、Y 投影。雾密度为 `2 / distance`，远裁面为 `1.5 × distance`，俯视保持正交。店主默认眼高由模型测试对齐，镜头微调不缩放人物或地块。详见[同类游戏与度量口径](gameplay/camera-research.md)。
- **准星和手持**　第一人称使用屏幕中心射线，俯视沿用光标拾取。调整眼高时以原地面点重新计算俯仰，抬头或超出俯仰范围时仍遵守角度上限。`motion.update(view, tool, position, yaw, first, time, alpha, pier, shoulderPitch?, shoulderCamera?)` 新增最后一个可选参数，越肩传实际相机供身体和工具各自避让，普通调用可省略。`motion.firstHand` 与 `buildAttendant` 旧导入保留。独立调用用 `attendant.update(view, tool, {position, yaw, first, time, sinceAction})`，释放时调用 `dispose()`。
- **鼠标**　`look.setField(true)` 选现场，`look.enter()` 从可信点击或按键进入。遵循 [Pointer Lock 的用户激活要求](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestPointerLock)，第一次点击只接管视角。Alt 和 Meta 按左右键分别计入，`look.setPanel(true)` 在面板打开时释放。面板和修饰键全部解除后才恢复。浏览器主动退出或失焦后等待下一次操作，不能循环抢锁。对同一释放的重复通知只消费一次。禁用锁定的容器退回画布内相对转向。俯视继续用指针坐标和右键平移。
- **独立试玩**　`new CoastHud(root, backend, classic, seed, preview?)` 的最后一个参数由布尔值改为场景名。原 `true` 传 `'camera'`，原 `false` 省略。另可传 `'first'` 或 `'water'`。`CoastCameraPanel` 仍接收 `!!preview`。三种试玩跳过读档、自动保存、手动保存及换岛，镜头偏好照常保存。按「返回海岛」仅删去 `preview` 参数。复验先在原岛做一次操作，进试玩再刷新、返回，核对原岛指令及新视野。
- **现场标注**　原先分开调用的 `position` 和 `positionGuests` 合并为 `hud.position(project, projectGuest, cameraPanel.bounds())`。`CoastVisitors.labels(projectGuest)` 按客人编号提供锚点，`layoutLabels` 在当前帧按实付、心愿、池号顺序排布。屏幕太挤时隐藏放不下的标注，累计值和账单仍可查。
- **资产**　新做和替换的视觉资源统一遵循[美术制作与验收规范](art-assets/standard.md)。六件地块与岸件用同一套 GLB、权重与拼接函数供游戏和[开发库](art-assets/guide.md)复用。当前来客加载 B01 苔灵 `moss`，B12 光环单独绘制。人形方案仅保留草案。角色表现读取实际泡位与水面高度，接待、心愿及付款规则不变。店主尺寸以当前运行时挂点为准。

## 露天 v3 的接口与兼容

- `CoastMode` 只取 `first` 或 `map`，旧 `view=shoulder` 回落第一人称。M 切换，俯视固定下倾 45°，WASD 和右键只改变镜头平移量。模式、工具、搬移起点、路径预览不入档。切换时释放拖动、清除按键、助行与待确认操作。
- 经营存档仍用 v3 与清池 v4，沿用布局键、地图种子和带时间的指令。`bridge` 的 `span` 是地格号数组，`gate` 的 `edge` 是规范化共边号。拆除传 `remove:true`，两者都只限第一人称近身拆。旧档无需改字段。恢复时从历史和 tick 重建桥型、闸位与自然积水，旧档中已经开出的泉也会按经过时间蓄水。界面单独保存可选的 `channelPlan`，损坏的标记会被忽略，导入不会安排自动开挖。独立探泉只用内存。
- 单泉旧档沿用原提桶储备和 `CoastWater.step`。探泉新局由 `CoastWater.supply` 逐眼注入原地泉池，将各自的余量交给水道。坑里砌池保留实有水量和水温，提桶从水面或泉池扣水，有客时保留最低入浴水量。总账中的实际损耗包含出海及下渗，留在地面上的水记入 `waterway.stored`。各自对账时使用 `supplied = stored + taken + sea + seeped`，从桶倒回扣减 `taken`。
- `CoastAction` 保留原来的 `lamp` 工具名，接收 `decoration` 和四向 `turn`。木桶增加 `discard:true` 表示主动排出。读档或脚本布景后、接入玩家前调用 `session.setView('first')`，切换时传入新模式。正式输入经 `session.perform(action)`，第一人称校验距离，俯视允许砌池、摆放和移动装饰、铺路、布置梯位，并可画沟线、造桥、装闸和调闸。`mapRestriction` 供工具栏、数字键和命令检查共用。拆池、拆路、移除装饰与回填统一走 `erase`，只限第一人称。原第二参数只影响接入玩家前的布景距离检查。仅独立的 `terrainScene` 创建带 `terrainReview` 标记的会话，额外放开俯视试挖，不读写经营存档。`inspect(tile)` 限第一人称近身，面板仅选工具。`reachError` 预览和 `perform` 执行共用 `forView`、`checkAction`。俯视的 `entry` 指令强制记录 `positionOnly:true`，只可固定和移动入口，保留木梯或石阶样式。旧 v3 无此字段时仍按原规则回放。
- 新指令 `session.perform({tool:"move",from,tile,turn})` 在确认后一次校验并迁移原装饰，旧 v3 按原指令回放，键名不变。含 move 的新档需要新版程序。俯视拖动铺路在松开时逐格提交原 road 命令。
- `waypoint(view, tool, position, focus?, road?, {hover, delivery, leavingSpring}?)` 最后一个参数可省略。`hover` 是当前准星地格，`delivery` 是上次成功送水的池 ID，`leavingSpring` 表示刚取完水还没移开视线。引导可返回 `poolId`，R 和 E 同步重取目标。现场 E 只移动，F 或左键重新拾取并通过会话做距离检查。抵达前拒绝提前落铲。推荐和助行不入档。
- `CoastView.pools[].number` 随 `id` 生成，扩建沿用原号，合池沿用参与合并的第一口池。`constructionPreview(view, tile)` 提供建成总席位 `seats`、涉及各池的原席位合计 `previous` 与关联 `pool`，多池优先返回仍受保护的一口。原 `proposedSeats` 在保护中仍返回 `undefined`。`bucketPreview` 的 `liters` 为本次可取或可倒的升数，倒水另有桶余 `left` 和离入浴线还差的 `short`，无操作时返回 `undefined`。均为只读查询，不改变 v3 指令语义。
- `CoastView` 新增池位、片区、接待计数、`events` 和 `receipts`。池的 `surfaceY` 统一驱动水面、泉口与角色入水高度。已挖地格的 `hot` 只公开玩家实际挖出的热土，`roadWork(view, focus)` 为手记、金点与准星返回同一施工池和待清理障碍。[程序拆分](gameplay/outdoor-code.md)给出最小调用示例、状态时序和扩展方式。[交接入口](gameplay/handoff.md)列出职责与回归场景。
- 潮见岛默认从 `terraceConfig` 开局，存档键为 `bor-onsen-coast-slopes`，指定种子时追加 `-<seed>`，载荷中的 `layout` 为 `slopes`。高程与坡道由种子重算，指令只记录挖建等改动。旧台地与平面图不迁移、不删除、不跨布局重放。`grid=legacy` 保留 `bor-onsen-coast-v3` 键。台地漫游与地形验收不读写经营进度。
- 只有台地漫游和清池换水使用 `maintenanceConfig`。两者共用 `slopes` 布局和版本 4 指令日志，各用 `bor-onsen-coast-heights-maintenance-v4-free-<seed>` 与 `bor-onsen-coast-heights-maintenance-v4-red-1`。按原顺序重放 `brush` 指令和每个时步，恢复已完成的层数和位置。拖动中的半笔不入档。普通经营保留版本 3。
- `domain/coastWading.ts` 与 `CoastSession.move` 检查手动跨岸方向、邻接与池内通路，步行进出记 `walkIn`、`exit`。`bathFootHeight` 由实际池底和梯口推导店主高度，水面高度只取决于水量。营业客与店主使用独立的进出判定。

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

开发和验收只使用下表的主工程目录。开始页、打包脚本、公共 GLB 和资产登记由集成组协调。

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

单测覆盖挖掘、池形、守恒与溢流、清洁、经济、距离、布局、存档回放和场景结算时点。Playwright 在隔离上下文中向生产构建发送页面输入，指针锁使用模拟器。海岛验证半格木桶、双视角、双客接待、逐笔收费、清洁与读档。旧版独立验证 16 桶往返、远距拒绝、首单、清扫灵、引泉和读档。WebGPU 以画布实际配置为准，强制 WebGL 2 单独回归。

潮见岛用 [MossBatch](../src/adapters/renderer/coastMoss.ts) 按 B01 的网格部件合批，B12 独立按灵客编号着色。每帧从接待快照和前一刻的队位更新实例变换、光环与心愿挂点。站台随扩建和队列人数延长，返程与候客分列。队位和插值只用于显示，不写入存档。[负载用例](../tests/browser/coast-load.spec.ts)需单独开启，场景、测量口径和复验命令见[性能复验](gameplay/waterworks-handoff.md#性能复验)。

GitHub Pages 采用 Vite 相对资源基址 `./`，使同一份 dist 能在本地预览和仓库子路径加载。通过手动工作流 pages.yml 执行安装、测试、构建和发布，再用公开 URL 验证两种后端和刷新恢复。

### 单文件与发布版本

- 首次安装依赖用 `npm ci`。执行 `npm run build:offline` 更新 `本地交付/海雾汤庭.html` 和 `本地交付/池畔手作.html`。后者只多一个指定默认场景的 `onsen-preview` 标记，显式指定 `preview` 或 `mode` 时以网址为准。移动本地文件或切换站点后，浏览器可能使用独立进度。
- `npm run build` 生成 `dist/index.html`。网页直达潮见岛，双击文件时转到[开始游戏页](../开始游戏.html)。打包后的开始页有 `data-packaged` 标记，使用同目录的 `onsen.html`。源码开始页使用本地交付目录。[离线构建](../scripts/distribution.ts)内嵌脚本、场景、样式和 29 个 GLB。网页版仍读取带内容版本的独立模型。
- [独立探泉构建](../scripts/build-spring-lab.ts)从 `src/app/springLab/index.html` 生成无外部依赖的 `dist/spring.html` 或 `本地交付/围岩探泉.html`。台地漫游沿用主游戏代码与内嵌模型，独立文件用 `onsen-preview` 指定开局场景。
- `dist/version.json` 中的 `models` 以模型文件名为键，值为 SHA-256 前 12 位。`commit` 优先取有效 `GITHUB_SHA`，否则使用干净本地仓库的完整 HEAD。无法核实时写 `null`，单文件的 `onsen-commit` 元标记同步留空。复验时断网打开独立文件，对照网页在相同地图的两种后端、工坊与各试玩场景。

## 6. 官方技术来源

- [Three.js WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer)：WebGPU 默认、WebGL 2 后备、forceWebGL、异步 init/TSL。
- [Vite 静态部署](https://vite.dev/guide/static-deploy)：GitHub Pages project site 设置 `/<REPO>/` base。
