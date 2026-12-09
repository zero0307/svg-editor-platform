# 插件安装与管理手册

> 先回答核心问题：**是的，有两套完全独立的东西**——VSCode 扩展与 CLI 插件。它们的安装、启用、禁用、卸载命令互不相通。
> 本文按“VSCode 扩展 → CLI 插件”的顺序说明，避免把 `plugin disable` 当成关闭 `[]` 标记的手段。

## 0. 先分清两个对象

|               | VSCode 扩展                                       | CLI 插件                                             |
| ------------- | ------------------------------------------------- | ---------------------------------------------------- |
| 是什么        | `svgframe.vscode-svg`（显示名 SVGFrame SVG）      | stats / dir / box / tree-modified                    |
| 作用范围      | Explorer 的 `[]` 标记、原生 Outline               | `svg>` 交互模式里的命令与图形                        |
| 安装/管理方式 | `code --install-extension` / VSIX / UI            | 写 `plugins.config.json`（B 模式）或改代码（A 模式） |
| 启用/禁用     | `code --disable-extension` / `--enable-extension` | B 模式改 `enabled`；A 模式改代码                     |
| 卸载          | `code --uninstall-extension`                      | B 模式删配置条目；A 模式删代码项                     |
| 生效时机      | 必须 Reload Window / 重启 VSCode                  | 下次启动 CLI                                         |

> 常见误解：`plugin disable` 不会去掉 `[]`；`code --disable-extension` 也不会让 `stats` 消失。它们是两个系统。

---

## 1. VSCode 扩展

### 1.1 安装（三种方式）

前置（新克隆必须）：在仓库根执行 `npm ci` 和 `npm run build:packages`。`vscode-svg` 的 `tsc` 依赖 `@svgframe/svg-xml` 已构建的 `dist`，只装依赖不构建会报 `'tsc'` 或找不到包。

```powershell
# ① VSIX（推荐，持久）
npm run package:vscode          # = build:packages + 打包扩展
code --install-extension apps/vscode-svg/dist/svgframe.vscode-svg.vsix
# 若当前已在 apps/vscode-svg 目录，用 dist/svgframe.vscode-svg.vsix

# ② Extension Development Host（F5，调试用，不安装）
# 用 VSCode 打开 apps/vscode-svg，按 F5

# ③ 手工解压（兜底，不推荐）
Expand-Archive apps/vscode-svg/dist/svgframe.vscode-svg.vsix `
  -DestinationPath $env:USERPROFILE\.vscode\extensions\svgframe.vscode-svg-0.2.0
```

也可以在 Extensions 面板 `...` → **Install from VSIX...** 选择该文件。

要求 VSCode `1.143.0` 或更高。

### 1.2 启用 / 禁用 / 卸载

```powershell
# 查看是否安装
code --list-extensions | Select-String svgframe

# 禁用（需要重载窗口）
code --disable-extension svgframe.vscode-svg
# 然后命令面板执行 Developer: Reload Window

# 重新启用
code --enable-extension svgframe.vscode-svg

# 卸载
code --uninstall-extension svgframe.vscode-svg
```

UI 操作：Extensions 面板找到 `SVGFrame SVG` → `Disable` / `Uninstall`，禁用后点 `Restart`。

注意：

- `code --disable-extension` 是**当次启动参数**；要持久禁用请用 UI 的 Disable
- 禁用后不重载窗口，`[]` 不会消失
- F5 打开的 `[Extension Development Host]` 窗口加载的是源码，不受“禁用已安装扩展”影响

### 1.3 验证

- Explorer 中 `.svg` 文件显示 `[]`（悬停提示 `SVG document`）
- `Ctrl+Shift+P` → `Outline: Focus` 显示大纲
- 点击符号定位到开始标签；编辑后大纲刷新
- `code --list-extensions` 能看到 `svgframe.vscode-svg`

### 1.4 常见问题

- **禁用/卸载后 `[]` 还在**：没有 Reload Window；或当前是 F5 开发宿主窗口；或禁用落在另一个 Profile/工作区
- **`code --install-extension` 报 ENOENT 路径重复**：已在 `apps/vscode-svg` 目录又写了 `apps/vscode-svg/...`，改用 `dist/...`
- **搜索不到扩展**：没有发布到 Marketplace，只能 VSIX 或 F5
- **Details 页截图不显示**：README 使用仓库 raw 图片地址，需要联网

---

## 2. CLI 插件

### 2.1 两种装配模式：A 与 B

|               | A 代码装配（默认）                          | B 配置装配                                                |
| ------------- | ------------------------------------------- | --------------------------------------------------------- |
| 启动          | `npm run cli`                               | `node apps/cli/dist/main.js --config plugins.config.json` |
| 插件来源      | `apps/cli/src/main.ts` 的 `embeddedPlugins` | `plugins.config.json`                                     |
| 是否读配置    | 否                                          | 是                                                        |
| 增删/禁用插件 | 改代码 + `npm run build`                    | 管理命令改配置                                            |
| 设计用途      | 证明“只改一个组合根即可接入插件”            | 证明“纯配置装配、可运维”                                  |

两种模式最终都调用同一个 `PluginInstaller`，插件集合、顺序、options 相同时输出逐字节一致。

### 2.2 管理命令（只作用于 B 配置）

```powershell
node apps/cli/dist/main.js plugin list                 [--config <file>]
node apps/cli/dist/main.js plugin install <module>     [--config <file>]
node apps/cli/dist/main.js plugin enable <module>      [--config <file>]
node apps/cli/dist/main.js plugin disable <module>     [--config <file>]
node apps/cli/dist/main.js plugin uninstall <module>   [--config <file>]
```

- `--config` 可放在任意位置；省略时用当前目录的 `plugins.config.json`
- 成功退出码 `0`，失败 `1`
- 命令只读写配置文件，**不改变当前进程**；下次 B 模式启动才生效

### 2.3 状态机

```text
不存在 ──install──> 已启用 ──disable──> 已禁用
                      ↑                    │
                      └────── enable ──────┘
不存在 <──uninstall── 已启用 / 已禁用
```

| 当前状态 | 可用命令               | 用错时的错误                                         |
| -------- | ---------------------- | ---------------------------------------------------- |
| 不存在   | `install`              | `enable/disable/uninstall` → `plugin not configured` |
| 已启用   | `disable`、`uninstall` | `install` → `plugin already configured`              |
| 已禁用   | `enable`、`uninstall`  | `install` → `plugin already configured`              |

一句话：**没有条目先 `install`；条目在但禁用用 `enable`；不想加载用 `disable`；彻底移除用 `uninstall`。**

### 2.4 命令示例

```powershell
node apps/cli/dist/main.js plugin list
# (no plugins)
# @svgframe/command-stats
# @svgframe/shape-box (disabled)

node apps/cli/dist/main.js plugin install @svgframe/command-stats
# installed @svgframe/command-stats

node apps/cli/dist/main.js plugin disable @svgframe/command-stats
# disabled @svgframe/command-stats

node apps/cli/dist/main.js plugin enable @svgframe/command-stats
# enabled @svgframe/command-stats

node apps/cli/dist/main.js plugin uninstall @svgframe/command-stats
# uninstalled @svgframe/command-stats
```

### 2.5 配置文件

默认文件：仓库根目录 `plugins.config.json`。

```json
{
  "plugins": [
    { "module": "@svgframe/command-stats" },
    { "module": "@svgframe/command-dir" },
    { "module": "@svgframe/shape-box" },
    { "module": "@svgframe/tree-modified" }
  ]
}
```

| 字段      | 必填 | 类型    | 说明                          |
| --------- | ---- | ------- | ----------------------------- |
| `module`  | 是   | string  | 包名或相对配置文件的路径      |
| `enabled` | 否   | boolean | `false` 时不加载；默认 `true` |
| `options` | 否   | object  | 只读传给插件 `activate`       |

- 顶层必须是 `{ "plugins": [...] }`
- 结构非法 → `error: invalid plugin config`，原文件不改
- 写入采用「临时文件 + rename」，失败保留原文件

### 2.6 模块解析

| `module` 写法         | 解析方式                                                                |
| --------------------- | ----------------------------------------------------------------------- |
| `@svgframe/shape-box` | 以配置文件目录为基准，通过 Node 解析（workspace 链接或 `node_modules`） |
| `./plugins/shape-box` | 相对配置文件目录；目录需有 `package.json` 的 `main` / `exports`         |
| 绝对路径              | 直接使用                                                                |

`install` 会做一次解析预检；运行时 `PluginLoader` 再解析一次并读取 `package.json` 的 `svgframe.contributes`。所以插件包必须已经构建（存在 `dist/index.js`）。

### 2.7 错误信息与退出码

| 场景         | 输出                                                                                          | 退出码 |
| ------------ | --------------------------------------------------------------------------------------------- | ------ |
| 成功         | `installed/disabled/enabled/uninstalled <module>`                                             | 0      |
| 重复安装     | `error: plugin already configured: <module>`                                                  | 1      |
| 模块无法解析 | `error: plugin not found: <module>`                                                           | 1      |
| 条目不存在   | `error: plugin not configured: <module>`                                                      | 1      |
| 配置非法     | `error: invalid plugin config`                                                                | 1      |
| 参数错误     | `error: usage: plugin <list\|install\|enable\|disable\|uninstall> [module] [--config <file>]` | 1      |
| 未知动作     | `error: unknown plugin action: <action>`                                                      | 1      |

### 2.8 A 模式下怎么增删插件

A 模式没有管理命令，必须改代码：

1. 编辑 `apps/cli/src/main.ts`
2. 删除/添加 `import` 与 `embeddedPlugins` 数组项
3. `npm run build`
4. `npm run cli`

```ts
const embeddedPlugins = [
  // { module: statsPlugin, manifest: statsPlugin.manifest },  ← 删除即“卸载”
  { module: dirPlugin, manifest: dirPlugin.manifest },
  { module: boxPlugin, manifest: boxPlugin.manifest },
  { module: treeModifiedPlugin, manifest: treeModifiedPlugin.manifest },
];
```

### 2.9 验证

```powershell
node apps/cli/dist/main.js plugin list
node apps/cli/dist/main.js --config plugins.config.json

# 在 REPL 里
svg> help
svg> init 10 10
svg> stats
```

- 未安装/已禁用：`error: unknown command: stats`
- 已启用：正常输出统计行
- 关闭全部可选插件：`--config test/fixtures/plugins/no-optional-plugins.json`

### 2.10 CLI 常见问题

- **`plugin not found`**：先 `npm run build`，或配置目录不在仓库根导致解析不到 workspace 包
- **`install` 报 already configured**：条目已存在（含禁用），改用 `enable`
- **`enable/disable` 报 not configured**：条目已被 `uninstall` 删除，先 `install`
- **改了配置但 `npm run cli` 没变化**：那是 A 模式，不读配置；加 `--config`
- **`npm run cli --config ...` 没传进去**：npm 会吞参数，必须 `npm run cli -- --config ...`

---

## 3. 两套模式对照

| 操作           | VSCode 扩展                         | CLI 插件（B 模式）        | CLI 插件（A 模式）     |
| -------------- | ----------------------------------- | ------------------------- | ---------------------- |
| 安装           | `code --install-extension <vsix>`   | `plugin install <module>` | 改 `embeddedPlugins`   |
| 启用           | `code --enable-extension`           | `plugin enable`           | 加回代码项             |
| 禁用           | `code --disable-extension` + Reload | `plugin disable`          | 删代码项               |
| 卸载           | `code --uninstall-extension`        | `plugin uninstall`        | 删代码项 + 重建        |
| 生效时机       | Reload Window                       | 下次 `--config` 启动      | `npm run build` 后启动 |
| 影响 `[]` 标记 | 是                                  | 否                        | 否                     |

**结论：两套对象、三条操作路径**（VSCode 扩展用 `code` 命令、CLI-B 用 `plugin` 命令、CLI-A 改代码）。

---

## 4. 从 GitHub 首次安装项目

```powershell
git clone https://github.com/zero0307/svg-editor-platform.git
cd svg-editor-platform

# main 是 Phase 1；Phase 2 在集成分支
git switch integration/phase2

node -v      # >= 22，推荐 24 LTS

npm ci
npm run build
npm test
```

运行：

```powershell
npm run cli                                                      # A 模式
node apps/cli/dist/main.js --config plugins.config.json          # B 模式
```

ZIP 下载：先在 GitHub 把分支切到 `integration/phase2` 再 Download ZIP；解压后没有 `.git`，跳过 `git switch`。

更多环境说明见 [项目操作整理](operations.md)。

---

## 5. 最容易混淆的 4 个场景

| 你做了什么                                     | 期望         | 实际                      | 正确做法                                                |
| ---------------------------------------------- | ------------ | ------------------------- | ------------------------------------------------------- |
| `plugin disable @svgframe/command-stats`       | `[]` 消失    | 不会，`[]` 是 VSCode 扩展 | `code --disable-extension svgframe.vscode-svg` + Reload |
| `code --disable-extension svgframe.vscode-svg` | `stats` 消失 | 不会，stats 是 CLI 插件   | `plugin disable` + `--config` 启动                      |
| 改了 `plugins.config.json` 后 `npm run cli`    | 生效         | A 模式不读配置            | 用 `--config` 启动                                      |
| `plugin uninstall` 后又 `plugin enable`        | 恢复         | `plugin not configured`   | 先 `plugin install` 再加 `enable/disable`               |

---

## 6. 相关文档

- [项目操作整理](operations.md)
- [VSCode 扩展文档](vscode.md)
- [发布清单](../quality/release-checklist.md)
- [证据索引](../quality/evidence-index.md)
- [README（运行入口）](../README.md)
