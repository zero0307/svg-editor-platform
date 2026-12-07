# 开发与协作规范

本文是团队已采用的 Phase 2 开发规范。仓库已继承 Phase 1 历史并开始维护；CI、分支保护与合并策略按 [GitHub协作配置](doc/process/github-operations.md) 维护；人员映射由成员认领后补充。架构以 [架构方案](doc/architecture.md) 为准，验证方式以 [验收计划](doc/quality/acceptance.md) 为准；接口或行为变化先更新对应设计，再与代码一并提交。

## 仓库与历史

团队已创建新开发仓库 [`zero0307/svg-editor-platform`](https://github.com/zero0307/svg-editor-platform)。已从 `zero0307/svg-editor-cli` 的完整 Git 历史和全部标签继续开发，保留原作者与提交记录，不改写 `final` 及其祖先。初始化过程见 [记录](doc/archive/phase1/initialization.md)。

Phase 2 明确要求“远程仓库（同一个）”。默认路径是：新仓库用于团队日常协作，最终把同一组提交和 `p2` 同步到原仓库提交课程。若教师明确接受新仓库作为正式提交仓库，再调整交付地址；仅新建仓库不能自动满足这项要求。

在正式开发克隆中，建议将原仓库命名为 `upstream`、新仓库命名为 `origin`，首次推送前记录两个远程地址。只推明确的分支和标签，避免用 `git push --mirror` 覆盖远程引用。推送 `final` 前确认新仓库若已有同名标签，其目标与原仓库一致。

基线记录包括原仓库 URL、`git rev-parse 'final^{commit}'` 的结果、`package-lock.json`、运行环境与实际检查结果。`final` 是带注释标签，直接 `git rev-parse final` 得到标签对象，不能替代提交 SHA。

- `final`：Phase 1 的永久基线，禁止移动、删除或复用。
- `p2`：全部验收完成后，在正式交付提交上创建；创建后不移动。
- VSCode 完成、框架可扩展、命令完成、box 接入、标签完成等中间节点用普通 commit，不打阶段标签。
- A/B 演示引用使用分支，并在文档记录完整 SHA；不额外建立过程标签。

## 分支与提交

采用 `main` 加短期任务分支。`main` 始终可构建、可运行，合并进入前通过相关检查。不设长期 `develop`，不按人建立永久分支。

| 类型     | 示例                                       | 用途                          |
| -------- | ------------------------------------------ | ----------------------------- |
| 功能     | `feat/023-plugin-dir`                      | 一个可独立验收的功能          |
| 修复     | `fix/041-set-rollback`                     | 修复明确缺陷                  |
| 测试     | `test/036-loader-failures`                 | 增补独立验证能力              |
| 文档     | `docs/012-attribute-contract`              | ADR、报告或操作说明           |
| 工程     | `chore/008-workspaces`                     | 构建、依赖或检查工具          |
| 演示证据 | `evidence/box-code`、`evidence/box-config` | 保留第 6 节新增插件的差异证明 |

分支中的编号对应 GitHub Issue。每个分支只解决一个任务；通常在一至三个工作日内合并，跨模块的大任务先拆分契约、通用能力、插件和验证。更新个人分支可 rebase，但协作分支和证据分支不得随意改写；禁止 force push 到 `main`。

提交采用 `type(scope): 具体变化`，例如 `feat(loader): rollback staged registrations on activation failure`。类型使用 `feat`、`fix`、`refactor`、`test`、`docs`、`chore`。中文说明也可，保持同一任务内风格一致。

一次提交应完成可说明、可验证的变化。不要把全仓格式化、架构迁移、插件接入和报告混在一个提交。必要的格式调整应提前独立提交，避免污染插件接入的差异证据。

PR 默认采用 **Create a merge commit** 合并，保留分步提交；不使用 squash 丢失课程过程与关键接入提交。主分支不要求线性历史。空仓库导入时的规范初始化提交直接追加到 main，属于一次性引导步骤；后续工作按本规范走 PR。不得同时配置“仅允许 squash”或“必须线性历史”。普通功能分支合并后可删除，`evidence/*` 分支保留到课程验收结束，不开启无差别自动删分支。

## 新插件的 A/B 接入证据

第 6 节检验的是接入那次提交 `C` 与它的父提交，不能只展示最终架构图，也不能以 PR 合并提交替代接入提交。

1. 先将四个扩展点、宿主加载器、事务机制、默认内置能力、A/B 启动入口、通用检查脚本及固定验收输入全部完成，并提交到共同框架基线 `F`。
2. 冻结会话、SVG 输入和固定目录 fixture。需要通用能力时先回到框架阶段补齐并重新确定 `F`，不要在插件接入提交中补内核功能。
3. 从同一个 `F` 建立 `evidence/box-code` 与 `evidence/box-config`。在 A 中提交 `C_A`，在 B 中提交 `C_B`；二者新增相同插件实现，插件配置、顺序和 options 一致。
4. A 的运行逻辑变化只允许新增插件及修改一个顶层组合根文件；B 只允许新增插件、修改配置，不修改既有运行源码。允许必要测试、文档、依赖元数据和锁文件变化，但逐项解释。
5. 保存 `F`、`C_A`、`C_B` 的完整 SHA、`git diff --name-status C^ C`、内核与既有插件零变化的检查结果，以及 A/B 输出比较结果。保存位置使用验收计划定义的证据目录。
6. 证明完成后才把实现集成到 `main`；记录仍指向原始 `C_A`、`C_B`，不指向后续合并提交。保留分支和引用，使新克隆能检出证据。

`git diff` 的内核和既有插件路径必须真实存在，新插件目录必须从检查中排除。不存在路径返回空输出不构成证明。除 box 外，`dir` 和新增标签接入也应在 PR 中附相关内核零改动证据；若影响差异范围，接入前先完成通用装配能力。

## 按板块认领与集成

团队共六人，以项目板块拆分工作，不按人绑定永久角色。一个板块可以由多人协作，一人也可以在不同时段认领多个板块。每个 Issue 指定一位当前负责人和一位评审人；板块负责人负责交付与接口协调，并不限制其他成员修改代码。

板块和目录的唯一清单见 [板块与开发顺序](doc/process/roadmap.md#板块边界)：F 框架、C 命令、B box属性、T 修改标签、V VSCode、D DSH、Q 集成质量。core/host/XML 可以作为 F 内部的任务线，不另设一套板块划分。公共接口由框架板块与实际调用方共同评审；事务、loader和历史行为由集成质量复核。

VSCode 和 dsh 可在 CLI 接口设计阶段独立推进。dsh 的实现深度与教师要求确认后排入里程碑，不把第三部分默认当作可选项。工程与验收属于横向工作，不能让其他板块把测试和文档全部转交给某一位成员。

按“契约先合并、模块各自开发、按依赖顺序集成”推进。接口冻结后，插件使用公开接口和测试替身独立开发；依赖方未完成时使用约定的测试替身，不复制对方实现。插件发现缺少通用能力，应提出独立框架 Issue，不得临时穿透私有模块或在内核添加插件名称分支。公共文件（根 `package.json`、锁文件、公开导出、注册接口）由对应板块负责人协调修改，减少同时改动造成的冲突。

## Issue 与 PR 的完成条件

Issue 用 [任务模板](.github/ISSUE_TEMPLATE/task.md)，至少包括目标、需求章节、边界、依赖、负责人、评审人和可执行验收条件。任务状态依次为 `Todo → In progress → In review → Done`；受阻时标为 `Blocked` 并写明所需决策，不能以状态代替沟通。一个人通常只同时推进一个主任务。

任务标签：`area:framework`、`area:commands`、`area:box`、`area:tree`、`area:vscode`、`area:dsh`、`area:quality`；`type:feature`、`type:test`、`type:docs`、`type:setup`；`priority:p0`、`priority:p1`、`priority:p2`。优先级 P0 用于阻塞主线或破坏状态的缺陷，不给所有任务都标最高优先级。

PR 用 [PR 模板](.github/pull_request_template.md)。至少一位非作者评审；公开接口、历史回滚、插件加载器等改动由内核或宿主板块的相关负责人复核。自测证据应含实际命令和结果；未执行的检查明确写“未执行”及原因，不能把预期结果写成通过。

合并前满足：

- 目标与范围清楚，关联 Issue，未夹带无关重构。
- 相关检查通过；接口变化、故障路径和状态不变等要求有对应测试。
- 依赖方向符合架构规则，插件只使用内核公开接口。
- 文档、ADR、追踪矩阵与示例跟随行为变化更新。
- 若为插件接入，附差异范围和 A/B 注册/行为一致性证据。
- 评审意见已处理或形成双方明确接受的后续 Issue。

## 编码与本地检查

沿用项目现有 TypeScript strict、ESM、类与多态、一类一文件、字段封装要求。命令与图形通过注册表扩展；不得把插件名硬编码进内核、加载器或渲染器。构造对象与连接依赖放在组合根，领域层不直接依赖 Node 文件系统或 VSCode API。

先保留现有 npm、TypeScript、Prettier、`node:test` 和 XML 依赖，以锁文件为准；迁移工作区时单独提交构建变化，不同时更换测试框架。新增依赖说明它解决的问题、使用范围及是否进入运行时。安装变更同时提交 `package.json` 与锁文件，不提交 `node_modules`、构建产物、访问令牌或本地凭据。

原仓库已有的 `npm run check`、`npm test`、`npm run verify:visual` 保留原名与语义。工程任务已建立工作区入口：`npm run build:packages`（按 TypeScript 项目引用构建库包与 CLI）、`npm run test:packages`（构建后运行全部 workspace 测试）、单包 `npm test -w <包名>`；根 `npm run check` 已包含格式、文档、根测试（92 项，含 6 项基线）、包构建/测试和包边界检查。`npm run cli` 现在运行 `apps/cli/dist/main.js`，组合根 A/B 与 `--config` 约定见 [ADR-0006](doc/adr/0006-cli-pluginization-and-composition-roots.md)；命令与包布局见 [ADR-0007](doc/adr/0007-workspaces-and-package-boundaries.md) 与 [文件组织规范](doc/process/repository-layout.md#工作区phase-2)。每次改动先跑相关测试，再执行合并要求的全量检查；不为低影响文案变更重复生成无关视觉证据。

## 文档和 AI 协作记录

`doc/README.md` 是课程报告入口；专题文档维护具体契约，不在多处复制同一段规则。架构图、ADR、验收矩阵和示例使用相对链接互相引用。`doc/` 放报告，课程要求的 `docs/metrics/` 单独放脚本产出的指标，不随意统一为一种目录名。

每个涉及行为或架构的 PR 至少更新一项相关文档；纯内部修复可在 PR 解释为什么无需更新。ADR 使用递增编号和 `Proposed / Accepted / Superseded` 状态，已接受的决策改变时新增 ADR 并交叉引用，不悄悄改写原决策经过。

记录有代表性的 AI 协作即可，无需保存全部聊天：任务与日期、AI 提议、发现的问题、如何核验、最终修正、关联提交或测试。尤其保留一次不正确的依赖方向、输出兼容性、事务边界等建议如何被识别和纠正的证据。提交记录可以说明 AI 协助，但贡献者仍对代码和事实负责。

## GitHub设置与认领入口

任务已按板块建立，入口为 [任务索引](doc/tasks/index.md)。认领、依赖与验收状态以实际Issues为准；仓库中的定义与索引用于复核任务范围，不手抄一份成员状态。

主分支保护、CI、合并策略的来源及维护方法见 [GitHub协作配置](doc/process/github-operations.md)。`CI required`成功、分支更新、讨论解决和非作者批准共同构成合并门槛。只允许merge commit，禁止squash/rebase；不全局自动删除evidence分支。

实际成员GitHub账号和板块认领确定后再填写CODEOWNERS，不把角色名称当作有效账号。现有目录与目标目录见 [文件组织规范](doc/process/repository-layout.md)，功能任务不要顺带移动无关材料。
