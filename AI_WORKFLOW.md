# AI 协作操作说明

## 接手前

**当前只做潮见岛。** 先核对本地 `main` 的[开发范围](AGENTS.md#当前只开发潮见岛)。叠翠岛暂停开发。旧工作树里如果还有方格地形、切角、换岛或双岛验收任务，保留已有改动，暂不继续，也不混入潮见岛的提交。

所有聊天和子代理共用[一份本地仓库](AGENTS.md)。直接在主目录工作或使用它登记的工作树都可以。在当前任务目录执行以下 PowerShell 检查。

```powershell
$common = git rev-parse --path-format=absolute --git-common-dir
if ($LASTEXITCODE -ne 0 -or !$common -or (Split-Path $common -Leaf) -ne '.git') { throw '请从已确认的本机主仓库或关联工作树运行' }
$main = Split-Path $common -Parent
if ((git -C $main remote get-url origin) -notmatch '[:/]Carlos4352/onsen-village(\.git)?$') { throw '请核对 BOR 仓库，勿另行克隆' }
git rev-parse --show-toplevel
git worktree list
git status --short --branch
```

1. 确认当前目录和分支属于本次任务。先看 `git -C $main status --short --branch`，确认主目录在 `main`、干净且无人写入，再按需执行 `git -C $main pull --ff-only origin main`。遇到分歧先核对新增提交。
2. 并行工作可直接用已登记的任务工作树。需要新建时从最新的**本地** `main` 起步，例如 `git -C $main worktree add -b feature/tea (Join-Path (Split-Path $main -Parent) tea) main`。示例中的分支和路径换成本次任务的名字。切到该目录，重做上面的检查。每条命令都指定本次目录。
3. 阅读 `AGENTS.md`、`README.md`、`docs/architecture.md`、`docs/experience.md`、`docs/flows.md`、`docs/art-direction.md` 和 `data/*.json`。旧分支上的协作说明可能过期，仓库规则以本地主目录为准。
4. 先约定每个人能改的文件。已有他人改动时原样保留，不替别人暂存、收起或清理。同一文件有多人改动时先分清各自的内容。
5. 使用 Node 22 与 npm。Windows 可从同级 tools 目录选取便携版，使用 npm.cmd。依赖清单变化由 D 组同步锁文件。

**美术任务**　涉及美术资源的所有 agent 必须在生成或改动前阅读[美术资产制作与验收规范](docs/art-assets/standard.md)，按对应类别制作、实拼和验收。分派任务时一并传递规范路径及相关条款。

## 组别边界

- A 模拟：`src/domain/**`、`src/application/**`。纯规则，固定 tick，稳定 seed，无 DOM/Three 依赖。
- B 3D：`src/adapters/renderer/**`、`public/assets/**`。只读快照，负责 Three 场景、材质、池岸、相机和资源释放。
- C HUD/交互：`src/ui/**`、`src/adapters/input/**`。通过 `GameCommandBus` 发命令，通过 `ViewModelPort` 读状态。
- D 工程集成：`src/app/**`、`src/ports/**`、`src/adapters/persistence/**`、`src/content/**`、根构建/CI/测试配置。各组可在自己的分支提交，D 统一负责合并共享契约、集成到 `main` 和 Pages 发布配置。

## 本地提交

1. 在负责的工作树核对 `git diff`，按路径 `git add -- <本次文件>`，再用 `git diff --cached --name-only` 和 `git diff --cached --check` 检查。确认只含本次改动再提交。同一工作树里有别人的改动时，先协调，不能全仓暂存。
2. 分支验证通过后，集成人在本机已确认的 `onsen-village` 主目录确认当前分支为 `main` 且工作区干净。核对 `git log --oneline main..<任务分支>` 和 `git diff --stat main...<任务分支>`，再执行 `git merge --no-ff <任务分支>`。冲突按内容逐处合并，保留双方有效改动。在 `main` 直接完成的任务无需再合并。
3. 在主目录复验。用 `git merge-base --is-ancestor <任务提交号> main` 确认返回 0，交接分支提交号、主线提交号、验证和未覆盖项。未经确认不要删除旧工作树或分支。

如果已安装，本机的 `.git/hooks/pre-commit` 允许主目录和同一仓库下已登记的工作树。用 `git hook run pre-commit` 检查当前路径，无需创建提交。这个本地钩子不会随 Git 推送。

## 验证命令

本机 Windows 上，截图和浏览器测试一律在独立的后台桌面里运行。不要动用户鼠标、窗口、系统缩放和分辨率。只开 Chrome 的无头模式还不够，锁定指针的用例也要隔离。把这条规则带给参与测试的子代理。

下面的 `scripts/test-background.py` 只用 Python 3 标准库。它创建一次性的后台桌面，检查运行位置，再在里面启动无头浏览器。没有切换到该桌面的操作。测试结束后释放桌面。Windows 优先用用户目录下的 `.codex/pointer-guard/run.cjs`。该文件缺失时，仅单测 `tests/browser/workshop.spec.ts` 或 `--album` 可使用随仓库提供的 `scripts/guard-workshop.mjs`。两种方式都会为临时浏览器上下文注入模拟指针锁，并在空白页验证。缺少保护或隔离失败时停止画面测试，不把模拟结果计为原生锁鼠验收。


```powershell
$runtimeDir = (Get-ChildItem ..\tools -Directory -Filter 'node-v22*' | Select-Object -First 1).FullName
if ($runtimeDir) { $env:Path = $runtimeDir + ';' + $env:Path }
$env:BROWSER_CHANNEL = 'chrome'
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
python -X utf8 scripts/test-background.py
npm.cmd run dev
```

只测池畔手作可以用 `python -X utf8 scripts/test-background.py tests/browser/workshop.spec.ts`。图册生成后用 `python -X utf8 scripts/test-background.py --album` 断网复验。不同页面大小在浏览器内部模拟，虚拟屏幕固定为 1366×768。

手动工作流 `lockfile.yml` 生成名为 `npm-lock` 的制品并运行安装、测试和构建。用 `gh run download <运行编号> --name npm-lock --dir <空目录>` 取回，核对 package.json 后运行 npm ci。手动发布工作流 `pages.yml` 仅用于通过验收的版本。提交时按路径列出变动、测试结果及未覆盖的场景。

## 线上复验

确认 Pages 部署的提交与远端 main 一致，再用已安装的 Chrome 打开公开地址。下列命令会在独立浏览器上下文执行纯玩家流程，保留个人存档。

```powershell
$env:BROWSER_CHANNEL = 'chrome'
$env:ONSEN_TEST_URL = 'https://carlos4352.github.io/onsen-village/'
python -X utf8 scripts/test-background.py
Remove-Item Env:ONSEN_TEST_URL
```

检查测试目录里的新档与读档截图、铲子和木桶的动作帧、首单结算及俯视建造。默认后端以实际画布配置为准，若回退到 WebGL 2，报告中注明未覆盖 WebGPU。发布验收还需确认静态资源返回 200，浏览器没有异常或失败请求。
