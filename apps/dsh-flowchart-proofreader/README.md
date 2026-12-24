# SVG 流程图校对插件开发指南

`@svgframe/dsh-flowchart-proofreader` 0.1.0 为 DeepSeek Harness 0.2.2-rc.5 提供只读工具 `svg_proofread_flowchart`。把课程生成器输出的 SVG 放在 DSH 工作区后，可以问：“请用 svg_proofread_flowchart 检查 diagram.svg，按元素 ID 列出需要核对的位置。”生成和校对插件可以共用一个 profile。

## 工具契约与规则

输入为 `{"path":"diagram.svg"}`，路径由宿主解析。返回的 `nodeCount` 是矩形节点数，`findings` 每项包含规则名、相关元素 ID 和中文说明；`warnings` 保留 SVG 解码器的导入警告。解析或文档校验失败时，工具调用报错。阅读结果时，应同时查看发现列表和导入警告。

| 规则                | 触发条件                                                                         | 定位信息                    |
| ------------------- | -------------------------------------------------------------------------------- | --------------------------- |
| `missing-label`     | 对矩形 `id` 查找 `id-label`。元素缺失、类型不是 `text`，或去除首尾空白后文本为空 | 矩形 ID                     |
| `overlap`           | 两个矩形在横纵两个方向的交集长度均大于零。共边、共角均允许                       | 两个节点 ID，每对只报告一次 |
| `detached-endpoint` | 分别检查直线两端；端点位于所有矩形的边界和内部之外时报告                         | 连线 ID、端点序号和坐标     |

这些约定适用于由矩形、配套文字和直线组成的课程流程图。端点落入任一矩形即通过几何检查；判断箭头是否连到了业务上预期的节点，仍需结合图意。文字检查采用 ID 配对，对文字的遮挡和排版需另行查看。

严格 codec 不接受百分比宽高、`style`、`path` 等结构时，校对器会退回只读语法树，并按同样的三条规则查找 `rect`、`id-label` 与 `line`。这是宽松读取模式，不代表这些 SVG 能被课程编辑器的严格输入链路载入。

## 代码入口与一次调用

| 文件                                                               | 开发时看哪里                                                                                                                                                                                  |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [src/index.ts](src/index.ts)                                       | `apply` 通过宿主 effect 注册工具；effect 回调将注销函数交给宿主，供卸载时调用。工具先检查路径与取消信号，通过 `ctx.fs.resolve` 和 `readText` 读取文件，再调用规则函数。整个过程只需要读权限。 |
| [src/proofread.ts](src/proofread.ts)                               | `proofread(source)` 为本次调用注册内置图形，使用 `XmlSvgCodec` 解码并校验文档，然后依次检查标签、节点对和直线端点。新增规则时在这里生成带 ID 的发现。                                         |
| [test/proofread.test.ts](test/proofread.test.ts)                   | 规则级回归覆盖空白文字、错误 XML、共边与重叠、边界端点与悬空端点。修改规则时在这里补充触发样例和边界样例。                                                                                    |
| [cordis.patch.yml](cordis.patch.yml)、[package.json](package.json) | 声明 profile 中的插件行、包入口与打包内容。esbuild 将课程框架内联到 `dist/plugin.js`。                                                                                                        |

## 构建、测试和独立安装

从仓库根目录执行以下命令。先构建课程框架，再编译校对插件；最后一条命令输出可安装的 tgz 文件。

```sh
npm ci
npm run build:packages
npm test -w @svgframe/dsh-flowchart-proofreader
npm run build -w @svgframe/dsh-flowchart-proofreader
npm pack -w @svgframe/dsh-flowchart-proofreader
```

可在仓库外的新 npm 项目中执行 `npm install --offline <tgz的绝对路径>` 验证独立包。要在 DSH 中调用它，还需将包安装进目标 profile，并在该 profile 的 `package.json` 的 `dsh.profile.bundles` 数组追加 `@svgframe/dsh-flowchart-proofreader`，保留已有条目。重启会话后，显式指定工具名和工作区相对路径。隔离 profile 的创建与加载方法参见[课程 DSH 宿主说明](../../doc/guide/dsh.md)。

## 用两张样图复验

将[正常图 clean.svg](../../doc/evidence/dsh/proofreader/clean.svg) 和[问题图 review.svg](../../doc/evidence/dsh/proofreader/review.svg) 放入 DSH 工作区。在已配置模型的会话中输入：

> 请只调用 svg_proofread_flowchart，依次校对 clean.svg 和 review.svg，每张图各调用一次。报告实际发现及元素 ID，不要修改文件。

正常图应返回 2 个节点、0 项发现。问题图也有 2 个节点，应返回 3 项发现：`end` 缺少非空文字、`start` 与 `end` 重叠、`connector-1` 的第二个端点 `(700, 74)` 悬空。复验时核对工具实际返回的规则、ID 和坐标，并比较两份输入各自在调用前后的 SHA-256。

2026-12-02 的真实 DSH 会话和离线安装验收均得到上述结果。六笔功能与验收提交按开发顺序保留。[离线结果](../../doc/evidence/dsh/proofreader/verification.json) · [脱敏会话记录与文件摘要](../../doc/evidence/dsh/proofreader/live-verification.json) · [PR #40 的六个节点](https://github.com/zero0307/svg-editor-platform/pull/40/commits)

## examples 下的校对测试样例

仓库 `examples/` 下还提供了五份可直接用于 `SVG Gogogo: Proofread Flowchart` 与 `svg_proofread_flowchart` 的测试数据：

| 文件                                                                                  | 预期结果                                                                                          |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| [proofreader-clean.svg](../../examples/proofreader-clean.svg)                         | 3 个节点，0 项发现                                                                                |
| [proofreader-missing-label.svg](../../examples/proofreader-missing-label.svg)         | 2 个节点，`missing-label`：`end`                                                                  |
| [proofreader-overlap.svg](../../examples/proofreader-overlap.svg)                     | 2 个节点，`overlap`：`left`、`right`                                                              |
| [proofreader-detached-endpoint.svg](../../examples/proofreader-detached-endpoint.svg) | 2 个节点，`detached-endpoint`：`connector-1`                                                      |
| [proofreader-multiple-issues.svg](../../examples/proofreader-multiple-issues.svg)     | 4 个节点，3 项发现：`missing-label`：`c`；`overlap`：`a`、`b`；`detached-endpoint`：`connector-4` |
