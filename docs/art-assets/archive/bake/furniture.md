# G06–G10 家具低模烘焙

## 复现

从项目根目录运行下面的命令。脚本使用 Node 22.15 或更新版本，沿用项目中的 Three.js、MikkTSpace、Playwright 与本机 Chrome。其他 Chromium 路径可通过 `CHROME_PATH` 指定。

```powershell
$guard = Join-Path $HOME '.codex/pointer-guard/run.cjs'
node $guard docs/art-assets/archive/capture.mjs --source
node docs/art-assets/archive/bake/furniture.mjs
node $guard docs/art-assets/archive/bake/furniture-preview.mjs
```

指定编号可以只做一个物件。同机位检查默认用 WebGL 2，可加 `--gpu` 切换到 WebGPU。

```powershell
$guard = Join-Path $HOME '.codex/pointer-guard/run.cjs'
node docs/art-assets/archive/bake/furniture.mjs G07
node $guard docs/art-assets/archive/bake/furniture-preview.mjs G07 --gpu
```

高模取自 `本地交付/庭园源件/G06.glb` 至 `G10.glb`。工具读取已经展开到本地坐标的 GLB。源件重新排列、拆分或合并后，应重新核对每个投射组对应的实体。默认输出为 `本地交付/低模烘焙/G06.glb` 至 `G10.glb`，只覆盖所选成品及其 `furniture/` 辅助文件。安装到游戏由上层工具处理。

## 如何读图

同一件的 `Gxx-compare.png` 左侧为源模型，右侧为从最终 GLB 读回的低模。取景沿用家具分册的水平 27°、俯角 20°，视野按源件实际顶点确定。高低模分帧使用独立阴影图，避免前一件的深度影响下一件。单独预览见 `Gxx-high.png` 和 `Gxx-low.png`。传入地表植栽编号 C01、C02、C03、C14 可只读比对其他组交付的 GLB 并沿用各自分册视角。

| 编号 | 源三角面 | 成品三角面 | 主要保留结构 | 射线直接命中 |
| --- | ---: | ---: | --- | ---: |
| G06 木长凳 | 400 | 180 | 三道座板、侧撑、外展凳脚、双色叠巾 | 99.41% |
| G07 朱伞 | 2,516 | 392 | 双面封闭伞盖、16 个下垂波瓣、伞骨、四束垂饰 | 99.73% |
| G08 竹篱 | 1,568 | 356 | 两根主柱、七根竹管、两道横档、六处交叉绑绳 | 99.92% |
| G09 汤旗 | 1,380 | 356 | 双片布幡、悬挂布环、跨缝的两面蒸汽纹 | 99.98% |
| G10 纸灯 | 1,226 | 360 | 曲面灯纸、漆圈、灯架、纸褶与穗结 | 99.99% |

为保留伞沿的扇贝形轮廓，G07 每瓣在下缘增加一个点并同时接入内外两面，共增加 32 个三角面。小于 1 米的物件近距离观察时，投射的小铜钉、竹节和纸褶仍会比真实凸起更薄。

## 模型与贴图

1. `furniture-source.mjs` 按相接顶点还原源件，把材质常量与线性顶点色相乘。G08 和 G10 的连续曲面在各自的源件里按 54° 邻面阈值做角度加权法线平滑。管口、箍、方木等分开处理。原 GLB 保持不变。
2. `furniture-topology.mjs` 用板条、分段曲面、实体薄壳重新建模。逐件指定投射组，防止把旗杆或相邻竹节投射到其他部件。使用米制、Y 朝上、Z 朝前，与源件使用同一个原点和朝向。几何重构允许局部轮廓近似，极值差记录在 `boundsDeltaMm`。
3. `furniture-project.mjs` 给不同表面分配 UV0，四周各留 4 像素。先打包，再按最终 UV 和法线生成 MikkTSpace 切线。每个像素以 2×2 分布采样，沿投射方向在正负 51 毫米内找最外侧同向源面。未直接命中的点转取同组同向高模三角形的最近点。两种采样都以重心坐标插值高模法线、颜色和材质粗糙度。
4. 切线空间以 `B = cross(N, T) * tangent.w` 重建副切线。源面法线在 T、B、N 上的投影写入 OpenGL +Y 法线 PNG。记录中的 `angularRms` 是已覆盖像素的法线相对平坦切线法线的均方根偏角，单位为度。
5. `furniture.mjs` 生成无外部资源依赖的 glTF 2.0 二进制文件，UV0、TANGENT 及三张 512×512 PNG 均内嵌。底色为 sRGB，法线和 ORM 为线性。G 存源材质粗糙度，R 为全白中性遮蔽，B 为零金属度。没有把光照或伪造凹凸写入纹理。

每件输出独立的 `-report.json`，包括输入 SHA-256、真实三角面数、投射命中、最近点数量、单位法线的切线正交误差、焊接边界和外包围盒偏差。导出前和落盘回读时会检查退化面、成对反向边、UV 范围、切线与内嵌贴图。对照预览的 `-preview.json` 记录按像素估算的轮廓重合度与重叠区通道差。浅色及接近背景的像素可能被排除，需结合原图判断。
