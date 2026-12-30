# AI 协作操作说明

## 接手前

所有聊天和子代理先遵守 [唯一仓库规则](AGENTS.md)。在 PowerShell 中执行以下检查。

```powershell
Set-Location -LiteralPath 'E:\BorNew\onsen-village' -ErrorAction Stop
if ((git rev-parse --show-toplevel) -ne 'E:/BorNew/onsen-village') { throw '请检查 BOR 仓库路径' }
git status --short --branch
```

1. 确认当前分支和正在改动的文件。命令窗口重开后重新指定工作目录。拉取前确认在 `main`、没有未提交的改动且其他人已停手，再由一人运行 `git pull --ff-only origin main`。
2. 阅读 `AGENTS.md`、`README.md`、`docs/architecture.md`、`docs/experience.md`、`docs/flows.md`、`docs/art-direction.md` 和 `data/*.json`。
3. 先约定每个人能改的文件。已有他人改动时原样保留，不替别人暂存、收起或清理。同一文件有多人改动时先分清各自的内容。
4. 使用 Node 22 与 npm。Windows 可从同级 tools 目录选取便携版，使用 npm.cmd。依赖清单变化由 D 组同步锁文件。

**美术任务**　涉及美术资源的所有 agent 必须在生成或改动前阅读[美术资产制作与验收规范](docs/art-assets/standard.md)，按对应类别制作、实拼和验收。分派任务时一并传递规范路径及相关条款。

## 组别边界

- A 模拟：`src/domain/**`、`src/application/**`。纯规则，固定 tick，稳定 seed，无 DOM/Three 依赖。
- B 3D：`src/adapters/renderer/**`、`public/assets/**`。只读快照，负责 Three 场景、材质、池岸、相机和资源释放。
- C HUD/交互：`src/ui/**`、`src/adapters/input/**`。通过 `GameCommandBus` 发命令，通过 `ViewModelPort` 读状态。
- D 工程集成：`src/app/**`、`src/ports/**`、`src/adapters/persistence/**`、`src/content/**`、根构建/CI/测试配置。D 唯一负责合并共享契约、Git 提交和 Pages 发布配置。

## 本地提交

由 D 组集成人在同一目录逐次提交。先用 `git diff` 核对负责的文件，按路径执行 `git add -- <本次文件>`，再用 `git diff --cached --name-only` 和 `git diff --cached --check` 检查。发现混入他人改动先协调，禁止全仓暂存。确认文件只含本次改动后，用 `git commit --only -m "改动说明" -- <本次文件>` 提交。交接时附上 `git log -1 --oneline` 和 `git status --short --branch` 的结果。

本机的 `.git/hooks/pre-commit` 会核对实际工作目录，旧工作树也共用这项检查。如果提交被拦下，保留原文件，在指定目录对照差异，只带回自己负责的改动。不要绕过检查或整目录覆盖。可用 `git hook run pre-commit` 检查当前路径，无需创建提交。这个本地钩子不会随 Git 推送。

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

## 线上复验

确认 Pages 部署的提交与远端 main 一致，再用已安装的 Chrome 打开公开地址。下列命令会在独立浏览器上下文执行纯玩家流程，保留个人存档。

```powershell
$env:BROWSER_CHANNEL = 'chrome'
$env:ONSEN_TEST_URL = 'https://carlos4352.github.io/onsen-village/'
node.exe node_modules/@playwright/test/cli.js test --reporter=line
Remove-Item Env:ONSEN_TEST_URL
```

检查测试目录里的新档与读档截图、铲子和木桶的动作帧、首单结算及俯视建造。默认后端以实际画布配置为准，若回退到 WebGL 2，报告中注明未覆盖 WebGPU。发布验收还需确认静态资源返回 200，浏览器没有异常或失败请求。
