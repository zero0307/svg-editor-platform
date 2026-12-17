# 四扩展点实际位置清单

本文件是任务书第 1 节要求的可核验清单：每个扩展点给出契约、注册入口、框架调用位置（文件与函数）、现有实现、无可选实现时的缺省行为、违约错误与对应测试。位置以当前 `main`（`75f2f93`，2026-12-16 复核）代码为准；历史框架冻结 F（`a21f758`）快照保留在 Git 历史中。

| 扩展点           | 契约                                           | 注册入口                                          |
| ---------------- | ---------------------------------------------- | ------------------------------------------------- |
| ShapeProvider    | `packages/core/extensions/ShapeProvider.ts`    | `ShapeProviderRegistry`（键 = `provider.type`）   |
| Command          | `packages/core/extensions/Command.ts`          | `CommandRegistry`（键 = `command.name`）          |
| TreeDecorator    | `packages/core/extensions/TreeDecorator.ts`    | `TreeDecoratorRegistry`（键 = `decorator.name`）  |
| AttributeHandler | `packages/core/extensions/AttributeHandler.ts` | `AttributeHandlerRegistry`（键 = `handler.name`） |

四个注册表共用 `packages/core/extensions/Registry.ts`：`register` 拒绝空名、带空白名与重复名（`DuplicateRegistrationError`），`require` 对未注册项报错。

## 1. ShapeProvider

- **职责**：按稳定领域类型创建图形，并按 SVG 中间元素恢复完整子树；`type` 是注册名与 `kind`，`defaultTag` 是标签缺省匹配，`matches` 是元数据显式匹配。
- **框架调用位置**：
  - 创建：`ProviderShapeCreationService.create`（`packages/core/services/ProviderShapeCreationService.ts`），由 `CreateAction.apply`（`packages/core/services/CreateAction.ts`）在候选文档中调用。
  - 恢复：`SvgRestorer.restore` → `select`（`packages/svg-xml/strict/SvgRestorer.ts`），由 `XmlSvgCodec.decode`（`packages/svg-xml/strict/XmlSvgCodec.ts`）在全局预检与变换归一化之后调用。
- **现有实现**：`packages/builtins/providers/{Rect,Circle,Ellipse,Line,Text,Group}Provider.ts`（默认装配 6 个类型，经 `BuiltinsPlugin.activate` 注册）；测试专用 `packages/core/test/support/DemoBoxProvider.ts` 与 `test/framework/StampProvider.ts`；可选插件 `plugins/shape-box/BoxProvider.ts`（#19，显式 `data-kind="box"` 匹配、完整子树恢复、坏结构拒绝）。
- **缺省行为**：未注册类型抛 `unknown shape type: <type> (is the plugin loaded?)`；恢复时先显式 `matches`、再 `defaultTag`，同层多个匹配按 `ambiguous provider match` 拒绝；无 provider 的未知 `data-kind` 回退到标签默认 provider 并保留标记。
- **错误与测试**：`packages/core/test/registry.test.ts`（按类型键 + 插件提示）、`packages/core/test/consumer.test.ts`（缺 provider）、`packages/svg-xml/test/strict-codec.test.ts`（复合恢复、标记降级、未知 `data-kind`、歧义拒绝）、`test/framework-acceptance.test.ts`（恢复只应用一次变换）。

## 2. Command

- **职责**：命令对象自己拥有名称、帮助、参数规则与前置条件；`prepare`/`prepareTokens` 返回 `requiresDocument` 与 `effect`（`query`/`edit`/`document`/`history`），分发器只按元数据路由。
- **框架调用位置**：`CommandDispatcher.executeTokens`（`apps/cli/src/CommandDispatcher.ts`）按 `effect` 路由到 `QueryContext`、`session.edit(action)`、`session` 文档操作或历史操作；`execute` 把任意失败格式化成一行 `error:`。
- **现有实现**：`packages/builtins/commands/*Command.ts`（Phase 1 的 19 条默认命令加新增 `exit`，当前共 20 条；`test/composition.test.ts` 断言 `commands.names().length === 20`）；`packages/builtins/commands/HelpCommand.ts` 负责按注册顺序输出帮助。可选命令插件 `plugins/command-stats`（`stats`）与 `plugins/command-dir`（`dir`）通过独立包注册。
- **缺省行为**：未注册命令抛 `unknown command: <name>`（`CommandDispatcher.ts`），输出以 `error:` 开头且退出码规则与 Phase 1 一致；`requiresDocument` 为真但无文档时抛 `no document. use 'init' or 'read' first`。
- **错误与测试**：`packages/core/test/command.test.ts`（元数据、非命令名白名单、未知命令、失败原子性）、`test/composition.test.ts`（`requiresDocument` 行为、A/B 字节一致）、`test/baseline.test.ts`（`final` 四会话逐字节回放，含 `unknown command` 分支）。

## 3. TreeDecorator

- **职责**：对只读 `TreeRow` 返回可选后缀；按注册顺序拼接，每个后缀前一个空格；可选 `onEvent` 接收已提交事件。
- **框架调用位置**：`TreePresenter.decorateLine`（`packages/core/presentation/TreePresenter.ts`）负责后缀拼接；`handleEvent` 转发提交事件；`disable` 隔离故障装饰器。
- **现有实现**：当前内核与内置能力**没有**正式装饰器；可选标签 `plugins/shape-box/BoxTypeLabelDecorator.ts`（#19，`kind==='box'` → `(box)`）与 `plugins/tree-modified/ModifiedStarDecorator.ts`（#20，内容基准 → `*`，经暂存 `context.subscribe` 接收事件）；测试替身为 `packages/core/test/support/DemoTreeDecorator.ts`、`packages/core/testing/FaultyTreeDecorator.ts`、`test/framework/StampBadgeDecorator.ts`。
- **缺省行为**：无装饰器时树/`show` 的输出与 Phase 1 逐字节相同（零后缀、零额外空格）；单个装饰器抛错只禁用该实例并上报，其余后缀与已提交文档不变。
- **错误与测试**：`packages/core/test/decorator.test.ts`（零装饰器基线、后缀、顺序、故障隔离）、`packages/core/test/tree-presenter.test.ts`（行格式与事件）、`test/framework-acceptance.test.ts`（`(stamp)` 后缀、故障上报、事件故障隔离）。

## 4. AttributeHandler

- **职责**：`handles` 是只读纯查询；`apply` 只拿到候选文档，可一次修改多个子部件；命中两个及以上处理器时在任何修改前拒绝；没有命中时回退到图形默认属性规则；命中后失败不再回退。
- **框架调用位置**：`AttributeEditingService.apply`（`packages/core/services/AttributeEditingService.ts`），由 `AttributeEditAction`（`packages/core/services/AttributeEditAction.ts`）在 `session.edit` 的候选文档中调用。
- **现有实现**：内核与内置能力**没有**正式处理器；可选处理器 `plugins/shape-box/BoxAttributeHandler.ts`（#19，box 的 `fill`/`label`）；测试替身为 `packages/core/test/support/{DemoAttributeHandler,MultiPartAttributeHandler,PartialFaultyAttributeHandler}.ts`、`packages/core/testing/FaultyAttributeHandler.ts`、`test/framework/StampAttributes.ts`（同时改 label 与 frame 的一次事务）。
- **缺省行为**：无匹配处理器时走 `Shape.setAttribute`（Phase 1 白名单）；冲突抛 `AttributeHandlerConflictError` 并携带竞争处理器名称。
- **错误与测试**：`packages/core/test/attribute-dispatch.test.ts`（回退、未知属性、候选文档、失败不回退、冲突前拒绝）、`packages/core/test/attribute.test.ts`、`test/framework-acceptance.test.ts`（多子部件一次 undo、失败保持历史与事件）。

## 5. 命令反馈钩子（#19 后续补丁）

- **职责**：复合图形通过公开多态钩子返回本次创建产生的领域部件，内核据此输出 `<kind>#<id> created (<part> + …)`；命令反馈的标识统一用领域 `kind`，不再用 SVG `tag`。
- **契约**：`packages/core/domain/Shape.ts` 的 `creationParts(): readonly string[]`，默认 `[]`；复合图形覆盖，例如 box 返回 `['g#n1','rect#n1-rect','text#n1-label']`。
- **框架调用位置**：`CreateAction.apply`（`packages/core/services/CreateAction.ts`）读取 `shape.creationParts()` 并追加摘要；`StructureService` 的删除/移动/分组/解散反馈与 `AttributeEditingService` 默认反馈使用 `shape.kind`；builtins 的 `MoveAction`/`ScaleAction`/`FrontAction`/`BackAction` 同样使用 `kind`。
- **拒绝文案**：`ungroup` 复合图形为 `cannot ungroup composite shape: <id>`；普通顶层 `g` 仍为 `cannot ungroup top-level container: <id>`。
- **现有实现**：`plugins/shape-box/BoxShape.creationParts()`（box 输出 `box#n1 created (g#n1 + rect#n1-rect + text#n1-label)`）；测试替身 `packages/core/test/support/DemoBoxShape.ts`、`test/framework/StampShape.ts`。
- **缺省行为**：普通图形 `creationParts()` 为空，create 输出仍为 `rect#r created`；`kind` 默认等于 `tag`，六种 builtins 输出逐字节不变。
- **undo 裁决**：保持 CLI 统一的 `undone: <原消息>`，不实现 §6.1B 的示意文案（见 [ADR-0017](../../adr/0017-polymorphic-command-feedback.md)）。
- **测试**：`packages/core/test/feedback.test.ts`、`test/command-feedback.test.ts`、`test/fixtures/expected/box/stdout.txt`（box transcript 逐字节）。

## 6. 加载与装配（复核，不新增实现）

- 加载器：`packages/host/loader/PluginLoader.ts` 只读配置、按目录解析模块并把模块对象交给 `PluginInstaller.install`（`packages/host/loader/PluginInstaller.ts`）；失败消息冻结为 `plugin not found: <module>`、`plugin has no default export: <module>`、`plugin manifest mismatch: <name> (declared: …, registered: …)`、`plugin failed to activate: <name> (<reason>)`、`duplicate registration: <category>/<name>`、`invalid plugin config`。B 模式“没有默认导出”使用配置中的模块名；A 模式没有模块字符串时使用清单名。
- A/B 同一路径：`apps/cli/src/Application.ts` 先用 `PluginInstaller` 安装 builtins，再按 `configPath` 选择 B（`PluginLoader`）或 A（`embeddedPlugins`）；两者都经过同一个 `install`。
- 故障矩阵测试（`npm run test:packages` 中 host 40 项）：`plugin-loader.test.ts` 覆盖模块缺失、无默认导出（配置模块名文案）、求值与依赖失败区分、非法配置、清单不符、`enabled:false` 跳过、相对路径/包名/ESM-only 包解析、只读 options、订阅回滚、每类失败回滚、A/B 结果一致；`plugin-installer.test.ts` 覆盖冻结 options、默认导出校验、清单多重集比较、重复名、内部重复、activate 抛错回滚、订阅释放、跨类别同名允许、`attributeHandlers` 映射、失败继续。
- 包边界：`node scripts/check-architecture.mjs` 当前输出 `0 legacy files, 0 legacy imports, 12 workspace packages, 264 workspace sources, 124 cross-package imports, matching class filenames`（旧 `src/` 已在 #14 删除）。
- 默认兼容：`test/baseline.test.ts` 对 `apps/cli/dist/main.js` 回放四个冻结会话，stdout/stderr/退出码/产物逐字节与 `final` 一致；`test/composition.test.ts` 断言无插件时 A/B 输出字节相同。

## 复核结论

四类扩展点都有当前可运行实现（含插件与测试专用替身）、明确缺省行为、违约错误与失败测试路径；当前正式可选插件 `plugins/command-stats`、`plugins/command-dir`、`plugins/shape-box`、`plugins/tree-modified` 均已接入，默认能力在 `packages/builtins`。清单中的文件与函数在当前 `main` 上可直接核对；历史 F 快照中的 19 条命令、7 个包等计数已更新为本节所列当前值。
