# 四个工位的低模和贴图

玩家拿杯子、转石杵、蘸酱时，移动的都是原来那组物件。这里换掉了杯壁、石钵、刷柄等形状固定的部分。拿刷子举例，刷柄、红绳和刷毛合成一件，沾到酱的刷头另外留着。这样抹到哪一颗团子，哪一颗才变色。

[游戏模型](../../../src/adapters/renderer/workshop/assets/workshop.glb)里有 21 件。按每种各算一件，原来的 109,912 个三角面减到 8,768 个，少了约 92%。四个工位摆齐会用 29 次，含两只杯子、六只原料碟和三只酱碟。按摆放次数算是 137,632 面降到 12,256 面。这个数包含敞口和束口两种药包，实际只显示当前用的那一个。

**只统计这次换掉的部分。** 米团和焦痕、炉火、酱面、茶水、药材、粉末、作物和指示牌仍由程序画。每次操作后，工位也仍然会先生成原模型，再换上低模。这里省了要画的面和网格，生成原件的那段时间还在。

## 美术改哪件

编号沿用[工位美术清单](art.md)。表里的面数按单件算，壶身和壶嘴合起来 988 面，石钵和杵合起来 964 面。

| 编号 | 模型名 | 原面数 → 低模 | 修改时留意 |
|---|---|---:|---|
| WS-02 | TeaDesk | 10,040 → 216 | 茶台多一层木托盘，茶具底部比普通台面高 2.4 厘米 |
| WS-02、HB-01 | Desk | 9,440 → 192 | 烤团子和调汤共用，台面高度保持 0 |
| WS-05 | Dish、JadeDish | 各 1,728 → 360 | 普通碟和选中碟共用外形，碟里能抓走的料单放在 `__DOSE` |
| TE-01 | Hearth | 9,216 → 336 | 壶提起来后，座留在原处 |
| TE-02 | Kettle、Lip | 14,556 → 836，1,208 → 152 | 壶嘴口沿单挂在 `__SPOUT`，出水从这个点算 |
| TE-03 | Cup | 5,800 → 896 | 左右各挂一只，杯内三道刻度在底色图里，茶面留在 `__FILL` |
| DG-01 | Grill | 9,464 → 832 | 炉壳、搁架和网一起换。炭和发光底另外画 |
| DG-02 | Skewer | 2,244 → 168 | 沿竹签长轴翻面，握柄留给翻面操作 |
| DG-04 | Brush | 6,548 → 268 | 拖动 `__BRUSH`，蘸酱时只改 `__BRUSH_TIP` |
| DG-05 | Saucer | 2,784 → 480 | 三只碟共用，酱色、果粒和选中环随操作变 |
| HB-02 | Mortar、Pestle | 1,824 → 640，960 → 324 | `__PESTLE` 和装药的 `__GRIST` 各自转，石钵原地不动 |
| HB-04 | Tester | 1,536 → 336 | 留出杯口，让试香时的漂浮物升上来 |
| HB-06 | Pouch、Bundle | 4,488 → 588，5,680 → 824 | 两个 `__BAG` 分别放敞口和束口，按动画切换 |
| PL-01 | Rails | 2,100 → 156 | 两畦共用的木边和桩，牌面单独翻 |
| PL-01 | BedLeft、BedRight | 各 4,466 → 2 | 两畦土面分开点。土粒起伏进法线图，侧面厚度由木框挡住 |
| PL-06 | Basket | 9,636 → 800 | 提梁和篮口有厚度，竹篾纹理烘进图里，收来的材料另外放 |

## 看模型和复做

本地打开 `本地交付/手作烘焙/手作工位对比.png` 看同一个角度的高模、关掉法线图的低模和成品。`手作工位.blend` 把三组放在同一位置，打开其中一组前先隐藏另外两组。高模副本保留顶点色，导出时去掉了无面积的三角面，实际剩 105,474 面。原始材质和动作保存在四个工位的 [TypeScript 源文件](../../../src/adapters/renderer/workshop/)里。直接改本地分册不会改到游戏。

在项目根目录用 Node 22.16 和现有依赖运行下面两步。需要重建本地分册和对比图时再执行第三步。

```powershell
node --experimental-strip-types art-source/workshop/bake.mjs
node node_modules/vitest/vitest.mjs run src/adapters/renderer/workshop/baked.test.ts
& 'C:\Program Files\Blender Foundation\Blender 4.2\blender.exe' --background --factory-startup --disable-autoexec --python-exit-code 1 --python art-source/workshop/archive.py
```

- [分件表](../../../src/adapters/renderer/workshop/bakedParts.ts)同时供采集和换件使用。换父组名、增删子网格或改动局部轮廓后，一并核对[低模轮廓](../../../art-source/workshop/retopo.mjs)。单改工位的位置、大小或动画，不用重烘。
- [烘焙脚本](../../../art-source/workshop/bake.mjs)按米制局部坐标重建轮廓，展开 UV0，生成 MikkTSpace 切线。每个像素按 2×2 采样，沿低模法线向对应的高模投射，读原色、顶点法线和粗糙度。边缘没投中时，找同一组里朝向相同的最近面补齐。`counts.json` 里的 `direct` 记录直接投中的比例。
- 一份材质共用三张 2048×2048 贴图。`baseColor.png` 是 sRGB 底色，`normal.png` 是线性 OpenGL +Y 切线法线。`orm.png` 为线性数据，红通道全白，绿通道是粗糙度，蓝通道为零。当前按非金属处理，场景光和投影由游戏算。UV 图岛各留 5 像素边，颜色向外扩展。
- [加载器](../../../src/adapters/renderer/workshop/baked.ts)把 GLB 内嵌进离线包。入口调用 `loadWorkshopKit()`，工位建好和更新时用 `kit.apply(root, id)`。`workshopShared` 标记共用资源，离开单个工位时保留。等整个入口关闭，再统一 `kit.dispose()`。
- 按[资产规范](../../art-assets/standard.md)的通用、材质与变形、庭园低模和烘焙、角色与布景、交付与验收条款检查。实包单测覆盖 21 件、29 处挂载、24 个拾取点、切线方向、动作重建和释放。分册对比用 Blender 离线渲染，浏览器画面和整帧性能另看试玩验收。
