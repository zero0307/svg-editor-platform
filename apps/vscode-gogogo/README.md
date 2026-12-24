# SVG Gogogo

`SVG Gogogo` 是一个独立的 VSCode 扩展，把三个 DSH SVG 插件的工具能力带进 VSCode。它不修改、也不依赖原来的 `SVGFrame SVG` 扩展；`SVGFrame SVG` 继续只负责 Explorer 标记与原生 Outline。

扩展共用仓库中的 `@svgframe/svg-tools` 核心，提供检查、流程图生成、流程图校对和 SVG 场景渲染。自然语言理解由 VSCode 的 Language Model API 提供；插件本身负责校验和写出 SVG。

扩展图标使用深蓝渐变圆角底、浅蓝渐变的 `DSH` 字母艺术字、节点路径和快进双箭头；矢量源文件见 [icon-source.svg](icon-source.svg)。

## 安装

在仓库根目录构建并安装：

```powershell
npm install
npm run build:packages
npm run package -w vscode-gogogo
code --install-extension apps/vscode-gogogo/dist/svg-gogogo.vsix
```

安装后按 `Ctrl+Shift+P`，执行 `Developer: Reload Window`。扩展 ID 为 `svgframe.svg-gogogo`，显示名为 **SVG Gogogo**。

## 命令

在 VSCode 中按 `Ctrl+Shift+P`，搜索 `SVG Gogogo:`：

| 命令                                          | 输入                               | 结果                                                                 |
| --------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------- |
| **SVG Gogogo: Inspect Current SVG**           | 当前 `.svg` 文本编辑器，或选择文件 | 在输出面板和提示中显示画布尺寸、元素总数、类型统计和根层子元素 ID    |
| **SVG Gogogo: Proofread Flowchart**           | 当前 `.svg` 文本编辑器，或选择文件 | 在 Problems 面板显示缺标签、节点重叠、连线端点悬空，并定位到相关元素 |
| **SVG Gogogo: Create Flowchart from JSON**    | 当前 JSON 编辑器，或选择 JSON 文件 | 按 `nodes` / `edges` 生成并保存流程图 SVG                            |
| **SVG Gogogo: Draw from Natural Language**    | 一句自然语言描述，以及保存路径     | 通过 VSCode Language Model API 生成场景，再写出 SVG                  |
| **SVG Gogogo: Create Sketch from Scene JSON** | 当前 JSON 编辑器，或选择 JSON 文件 | 直接渲染结构化 scene，不依赖语言模型                                 |

检查结果也会写入 `SVG Gogogo` 输出面板；扩展不会在未执行创建命令时修改 SVG 文件。命令使用 VSCode 的 `workspace.fs` 保存文件，不依赖 DSH 的 `ctx.fs`。

## 创建流程图的 JSON

`Create Flowchart from JSON` 接受：

```json
{
  "nodes": [
    { "id": "a", "label": "开始", "x": 100, "y": 100 },
    { "id": "b", "label": "处理", "x": 300, "y": 100 }
  ],
  "edges": [{ "from": "a", "to": "b" }]
}
```

节点支持可选 `width`、`height`，边使用 `from` / `to`。生成逻辑与 DSH 的 `svg_create_flowchart` 共用同一个 `FlowchartBuilder`。

## 自然语言绘图

`SVG Gogogo: Draw from Natural Language` 需要 VSCode 的 `vscode.lm` 中有可用模型，例如 Copilot Chat 支持的模型，或其他实现 VSCode Language Model API 的扩展。模型把自然语言描述转换为共享的 `SketchScene` JSON，`SvgSceneRenderer` 再校验并写出 SVG。

如果执行后提示「没有可用的 VSCode 语言模型」，先确认 VSCode 已登录可用的聊天模型提供者，再执行 `Developer: Reload Window`。也可以改用不依赖模型的 `SVG Gogogo: Create Sketch from Scene JSON`。

scene 顶层是 `width`、`height`、可选 `background` 和 `elements`；支持 `rect`、`circle`、`ellipse`、`line`、`polyline`、`polygon`、`path`、`text`，并支持共同的 `id`、`fill`、`stroke`、`strokeWidth`、`opacity` 等字段。完整结构见 [DSH 自然语言绘图插件 README](../dsh-svg-sketch/README.md)。

## 构建、测试与打包

```powershell
npm run build -w svg-gogogo
npm test -w svg-gogogo
npm run package -w svg-gogogo
```

`build` 会把 `@svgframe/svg-tools` 及其运行依赖内联进 `dist/extension.js`；`vscode` 保持 external。生成的 VSIX 只包含 `package.json`、`README.md` 和 `dist/extension.js`。

## 与 DSH 的对应关系

| DSH 插件                              | DSH 工具                  | SVG Gogogo 命令                             |
| ------------------------------------- | ------------------------- | ------------------------------------------- |
| `@svgframe/dsh-plugin`                | `svg_inspect`             | `SVG Gogogo: Inspect Current SVG`           |
| `@svgframe/dsh-plugin`                | `svg_create_flowchart`    | `SVG Gogogo: Create Flowchart from JSON`    |
| `@svgframe/dsh-flowchart-proofreader` | `svg_proofread_flowchart` | `SVG Gogogo: Proofread Flowchart`           |
| `@svgframe/dsh-svg-sketch`            | `svg_sketch_create`       | `SVG Gogogo: Draw from Natural Language`    |
| `@svgframe/dsh-svg-sketch`            | 结构化 scene              | `SVG Gogogo: Create Sketch from Scene JSON` |

## 已知限制

- `Inspect Current SVG` 和 `Proofread Flowchart` 使用原课程流程图的严格 SVG 子集。由自由绘图生成的 SVG 若包含 `polygon`、`path` 等非六类基本图形，可能被严格 codec 拒绝；自由绘图请使用两个 sketch 命令。
- 不提供图形预览、自由编辑器或栅格化导出。
- 扩展只处理本地 `file` 协议下的文件。
- 自然语言命令依赖 VSCode Language Model API 模型；没有可用模型时仍可使用结构化 scene JSON。
