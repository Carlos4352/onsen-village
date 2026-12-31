# 潮见岛 · 泉花与落水

在 1.48 米眼高、64° 视野下，玩家要看清三件事。岩盖上的细涌有多高，开泉后水从哪里涌出，坑里的水已经涨到哪里。**看水势比较流量，看水面与土壁的交线判断存水。** 喷出的水珠只负责表现，水量、温度、取水、溢流和闸门由模拟处理。

## 参考与取舍

| 参考 | 值得观察的做法 | 潮见岛的处理 |
| --- | --- | --- |
| [Ashif Ali 的风格化喷泉分解](https://ashif.artstation.com/projects/yAk1q5) | 把喷流弧线、撞击泡沫、回溅水滴和上升雾气分层处理。 | 温泉从坑底自然冒出。近源的水滴沿速度方向拉长，升高后散成单滴。落点产生回溅和断续波纹。 |
| [Simon Trümpler 的《RiME》水效讲解](https://www.youtube.com/watch?v=ExD_p3hsV80) | 用简洁的轮廓和法线变化塑造风格化瀑布与水纹，另见[作者讲稿](https://simonschreibt.de/gat/stylized-vfx-in-rime-water-edition/)。 | 水滴用浅青色，尾部更透，几何收尖后重算法线。波纹边缘向内收薄，让玩家仍能看见岸线。 |
| [Roblox Creator Hub 的瀑布拆解](https://create.roblox.com/docs/tutorials/use-case-tutorials/vfx/create-waterfalls) | 不同股的水流具有不同速度和长度。泡沫沿水面散开，水雾向上飘。 | 主涌和侧涌错开发射，水滴的角度和高度有变化。水面上保留少量浅色泡沫和三缕热汽。 |
| [Epic 的 Niagara 喷泉示例](https://dev.epicgames.com/documentation/en-us/unreal-engine/lightweight-emitters-quick-start-for-niagara-in-unreal-engine) | 分开设定粒子发射、初速和重力，比较多组喷泉的开销。 | 每眼泉共用一批水滴实例，六处落点合成一个波纹网格。按绝对时间求位置，跳帧或减少动态时仍有完整的轮廓。 |

特效由项目代码生成，复用原有 64 × 64 软边蒸汽贴图生成器。上述材料仅作技术参考，未引入外部模型、贴图或着色器。沿用[美术规范](../../art-assets/standard.md)的通用要求、材质与变形、角色与布景中的水与特效条款。泉口不放环石、喷嘴或固定水盘，地块和池岸可独立更换。

## 玩家看见的变化

| 时机 | 表现 |
| --- | --- |
| 深层岩盖露出 | 从岩缝冒出 0.42 米高涌或 0.093 米低涌。此时没有波圈和泡沫。用错开的发射时间保留高低差，静止时也可比较。 |
| 正式开泉，坑内刚开始积水 | 水珠从坑底涌出。水深超过 1 毫米才在液面画泡沫、落点和回溅，避免土面冒出一圈白边。 |
| 持续出水 | 在当地水面上，32 升／游戏分钟对应约 0.60 米主涌，18 升／游戏分钟对应约 0.45 米。相同流量在水涨、取水或排水时保持相同的相对高度。 |
| 泉眼停止来水 | 关闭这一眼的喷流、泡沫、波纹和热汽。剩下的积水由水面渲染保留。闸门控制排水时，仍按泉眼自身的来水量显示水势。 |

主涌高按 `0.60 × min(1.4, √(流量 / 32))` 米映射，上限 0.84 米用于控制第一人称遮挡。每股水按目标高度 `h` 求初速度 `v = √(2 × 9.81 × h)`，在局部坐标中按 `y = v × t − 4.905 × t²` 飞行。水滴飞行期间方向由发射时刻决定。波纹从上一滴实际着水的位置展开，最迟 0.36 秒收尽。坑壁距离限制横向散布，窄格会收拢水花。

## 复用与复验

[Water](../../../src/adapters/renderer/spring3d/water.ts) 管理泉眼和热汽，[Jet](../../../src/adapters/renderer/spring3d/jet.ts) 更新水珠、回溅、泡沫与波纹。稳定资产编号沿用 `jet`、`mist`、`foam`。

```ts
// 地形重建后，以格号注册。floor 是坑底泉口的世界坐标，clearanceM 是到实际坑壁的安全距离。
const water = new Water(root, wetMaterial)
water.spring(id, floor, surfaceY, flowLPerMinute, clearanceM)

// 每帧使用与水面一致的世界 Y，flowLPerMinute 传入泉量，单位为升／游戏分钟。
water.level(id, surfaceY, flowLPerMinute)
water.tick(reducedMotion ? 0 : timeSeconds)
```

`wetMaterial` 使用支持顶点色的白底材质，由调用方释放。地形或泉口位置改变后先 `water.reset()`，再注册各眼。仅水位或流量变化时复用实例。退出场景调用 `water.dispose()`。岩盖继续调用 `water.jet(spout, height, width)`，不用注册正式泉。

- [单元测试](../../../tests/springJet.test.ts)检查重力、落点、静帧高低差、切换水位、干坑和断流、窄格边界与资源释放。可运行 `npm test -- tests/springJet.test.ts tests/springScenery.test.ts`。
- 在 `/?preview=spring3d&seed=1` 依次揭土、开浅泉、研究寻龙尺并辨认深泉。用 `&backend=webgl2&quality=low` 复查低档。按[后台验收流程](../../../AI_WORKFLOW.md#验证命令)运行浏览器测试。站在坑边观察水涨和取水，确认涌口跟着水面移动。再切俯视检查岸边和操作位置。
- 单泉对照采用地图 1、格 183、1366 × 768、原地形及灯光，给同一个坑设置 0.18 米测试水深，切换 0 与 32 升／游戏分钟。实际 WebGPU 和强制 WebGL 2 低档均增加 5 次绘制、6,318 个三角面。170 个水滴与泡沫实例合为一次绘制，波纹一次，热汽三次。停流后两档的绘制量均回到无泉花时的数值。此项只测单泉增量，整岛帧率须按[架构中的性能场景](../../architecture.md)另验。
