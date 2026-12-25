# 嵌套 box 与可选插件回归

2026-12-25 在 Windows x64、Node v26.2.0、npm 11.13.0 下复核。运行源码取自 `8f6e359`，与 `p2` 的 `packages/`、`plugins/`、`apps/` 一致。

## 复跑

在仓库根目录安装锁定依赖后执行以下命令。

```sh
npm run build
node --test dist/test/plugin-box-regression.test.js
```

[集成测试](../../../../test/plugin-box-regression.test.ts) 在同一个临时目录先后运行默认装配 A 和配置装配 B。两轮之间清空生成的 SVG，让 `dir` 看到相同的文件。也可以在空目录中用 CLI 的 `--script` 参数执行[会话文件](../../../transcript/box-roundtrip.txt)，传入脚本的绝对路径。

## 实测结果

| 需求                                     | 检查内容                                                                             | 结果                                                                                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| ASM-01、TREE-01、TREE-02、DIR-03、CMD-01 | 嵌套 box 保存再读入，修改内层文字，在 undo 和 redo 之间执行 stats、dir               | A/B 均退出 0，stderr 为空，stdout 和 SVG 分别逐字节相同。统计为 4 个叶子、2 个容器。redo 后内外两层都有星号，undo 回到保存点后星号消失 |
| BOX-03、ATTR-01                          | 关闭可选插件，读入带变换的嵌套 box 并以普通 g 保存，再启用插件读回                   | 两层均恢复 box 类型，额外子节点保留，内层矩形 x 仍为 210。分别撤销 label 和 fill 后，保存字节恢复原样                                  |
| BOX-02、BOX-03、TREE-02                  | 在同时存在 undo 和 redo 历史时制造矩形 ID 冲突、文字 ID 冲突、缺少必要部件的读入错误 | 三次失败均未发布提交事件，树和星号不变，仍能 redo、undo 和按原路径保存                                                                 |

第一项保留了一份两轮共有的[标准输出](stdout.txt)（1846 字节）和[读回后再次保存的 SVG](roundtrip.svg)（518 字节）。测试直接比较本次运行的原始字节，保留 #19 的历史会话和预期文件。

## 交叉核对

- 原有 A/B 回放的基础、box、stats-dir 三组输出一致，禁用四个可选插件后 4/4 会话匹配 `final`。独立接入提交 `bcdb30f`、`30f02c7` 共享父提交 `9cf8447`，受保护路径零改动检查通过。
- 用当前脚本从 `final` 到 `p2` 重算，并与[发布报告](../../../../docs/metrics/e5621a6-to-75f2f93.json)核对文件指标。插件类含内置能力，共 68 个文件、1949 行、圈复杂度 274。其中四个可选插件共 22 个文件、706 行、圈复杂度 96，box 占 7 个文件、293 行、圈复杂度 43。

```sh
node scripts/assembly/replay.mjs --integration 8f6e359 --out artifacts/box-review/assembly --work artifacts/box-review/work
node scripts/assembly/diff-evidence.mjs --framework 9cf8447 --code bcdb30f --config 30f02c7 --integration 8f6e359 --out artifacts/box-review/diff
node --test scripts/metrics/rules.test.mjs
node scripts/metrics/metrics.mjs --from final --to p2 --out artifacts/box-review/metrics
node scripts/metrics/verify-report.mjs --report docs/metrics/e5621a6-to-75f2f93.json --candidate artifacts/box-review/metrics/e5621a6-to-75f2f93.json
```
