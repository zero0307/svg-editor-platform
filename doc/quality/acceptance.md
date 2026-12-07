# 质量保证与验收计划

状态：设计方案与 **Phase 2 收口记录**。责任按项目板块划分，不预先绑定个人；实施时在 Issue 中填写负责人和复核人。

2026-11-25 收口：35 个需求 ID 的逐条实际状态见 [§8](#8-收口状态2026-11-25)，结论为 **31 通过、4 部分通过、0 未执行**；候选提交 `fb0427a`，`p2` 发布待用户确认（[发布清单](release-checklist.md)）。本文件前半部分保留计划口径，§8 是实际结果，两者冲突时以 §8 与对应证据为准。

2026-11-24 更新：TASK-QA-01 已从 `final^{commit}` 的实际构建生成四个会话的逐字节 golden 与固定夹具（见 [基线证据](../evidence/baseline/README.md)），补充 `test/baseline.test.ts` 回归测试。BASE-01 的 Phase 2 对比本身仍未执行，不能据此声明兼容性已通过。

本计划把课程要求落实到可回放的命令、独立测试和证据文件。自动检查通过与人工验收通过分别记录；没有日志、截图或提交链接的项目保留为“待验证”。

## 1. 基线事实与迁移原则

参考仓库为 [zero0307/svg-editor-cli](https://github.com/zero0307/svg-editor-cli)。本次只读审阅时，`main` 与 `final^{commit}` 均指向 `e5621a68afd4731626d54566f17ba55885d1bc0f`。`final` 是附注标签，`git rev-parse final` 得到的是标签对象 SHA；基线清单应同时保存标签对象与解引用后的提交 SHA。

现有测试使用 `node:test`，位于七个文件：

| 现有文件                  | 已有测试主题，实施时迁移并重新运行                             |
| ------------------------- | -------------------------------------------------------------- |
| `test/domain.test.ts`     | 图形行为、Composite 遍历、几何校验、ID 唯一性                  |
| `test/commands.test.ts`   | 编辑、分组、顺序、历史、IO 屏障、失败原子性、超过 100 步的撤销 |
| `test/svg.test.ts`        | 六类元素往返、补 ID、元数据、未装插件时 box 降级、不合法 SVG   |
| `test/cli.test.ts`        | 分词、引号、REPL、真实文件写入、管道与脚本、退出码             |
| `test/acceptance.test.ts` | 课程会话、流程图、四个固定种子的编辑与撤销重做序列             |
| `test/strings.test.ts`    | XML 字符、Unicode、空白、失败后 redo 保持                      |
| `test/transforms.test.ts` | 坐标变换归一化、继承、描边与文本样式                           |

`test/TestHarness.ts` 已用内存 `FileStore` 隔离文件 IO，但直接创建 `ShapeFactory`、`XmlSvgCodec` 和 `CommandRouter`。迁移时先增加兼容装配帮助器，再分离内核、内置实现和宿主测试，保留既有断言。不得先删除测试，再用仅覆盖新实现的测试替换。

现有 `scripts/check-architecture.mjs` 只认识旧的 `src/` 分层，不能直接证明新包边界正确；框架阶段须升级为检查包依赖、公开导出和禁止跨包内部路径导入。`ci/github-actions.yml` 目前是模板，不是已启用的工作流；其历史权限说明不代表新仓库当前权限状态。

基线准备步骤：保留完整 Git 历史和原始 `final`；在独立工作树运行原提交的 `npm ci`、`npm run check` 和既有视觉验证，保存环境与结果；生成固定会话输出及 SVG 后再开始重构。当前方案不把这些检查记为已通过。

2026-11-24 执行记录：已用 `git archive 'final^{commit}'` 导出隔离树并执行 `npm ci`、构建与四个会话回放，golden 与命令见 [基线证据](../evidence/baseline/README.md)；`final` 树上的 `npm run check` 与 `npm run verify:visual` 未重跑，其他平台未执行。

## 2. 需求追踪矩阵

下列路径为新仓库的目标路径。`doc/evidence/` 保存验收证据，课程规定的指标仍放 `docs/metrics/`；`doc/` 保存报告、ADR 和回放输入。矩阵实施后应补充实际测试文件、测试名称、提交 SHA 和当前状态。

| ID      | 来源                  | 验收方式与完成条件                                                                            | 目标证据                                                | 责任板块             |
| ------- | --------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------- |
| BASE-01 | P1 §2–6；P2 §1、§6    | 禁用全部可选插件；六种图形、原命令、错误和历史行为回归；与 `final` 输出逐字节一致             | `doc/evidence/baseline/`、`doc/evidence/compatibility/` | 集成质量、框架       |
| BASE-02 | P1 §2.1；P2 §1        | 类、多态、字段封装、一类一文件；依赖检查和人工抽查均符合方案                                  | `doc/evidence/architecture/`                            | 框架、集成质量       |
| EXT-01  | P2 §1                 | 四扩展点接口在内核；各有插件实现；分别覆盖注册、调用、缺省和违反契约                          | `packages/core/test/`、扩展点清单                       | 框架                 |
| EXT-02  | P2 §1、§7             | 清单列出接口、职责、实际调用文件与函数、实现、禁用行为、报错契约                              | `doc/README.md` 中扩展点索引                            | 框架、各插件板块     |
| CMD-01  | P2 §2.1               | stats 按子节点次序 DFS；类型按首次出现排列；g/box 只计容器、根不计；空文档；不改变历史        | `plugins/command-stats/test/`                           | 命令                 |
| CMD-02  | P2 §2.3               | stats 与 dir 各为独立插件包，可分别启停；help 随注册更新；未加载输出约定的 unknown command    | `doc/evidence/plugins/commands/`                        | 命令、框架           |
| DIR-01  | P2 §2.2–2.3           | 测试替身覆盖混合项、隐藏项、空目录、稳定排序、读取失败；无参数；不递归                        | `plugins/command-dir/test/`                             | 命令                 |
| DIR-02  | P2 §2.2–2.3           | 真实适配器配固定临时目录；目录在前、文件在后，标记后两个空格；特殊项策略有说明                | `doc/evidence/plugins/dir/`                             | 命令、集成质量       |
| DIR-03  | P2 §2.2–2.3           | 未初始化可用；已有文档时成功/失败都不改内容、dirty、cwd、undo/redo，不触发 IO 屏障            | 状态不变断言及历史回放日志                              | 命令、框架           |
| ATTR-01 | P2 §3.2、§3.4         | box.fill 修改内部 rect、box.label 修改内部 text；各一次 undo/redo 整体恢复                    | `plugins/shape-box/test/`                               | box属性              |
| ATTR-02 | P2 §3.2–3.4           | 无处理器回退原白名单；普通 rect.label 报错；冲突符合 ADR；处理失败不转默认处理                | 属性契约测试、对应 ADR                                  | 框架、box属性        |
| ATTR-03 | P2 §3.3–3.4           | 人工故障处理器修改多个子部件后抛错；文档、历史、dirty 与事件均无成功提交效果                  | `packages/core/test/` 的事务故障测试                    | 框架                 |
| BOX-01  | P2 §4；P1 §4.4、§6.1B | 创建、in、move、scale、嵌套、group、整体删除；ungroup 拒绝；完整复现 box 会话                 | `doc/transcript/box.txt`、对应输出                      | box属性              |
| BOX-02  | P2 §4                 | 容器及全部派生子部件 ID 创建前全局预检；任一冲突无残留；读入重复 ID 整体拒绝                  | `plugins/shape-box/test/`                               | box属性、框架        |
| BOX-03  | P2 §4                 | 带 data-kind 往返；未装插件降级 g；已安装时缺部件/类型错按 ADR 拒绝或警告降级；失败保持旧文档 | SVG fixtures、读回测试、ADR                             | box属性、框架        |
| BOX-04  | P2 §4                 | 直接 delete/addto/group/ungroup 等不能拆走必要部件或破坏结构；普通用户子节点仍可按策略操作    | 结构不变量测试                                          | box属性、框架        |
| BOX-05  | P2 §4、§6             | 插件可独立测试；接入提交不改内核、加载器与既有插件                                            | 独立测试日志、插件接入 diff                             | box属性、集成质量    |
| TREE-01 | P2 §5                 | 无标签时 tree 与 final 相同；modified-star 和 box 标签互不感知且并存；顺序固定                | `doc/evidence/plugins/tree/`                            | 标签                 |
| TREE-02 | P2 §5                 | 编辑→保存→再编辑→undo 回保存点、redo、失败编辑、重新 read/init 均覆盖；行为符合 dirty ADR     | `plugins/tree-modified/test/`                           | 标签、框架           |
| TREE-03 | P2 §5                 | 新节点、祖先传播、删除节点对父节点的影响明确；两个编辑器/标签实例之间无状态泄漏               | 独立状态机测试、ADR                                     | 标签                 |
| LOAD-01 | P2 §6                 | A/B 共用同一注册、清单比较、重复检测、失败回滚入口；禁用项完全跳过；顺序/options 一致         | `packages/host/test/`、装配文档                         | 框架                 |
| LOAD-02 | P2 §6                 | 模块缺失、无默认导出、清单不符、activate 抛错四种报错文本准确，且继续执行后续插件与命令       | `doc/evidence/loader/`                                  | 框架、集成质量       |
| LOAD-03 | P2 §6                 | 同类名称重复拒绝当前插件；清单不符/激活失败撤销该插件所有暂存注册，已成功插件保留             | 注册表快照、后续命令结果                                | 框架                 |
| LOAD-04 | P2 §6                 | JSON 语法、结构非法回退内置能力；相对路径基于配置目录；顶层模块不存在与依赖/求值失败分开      | 配置与模块故障 fixtures                                 | 框架                 |
| ASM-01  | P2 §6                 | 基础、box、stats/dir 会话在等价 A/B 环境输出逐字节一致；固定 cwd 且日志在其外                 | `doc/evidence/assembly/`                                | 集成质量、各插件板块 |
| ASM-02  | P2 §6                 | A 接入提交仅新增插件与修改一个组合根；B 不改既有运行源码；额外元数据变化逐项解释              | `doc/evidence-index.md` 的 SHA 与命令                   | 集成质量             |
| VS-01   | P2 A.1                | SVG Explorer 标记 []；普通文件、目录无标记；原名及内容无变化                                  | `doc/evidence/vscode/badge.png`                         | VSCode               |
| VS-02   | P2 A.2                | 原生 Outline 包含根、容器、叶子；标签#id；点击定位；嵌套、无 id、编辑、不完整 XML             | 自动测试及 `outline.png`、操作步骤                      | VSCode               |
| VS-03   | P2 A.3                | 安装启动、示例、宿主回调过程、模式分析和 Phase 1 复用评估齐全                                 | `doc/vscode.md`                                         | VSCode               |
| PKG-01  | 团队交付标准          | VSIX在无源码工作区链接的干净环境安装运行；共享XML包与运行依赖完整进入产物                     | `doc/evidence/vscode/install/`                          | VSCode、集成质量     |
| PKG-02  | 团队交付标准          | DSH插件按固定版本实际安装、调用和卸载；不依赖本地workspace软链接或未发布的内部包              | `doc/evidence/dsh/install/`                             | dsh、集成质量        |
| MET-01  | P2 §7                 | Git 历史脚本生成文件职责、三类行数、final→p2 圈复杂度增量；VSCode 单列，依赖与构建排除        | `docs/metrics/`、随仓库提交的脚本                       | 集成质量             |
| DOC-01  | P1 §1.2；P2 §7        | PlantUML 前后图、扩展清单、装配说明、适配器分析、≥3 ADR、过程与 AI 检查修正记录               | `doc/README.md` 与索引链接                              | 各板块、集成质量     |
| DSH-01  | P2 第三部分           | 锁定实际 dsh SDK/运行版本后核实方案、最小插件、安装演示、能力与限制；验收深度待课程确认       | `apps/dsh-plugin/`、`doc/dsh.md`                        | dsh                  |
| REL-01  | P2 §7                 | 原仓库交付路径明确；完整过程提交保留；p2 正确指向验收提交；所有证据能重新生成或定位           | `doc/release-checklist.md`                              | 集成质量             |

## 3. 逐字节兼容与双装配回放

### 3.1 输入和输出分离

`doc/transcript/` 只存命令与注释，不含提示符、终端启动命令或预期输出。`test/fixtures/svg/` 存输入 SVG；`test/fixtures/expected/` 存审阅过的预期文本与产物；`doc/evidence/` 存实际运行记录。输入覆盖 P1 §6、§6.1A、§6.1B，以及 stats/dir 新增会话。

已落地（TASK-QA-01）：`doc/transcript/baseline-{basic,flowchart,io,dir}.txt`、`test/fixtures/svg/`、`test/fixtures/dir/`、`test/fixtures/expected/baseline-final/`；`box`、`stats` 会话仍待对应插件节点。

原任务书里的示例可能包含对齐空格、历史反馈和启动版本的示意文本。兼容测试必须保留 `final` 实际程序输出；若其与课程硬性要求冲突，先建 Issue 并记录裁决，不能为了让 diff 通过而直接改预期结果。

### 3.2 一次回放的固定条件

1. 先构建，再用 Node 直接启动编译产物，避免把 npm 构建日志混入 CLI 输出。
2. 基础兼容组：Phase 2 禁用全部可选插件，与 `final` 使用同一会话、输入文件、运行目录和非交互模式。
3. 双装配组：A/B 使用相同插件集合、顺序、options、初始文档和 cwd。输出作为原始字节比较，不 trim、不排序、不删除 warning/error。stdout、stderr、退出码分别保存和比较。
4. 运行目录使用隔离 fixture；涉及 dir 时输入脚本、输出日志和编译产物均位于被列目录之外。A/B 开始前将目录恢复到同一固定状态，避免 save 产物改变后一轮列表。
5. 记录 Node/npm、平台、Git SHA、启动参数、环境差异、fixture 摘要和退出码。规范文件固定 UTF-8/LF；每个平台在自身环境比较 A/B，不用全局替换换行掩盖差异。
6. REPL 有意报错的会话仍需继续执行后续命令。现有脚本模式出现错误后退出码为 1，应显式断言，不以“非零一定测试失败”处理全部故障用例。

### 3.3 失败状态不变的证明

序列化相等只能证明部分文档状态。事务测试还要检查节点运行类型、子节点顺序、默认保存路径、历史屏障、undo/redo 行为以及 dirty 观察结果。

至少安排两种前置状态：已有 undo 历史；执行 undo 后已有 redo 历史。故障发生后逐项比较文档只读视图，再实际 redo/undo，确认原操作仍可回放且没有多出一个历史单元。测试可用受控状态快照端口，不能为测试给插件开放可变历史栈。

box 的 clone/undo/redo 测试必须检查复合类型与不变量仍在；不能只比较 SVG 文本，因为失去 box 类型的普通 g 可能暂时输出相同 XML。

## 4. 插件和适配器测试的重点

### 4.1 测试分层

| 层级         | 环境                                        | 重点                                                     |
| ------------ | ------------------------------------------- | -------------------------------------------------------- |
| 内核契约     | 假插件、假文档端口                          | 四扩展点、事务、只读执行、冲突、不变量、事件             |
| 单插件       | 仅该插件＋公开核心 API/测试替身             | 不加载其他插件完成注册与业务测试；插件目录可单独运行测试 |
| 真实适配器   | 临时文件系统、真实 XML codec                | IO 与业务组合、读回、排序、原子写入                      |
| 宿主集成     | 临时模块与配置、编译后 CLI                  | ESM 解析、contributes、失败继续、A/B 一致                |
| 用户可见效果 | VSCode Extension Development Host、实际 dsh | UI 注册、原生视图、安装运行与演示证据                    |

box 插件的单测通过公开领域类创建矩形和文字，或用公开测试替身模拟工厂；不能为单测依赖“先激活全部其他插件”。集成测试再验证它与默认六类图形提供者组合。

### 4.2 Loader 故障矩阵

用微型 fixture 插件分别制造：不存在的顶层模块；有模块但无 default；default 结构非法；activate 先注册 shapes/commands/decorators/attributes 再抛错；声明类别或名称不匹配；与既有名称重复；插件内部重复注册；模块顶层求值抛错；内部依赖不存在；配置 JSON 或字段非法。

每例都在失败插件前后放一个可识别的成功插件，验证：先前成功插件保留、当前插件无任何注册残留、后续插件仍加载、CLI 继续响应。清单比较按“类别＋名称集合”，不因注册顺序不同误报；重复名称仍须拒绝，不能由集合去重吞掉。`enabled: false` fixture 的顶层若会抛错也不能被求值。

顶层模块定位与模块加载分开测试：定位不到请求模块才报 `plugin not found`；定位成功后其依赖失败或执行失败，应走插件失败路径。不得只检查错误代码中是否有 `MODULE_NOT_FOUND`。

若框架允许 activate 订阅事件，订阅也必须纳入暂存/释放契约，失败后不产生幽灵监听；测试注入一次事件，检查失败插件没有收到回调。插件任意自行写文件或启动进程不属于注册回滚能够撤销的范围，activate 契约应限制为注册与可释放资源申请。

### 4.3 dir 与真实文件系统

单位测试用目录访问接口替身返回乱序条目及故障，不 monkey-patch `node:fs`。覆盖名称比较规则、隐藏项、空目录、非递归、无参数和两空格格式。真实测试用 `mkdtemp` 创建中文名、空格名、隐藏文件、多个目录，并在 `finally` 清理。

读取失败不只靠 chmod 制造：其行为可能随平台或进程权限变化。至少使用已删除/不存在目录验证真实适配器错误，权限错误由替身稳定覆盖。符号链接和特殊项的显示策略由 ADR 固定，再按平台能力创建 fixture；不追踪链接目标。子进程设置 cwd，避免并行测试共享修改 `process.chdir()`。

## 5. 新插件接入的 Git 证据

框架与通用契约先合并并通过检查，再从同一框架基线建立两个短期演示分支。A/B 分别保留能直接核验的接入提交 `C_A`、`C_B`，可以保留在受保护的 evidence 分支；最终在主线集成时另行记录映射，不把证据依赖于之后会被删除的本地分支或 PR 临时引用。

A 的运行源码变化仅为新增插件及一个顶层组合根文件；B 仅为新增插件和配置，不改已有运行源码。测试、文档、依赖元数据变化逐项列明。采用合并策略时，不要将框架改造和插件接入压成一个提交，否则 `C^..C` 无法证明零内核改动。

验证脚本须先确认内核、宿主、既有插件路径确实存在，再检查 `git diff C^ C`。除检查必需的内核/既有插件空差异，还检查加载器零变化及全部变更文件是否符合 A/B 白名单。排除本次新插件目录；空路径造成的空 diff 不计为有效证据。保存 `git show` 摘要、完整 SHA、命令与结果到证据索引。

## 6. 指标生成口径

目标是同一脚本、同一规则解析两个 Git 提交中的源文件。脚本通过 Git 读取 `final^{commit}` 与验收目标提交，不使用当前工作区的混合状态，不依赖已安装的旧版构建产物，也不改动原标签。

建议在 `scripts/metrics/` 实现 TypeScript AST 分析器，使用仓库锁定的 TypeScript 版本与同一解析配置分析两端。脚本输出输入 SHA、工具/规则版本、排除列表、生成命令、每文件指标和汇总，使圈复杂度数字可复现。无需为简单指标同时引入多套质量平台。

| 指标     | 固定规则                                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 文件范围 | Git 跟踪的 CLI 运行源码；测试、fixture、依赖、dist、生成文件、文档、VSCode 与 dsh 分别排除或另列                                                                          |
| 行数     | 物理行数；空文件为 0；有末尾换行不额外增一行；空行和注释计入。若另报代码行，必须给单独定义，不能混用                                                                      |
| 圈复杂度 | 以函数/方法/构造器/getter/setter 为单元，起点 1；if、循环、catch、三元条件、非 default case、逻辑与、逻辑或、空值合并运算各加 1；规则版本固定，分别报总量、函数数、最大值 |
| 分类     | CLI 内核／装配处／插件三类；XML 适配器及通用宿主支撑归装配处，并在分类清单解释；VSCode 单列，dsh 单列                                                                     |
| 文件职责 | 维护受版本控制的“路径/模式→分类→职责”清单，脚本从 Git 枚举文件并关联；遗漏或重复分类导致失败，不手填文件数和指标                                                          |
| 对比     | 保存两端原始列表与分类汇总；另列旧路径→新路径的模块迁移表，说明功能搬迁引起的类别变化，避免把目录迁移当作复杂度消除                                                       |

旧版 `src/domain/`、`src/application/` 可作为基线内核分类；`src/cli/`、`src/infrastructure/`、`src/bootstrap/` 为装配/宿主侧，注明 CommandRouter 仍含内置命令分发；旧版插件类为 0。新版按实际最终目录分类，六类图形和内置命令移动到 builtins 后属于插件。两端采用相同的目录职责定义，同时公开迁移表，不倒改旧版分类以美化增量。

2026-11-25 执行记录（框架候选首版）：`scripts/metrics/metrics.mjs` 已从 Git 历史生成 `final^{commit}` → `17f9a78` 的指标，产物见 [docs/metrics](../../docs/metrics/README.md)，规则与分类见 [ADR-0016](../adr/0016-metrics-rules-and-classification.md)。该次 `plugin` 类为 0（`packages/builtins`、`apps/cli`、`plugins/*` 尚未落地），因此只是候选数据；`#15` 冻结框架与 `#22` 发布 `p2` 前必须重跑，不能以本记录替代终版指标。

发布前先以候选提交生成报告，提交报告后得到最终验收提交，重算并验证运行源码指标未变化，再打 `p2`。报告中的代码分析目标 SHA 与 `p2` SHA 若不同，必须清楚写明仅报告/证据文件造成差异；最终验证日志同时记录 `final` 与 `p2` 解引用后的 SHA。这样可避免报告声称自己包含尚未生成的最终提交哈希。

## 7. 检查入口与完成定义

新仓库以团队锁定的 Node 24.x 为主环境，dsh 环境下限按其当前官方开发指南要求设置为 24.9.0；CLI 可另保留 Node 22 兼容检查。Node 22 的成功不代表 dsh 可运行。实际版本、安装与跨平台结果仍须在初始化阶段记录。

保留既有 `npm run check` 的一键体验。框架阶段再接入以下目标检查，脚本落地前不将名称写成已可运行的命令：格式与严格类型构建、架构边界、既有回归、插件独立测试、宿主故障矩阵、基础兼容/双装配、Git 差异证据、文档链接与指标复现。VSCode 和 dsh 的真实宿主演示单独记录，不能由纯单元测试替代。

每个功能完成须同时具备：对应需求 ID；实现与公开契约；必要的成功和失败测试；更新相关文档/ADR；可定位的验证结果；另一板块的复核记录。每个 PR 只勾选实际完成的检查，未运行写明原因及补验任务。

最终验收时 `doc/README.md` 统一链接实际实现的扩展点清单、前后 PlantUML、ADR、会话、证据、指标和交付步骤。第三部分 dsh 的运行标准须先确认，当前不把插件市场发布列为硬性门槛。

## 8. 收口状态（2026-11-25）

被测候选 `fb0427a`（21 个节点后的集成分支；`p2` 未创建）。逐条状态依据实际证据，命令均为真实执行；证据相对 `doc/`。**35 个需求 ID：31 通过、4 部分通过、0 未执行**（Issue 描述里的“30 个”与实际矩阵行数不一致，以矩阵 35 行为准）。

| ID      | 状态     | 证据                                                                                                         | 真实命令 / 说明                                                      |
| ------- | -------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| BASE-01 | 通过     | [baseline](../evidence/baseline/README.md)、[assembly](../evidence/assembly/README.md)                       | `npm test`（四会话 4/4）、空配置 4/4                                 |
| BASE-02 | 通过     | [check.log](../evidence/release/check.log)、[扩展点清单](../evidence/framework/extension-points.md)          | `node scripts/check-architecture.mjs`（0 违规）                      |
| EXT-01  | 通过     | `test/framework-acceptance.test.ts`、core 102 项                                                             | `npm run test:packages`                                              |
| EXT-02  | 通过     | [扩展点清单](../evidence/framework/extension-points.md)                                                      | 四类契约/实现/缺省/错误测试齐全                                      |
| CMD-01  | 通过     | [017-cmd-01](../evidence/acceptance/017-cmd-01.md)、`plugins/command-stats/test`                             | `npm run test:packages`                                              |
| CMD-02  | 通过     | [017](../evidence/acceptance/017-cmd-01.md)/[018](../evidence/acceptance/018-cmd-02.md)、assembly            | A/B help、未知命令                                                   |
| DIR-01  | 通过     | `plugins/command-dir/test`、[dir.md](../guide/dir.md)                                                        | 替身覆盖                                                             |
| DIR-02  | 通过     | [018-cmd-02](../evidence/acceptance/018-cmd-02.md)、目录夹具                                                 | 真实临时目录                                                         |
| DIR-03  | 通过     | [018-cmd-02](../evidence/acceptance/018-cmd-02.md)                                                           | 状态不变/无文档                                                      |
| ATTR-01 | 通过     | [019-box-01](../evidence/acceptance/019-box-01.md)、box 30 项                                                | `npm run test:packages`                                              |
| ATTR-02 | 通过     | core attribute 测试、ADR-0017                                                                                | 回退/冲突/失败不转默认                                               |
| ATTR-03 | 通过     | core 事务故障测试                                                                                            | 候选文档失败保持状态                                                 |
| BOX-01  | 通过     | [019-box-01](../evidence/acceptance/019-box-01.md)、`doc/transcript/box.txt`                                 | transcript 回放                                                      |
| BOX-02  | 通过     | [019-box-01](../evidence/acceptance/019-box-01.md)                                                           | ID 预检/重复读入拒绝                                                 |
| BOX-03  | 通过     | [019-box-01](../evidence/acceptance/019-box-01.md)                                                           | 往返/降级/坏结构拒绝                                                 |
| BOX-04  | 通过     | [019-box-01](../evidence/acceptance/019-box-01.md)                                                           | 结构不变量                                                           |
| BOX-05  | 通过     | box 30 项、[assembly diff](../evidence/assembly/README.md)                                                   | 插件独立测试；接入零内核改动                                         |
| TREE-01 | 通过     | [020-tree-01](../evidence/acceptance/020-tree-01.md)                                                         | 无标签字节/双标签顺序                                                |
| TREE-02 | 通过     | [020-tree-01](../evidence/acceptance/020-tree-01.md)、ADR-0015                                               | 保存点/undo/redo/失败                                                |
| TREE-03 | 通过     | [020-tree-01](../evidence/acceptance/020-tree-01.md)                                                         | 实例隔离/祖先传播                                                    |
| LOAD-01 | 通过     | `packages/host/test`（39 项）、assembly                                                                      | A/B 同一 install                                                     |
| LOAD-02 | 通过     | host 测试、assembly                                                                                          | 四类错误文案                                                         |
| LOAD-03 | 通过     | host 测试                                                                                                    | 重复名/回滚/订阅                                                     |
| LOAD-04 | 通过     | host 测试                                                                                                    | 配置非法/相对路径/求值失败                                           |
| ASM-01  | 通过     | [assembly compare.json](../evidence/assembly/compare.json)                                                   | 三组 A/B 逐字节 + 4/4                                                |
| ASM-02  | 通过     | [diff-C_A/B、zero-change-check](../evidence/assembly/README.md)                                              | 仅 diff 证据；C_A/C_B 在 F 上不可构建（见 #21）                      |
| VS-01   | 通过     | [vscode README](../evidence/vscode/README.md)                                                                | 真实 Extension Host 截图                                             |
| VS-02   | 通过     | [vscode README](../evidence/vscode/README.md)                                                                | Outline 截图 + 25 项测试                                             |
| VS-03   | 通过     | [vscode.md](../guide/vscode.md)                                                                              | 分析与复用说明                                                       |
| PKG-01  | 通过     | [clean-env.md](../evidence/vscode/install/clean-env.md)                                                      | VSIX 干净安装                                                        |
| PKG-02  | 部分通过 | [dsh/install](../evidence/dsh/install/README.md)                                                             | 干净目录安装/加载/卸载已验；模型侧调用未执行                         |
| MET-01  | 部分通过 | [docs/metrics](../../docs/metrics/README.md)、[metrics-recheck.log](../evidence/release/metrics-recheck.log) | `final→fb0427a` 已生成并复核；`p2` 未创建，final→p2 终版待发布后重跑 |
| DOC-01  | 通过     | [README](../README.md)、ADR、puml                                                                            | 报告入口、扩展点、前后图、≥3 ADR；实际图未渲染（无 PlantUML jar）    |
| DSH-01  | 部分通过 | [016-dsh-02](../evidence/acceptance/016-dsh-02.md)、[dsh 证据](../evidence/dsh/README.md)                    | SDK 锁定/最小插件/安装演示已验；真实模型调用缺凭据                   |
| REL-01  | 部分通过 | [release-checklist](release-checklist.md)                                                                    | 候选 SHA/命令/证据齐全；`p2`、`main` 合并、推送待用户确认            |

未执行/部分通过的原因已在各行写明；没有把计划、预设文案或历史 README 当作通过证据。
