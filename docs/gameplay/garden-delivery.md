# 潮见岛 · 庭院与灵客美术交付

新做、替换或导出前先读[美术制作与验收规范](../art-assets/standard.md)，按[资产指南](../art-assets/guide.md)登记与复验。

[制作单](outdoor-art.md) · [装饰目录](../../src/domain/decorations.ts) · [渲染注册表](../../src/adapters/renderer/garden/index.ts)

五类、十一件可摆放装饰均已接入烘焙低模。造型沿用本项目原有设计，庭园自然景观和器物分别由美术组制作，再由植被、布景、家具三个分组重拓和投射。B03 梨灯在游戏内显示为石灯，G10 纸灯是另一件。来客暂用苔灵，独立于装饰目录。版本与来源见[本次交接](../art-assets/garden-handoff.md)和[资产索引](../art-assets/README.md)。

## 庭院交付表

下表按单件游戏 GLB 的完整场景计三角面。高度为网格最高点的局部 Y 值，单位米，地表基准为 −0.04 米。B03 另按实际庭院比例说明。面数和贴图取自[游戏预算表](../art-assets/budget.json)。

| 类别 | 名称与存档标识 | 资产与加载标识 | 最高点 | 三角面 | 画面核对点 |
| --- | --- | --- | ---: | ---: | --- |
| 植栽 | 翠竹 `bamboo` | G03 · `g03` | 1.78 | 460 | 四竿高低错落，竹节随竿倾斜 |
| 植栽 | 海松 `pine` | G01 · `g01` | 1.82 | 550 | 根脚外露，偏冠向外伸展 |
| 植栽 | 绣球花 `hydrangea` | G02 · `g02` | 0.69 | 540 | 三簇蓝紫花球，下层阔叶 |
| 石景 | 苔石组 `rockery` | G04 · `g04` | 0.73 | 458 | 主石湿缝、低石覆苔和新芽 |
| 石景 | 手水钵 `basin` | G05 · `g05` | 0.76 | 474 | 竹管、石沿、浅水和木勺 |
| 休憩 | 木长凳 `bench` | G06 · `g06` | 0.51 | 180 | 杉木板、横撑和叠放浴巾 |
| 休憩 | 朱伞 `parasol` | G07 · `g07` | 1.85 | 392 | 十六瓣起伏的伞面、伞骨、金饰和流苏 |
| 围合 | 竹篱 `fence` | G08 · `g08` | 0.895 | 356 | 立竹、横杆和交叉绳结 |
| 围合 | 汤旗 `banner` | G09 · `g09` | 1.81 | 356 | 双面汤纹、深蓝布和错落的底边 |
| 灯火 | 纸灯 `lantern` | G10 · `g10` | 1.44 | 360 | 纸罩肋线、挑杆和红穗 |
| 灯火 | 石灯 `lamp` | B03 · `lamp` | 0.71 倍摆放 | 480 | 石座、木架、灯笼挂点和原有朝向 |

制作源位于[自然景观](../../src/adapters/renderer/garden/nature.ts)与[庭院器物](../../src/adapters/renderer/garden/furniture.ts)，两组共享[局部坐标绘制器](../../src/adapters/renderer/garden/painter.ts)。单格中心为地面原点，Y 向上，正面朝 +Z。移动和转向统一作用于整件物体。竹梢、松冠和伞缘可稍微伸出格边。纸灯用暖色层次模拟灯罩，未添加运行时点光源。手水钵内的水只作陈设，不参与浴池水量。

## 庭院接口

```ts
import {drawDecoration} from './garden';

drawDecoration(batch, kit, 'bench', center.x, center.z, turn * Math.PI / 2);
```

1. 地形和预览调用同一绘制入口。游戏在 `await kit.load()` 后用 `batch.model` 放置 G01–G10，B03 由 `d.model('lamp', -.04, .71, -Math.PI/2)` 设置庭院姿态。调用方统一执行 `build` 和 `clearInstances`。同类装饰共享几何和材质。
2. [注册表](../../src/adapters/renderer/garden/index.ts)把存档标识映射到运行模型。保留 `blocksCamera`、原点和方向。用于采集制作源的上下文不加载 G 组低模，此时调用 `draw` 生成高模。修改制作函数后还要[重烘焙、安装并同步](../art-assets/style-study.md#6从制作源重建交付包)，游戏才会显示新造型。
3. 由 [CoastAssets](../../src/adapters/renderer/coastAssets.ts) 注册模型及统一释放共享资源。单件拆除时保留其他实例使用的几何和材质。增加新品种时，再同步更新领域目录、绘制注册表和测试。

## 苔灵与光环

「灵客」是来客的统称。本轮沿用项目原创的芽冠苔灵，人形灵客留待单独讨论。按[角色与布景规范](../art-assets/standard.md#角色与布景)核对两件资源。

- **B01 苔灵**　[模型 `moss`](../../public/assets/coast/moss-lod1.glb)以足底为原点，正面为 +Z，原高 0.55 米，13,552 个三角面。等比放大 1.41 倍后，本体高约 0.776 米。保留根脚、眼睛、叶冠和露珠的轮廓。
- **B12 光环**　[角色适配器](../../src/adapters/renderer/coastMotion.ts)的 `createMoss(kit, seed, id)` 用 `kit.model('moss')` 创建苔灵，用 `kit.ring` 单独挂光环。光环随苔灵转向和浮动，不计入 B01 的本体尺寸与面数。

按来客编号跟随站台队列、行走路线和实际泡位。以足底为原点，游戏中光环中心约高 0.812 米，`guestHead(id)` 的气泡挂点再高 0.068 米。入浴时足底在当前池水面 `surfaceY` 下约 0.16 米处轻浮。[头顶气泡](../../src/ui/coastVisitors.ts)跟随同一位苔灵，按状态显示心愿、等刷洗或付款。[席位、满意度和收费](outdoor-guests.md)仍由模拟决定。

## 复验

- 执行 `npm test -- tests/coast-assets.test.ts src/adapters/renderer/garden`，核对已安装 GLB、各树种的树根与冠幅、四向变换、共享网格与释放。切换两个画质档检查同一份低模。
- 游戏内分别打开 `?seed=1` 和 `?seed=1&backend=webgl2`，进入庭院工具，按目录逐个旋转和落位。核对预览与成品同向、重载后原地保留、拆除后可重新铺路。
- 观察两只苔灵从站台走到梯前、入浴、付款回站。低头看水面时，眼睛和芽冠应露在水面上，光环与气泡各自跟随，逐客账单与头顶实收一致。用[池畔试镜](camera-research.md#直接比较)补看双客入浴时的遮挡。
