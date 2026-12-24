# SVG 自然语言绘图插件（@svgframe/dsh-svg-sketch）

`@svgframe/dsh-svg-sketch` 是一个本地 DSH bundle，向 DSH agent 提供一个工具 `svg_sketch_create`。DSH agent 先把用户的自然语言绘图请求整理成结构化场景，工具再校验场景、渲染 SVG，并通过宿主注入的 `ctx.fs` 写入指定路径。

自然语言理解发生在 DSH agent 一侧，不在插件里：工具不调用模型，也不解析中文提示词，只接受并校验结构化场景。插件运行时不访问网络，也不直接使用 Node 文件系统 API。

> 包为 `private: true`，只从源码本地构建与安装；**未发布到 npm，也没有上架任何插件市场**。

## 工具契约

| 项       | 内容                                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 名称     | `svg_sketch_create`                                                                                                                               |
| 参数     | `path`、`width`、`height`、`background?`、`elements`                                                                                              |
| 成功返回 | `{ path, width, height, elements }`，其中 `elements` 是已渲染的场景元素数，不含背景                                                               |
| 渲染文本 | `created <path>: canvas <width>x<height>, <elements> elements`                                                                                    |
| 文件行为 | 输入校验与渲染都成功后才解析并写入；每次写入完整文件，不读取旧内容、不合并、不备份                                                                |
| 错误     | 输入错误抛 `Invalid svg_sketch_create arguments: ...`；XML 安全等渲染错误抛 `Invalid sketch scene: ...`；宿主解析、写入或取消信号错误原样向上传递 |

`path`、`width`、`height`、`background`、`elements` 都是工具顶层参数，场景本体则是 `width`、`height`、`background`、`elements` 四个字段。未知的顶层参数、未知的场景字段或不属于所选元素类型的字段都会被拒绝。

### 场景根字段

| 字段         | 类型   | 必填 | 说明                                                                                                                 |
| ------------ | ------ | ---- | -------------------------------------------------------------------------------------------------------------------- |
| `width`      | number | 是   | 画布宽度，有限且大于 0，单位为 SVG 用户单位                                                                          |
| `height`     | number | 是   | 画布高度，有限且大于 0                                                                                               |
| `background` | string | 否   | 非空的 SVG 绘制值，如 `#f8fafc`、`ivory`、`none`；渲染为铺满画布、位于全部元素之后的 `<rect>`，**不计入** `elements` |
| `elements`   | array  | 是   | 场景元素，按数组顺序绘制（后者覆盖前者）；可为空数组，得到空白或只有背景的画布                                       |

`path` 必须是传给工具的非空字符串，由宿主 `ctx.fs` 解析；返回的 `path` 是调用时传入的原值，不是解析后的绝对路径。解析、权限与沙箱拒绝都由宿主的文件服务负责。

### 通用元素字段

每个元素是一个对象，用 `type` 指定种类。以下字段除 `type` 外均可选：

| 字段          | 类型   | 说明                                                                                  |
| ------------- | ------ | ------------------------------------------------------------------------------------- |
| `type`        | string | 必填：`rect`、`circle`、`ellipse`、`line`、`polyline`、`polygon`、`path`、`text` 之一 |
| `id`          | string | 非空且在场景内唯一；重复时报告首次使用该 id 的元素下标                                |
| `fill`        | string | 非空 SVG 填充绘制值，如 `#2563eb`、`navy`、`none`、`transparent`                      |
| `stroke`      | string | 非空 SVG 描边绘制值                                                                   |
| `strokeWidth` | number | 有限的、大于 0 的描边宽度，输出为 `stroke-width`                                      |
| `opacity`     | number | 0 到 1（含端点）的不透明度                                                            |

### 各元素的字段

| `type`     | 必填字段                                            | 可选字段                                             |
| ---------- | --------------------------------------------------- | ---------------------------------------------------- |
| `rect`     | `x`、`y`、`width`、`height`（`width`/`height` > 0） | `rx`、`ry`（大于等于 0 的圆角半径）                  |
| `circle`   | `cx`、`cy`、`r`（`r` > 0）                          | —                                                    |
| `ellipse`  | `cx`、`cy`、`rx`、`ry`（`rx`/`ry` > 0）             | —                                                    |
| `line`     | `x1`、`y1`、`x2`、`y2`（有限数字）                  | —                                                    |
| `polyline` | `points`                                            | —                                                    |
| `polygon`  | `points`                                            | —                                                    |
| `path`     | `d`                                                 | —                                                    |
| `text`     | `x`、`y`、`text`                                    | `fontSize`、`fontFamily`、`fontWeight`、`textAnchor` |

补充约定：

- 所有数字必须是有限的 JSON 数字（不能是数字字符串）；除已注明「大于等于 0」的字段外，尺寸、半径、字号和 `strokeWidth` 都必须大于 0。
- `points` 是非空的坐标对字符串，例如 `"10,20 30,40 50,20"`：数字个数为偶数、全部有限，数字之间用空白或逗号分隔。输出会规范化为单空格分隔的 `x,y` 对。`polyline` 不闭合，`polygon` 自动闭合。
- `d` 是非空的 SVG 路径数据，例如 `"M 10 10 L 90 90 Z"`。
- `text` 是非空字符串，作为一个 `<text>` 的文本内容写入并做 XML 转义；不会自动换行、测量宽度或避让其他元素。
- `fontSize` 大于 0；`fontFamily` 非空；`fontWeight` 传字符串：`"normal"`、`"bold"`、`"bolder"`、`"lighter"`，或 1 到 1000 的数字字符串（如 `"700"`）；`textAnchor` 为 `"start"`、`"middle"`、`"end"` 之一，省略时采用 SVG 默认的 `start`。
- 未提供的可选字段不会出现在输出中，由 SVG 默认值决定（例如未写 `fill` 时按 SVG 默认填黑，未写 `stroke` 时无描边）。输出是确定性的：两空格缩进，无 XML 声明、无结尾换行，文本与属性值中的 `& < > " '` 会转义。

## 参数示例

下面的调用会写出 `artifacts/hello.svg`（宽 800、高 600、3 个元素），返回 `{ "path": "artifacts/hello.svg", "width": 800, "height": 600, "elements": 3 }`，模型看到的结果文本为 `created artifacts/hello.svg: canvas 800x600, 3 elements`。

```json
{
  "path": "artifacts/hello.svg",
  "width": 800,
  "height": 600,
  "background": "#f8fafc",
  "elements": [
    {
      "type": "rect",
      "id": "card",
      "x": 80,
      "y": 80,
      "width": 360,
      "height": 200,
      "rx": 24,
      "fill": "#2563eb",
      "stroke": "#0f172a",
      "strokeWidth": 2,
      "opacity": 0.9
    },
    {
      "type": "text",
      "id": "title",
      "x": 260,
      "y": 188,
      "text": "Hello & <SVG>",
      "fontSize": 40,
      "fontFamily": "Georgia, serif",
      "fontWeight": "bold",
      "textAnchor": "middle",
      "fill": "#ffffff"
    },
    {
      "type": "path",
      "id": "wave",
      "d": "M 480 320 C 520 200 600 240 680 160",
      "fill": "none",
      "stroke": "#f97316",
      "strokeWidth": 6
    }
  ]
}
```

## 自然语言提示示例

在 DSH 会话中直接描述想要的图和输出路径，由具备该工具的 agent 将其转成上述场景并调用 `svg_sketch_create`：

- 「请用 svg_sketch_create 画一张 800×600 的欢迎海报，保存到 artifacts/hello.svg：浅灰背景，左侧蓝色圆角卡片，卡片里居中写白色粗体 `Hello SVG`，右侧一条橙色曲线。」
- 「在 plan.svg 里画一个 960×240 的三步流程条：三个等宽圆角矩形横向排开，分别写『收集』『整理』『发布』，相邻矩形之间用短横线连接，背景用白色。」
- 「画一个 256×256 的图标保存为 icons/star.svg：深蓝色圆形底，中间一个白色五角星多边形，圆底部加一条紫色描边曲线。」

这些是给 agent 的提示词，不是工具参数。坐标、元素类型、颜色和层级都由 agent 负责决定；需要精确布局时，请在提示里说明画布尺寸、位置、颜色或比例。工具不读取已有 SVG 做局部修改：若要改图，让 agent 重新生成完整场景并覆盖同一路径，旧内容会被整体替换。

## 构建与测试

在仓库根目录执行（仓库要求 Node >= 22，使用 npm workspaces）：

```powershell
npm ci
npm run build -w @svgframe/dsh-svg-sketch
npm test -w @svgframe/dsh-svg-sketch
```

- `build`：`tsc` 编译 `src/` 和 `test/` 到 `dist/`，随后 `build.mjs` 用 esbuild 把 `dist/src/index.js` 打成自包含 ESM 文件 `dist/plugin.js`。`dist/` 不入库，安装前必须先构建。
- `test`：先执行同样的构建，再运行 `node --test "dist/test/*.test.js"`。测试覆盖场景渲染器、工具契约与错误路径，以及插件注册/卸载、日志和 `ctx.fs` 接线；全部使用内存 gateway 与 fake DSH context，不启动 CLI 子进程，也不需要模型凭据。
- 需要分发时执行 `npm pack -w @svgframe/dsh-svg-sketch`，生成的 tgz 只含 `dist/plugin.js`、`cordis.patch.yml` 和 `package.json`，装进 profile 后无需再安装依赖。

本次实现实跑（Node v26.13.0、npm 12.2.1）：`npm test -w @svgframe/dsh-svg-sketch` 共 24 项全部通过，其中插件生命周期 6 项、渲染器 11 项、工具契约与错误路径 7 项；`dist/plugin.js` 打包成功。

另在本机 DSH **0.3.0-rc.4** 的隔离临时 profile 中验证了真实加载：`dsh plugin --profile sketchtemp add apps/dsh-svg-sketch` 安装成功，启动该 profile 时输出 `[svgframe-svg-sketch] registered svg_sketch_create` 与 `[svgframe-svg-sketch] disposed; registry-residue=none`。该验证使用临时 `DSH_HOME`，没有修改桌面 profile；未执行依赖模型凭据的自然语言调用。

## 安装到本地 DSH profile

包是私有的，只能本地安装。先按上一节完成构建，再选择目标 DSH 版本提供的本地 bundle 安装方式：

1. **带插件页面的 DSH Desktop**：打开 Plugins（插件）→ Add plugin（添加插件）→ 选择本目录 `apps/dsh-svg-sketch` 的绝对路径。DSH 会读取 `package.json` 的 `dsh.bundle.patch` 指向的 `cordis.patch.yml`，插入插件行 `svgframe-svg-sketch`。
2. **提供 `plugin_manager` 的会话**：用 `install_bundle` 动作把本目录的绝对路径作为目标安装。安装会改动当前 profile，请在确实要启用本插件时执行。
3. **手动装配到某个 profile**（宿主没有上述入口，或仓库记录的 DSH 0.2.2-rc.5 手工验证方式）：
   1. 在仓库根目录执行 `npm pack -w @svgframe/dsh-svg-sketch`，得到 `svgframe-dsh-svg-sketch-0.1.0.tgz`（具体路径以 npm 输出为准）。
   2. 把包安装进目标 profile：在 profile 目录执行 `npm install --offline <tgz 的绝对路径>`，或把 tgz 解包到该 profile 的 `node_modules/@svgframe/dsh-svg-sketch/`。在运行中的 profile shell 里，profile 目录是 `$env:DSH_PROFILE_DIR`；也可以从 `%DSH_HOME%\profiles\<profile>` 找到它。
   3. 编辑该 profile 的 `package.json`，在 `dsh.profile.bundles` 数组里追加 `"@svgframe/dsh-svg-sketch"`，保留已有条目。
   4. 重启 DSH（或至少新开一个会话）。

bundle 的 patch 默认 `config.log: true`。宿主启用插件时会在标准输出打印 `[svgframe-svg-sketch] registered svg_sketch_create`，卸载时打印 `[svgframe-svg-sketch] disposed; registry-residue=none`；若宿主不展示标准输出，以新会话的工具列表中是否出现 `svg_sketch_create` 为准。宿主缺少 `ctx.fs` 时插件不会激活，这是预期行为。

卸载时，通过安装它的插件页面/`plugin_manager` 移除，或从 `dsh.profile.bundles` 删除该包名并卸载依赖，然后重启。插件不写环境变量，也不在 profile 之外保存状态。

## 源码与测试入口

| 文件                                                                                                     | 内容                                                                                  |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [src/index.ts](src/index.ts)                                                                             | 对外导出插件入口、工具构造器、网关、渲染器和场景类型                                  |
| [src/DshSketchPlugin.ts](src/DshSketchPlugin.ts)                                                         | DSH 插件入口：`name`、`inject`、`apply`；在一个 `ctx.effect` 中注册工具并返回注销清理 |
| [src/ToolDefinitions.ts](src/ToolDefinitions.ts)                                                         | `svg_sketch_create` 的参数 schema、输入校验、渲染调用、网关写入与结果摘要             |
| [src/SketchScene.ts](src/SketchScene.ts)                                                                 | 场景与八种元素的 TypeScript 类型                                                      |
| [src/SvgSceneRenderer.ts](src/SvgSceneRenderer.ts)                                                       | 严格校验并确定性序列化为 SVG（含 XML 转义）                                           |
| [src/SvgFileGateway.ts](src/SvgFileGateway.ts)、[src/CtxFsSvgFileGateway.ts](src/CtxFsSvgFileGateway.ts) | 文件访问抽象及其到宿主 `ctx.fs` 的绑定；源码不 import Node `fs`                       |
| [test/tools.test.ts](test/tools.test.ts)                                                                 | 工具的合法场景、返回摘要、XML 输出、八种元素、无效输入、网关错误与取消信号            |
| [test/plugin.test.ts](test/plugin.test.ts)                                                               | fake DSH context/registry：注册、清理、日志开关、`ctx.fs` 接线                        |
| [test/renderer.test.ts](test/renderer.test.ts)                                                           | 渲染器级回归：属性顺序、转义、背景、非法字段、数值、id、points 与 XML 字符            |
| [test/FakeSvgFileGateway.ts](test/FakeSvgFileGateway.ts)                                                 | 内存 gateway：记录解析与写入、可注入解析/读取/写入错误                                |
| [cordis.patch.yml](cordis.patch.yml)、[package.json](package.json)                                       | profile 插件行、包入口、打包产物清单与 DSH bundle 声明                                |

## 限制与边界

- 工具不是语言模型，也不做排版：它不会从提示词推断坐标，不自动布局、避让、换行、测量文字宽度或修正越界；这些由 agent 生成的场景负责。
- 只支持上面列出的八种基本元素和字段。没有渐变/图案/滤镜/箭头标记（marker）/裁剪/蒙版/图像/动画/脚本/`foreignObject`，也没有 `defs`、`style`、`class`、`transform` 或任意属性。箭头等效果需要用 `line`、`polyline`、`polygon` 等基本元素自行拼出。
- `d` 只检查非空与 XML 安全，不完整解析 SVG 路径语法；`points` 只接受数字坐标对。`fill`/`stroke` 只检查非空字符串，不校验绘制值是否有效。路径数据或颜色写错时，文件仍可能写出，但浏览器/查看器的渲染结果可能缺图或与预期不符。
- 插件不栅格化、不预览，也不做视觉回归；字体是否可用、文字是否溢出、对比度和叠放效果取决于查看器。写出成功不等于视觉正确，建议在查看器中打开生成的文件核对。
- 只写不读：不编辑已有 SVG、不合并图层、不做撤销或备份；每次调用覆盖整个目标文件。目录创建、路径权限、沙箱拒绝和写入的原子性由宿主 `ctx.fs` 决定。
- 只有 `svg_sketch_create` 一个工具，不包含读取、检查或转换 SVG 的能力；需要时请配合其他工具或插件。
- 自动化测试使用 fake gateway 与 fake DSH context，不覆盖模型生成质量、真实写入权限或自然语言调用的结果；这些需要在目标 DSH 环境中验收。接口基线是仓库已记录的 DSH 0.2.2-rc.5 插件入口（`apply`/`inject`、`ctx.tools.register`、`ctx.fs` 与 `dsh.bundle.patch`）；本机 DSH 0.3.0-rc.4 的临时 profile 已确认可装载、注册和卸载，其他 DSH 版本或接口变化仍需重新验证。
