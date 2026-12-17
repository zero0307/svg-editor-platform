# CLI 指标：final → p2

本文件由 `scripts/metrics/metrics.mjs` 从 Git 历史生成，不接受手改；同一输入 SHA 与工具版本生成相同字节。

| 输入 | 值 |
| --- | --- |
| 基线 rev | `final` |
| 基线标签对象 | `25c263bda5515816d59efb383a3790dd2c77df3a` |
| 基线提交 | `e5621a68afd4731626d54566f17ba55885d1bc0f` |
| 目标 rev | `p2` |
| 目标提交 | `75f2f93ce84efc3c3177379cb0afd4c622690e68` |
| 规则版本 | 1 |
| 解析器 | `typescript/unstable/sync (syntax-only AST)`（TypeScript 7.0.2，Node v24.24.0） |
| 分类表 | `scripts/metrics/classification.json`（sha256 dbfb91e33106） |
| 生成命令 | `node scripts/metrics/metrics.mjs --from final --to p2 --out docs/metrics` |

## 三类 CLI 指标

| 分类 | 文件(旧) | 文件(新) | 文件增量 | 行数(旧) | 行数(新) | 行数增量 | 复杂度(旧) | 复杂度(新) | 复杂度增量 | 函数数(新) | 最大单元(新) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| kernel | 28 | 61 | +33 | 921 | 2203 | +1282 | 246 | 354 | +108 | 200 | 16 |
| assembly | 10 | 30 | +20 | 686 | 2128 | +1442 | 212 | 544 | +332 | 167 | 21 |
| plugin | 0 | 68 | +68 | 0 | 1949 | +1949 | 0 | 274 | +274 | 184 | 13 |
| vscode | 0 | 14 | +14 | 0 | 402 | +402 | 0 | 46 | +46 | 27 | 4 |
| dsh | 0 | 13 | +13 | 0 | 839 | +839 | 0 | 124 | +124 | 60 | 11 |
| CLI 合计（内核+装配+插件） | 38 | 159 | +121 | 1607 | 6280 | +4673 | 458 | 1172 | +714 | 551 | 21 |

范围：38 → 186 个源文件（各提交跟踪 80 → 600 个文件）。VSCode 与 DSH 单列，不计入 CLI 合计；上表“CLI 合计”只含内核/装配/插件三类，JSON 的 `totals` 是测得的全部类别之和。

## 目标提交中复杂度最高的文件（前 10）

| 文件 | 分类 | 行数 | 复杂度 | 函数数 | 最大 |
| --- | --- | ---: | ---: | ---: | ---: |
| `packages/svg-xml/syntax/SvgSyntaxParser.ts` | assembly | 272 | 84 | 17 | 12 |
| `packages/host/loader/PluginInstaller.ts` | assembly | 257 | 55 | 26 | 16 |
| `packages/host/loader/PluginLoader.ts` | assembly | 159 | 53 | 14 | 16 |
| `apps/dsh-plugin/src/FlowchartBuilder.ts` | dsh | 196 | 44 | 16 | 10 |
| `packages/core/services/StructureService.ts` | kernel | 135 | 43 | 9 | 16 |
| `packages/core/presentation/TreePresenter.ts` | kernel | 162 | 41 | 17 | 7 |
| `apps/cli/src/PluginConfigManager.ts` | assembly | 109 | 37 | 21 | 4 |
| `packages/svg-xml/strict/SvgImportNormalizer.ts` | assembly | 149 | 37 | 11 | 12 |
| `packages/svg-xml/strict/XmlSvgCodec.ts` | assembly | 112 | 33 | 10 | 21 |
| `packages/core/domain/SvgDocument.ts` | kernel | 99 | 29 | 19 | 6 |

## 迁移表（旧路径 → 新路径）

| 旧路径 | 新路径 | 分类变化 | from 存在 | to 存在 | 状态 |
| --- | --- | --- | --- | --- | --- |
| `src/application/CommandHistory.ts` | `packages/core/services/EditHistory.ts` | kernel → kernel | true | true | both |
| `src/application/ShapeFactory.ts` | `packages/builtins` | kernel → plugin | true | false | pending |
| `src/application/SvgEditor.ts` | `packages/core/services/EditorSession.ts` | kernel → kernel | true | true | both |
| `src/application/commands` | `packages/builtins` | kernel → plugin | true | true | both |
| `src/application/ports` | `packages/core/ports` | kernel → kernel | true | true | both |
| `src/bootstrap` | `apps/cli` | assembly → assembly | true | true | both |
| `src/cli` | `apps/cli` | assembly → assembly | true | true | both |
| `src/cli/CommandRouter.ts` | `packages/core/extensions/CommandRegistry.ts` | assembly → kernel | true | true | both |
| `src/cli/ShapePresenter.ts` | `packages/core/presentation/TreePresenter.ts` | assembly → kernel | true | true | both |
| `src/domain/SvgDocument.ts` | `packages/core/domain/SvgDocument.ts` | kernel → kernel | true | true | both |
| `src/domain/shapes` | `packages/builtins` | kernel → plugin | true | true | both |
| `src/domain/shapes/Group.ts` | `packages/core/domain/ContainerShape.ts` | kernel → kernel | true | true | both |
| `src/domain/shapes/Shape.ts` | `packages/core/domain/Shape.ts` | kernel → kernel | true | true | both |
| `src/infrastructure/LocalFileStore.ts` | `packages/host/adapters/LocalFileStore.ts` | assembly → assembly | true | true | both |
| `src/infrastructure/SvgTransform.ts` | `packages/svg-xml` | assembly → assembly | true | false | pending |
| `src/infrastructure/XmlSvgCodec.ts` | `packages/svg-xml` | assembly → assembly | true | false | pending |

搬目录不算消除复杂度：迁移期间旧路径与新路径同时存在时，两类都会计入指标。

## 排除项

| 模式 | 文件数(旧) | 文件数(新) |
| --- | ---: | ---: |
| `apps/vscode-svg/icon.png` | 0 | 1 |
| `test/**` | 8 | 64 |
| `**/test/**` | 0 | 78 |
| `package-lock.json` | 1 | 1 |
| `plugins.config.json` | 0 | 1 |
| `**/package.json` | 1 | 13 |
| `**/tsconfig*.json` | 1 | 16 |
| `doc/**` | 11 | 170 |
| `docs/**` | 0 | 5 |
| `.github/**` | 0 | 7 |
| `ci/**` | 2 | 2 |
| `examples/**` | 8 | 8 |
| `**/examples/**` | 0 | 8 |
| `scripts/**` | 2 | 22 |
| `**/*.md` | 2 | 7 |
| `**/*.yml` | 0 | 2 |
| `**/.vscode/**` | 0 | 1 |
| `**/.vscodeignore` | 0 | 1 |
| `.*` | 6 | 7 |

规则口径：

- lines: physical lines; empty file is 0; a trailing newline does not add a line; blank and comment lines count
- complexity unit: function declaration, method, constructor, getter, setter, function expression, arrow function
- complexity base: 1 per unit; +1 for if, for, for-in, for-of, while, do, catch, conditional (?:), non-default case, &&, ||, ??
- complexity nested units: a nested function is its own unit and does not add its increments to the outer unit
- complexity report: sum over units (total), unit count (functions), largest unit (max); files without units report 0

产物：`docs/metrics/e5621a6-to-75f2f93.json`；逐文件指标见同名 JSON。
