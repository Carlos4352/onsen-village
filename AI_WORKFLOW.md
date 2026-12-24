# AI 协作操作说明

## 接手前

1. 确认当前目录是 `onsen-village` 仓库根目录，只在自己分配的模块路径工作。
2. 阅读 `AGENTS.md`、`README.md`、`docs/architecture.md`、`docs/experience.md`、`docs/flows.md`、`docs/art-direction.md` 和四个 `data/*.json`。
3. 先检查 `git status --short --branch`。不要清理、覆盖或暂存别组的文件；共享接口改动先协调。
4. 使用 Node 22 与 npm。Windows 可从同级 tools 目录选取便携版，使用 npm.cmd。依赖清单变化由 D 组同步锁文件。

## 组别边界

- A 模拟：`src/domain/**`、`src/application/**`。纯规则，固定 tick，稳定 seed，无 DOM/Three 依赖。
- B 3D：`src/adapters/renderer/**`、`public/assets/**`。只读快照，负责 Three 场景、材质、池岸、相机和资源释放。
- C HUD/交互：`src/ui/**`、`src/adapters/input/**`。通过 `GameCommandBus` 发命令，通过 `ViewModelPort` 读状态。
- D 工程集成：`src/app/**`、`src/ports/**`、`src/adapters/persistence/**`、`src/content/**`、根构建/CI/测试配置。D 唯一负责合并共享契约、Git 提交和 Pages 发布配置。

## 验证命令

```powershell
$runtimeDir = (Get-ChildItem ..\tools -Directory -Filter 'node-v22*' | Select-Object -First 1).FullName
if ($runtimeDir) { $env:Path = $runtimeDir + ';' + $env:Path }
$env:BROWSER_CHANNEL = 'chrome'
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:e2e
npm.cmd run dev
```

手动工作流 `lockfile.yml` 生成名为 `npm-lock` 的制品并运行安装、测试和构建。用 `gh run download <运行编号> --name npm-lock --dir <空目录>` 取回，核对 package.json 后运行 npm ci。手动发布工作流 `pages.yml` 仅用于通过验收的版本。提交时按路径列出变动、测试结果及未覆盖的场景。
