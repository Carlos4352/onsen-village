# AI 协作操作说明

## 接手前

1. 确认工作目录为 `H:\BOR玩法验证\onsen-village`，只在自己分配的模块路径工作。
2. 阅读 `AGENTS.md`、`README.md`、`docs/architecture.md`、`docs/experience.md`、`docs/flows.md`、`docs/art-direction.md` 和四个 `data/*.json`。
3. 先检查 `git status --short --branch`。不要清理、覆盖或暂存别组的文件；共享接口改动先协调。
4. 安装 Node.js 22 LTS、npm 后运行 `npm ci`。依赖清单变化必须由 D 组重新生成并提交 lockfile。

## 组别边界

- A 模拟：`src/domain/**`、`src/application/**`。纯规则，固定 tick，稳定 seed，无 DOM/Three 依赖。
- B 3D：`src/adapters/renderer/**`、`public/assets/**`。只读快照，负责 Three 场景、材质、池岸、相机和资源释放。
- C HUD/交互：`src/ui/**`、`src/adapters/input/**`。通过 `GameCommandBus` 发命令，通过 `ViewModelPort` 读状态。
- D 工程集成：`src/app/**`、`src/ports/**`、`src/adapters/persistence/**`、`src/content/**`、根构建/CI/测试配置。D 唯一负责合并共享契约、Git 提交和 Pages 发布配置。

## 验证命令

```powershell
npm ci
npm run typecheck
npm test
npm run build
npm run test:e2e
npm run dev
```

提交前说明自己改了哪些路径、验证命令及结果、未完成或兼容性风险。避免在没有 lockfile 的情况下声称可复现构建。
