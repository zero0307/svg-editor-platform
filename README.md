# SVG Editor Platform

一个基于 TypeScript / Node.js 的事务式 SVG 编辑平台，从 Phase 1 的单体 CLI 重构为可插件扩展的 monorepo。除命令行编辑器外，还提供 **VSCode 扩展**（Explorer 标记 + 原生 Outline）与 **DSH 工具插件**（SVG 检查、流程图生成）。

**Phase 2 已合入 `main`。** 如需评阅或复现发布版，请使用 [`p2` 标签](https://github.com/zero0307/svg-editor-platform/tree/p2)（提交 `75f2f93`）。发布后更新的[交付报告](https://github.com/zero0307/svg-editor-platform/blob/main/doc/README.md)和[最终指标](https://github.com/zero0307/svg-editor-platform/blob/main/docs/metrics/summary.md)请在 `main` 查看；`p2` 保留发布时的快照。

## 快速开始

```powershell
git clone https://github.com/zero0307/svg-editor-platform.git
cd svg-editor-platform
git switch --detach p2            # 检出 Phase 2 发布版

node -v                           # 需要 >= 22，推荐 Node 24 LTS
npm ci
npm run build
```

> 不用 Git 也可以[下载 `p2` 源码 ZIP](https://github.com/zero0307/svg-editor-platform/archive/refs/tags/p2.zip)。解压后进入项目目录，跳过 Git 命令，从 `node -v` 开始。

构建完成后，可选择下面任一方式使用。

## 方式一：VSCode 扩展（浏览与定位）

`apps/vscode-svg` 提供两个能力：

- Explorer 中给普通 `.svg` 文件加 `[]` 徽标，目录与非 SVG 文件不显示
- 原生 Outline 显示根/容器/叶子元素，点击跳转到开始标签，编辑后自动刷新

![Explorer 中的 SVG 标记](doc/evidence/vscode/badge.png)

![原生 Outline 与点击定位](doc/evidence/vscode/outline.png)

安装：

```powershell
# 首次使用（新克隆）：安装依赖并构建内部包
npm ci
npm run build:packages

# 打包并安装扩展
npm run package:vscode
code --install-extension apps/vscode-svg/dist/svgframe.vscode-svg.vsix
```

> 如果已经执行过根目录的 `npm ci && npm run build`，可跳过前两步；只装了根依赖但没构建内部包时，`tsc` 会因找不到 `@svgframe/svg-xml` 的 `dist` 而失败。

安装后执行 `Developer: Reload Window`。需要 VSCode ≥ 1.143。

禁用/卸载：

```powershell
code --disable-extension svgframe.vscode-svg    # 之后 Reload Window
code --uninstall-extension svgframe.vscode-svg  # 之后 Reload Window
```

也可以在 Extensions 面板搜索 `SVGFrame SVG` 进行 Disable / Uninstall。

## 方式二：命令行编辑器（CLI）

```powershell
npm run cli
```

```text
svg> init 400 300
canvas 400x300 created
svg> create box n1 120 100 160 60 "开始"
box#n1 created (g#n1 + rect#n1-rect + text#n1-label)
svg> create rect r 10 10 20 20 red
rect#r created
svg> tree
svg (400x300) *
├── g#n1 (box) *
│   ├── rect#n1-rect  x=120 y=110 w=160 h=60 fill=#4a90d9 *
│   └── text#n1-label  (140,145) "开始" *
└── rect#r  x=10 y=10 w=20 h=20 fill=red *
svg> stats
rect: 2  text: 1  (total 3, containers 1)
svg> save artifacts/demo.svg
saved to artifacts/demo.svg (4 elements)
svg> exit
```

- `(box)` 来自 `shape-box` 插件，行尾 `*` 来自 `tree-modified` 插件
- `stats`、`dir` 是独立命令插件
- 输入 `exit` 退出；也可用 `Ctrl+Z`+回车（Windows）或 `Ctrl+D`

脚本模式：

```powershell
node apps/cli/dist/main.js --script examples/transforms.commands
```

## 插件系统：A/B 两种装配

|           | A 代码装配（默认）                          | B 配置装配                                                |
| --------- | ------------------------------------------- | --------------------------------------------------------- |
| 启动      | `npm run cli`                               | `node apps/cli/dist/main.js --config plugins.config.json` |
| 插件来源  | `apps/cli/src/main.ts` 的 `embeddedPlugins` | `plugins.config.json`                                     |
| 增删/禁用 | 改代码 + 重新构建                           | `plugin` 管理命令                                         |
| 用途      | 证明只改一个组合根即可接入插件              | 证明纯配置装配、可运维                                    |

插件管理命令（只作用于 B 配置）：

```powershell
node apps/cli/dist/main.js plugin list
node apps/cli/dist/main.js plugin install @svgframe/command-stats
node apps/cli/dist/main.js plugin disable @svgframe/command-stats
node apps/cli/dist/main.js plugin enable  @svgframe/command-stats
node apps/cli/dist/main.js plugin uninstall @svgframe/command-stats
node apps/cli/dist/main.js --config plugins.config.json
```

完整说明（含 VSCode 扩展与 CLI 插件的区别、状态机、错误码）见 [插件安装与管理手册](doc/guide/plugin-management.md)。

## 项目结构

```text
packages/
  core/        领域抽象、四扩展点、候选文档事务、树展示与事件
  svg-xml/     中立 XML 语法层（Outline）与严格 SVG codec
  host/        插件加载事务、文件与目录适配器
  builtins/    Phase 1 的六种图形与命令，经统一安装器加载
apps/
  cli/         REPL、命令分发、A/B 组合根
  vscode-svg/  文件标记、Outline、VSIX 打包
  dsh-plugin/  svg_inspect 与 svg_create_flowchart 工具
  dsh-flowchart-proofreader/  流程图审阅辅助（独立 DSH bundle）
plugins/
  command-stats/  command-dir/  shape-box/  tree-modified/
test/          根回归、基线回放、组合根与插件集成测试
doc/           报告、架构、ADR、验收证据、记录
docs/metrics/  Git 历史指标（脚本生成）
scripts/       baseline / metrics / assembly / 检查脚本
```

## 测试与检查

```powershell
npm test              # 根测试 137 项（Phase 1 回归 + 基线 + 框架 + 组合根/插件集成）
npm run test:packages # 各包与插件测试 315 项
npm run check         # 格式 + 文档链接 + 上述测试 + 架构边界检查
npm run verify:visual # 离线渲染对比
```

单包测试示例：`npm test -w @svgframe/core`。

## 文档导航

| 文档                                                              | 内容                                           |
| ----------------------------------------------------------------- | ---------------------------------------------- |
| [报告入口](doc/README.md)                                         | Phase 2 交付总览、需求状态、证据索引、文档地图 |
| [架构与接口](doc/architecture.md)                                 | 包划分、依赖规则、四扩展点、事务与加载流程     |
| [验收矩阵](doc/quality/acceptance.md)                             | 35 个需求 ID 的逐条状态与证据                  |
| [发布清单](doc/quality/release-checklist.md)                      | 候选 SHA、复跑命令、`p2` 发布步骤              |
| [插件安装与管理](doc/guide/plugin-management.md)                  | VSCode 扩展与 CLI 插件的安装/启用/禁用/卸载    |
| [VSCode 扩展](doc/guide/vscode.md) / [DSH 插件](doc/guide/dsh.md) | 两个宿主的实现、验证与限制                     |
| [ADR 索引](doc/adr/README.md)                                     | 架构决策记录                                   |
| [证据索引](doc/quality/evidence-index.md)                         | 框架冻结、A/B 回放、VSCode/DSH 与发布证据      |
| [开发任务](doc/tasks/index.md)                                    | 22 个节点的范围、依赖与定义                    |
| [贡献规范](CONTRIBUTING.md) / [AI 约束](AGENTS.md)                | 分支、提交、评审与协作规则                     |
| [项目操作整理](doc/guide/operations.md)                           | 环境、运行、测试、常见问题                     |
| [开发日志](doc/records/2026-11-25-development-log.md)             | 逐节点提交与合并记录                           |

## 状态与已知限制

- **已完成**：22/22 节点；四扩展点、插件加载回滚、候选文档事务、A/B 双装配、四个独立插件、VSCode 扩展、DSH 工具
- **发布复核**：已核对远端 `main` 和 `p2` 标签，并按发布提交重算指标；未单独核验评阅账号权限。见[发布清单](doc/quality/release-checklist.md)。
- **DSH**：已记录安装、加载和卸载验证，并保留[只读流程图审阅的实测记录](doc/evidence/dsh/proofreader/live-verification.json)。该实测对应记录所列提交，不代表所有 DSH 功能都在 `p2` 上复跑。
- **验证范围**：根测试和工作区测试的计数来自候选阶段的验收记录。发布后复核了指标和远端引用，未复跑全平台测试。
