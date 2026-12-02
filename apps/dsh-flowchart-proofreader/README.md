# SVG 流程图校对插件

在课程集成版仓库根目录运行 `npm ci`、`npm run build:packages` 和 `npm run build -w @svgframe/dsh-flowchart-proofreader`，再用 `npm pack -w @svgframe/dsh-flowchart-proofreader` 生成独立安装包。插件使用 DSH 0.2.2-rc.5 的工具注册接口和宿主只读文件服务，可与流程图生成插件安装在同一 profile。

对话示例：“请用 svg_proofread_flowchart 检查 diagram.svg，并告诉我应核对哪些元素。”

适用课程生成器的矩形节点、同 ID 加 `-label` 的文字和直线连线。矩形内部面积相交时提示重叠；仅接触边界时通过。连线端点在任一矩形内部或边界上均视为已连接。返回节点数、逐项规则与元素 ID、导入警告；无效或超出课程 codec 支持范围的输入沿用 codec 的报错行为。校对仅读取文件。
