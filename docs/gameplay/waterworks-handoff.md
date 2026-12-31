# 潮见岛双会话交接

2026-12-31，两个工作树共同起点为 `a78eb49`。双方已通过 Orca 回信确认下表分工。

| 范围 | 工作树与分支 | 责任 |
|---|---|---|
| 探泉经营 | `E:/BorNew/spring-journey` · `feature/spring-journey` | 探泉新局、前台、浅泉与深泉、寻龙尺研究、原岛入口和存档兼容。由该会话先集成并负责该轮主线发布 |
| 水务经营 | `E:/BorNew/bath-maintenance` · `feature/bath-maintenance` | 管道、泵阀、净水器、手动清池解锁、经营科技树、药圃、调汤、摊位、连廊与来信。沿用已合入的探泉经营基线做后续接入 |

## 先后顺序

1. 探泉会话先交付其经营入口与存档。水务会话保留自己的工作树，不向对方的目录写入，不单独改主目录。
2. 水务会话在自己的工作树合入对方已验收的提交。以新局的 `CoastSurvey.sources`、`CoastSave.surveyMode`、`fieldLook` 和寻龙尺条件为准。保留旧局、独立手动清池与手作练习的入口及存档。
3. 新局使用 `CoastConfig.surveyMode` 和 `CoastView.field`。保留浅泉奖励一点、Y 手动研究寻龙尺，经营购买不花研究点。读 `waterway.sources` 的 `id`、`flowLPerTick` 和 `temperatureC`，`source` 表示浅泉。对每个已开泉眼，每步只产生一份水。桶、管道、井储、池水、沟渠按实际体积扣减，禁止同时执行两份泉流。手作收入、药费与浴票由同一经营账本各记一次。
4. 重跑探泉新旧局、管网、清池、手作、保存重放与隔离的双后端浏览器验收。最后统一刷新美术索引和游玩页，核对单一集成人。

## 首次对照的重叠点

以 `bf39b0d` 与水务草稿比较，有 15 处同路径改动。对方如更新，以交接提交重新计算。

- 新局入口、坐标和交互涉及 `开始游戏.html`、`src/app/coastRuntime.ts`、`src/app/coastField.ts`、`src/application/coastSession.ts`、`src/ui/coastHud.ts`。
- 产水、客流和地形涉及 `src/domain/` 下的 `coast.ts`、`coastWater.ts`、`coastGuests.ts`、`islandWorks.ts`、`terrain.ts`、`watercourse.ts`。合入时逐项检查每步流量、体积、温度、来客和重放。
- 场景涉及 `src/adapters/renderer/coastRenderer.ts` 和 `coastSea.ts`。原接待柜和扩站车厢要同时保留。
- 资产登记合并 `docs/art-assets/entries.ts` 中的条目后，用 `node --experimental-strip-types docs/art-assets/sync.ts` 重新生成 `docs/art-assets/README.md`。

## 首次交接的验证边界

独立水务试局的四项后台浏览器用例已通过，覆盖 WebGPU 和强制 WebGL 2 下的拉管改线、取消、净水、定量泵送、重开存档、调汤、开摊、种植、收信。测试目录为水务工作树的 `test-results/tech-village-2`。其后新增的镜头定位、整地及购地仍在开发，尚未验收。此记录只对应交接前的工作树，不能作为合并后的通过凭据。
