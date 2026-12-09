# SVGFrame SVG

一个面向 SVG 文档的轻量 VSCode 扩展，提供两项能力：

1. **Explorer 文件标记**：在资源管理器中给普通 `.svg` 文件加上 `[]` 徽标，便于快速识别 SVG 文件。
2. **原生 Outline**：在 VSCode 自带的大纲视图中显示 SVG 的元素树，并支持点击定位到源码中的开始标签。

扩展不修改 SVG 文件内容，也不提供图形预览或编辑器，只是给现有文件浏览与大纲视图补充信息。

## 效果展示

### Explorer 中的 SVG 标记

普通 `.svg` 文件显示 `[]`；目录、非 SVG 文件没有标记，文件名和内容都不变。

![Explorer 中 SVG 文件旁的 [] 标记](https://raw.githubusercontent.com/zero0307/svg-editor-platform/integration/phase2/doc/evidence/vscode/badge.png)

### 原生 Outline 与点击定位

大纲显示根、容器与叶子元素；点击 `circle#dot` 后，光标定位到该元素的开始标签。

![Outline 显示 SVG 元素树并定位到开始标签](https://raw.githubusercontent.com/zero0307/svg-editor-platform/integration/phase2/doc/evidence/vscode/outline.png)

### 不完整 XML 的处理

SVG XML 不完整时显示空大纲并给出提示，扩展不会崩溃。

![不完整 SVG 显示空大纲](https://raw.githubusercontent.com/zero0307/svg-editor-platform/integration/phase2/doc/evidence/vscode/outline-broken.png)

## 功能说明

### 文件标记 `[]`

- 只对**普通文件**且扩展名为 `.svg` 的条目显示（大小写不敏感，`.SVG` 同样生效）
- 以下情况不显示标记：目录、符号链接、非 `file` 协议（如远程/虚拟文档）、非 `.svg` 文件、无法读取的文件
- 标记带悬停提示 `SVG document`
- 不改变文件名、文件内容或 Git 状态

### 原生 Outline

- 显示 `<svg>` 根、容器（如 `<g>`）和叶子元素
- 有 `id` 的元素显示为 `tag#id`，没有 `id` 时只显示 `tag`
- 使用元素在源码中的真实范围定位，不通过搜索标签文本猜测
- 点击大纲中的符号，光标跳到该元素的开始标签
- 文档编辑后大纲会自动刷新
- SVG XML 不完整时显示空大纲并给出提示，不会让扩展崩溃
- 允许无 `id` 元素和扩展不认识的 SVG 标签，不补 `id`、不做 CLI 风格的严格导入校验

## 环境要求

- VSCode `1.143.0` 或更高版本
- 工作在本地 `file` 协议的文件夹中（远程/虚拟文件系统不显示标记，大纲能力取决于 VSCode 是否提供文档内容）

## 安装

### 方式一：安装 VSIX

```powershell
code --install-extension svgframe.vscode-svg.vsix
```

也可以在 VSCode 的 Extensions 面板右上角 `...` → `Install from VSIX...` 选择该文件。

### 方式二：开发模式（不安装）

1. 用 VSCode 打开扩展源码目录
2. 按 `F5` 启动 Extension Development Host
3. 在打开的示例工作区中查看标记与大纲

开发宿主窗口里的扩展不受“禁用已安装扩展”影响；关闭该窗口即结束。

## 使用

1. 打开一个包含 `.svg` 文件的文件夹
2. 在 Explorer 中确认 SVG 文件旁出现 `[]`
3. 打开任意 SVG 文件（如需要，把 `.svg` 关联到文本编辑器）
4. 按 `Ctrl+Shift+P`，执行 `Outline: Focus`
5. 在大纲中点击元素，光标定位到对应开始标签

## 构建、测试与打包（仓库内开发）

在仓库根目录先安装依赖并构建内部包（`vscode-svg` 的 `tsc` 依赖 `@svgframe/svg-xml` 的 `dist`）：

```powershell
npm ci
npm run build:packages
```

然后：

```powershell
npm run build -w vscode-svg       # TypeScript 编译 + esbuild 打成单文件 dist/extension.js
npm test -w vscode-svg            # node:test：判定层、Outline 模型、映射与读取
npm run package -w vscode-svg     # 使用 vsce 生成 dist/svgframe.vscode-svg.vsix
```

> 也可以直接执行 `npm run package:vscode`（仓库根），它会先 `build:packages` 再打包扩展。

`build` 会把 `@svgframe/svg-xml` 及运行依赖内联进 `dist/extension.js`，`vscode` 保持 external；因此安装 VSIX 的目标机不需要 `npm install`。

代码结构：

- 判定层：`SvgFileDecorator`（纯函数式判定，不依赖 VSCode API）
- 模型层：`SvgOutlineModel`、`SvgSyntaxOutlineMapper`
- 适配层：`SvgFileDecorationProvider`、`SvgDocumentSymbolProvider`
- 入口：`extension.ts` 负责 `activate` / `deactivate`，注册与释放 provider

## 禁用与卸载

```powershell
# 禁用（需要重载窗口才生效）
code --disable-extension svgframe.vscode-svg

# 重新启用
code --enable-extension svgframe.vscode-svg

# 卸载
code --uninstall-extension svgframe.vscode-svg
```

禁用或卸载后，执行 `Developer: Reload Window`（或重启 VSCode），`[]` 标记与 Outline 才会消失。

## 已知限制

- 只处理本地 `file` 协议下的普通 `.svg` 文件
- 不提供 SVG 预览、编辑或导出功能
- Outline 按 XML 结构展示，不套用 CLI 的严格导入白名单
- 不完整 XML 不显示任何符号（显示空大纲），不会尝试修复
- 扩展图标与详情页内容随 VSIX 一起安装，更新后需要重载窗口
