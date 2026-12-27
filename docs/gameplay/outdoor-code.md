# 海雾汤庭 · 露天建设与接待的程序拆分

[玩法循环](outdoor-loop.md) · [多人泡汤与心愿](outdoor-guests.md) · [分工与交接](outdoor-team.md) · [架构与验收](../architecture.md)

[运行入口](../../src/app/coastRuntime.ts) 把操作交给 [CoastSession.perform](../../src/application/coastSession.ts) 通过 `reachError` 检查距离，现场提示与执行共用同一结果。再由 [Coast.act](../../src/domain/coast.ts) 改变现场。成功命令写入回放日志。固定时钟调用 `Coast.step()`，依次供水、推进接待、刷新可调整的入口。界面从 `session.view` 读取结果。

| 模块 | 决定什么 | 下游读取什么 |
| --- | --- | --- |
| 探泉和建池 | [Terrain](../../src/domain/terrain.ts) 管挖深与泉位。[QuadGrid](../../src/domain/quadGrid.ts) 按共边合池、扣除内岛。Coast 重算池容、[梯口](../../src/domain/quadFit.ts)和[道路](../../src/domain/tilemap.ts)。 | 每铲的可见线索，各池实存水量、水面高度 `surfaceY`、通路与清洁状态。 |
| 泉水与木桶 | [CoastWater](../../src/domain/coastWater.ts) 分开记录泉池自注和泉口补水。木桶按全岛最大可建单格容量的一半向上取整到十升。 | `bucketCapacity` 随地图确定。出泉即可取满，泉口在下一步补足，泉池照常自注。 |
| 席位与心愿 | [coastHospitality.ts](../../src/domain/coastHospitality.ts) 用净面积和池格数算席位，按格心均值算片区。每六位灵客的心愿由地图种子和到站顺序确定。 | `seats`、`size`、`locations` 与建造中心 `center`。选池先比心愿命中数，再比从站台到空泡位的完整路径格数。 |
| 接待和结算 | [CoastGuests](../../src/domain/coastGuests.ts) 管队列、错峰动身、占座、[污损](../../src/domain/bath.ts)和回程。决定动身时锁定池况，出浴时逐人调用[经济模块](../../src/domain/economy.ts)。 | `guests` 带独立编号、心愿及已付款账单。`receipts` 最新在前，默认保留 12 条，累计收入另计。 |
| 来客显示 | [动作适配器](../../src/adapters/renderer/coastMotion.ts)按来客编号显示[苔灵 B01 与独立光环 B12](garden-delivery.md#苔灵与光环)，入浴高度跟随 `surfaceY`。 | [头顶气泡](../../src/ui/coastVisitors.ts)按同一编号显示心愿、等刷洗或实际付款。`moss` 是模型标识，接待与存档沿用原规则。 |
| 现场引导 | [coastField](../../src/app/coastField.ts) 提供方向和池名。[运行入口](../../src/app/coastRuntime.ts) 在转头后重取准星，分别处理 R 对准、E 接近与 F 操作。 | [店主和工具](../../src/adapters/renderer/coastAttendant.ts)按实际越肩镜头避让。[标注](../../src/ui/coastLabels.ts)先放实付和心愿，再放提水池号。 |
| 庭院摆设 | [装饰目录](../../src/domain/decorations.ts) 定义稳定编号。悬停和落地共用 `decorationError`。装饰占一格，影响建造中心。 | `lamps` 沿用原地格编号，附带 `decoration` 和四向旋转 `turn`。 |

## 一口池的三种占用

- **接客看 `occupied` 与 `seats`。** 动身即占座，付款即让座。每人沿共边路径走到独立泡位，`steps[entryIndex]` 是下梯的第一格水面。发车只带走已回站的客人。暂停迎客保留队列，恢复后继续分配。
- **刷洗看 `bathing`。** 从跨入水格到付款都计入池内人数。途中水变脏的客人停在梯前，`blocked` 为 `dirty`，仍占座但不妨碍刷洗。池内无人即可清洁。
- **改岸看 `busy`。** 客人回到站台才解除该客的路线和池岸保护。其他人仍使用这口池或同一段路时，继续保护相应部分。瞄准邻格可以看到扩池预估。拆填被拒时不记作第一次确认，等最后一位回站后仍需对同一格确认两次。

## 经营记录和水量

`arrived` 累计实际下车人数，`departed` 只累计上车离岛者，二者之差等于当前在岛人数。每次到站、离岛和逐客付款写入 `events`，默认保留最近 24 条。站台有客却无法分配时，`waitReason` 说明原因，`waitPoolId` 标明建议处理的池。各池也有独立的 `waitReason`。有任意一池可接客时，不再提示全场受阻。等候人数、原因或建议池变化时才补记等待事件。

空桶点泉眼或连通泉眼的任一可达池格都能取水。桶里有水时，点汤池倒水，点尚未砌池的泉眼可补满。现场按 **Shift + F** 对准未铺路、无摆设的空地才会主动倒空。每次操作前后都满足 **累计泉水输入 = 泉口余量 + 桶中水量 + 各池存水 + 累计排出**。满池溢出、拆池排出与主动倒空都计入 `spill`。

空桶时引导优先选准星下的泉池格，其他时候找最近的取水格。持水时先选准星下尚未满的池。刚取水且仍看着泉池时，优先引导到上次成功补水、仍有余量的提水池。再按未达入浴线、尚未满池的次序推荐。转头即可另选目标。方向标只负责指路，F 始终按当前准星执行。满池再按 F 不会转倒到推荐池。编号跟随 `pool.id`，扩建后仍是原号。

## 最小调用示例

在已出泉的会话中，`tile` 为当前指向的主格。下列片段分别示意砌池预览、铺路、提水和装饰。

```ts
import {constructionPreview, bucketPreview, roadWork} from '../../src/domain/coast';

const plan = constructionPreview(session.view, tile); // 净增席位是 plan.seats - plan.previous
const protectedShore = plan?.pool?.busy; // 可以预估，等回站后再砌
const road = roadWork(session.view, tile); // road?.remaining 是金点，road?.clear 为待拆填的地格
const quote = bucketPreview(session.view, tile); // 取水或倒水的实际升数是 quote?.liters
if (quote?.intent === 'pour') console.log(quote.left, quote.short); // 桶余和距入浴线还差几升
if (tool === 'lamp' && session.decorationError(tile) === undefined) {
  session.perform({tool:'lamp', tile, decoration:'pine', turn:1}, mode !== 'map');
}
```

原 `proposedSeats` 仍可查当前允许建造时的预计总席位，受保护时为空。`bucketIntent` 仍可查操作方向。新查询也不会写入日志，最终指令必须经 `session.perform` 检查。现场操作示例见[指南](../coast.md)。

[露天配置](../../data/coast.json) 管网格、列车、席位、片区、赏钱和记录条数。[平衡表](../../data/balance.json) 管候客上限、浴资、时长与水质。新岛形改了格号，经营指令的结果也已变化。海岸存档用 `bor-onsen-coast-v3`，指定地图时追加 `-<seed>`。v1 和两个工作区的 v2 档原样保留，均不能在 v3 直接续玩。只重放版本为 3 且 `bucketCapacity` 与地图相符的日志，随命令重建心愿、泡位、动态和账单。

## 复验

运行 `npm test -- src/domain src/application`。下列示例用地图 1 独立新档，要复现固定时间，先在第 0 分钟暂停，完成建造后再走时。岛上有 284 个主格，约 390.82 平方米。括号中是父面与角序号，方向要看共边关系。

- **探泉和铺路**　在 (69,1) 试挖会烫手。回填后在泉眼 (69,0) 挖四铲、砌池。若试挖过梯前 (20,3)，先回填。站台到梯前的路线如下，漏铺 (46,2) 可测断路候客。

  `(59,0) → (59,2) → (30,1) → (46,2) → (46,1) → (46,0) → (36,3) → (2,0) → (2,1) → (2,2) → (26,1) → (20,0) → (20,3)`

- **首单**　单格泉池最低 290 升，满池 483 升。铺齐上述路线，泉池每分钟自注 12 升。第 25 分钟有 300 升，首客动身。第 38 分钟入水，第 41 分钟满池、溢出 9 升，第 46 分钟收 21 文。
- **远池**　最大单格容量 996 升，桶容量 500 升。(10,0) 最低 517 升，第二桶倒入 360 升即满，余 140 升。若倒完第一桶就扩入 (10,1)，仍有 500 升。累计三桶达到 1,100 升门槛，四桶装满 1,831 升，余 169 升。扩建前给 (10,1) 留空。
- **共浴**　泉池扩入 (69,1) 仍为一席，再砌入 (69,2) 成两席，最低 924 升、满池 1,538 升。按同一路线铺路。第 93 分钟两人共浴，第 99 分钟收 18 文，第 101 分钟收 21 文。第 123 分钟第四单留下污物，第五位到梯前停下，刷净后自行下水。

- **独立试玩**　`?preview=first` 可从站台走到第一笔 21 文。若手动用桶补满泉池，客人可能提前入浴，勿沿用仅靠自注的分钟数。`?preview=water` 用[双池场景](../../src/app/coastWaterScene.ts)搭出左侧双席木梯池和右侧单席石阶池。右池 714 升，左池 1,366 升。先送右边两桶，余 286 升全部交左池，左池仍需 535 升才能接客。
- **庭院和回站**　`?preview=camera` 用[试镜场景](../../src/app/coastCameraScene.ts)摆好 20 件装饰，建造中心移动，同一座双席池变为繁华大池。暂停迎客后继续走时，前两笔 18、24 文，共 42 文。此时无人占座，池内无人，仍有人在回程。刷洗成功，拆池被拒。待两位都回站再按拆填，首次只会提示二次确认。

另测发车后补路、同刻两单、片区变化、非法装饰与读档。浏览器流程见[露天回归](../../tests/browser/coast.spec.ts)。
