# Phase 2 发布清单

[PR #45](https://github.com/zero0307/svg-editor-platform/pull/45) 已合入 main。下列第 1 至 3 节保留候选阶段的记录。发布版指标请使用第 5 节命令。

## 1. 候选提交

| 角色               | 引用 / 提交                                                                                                         | 说明                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 被测候选           | `fb0427ad5895eaaebb13a5c18be8cb19ffa30183`（`fb0427a`）                                                             | 全部 21 个节点的集成提交；候选指标测量的是该提交的 Git 树                                                                    |
| 指标提交           | `412727fdab1a11d1d6951f22a256387415bc3725`（`412727f`）                                                             | 只新增 `docs/metrics/` 与 `doc/evidence/release/`；源码复核见 `doc/evidence/release/metrics-recheck.log`                     |
| 收口报告提交       | 本文件随其提交                                                                                                      | `docs(release): close phase 2 report and release checklist (#22)`；SHA 见 `git log -1`，不写死以避免自引用                   |
| 框架基线 F         | `a21f758bf072a7d8c0ff683bc579db124c6d209d`                                                                          | 受保护分支 `evidence/p2-framework-base`                                                                                      |
| 原 C_A / C_B       | `d3465f73…` / `043a2f76…`                                                                                           | `evidence/box-code` / `evidence/box-config`，仅 diff 证据（F 上不可构建，见 #21 记录）                                       |
| box 复核基线       | `9cf8447`                                                                                                           | `codex/box-feedback-base`，包含通用回显修复                                                                                  |
| box 独立接入 A / B | `bcdb30f` / `30f02c7`                                                                                               | `codex/box-code-verified` / `codex/box-config-verified`，见[box 双装配复核报告](../evidence/assembly/verified-box/README.md) |
| Phase 1 基线       | `final` = `25c263bda5515816d59efb383a3790dd2c77df3a`（标签对象），解引用 `e5621a68afd4731626d54566f17ba55885d1bc0f` | 不移动、不复用                                                                                                               |

## 2. 复跑命令（真实执行过）

```bash
npm ci --prefer-offline
npm run check
npm run verify:visual
npm run cli -- --help
node apps/cli/dist/main.js --script <smoke transcript>

node scripts/metrics/metrics.mjs --from 'final^{commit}' --to fb0427a --out docs/metrics
node scripts/metrics/metrics.mjs --from 'final^{commit}' --to 412727f --out artifacts/metrics-recheck
node scripts/metrics/verify-report.mjs \
  --report docs/metrics/e5621a6-to-fb0427a.json \
  --candidate artifacts/metrics-recheck/e5621a6-to-412727f.json

node scripts/baseline/compare.mjs --entry apps/cli/dist/main.js     # 空配置对照 final golden
node scripts/assembly/replay.mjs --entry apps/cli/dist/main.js --config plugins.config.json \
  --integration fb0427a --out doc/evidence/assembly
node scripts/assembly/diff-evidence.mjs --framework a21f758 --code evidence/box-code \
  --config evidence/box-config --integration d2b5e23
```

## 3. 证据引用

- 环境、`npm ci`、检查、视觉、CLI 冒烟：`doc/evidence/release/`（`README.md` 列出每个日志的结论）。
- 候选指标保存在 `docs/metrics/e5621a6-to-fb0427a.json`。候选复核记录为 `doc/evidence/release/metrics-recheck.log`。
- Phase 1 基线：`doc/evidence/baseline/`；框架冻结：`doc/evidence/framework/`；接入差异与 A/B：`doc/evidence/assembly/`；VSCode：`doc/evidence/vscode/`；DSH：`doc/evidence/dsh/`。
- 逐节点验收：`doc/evidence/acceptance/`；汇总状态：`doc/acceptance.md` §8；证据导航：`doc/evidence-index.md`。

## 4. 各板块结论摘要

| 板块                                | 结论                                                                                                                                                                                                                                 | 未完成                                            |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| Phase 1 兼容（BASE-01）             | 空配置下四个 golden 会话 4/4 逐字节一致                                                                                                                                                                                              | 只在 Windows/Node 26 实跑                         |
| 四扩展点与事务（EXT/ATTR/BOX/TREE） | 契约、实现、缺省与错误测试齐备；插件独立测试全绿                                                                                                                                                                                     | —                                                 |
| 加载与装配（LOAD/ASM）              | 加载器 39 项故障测试；集成回放三组一致，空配置 4/4。独立 box A/B 均构建通过，各通过 30 项插件测试；标准输出均匹配预期 806 字节，SVG 均匹配既有 601 字节产物摘要。见[box 双装配复核报告](../evidence/assembly/verified-box/README.md) | —                                                 |
| 指标（MET）                         | 已按 final 和 p2 重算，两次结果逐字节一致                                                                                                                                                                                            | [最终摘要](../../docs/metrics/summary.md)         |
| VSCode（VS/PKG-01）                 | 标记/Outline 截图真实；VSIX 干净安装                                                                                                                                                                                                 | 跨平台未验                                        |
| DSH（DSH-01/PKG-02）                | 插件产物在干净目录安装、加载、注册、卸载                                                                                                                                                                                             | 模型侧真实工具调用未执行（无 `DEEPSEEK_API_KEY`） |
| 交付（REL-01）                      | 已核对远端 main 与 p2                                                                                                                                                                                                                | 评阅账号访问未单独验证                            |

## 5. 发布版本与复核

远端 main 在复核时指向 `75f2f93ce84efc3c3177379cb0afd4c622690e68`。附注标签 p2 的对象为 `4087939450e82ffce750ae98245cc9d79942bd8e`，解引用后与该提交一致。

在包含修正分类表的报告提交中运行下列命令。脚本读取两个标签的 Git 树，校对插件归入 DSH，VS Code 图标排除。原标签内的分类表缺少这两项规则。

```bash
node --test scripts/metrics/rules.test.mjs
node scripts/metrics/metrics.mjs --from final --to p2 --out docs/metrics
```

10 项测试通过。使用相同参数生成两次，[逐文件 JSON](../../docs/metrics/e5621a6-to-75f2f93.json) 和[摘要](../../docs/metrics/summary.md) 的 SHA-256 分别一致。候选之后增加了 exit 和插件管理等代码，故保留候选数据供追溯。

## 6. 验证范围

本次仅复核发布引用和指标。跨平台全套检查未重跑，VS Code 宿主演示限 Windows。DSH 校对工具另有[模型调用记录](../evidence/dsh/proofreader/live-verification.json)。
