# SVG Editor Platform 报告与文档入口

本仓库从 Phase 1（[zero0307/svg-editor-cli](https://github.com/zero0307/svg-editor-cli)，`final` = `25c263bd…` 附注标签，解引用 `e5621a68…`）的完整历史继续 Phase 2。

Phase 2 已通过 [PR #45](https://github.com/zero0307/svg-editor-platform/pull/45) 合入主分支。发布标签 [p2](https://github.com/zero0307/svg-editor-platform/tree/p2) 指向 `75f2f93`。本报告在发布后补充了[最终指标](../docs/metrics/summary.md)和[发布核对记录](quality/release-checklist.md)。

本文件是报告入口：每一项都指向实际代码、测试、证据或决策，不把计划写成已完成。

## 1. 交付内容

| 交付物      | 位置                             | 说明                                                                                               |
| ----------- | -------------------------------- | -------------------------------------------------------------------------------------------------- |
| CLI 内核    | `packages/core`                  | 公开领域抽象、四扩展点与注册表、候选文档事务、编辑会话、结构策略、树展示与装饰管线、事件与公开端口 |
| XML 适配    | `packages/svg-xml`               | 中立 XML 语法层（供 Outline）与严格 SVG codec（provider 恢复、变换归一化、Phase 1 字节兼容）       |
| 宿主        | `packages/host`                  | 插件加载事务（暂存/清单校验/失败回滚）、文件与目录适配器、`plugins.config.json` 解析/管理          |
| 默认能力    | `packages/builtins`              | Phase 1 六种图形与 20 条默认命令（含 `exit`），经同一 `PluginInstaller` 安装                       |
| 共享工具    | `packages/svg-tools`             | DSH 与 SVG Gogogo 共用的 SVG 检查、流程图生成、校对与场景渲染                                      |
| 可选插件    | `plugins/*`                      | `command-stats`、`command-dir`、`shape-box`、`tree-modified`，各自独立测试、可单独启停             |
| CLI 应用    | `apps/cli`                       | REPL、参数入口、A（代码）/B（配置）组合根、插件管理命令                                            |
| VSCode 扩展 | `apps/vscode-svg`                | SVG 文件 `[]` 标记、原生 Outline、自定义图标、VSIX 打包                                            |
| VSCode 扩展 | `apps/vscode-gogogo`             | 独立扩展 SVG Gogogo：SVG 检查、校对、流程图生成、自然语言绘图                                      |
| DSH 插件    | `apps/dsh-plugin`                | `svg_inspect` / `svg_create_flowchart` 工具与编辑服务适配                                          |
| DSH 辅助    | `apps/dsh-flowchart-proofreader` | 流程图审阅辅助（独立 DSH bundle，供校对课程流程图使用）                                            |
| DSH 绘图    | `apps/dsh-svg-sketch`            | 自然语言 SVG 绘图工具（独立 DSH bundle）                                                           |

Phase 1 归档材料保留在 [phase1-report.md](archive/phase1/phase1-report.md)、[Phase 1 规格](../phase_cli_1.md) 与 [视觉验证](archive/phase1/visual-verification/README.md)。

## 2. 文档地图

| 文档                                                     | 用途                                        |
| -------------------------------------------------------- | ------------------------------------------- |
| [README（根入口）](../README.md)                         | 安装、运行、VSCode 扩展与 CLI 的快速开始    |
| [使用指南](guide/README.md)                              | 安装、运行、排错（VSCode / CLI / DSH）      |
| [质量与验收](quality/README.md)                          | 验收矩阵、证据索引、发布清单                |
| [开发流程](process/README.md)                            | 方案、路线、规范、目录布局                  |
| [Phase 1 归档](archive/phase1/README.md)                 | 旧报告、基线、初始化与提交材料              |
| [架构与接口](architecture.md)                            | 包划分、依赖规则、四扩展点、事务与加载流程  |
| [验收矩阵](quality/acceptance.md)                        | 35 个需求 ID 的逐条状态、证据与真实命令     |
| [插件安装与管理](guide/plugin-management.md)             | VSCode 扩展与 CLI 插件的安装/启用/禁用/卸载 |
| [VSCode 扩展](guide/vscode.md)                           | 标记与 Outline 的实现、真实宿主验证、打包   |
| [DSH 插件](guide/dsh.md)                                 | 固定版本、两个工具、安装与限制              |
| [发布清单](quality/release-checklist.md)                 | 候选 SHA、复跑命令、`p2` 发布步骤           |
| [证据索引](quality/evidence-index.md)                    | 框架冻结、A/B 回放、VSCode/DSH 与发布证据   |
| [ADR 索引](adr/README.md)                                | 架构决策与状态                              |
| [开发任务](tasks/index.md)                               | 22 个节点的范围、依赖与定义                 |
| [项目操作整理](guide/operations.md)                      | 环境、运行、测试、常见问题                  |
| [开发日志](records/2026-11-25-development-log.md)        | 逐节点提交、合并与遗留问题                  |
| [质量收口记录](records/2026-11-25-quality-closeout.md)   | 最终检查、指标与复核结论                    |
| [文件组织规范](process/repository-layout.md)             | 当前目录与目标布局                          |
| [贡献规范](../CONTRIBUTING.md) / [AI 约束](../AGENTS.md) | 分支、提交、评审与协作规则                  |

## 3. 架构与依赖

- 当前架构与依赖规则：[architecture.md](architecture.md)
- 依赖图：[phase1.puml](architecture/phase1.puml)（重构前）、[phase2-proposed.puml](architecture/phase2-proposed.puml)（方案）、[phase2-actual.puml](architecture/phase2-actual.puml)（实际）
- 实际图未渲染 SVG：本机只有 Java 17、没有 PlantUML jar；`.puml` 可用 `java -jar plantuml.jar -tsvg` 渲染（原因见 [architecture.md](architecture.md) 第 3 节）
- 包边界由 `node scripts/check-architecture.mjs` 检查：**12 个 workspace 包、264 个源文件、124 条跨包导入**，0 违规

## 4. 四扩展点

实际文件/函数、每个实现、无可选实现时的缺省行为与违约错误测试：[扩展点清单](evidence/framework/extension-points.md)（2026-12-16 按当前 `main` 复核；历史框架冻结 F 快照见 Git 历史）。

## 5. 两种装配方式（A/B）

- A：`apps/cli/src/main.ts` 显式 import 四个插件并放入 `embeddedPlugins`
- B：同一入口加 `--config plugins.config.json`，由 `packages/host` 的 `PluginLoader` 解析模块，再交给同一个 `PluginInstaller.install`
- 失败文案冻结为：`plugin not found: <module>`、`plugin has no default export: <module>`、`plugin manifest mismatch: <name> (declared: …, registered: …)`、`plugin failed to activate: <name> (<reason>)`、`duplicate registration: <category>/<name>`、`invalid plugin config`；失败插件的暂存注册与订阅全部回滚
- 集成回放三组 A/B 会话逐字节一致；空配置下四组会话匹配 Phase 1 基线。见[集成装配报告](evidence/assembly/README.md)
- 共同基线 `9cf8447` 上分别构建代码装配 `bcdb30f` 与配置装配 `30f02c7`，均通过 30 项插件测试，输出与 SVG 摘要一致。见[box 双装配复核报告](evidence/assembly/verified-box/README.md)

### 5.1 配置文件格式

`plugins.config.json` 是 B 模式唯一需要新增的配置文件：

```json
{
  "plugins": [
    { "module": "@svgframe/command-stats" },
    { "module": "@svgframe/command-dir" },
    { "module": "@svgframe/shape-box" },
    { "module": "@svgframe/tree-modified" }
  ]
}
```

- `plugins` 数组按顺序加载；每项 `module` 必填（相对路径或包名），`options` 可传只读对象，`enabled: false` 会在解析/求值/激活前完全跳过。
- 相对模块路径以配置文件所在目录为基准；包名按该目录对应的运行环境模块解析规则处理，并在支持 `import` 条件的 ESM 包上回退到 CommonJS 解析。
- 插件包通过 `package.json` 的 `svgframe.contributes` 声明贡献名称，例如：

```json
{
  "name": "@svgframe/shape-box",
  "version": "0.0.0",
  "svgframe": {
    "contributes": {
      "shapes": ["box"],
      "attributes": ["box-attributes"],
      "decorators": ["box-type-label"]
    }
  }
}
```

`PluginLoader` 读取配置与模块清单后，交给与 A 模式相同的 `PluginInstaller` 做暂存注册、清单比较、冲突检查和原子发布；不合法配置输出 `invalid plugin config` 并回退默认内置能力。完整安装/管理命令见 [插件安装与管理](guide/plugin-management.md)。

### 5.2 `dir` 的目录访问接口与适配器模式

`dir` 通过公开端口访问文件系统，而不是在插件里直接使用 Node `fs`：

| 角色                | 项目中的对应物                                                             | 职责                                                                                                   |
| ------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Target（目标接口）  | `DirectoryReader`（`packages/core/ports/DirectoryReader.ts`）              | 向查询命令暴露 `cwd()` 与 `list(path)`；条目类型为 `directory`/`file`/`link`/`other`                   |
| Adaptee（被适配者） | Node `process.cwd()` 与 `fs/promises.readdir({ withFileTypes: true })`     | 提供真实工作目录和直接子项                                                                             |
| Adapter（适配器）   | `LocalDirectoryReader`（`packages/host/adapters/LocalDirectoryReader.ts`） | 将 Node 能力适配成 `DirectoryReader`；不排序、不递归、不跟随链接，统一 `cannot read directory: <path>` |
| Client（客户端）    | `DirCommand` / `DirListing`（`plugins/command-dir`）                       | 负责排序、分组、`[DIR]`/`[FILE]`/`[LINK]`/`[OTHER]` 标记、空目录与失败透传                             |

`QueryContext.directories()` 将同一目录端口注入不需要文档的查询命令，A/B 组合根使用同一个 `LocalDirectoryReader`。接口、标记规则与测试分层见 [dir.md](guide/dir.md) 与 [architecture.md](architecture.md) 第 10 节。

### 5.3 VSCode 实践（A.3）要点

- **职责与调用过程**：VSCode 负责 Explorer/原生 Outline 的渲染与回调时机；扩展的 `SvgExtension.activate` 注册 `FileDecorationProvider` 与 `DocumentSymbolProvider`，`deactivate` 释放全部 Disposable；`provideFileDecoration`、`provideDocumentSymbols` 只返回 `FileDecoration` / `DocumentSymbol` 数据。详细过程见 [vscode.md](guide/vscode.md) 第 4 节。
- **文件装饰与经典 Decorator / Adapter**：VSCode 的 `FileDecoration` 是界面附加信息，不是 GoF 经典 Decorator：不包装文件对象、不修改文件名/内容、没有包装链。`SvgFileDecorationProvider` 与 `SvgDocumentSymbolProvider` 更接近端口/适配器：转换宿主 API 与中立判定/符号模型；`SvgSyntaxOutlineMapper` 适配语法节点；纯判定/模型层不 import `vscode`。完整的经典 Decorator/Adapter 对照见 [vscode.md](guide/vscode.md) §5.1。
- **Phase 1 复用评估**：不复用 Phase 1 的严格 SVG 导入器（无源码偏移、补 id、拒绝未知标签），Outline 复用 Phase 2 中立语法层 `parseSvgSyntax`；可编辑领域模型与导入遍历不用于 Outline。截图与真实宿主证据见 [vscode.md](guide/vscode.md) 第 8–11 节、[evidence/vscode](evidence/vscode/README.md)。

## 6. 设计模式与 OCP 验证

| 模式      | 实际角色                                                                                  | 验证                                                                      |
| --------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Command   | `Command` 契约 + `CommandRegistry` + 元数据驱动 `CommandDispatcher`                       | 20 条默认命令与插件命令都只经注册接入；分发器无命令名白名单               |
| Composite | `ContainerShape`/`Group` + `box` 复合类型 + 测试专用 `stamp`                              | box 的 fill/label、结构保护、clone 保类型；框架验收用与业务无关的复合类型 |
| Adapter   | `host` 的 `LocalFileStore`/`LocalDirectoryReader`、`svg-xml` 的 DOM 适配、VSCode/DSH 适配 | 端口替身测试 + 真实临时目录、真实 Extension Host、真实 DSH 进程           |
| Decorator | `TreeDecorator` 管线 + `(box)`/`modified-star`                                            | 零装饰器字节不变、顺序固定、故障隔离                                      |

## 7. 质量证据

| 项目         | 结果                                                                           | 位置                                                                                                    |
| ------------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| 根测试       | 137 项通过（Phase 1 回归 + 基线 + 框架 + 组合根/插件集成 + exit/插件管理）     | `npm test`                                                                                              |
| 工作区测试   | 316 项通过（core、host、svg-xml、cli、dsh 两个包、vscode 与四个插件）          | `npm run test:packages`                                                                                 |
| Phase 1 兼容 | 空配置下四个 golden 会话 4/4 逐字节一致                                        | [baseline/README.md](evidence/baseline/README.md)                                                       |
| A/B 装配     | 集成回放三组一致，空配置 4/4；box 两种独立接入均通过构建与预期输出核对         | [集成回放](evidence/assembly/README.md)、[box 双装配复核报告](evidence/assembly/verified-box/README.md) |
| 加载器矩阵   | 40 项 host 测试覆盖四类失败、重复注册、回滚、订阅、ESM-only 包解析与模块名文案 | `packages/host/test/`                                                                                   |
| 视觉         | `differingChannels: 0`                                                         | [release/verify-visual.log](evidence/release/verify-visual.log)                                         |
| 指标         | `final → p2` 由脚本从 Git 生成（目标 `75f2f93`）                               | [docs/metrics/README.md](../docs/metrics/README.md)                                                     |

## 8. 需求状态

35 个需求 ID 的逐条状态、证据与真实命令见 [acceptance.md](quality/acceptance.md) §8：**33 通过、2 部分通过、0 未执行**。

仍部分通过的两项：

- `PKG-02` / `DSH-01`：DSH 干净安装与加载已验证，模型侧真实工具调用缺凭据未执行

- DSH 校对插件已有[真实调用记录](evidence/dsh/proofreader/live-verification.json)；该记录仅覆盖校对工具。
  `MET-01`（`final → p2` 指标）与 `REL-01`（`p2` 标签与远程发布）已随 2026-12-16 发布转为通过。

## 9. 架构决策（ADR）

索引与实际状态：[ADR 清单](adr/README.md)。已覆盖初始化、CI、公开契约、事务与结构、树展示、CLI 插件化与组合根、workspaces 与包边界、XML 两层入口、VSCode/DSH 边界、加载事务、SVG 读回匹配、box 结构与读回、dirty 语义、指标规则、复合图形反馈；缺证据的保持 Proposed。

## 10. 会话、夹具与证据

- 会话输入（只含命令与注释）：[doc/transcript](transcript/)
- 输入 SVG 与固定目录夹具：`test/fixtures/svg/`、`test/fixtures/dir/`（`inventory.json` 为重建协议）
- golden：`test/fixtures/expected/baseline-final/`
- 跨里程碑证据索引：[evidence-index.md](quality/evidence-index.md)；逐节点验收：[evidence/acceptance](evidence/acceptance/)
- VSCode 证据：[evidence/vscode/README.md](evidence/vscode/README.md)；DSH 证据：[evidence/dsh/README.md](evidence/dsh/README.md)
- 指标脚本与口径：[scripts/metrics/README.md](../scripts/metrics/README.md)

## 11. 运行与检查

```powershell
npm ci
npm run check              # 格式 + 文档 + 根 137 项 + 包构建 + 工作区 316 项 + 架构
npm run verify:visual      # 离线渲染对比

npm run cli                                                    # A 模式
node apps/cli/dist/main.js --config plugins.config.json        # B 模式
node apps/cli/dist/main.js plugin list                         # 插件管理
node apps/cli/dist/main.js --script examples/transforms.commands
```

安装与运行见 [VS Code 指南](guide/vscode.md) 和 [DSH 指南](guide/dsh.md)。

## 12. 验证范围

1. 发布后的复核覆盖指标脚本和远端引用，未复跑全平台测试。
2. VS Code 真实宿主演示在 Windows 上完成。

## 13. Phase 1 归档

- [Phase 1 报告](archive/phase1/phase1-report.md)、[基线事实](archive/phase1/baseline.md)、[初始化记录](archive/phase1/initialization.md)、[Phase 1 交付清单](archive/phase1/DELIVERY.md)
- [Phase 1 架构图](archive/phase1/architecture.svg) / [原始 PlantUML](archive/phase1/architecture.puml)、[历史视觉验证](archive/phase1/visual-verification/README.md)
- Phase 1 规格原文：[phase_cli_1.md](../phase_cli_1.md)、[phase_cli_2-研-1.md](../phase_cli_2-研-1.md)（原文不改写）
