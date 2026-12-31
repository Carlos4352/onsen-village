# 潮见岛高差试玩 · 手动刷洗和换水

本轮以 `5510ed4` 的高差试玩为底，保留三层台地、草坡、对偶地块、列车和原有接客路线。按[接客与积垢](spring-discovery/systems.md#接客与积垢)和[排水与刷洗](spring-discovery/systems.md#排水与刷洗)落地一口池从开门到复业的过程。

## 从哪里开始

| 入口 | 开局 |
| --- | --- |
| [开始游戏](../../开始游戏.html) → 台地漫游 → 左侧「清池换水试玩」 | 直接站在中层台地的红牌池前。离线可双击 `本地交付/潮见岛清池换水.html`，网页参数为 `?preview=heights&bath=red` |
| 台地漫游，或双击 `本地交付/潮见岛高差试玩.html` | 空岛起步。按 M 回第一人称，1 挖泉、2 砌池、4 铺路、3 逐桶注水、8 在梯前翻牌。网页参数为 `?preview=heights`，可追加 `&seed=7` |
| 菜单 → 从红牌池开始 / 返回台地漫游 | 切换同一文件下的两个独立进度。「重开当前试玩」确认后只重置当前进度 |

两个入口共用同一套规则。普通「进入海岛」、初次开张、双池搬水仍按原有规则和存档运行。不同本地文件和网站可能有各自的浏览器存储，续玩建议从同一文件或网址进入。

## 直接走进温泉

第一人称下按 WASD 就能跨过同高的平岸。红牌试玩开局面向汤池，按住 W 走到水中，松开停下。也可以继续走到对岸，或转身走回去。泡汤时暂时收起手里的工具，水面出现波纹，左边提示当前水温和深度。样池水深约 43 厘米。想沿梯上岸时，按 E 回梯脚，停下后按 F。

- 店主涉水不占灵客的营业席、不结账、不加积垢，桶里的水随身保留。洗池、灌水和改岸先上岸。
- 已开栓排水或暂停排水的池，等到 0 升再走进去。走进待刷的干池自动拿起 8 号刷。可以随时从同高岸走出，已刷的笔数会保留。
- 断崖、坡道侧、岸边坑洞和装饰不作跨池口。可进出的范围是砌好的汤池。未砌池的深泉井仍按原有深坑规则处理。

## 用红牌池试一轮

地图 1 的泉眼位于低地，池在 +0.80 米台地。开局经过四次实际结账，积垢 100 点，灵客都已回站。池里有 750 升，容量 867 升，迎客线 521 升。

1. **开栓。** 已拿 8 号刷，按 F 开排栓。每步排 75 升，第 9 步还剩 75 升，第 10 步排空。中途按 F 暂停，再按 F 继续。排水不减污。
2. **下梯。** 到 0 升后，直接走进池子，或在梯前按 F 下池。右边看积垢，左边圆点显示每片还需几笔。木梯可直接下池，石阶池会展开检修梯。
3. **刷洗。** 按 R 对准污片，够不到时按 E 走近。按住左键在同一片上来回横刷，累计至少 12 厘米并保持至少 0.35 秒，提示松开时放手。也可瞄准后单按 F 辅助一笔。第一笔留下浅纹，第二笔露出石面。按 R 找下一片。样池依次有池底、内壁、转角三片，共六笔。
4. **上岸。** 全部刷净后，可以走回梯前，或 E 回梯旁、F 上岸，再按一次 F 关排栓、开进水。中途要离开可用 Shift + E 回梯旁、Shift + F 提前上岸。已刷层数保留。
5. **换水。** 按 3 拿木桶，E 走近泉眼、F 打水，E 回梯前、F 倒入。每桶 250 升。第二桶后还差 21 升，第三桶后共 750 升。若偏离方向，按 R 重新对准。
6. **翻牌。** 按 8，站到梯前，对准池子按 F。看牌面转绿、第五位客人入浴、出浴增收。开启全岛暂停迎客时还需在菜单恢复迎客。

M 切换俯视和第一人称。俯视能查看和铺路。下梯、拖刷、提水、倒水和翻牌都要到现场操作。E 只走路，停下后需要再按 F 或左键。

## 单池规则

| 状态 | 可做的事 | 约束 |
| --- | --- | --- |
| 补水 `filling` | 3 注水，8 翻牌。有余水时可用 Shift + F 先谢客换水 | 水量达到本池迎客线，温度 38–43 ℃，梯口能下池且铺路到站台 |
| 营业 `serving` | 8 在梯口按 F 提前谢客 | 实污满 75 黄牌，满 100 自动谢客。预计满 100 先停止增派 |
| 谢客 `closed` | 进水关闭，可开栓。非红牌可按 Shift + F 恢复进水 | 途中客取消占座，保留原号回站候补。已入水者泡完结账，回程路线继续受保护。只等这口池的客人 |
| 排水 `draining` / 暂停 `paused` | F 暂停或继续。非红牌可暂停后用 Shift + F 做部分换水 | 末步只排余量。废水单记，不回井。剩 1 升不能入池，补水不稀释积垢 |
| 干池 `dry` | 有污迹才能入池，所有污片刷完并上岸才可关栓 | 干净空池直接关栓。人在池内不能灌水、挪梯、改岸。红牌保留到最后一片刷净 |

普通客泡 8 步带来 25 点积垢。实际积垢等于已结算值加在浴客按已泡步数分摊的值。预计积垢计入所有已派未结账客人的整份。水色只显示实污。每次出浴只结一次。部分换水、扩建均保留污量。拆池或并池先谢客、排空、刷净、上岸、关栓。

## 系统边界和接口

| 职责 | 代码入口 | 输入与结果 |
| --- | --- | --- |
| 配置与接客 | [参数](../../data/maintenance.json) · [CoastGuests](../../src/domain/coastGuests.ts) | `maintenanceConfig` 在台地试玩启用。派客锁定时长和污量，`dirt(poolId)` 分别返回实际与预计值，`closePool(poolId)` 只撤回本池途中客 |
| 分池控制与水账 | [Coast](../../src/domain/coast.ts) · [BathCare](../../src/domain/coastMaintenance.ts) · [CoastWater](../../src/domain/coastWater.ts) | `workError` 与执行共用判定。每个时步先排水，按池记污，废水汇入 `wastewater`。累计取水等于井储、桶水、各池水量、弃水与废水之和 |
| 污片与行走 | [coastStains](../../src/domain/coastStains.ts) · [coastWashFloor](../../src/domain/coastWashFloor.ts) | `planBathAccess(shape,door,rules)` 在建池和换入口时验证。保留真实岸线、圆角、凹岸和内岛。角色半径 0.25 米，从梯脚按 0.15 米步长找可逆通路，手到污片不超过 1.5 米且不穿岸墙和扶手 |
| 涉水与进出 | [coastWading](../../src/domain/coastWading.ts) · [CoastSession](../../src/application/coastSession.ts) | 走动只接受相邻同高平岸的短步。按池底、石沿和梯深计算实际脚底高度。E 只寻路，不会自动跨岸。池内跨格只沿本池连通面行走，读档恢复池中位置 |
| 操作与存档 | [CoastSession](../../src/application/coastSession.ts) · [coastBrush](../../src/application/coastBrush.ts) | `brushContact` 用池底平面和弯曲石壁条带拾取。`BrushDrag` 按实际表面距离及现实时间计一笔。离开起手片、换视角或中断都取消，长按不连发 |
| 试玩与表现 | [场景](../../src/app/coastMaintenanceScene.ts) · [输入](../../src/app/coastRuntime.ts) · [提示](../../src/ui/coastCare.ts) · [场景渲染](../../src/adapters/renderer/coastMaintenance.ts) | 用正常指令挖泉、砌池、接路、注水和接四名客人。提示和牌面只读快照。污迹顺石壁贴合，排水漩涡跟着水位下降 |

动作示例，已处于第一人称且站在当前池的干岸梯口时执行。

```ts
const pool = session.view.pools[0];
const result = session.perform({ tool: 'brush', tile: pool.door!.water, care: 'drain' });
if (!result.ok) console.log(result.error);
```

`care` 可取 `close`、`drain`、`pause`、`enter`、`scrub`、`exit`、`seal`、`open`。只有 `scrub` 带 `patch` 编号。WASD 真实跨岸由移动层追加 `walkIn` 或 `exit`。直接调用 `session.perform` 无法凭空进池。交互提示读取 `pool.maintenance` 的 `next`、`alternative`、`reason` 和 `patches`。

排尽时冻结本轮污量和面积。无污时 0 片。有污时先取面积除以 1.5 的上整再加 1，至少 3 片。初始积垢达到 120 另加 1 片，合计上限 8 片。每片刷净才扣本轮初始污量的等份。实际几何缓存按池形和梯口复用，改岸后重新计算。建池时验不出可站、可刷且可回梯的方案会给出拒绝原因。

高差试玩按 `slopes` 布局与 v4 日志重放，存储键为 `bor-onsen-coast-heights-maintenance-v4-free-<seed>` 和 `bor-onsen-coast-heights-maintenance-v4-red-1`。记录进出池动作和已完成的笔数。读档时若池底位置不可用，回到本池梯脚。原有 v3 经营档保持独立。

## 复验

在工作树根目录使用项目指定 Node.js 版本，按[隔离验证流程](../../AI_WORKFLOW.md#验证命令)执行。浏览器只允许后台无头隔离环境。

```powershell
npm.cmd run typecheck
npm.cmd test
node --experimental-strip-types docs/art-assets/sync.ts --check
npm.cmd run build
npm.cmd run build:offline
$env:BOR_LOCAL_HTML='1'
$env:BROWSER_CHANNEL='chrome'
python -X utf8 scripts/test-background.py tests/browser/bath-maintenance.spec.ts tests/browser/terraces.spec.ts
```

[专项浏览器用例](../../tests/browser/bath-maintenance.spec.ts)核对红牌池两种渲染后端、暂停排水读档、短按无效、左键实际拖刷、单笔读档、提前离开、补水不足和第五笔结账。另测普通台地入口和自挖泉池，以及双后端直接涉水、池中重载、走出与排空后步行入池。检查输出中的实际后端，自动选择回落到 WebGL 2 时仍需补测 WebGPU。

本轮沿用高差版的单泉、原地建池和井储补足，泉温固定 41 ℃。两种池都手提补水。多泉混水、溪流、泵管、药包、工具升级和旧档迁移保留在原策划中。
