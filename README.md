# pi-tui-mermaid-html

**专为 VS Code 终端里跑 [Pi](https://pi.dev) 设计的 Mermaid 扩展。**

在 TUI 里，助手回复中的 ` ```mermaid ` 代码块无法直接当图看。本扩展会在**每个** Mermaid 代码块下方自动补一行本地 HTML 路径；在 VS Code 里点开或用终端打开后，即可缩放、拖拽查看完整图表。

```text
助手回复（TUI 文本）
  └── ```mermaid ... ```
  └── HTML: /tmp/pi-markdown-view-mermaid/xxxx.html   ← 本扩展写入
           └── 浏览器 / VS Code Simple Browser 打开
                 滚轮缩放 · 拖拽平移 · Fit / Reset
```

## 为什么特别适合 VS Code 终端

| 痛点 | 本扩展做法 |
|------|------------|
| VS Code 集成终端 + Pi TUI 只能显示文本 | 不改 TUI 渲染模型，只在消息里追加可点击的本地 HTML 路径 |
| 终端里看不清大图 / 复杂图 | 每个图独立 HTML，浏览器内矢量缩放，文字可选中 |
| 远程 SSH / 本机混用 | HTML 自包含（内联 Mermaid），`file://` 与 Simple Browser 都能开 |
| 多图挤在一页难定位 | **一图一文件**，对应原始代码块，不会汇总成大杂烩页 |

典型工作流：

1. 在 **VS Code 终端** 启动 `pi`
2. 让助手画架构图 / 流程图（输出 ` ```mermaid `）
3. 消息结束后，代码块下出现 `HTML: /tmp/.../*.html`
4. 在 VS Code 中：
   - **Ctrl/Cmd + 单击**路径（若终端支持链接），或
   - 命令面板 → **Simple Browser: Show** → 粘贴 `file:///tmp/...html`，或
   - 终端执行 `xdg-open /tmp/pi-markdown-view-mermaid/xxxx.html`（Linux）
5. 在页面里滚轮缩放、拖拽平移

> 渲染失败时**不会**写假路径或错误占位，原代码块保持不变。

## 效果示意

```markdown
```mermaid
flowchart LR
  A[Client] --> B[API]
```
HTML: /tmp/pi-markdown-view-mermaid/a10d26360b40554f.html
```

浏览器打开后支持：

- 滚轮 / 触控板缩放
- 拖拽平移
- Fit / Reset
- 官方 Mermaid（`pie` / `mindmap` / `gitGraph` 等）
- 复制源码 / 节点文案（页面内按钮）

## 安装（VS Code 终端）

在 VS Code 打开本仓库，用集成终端执行：

```bash
git clone git@github.com:mengnanxyyyy/pi-tui-mermaid-html.git
cd pi-tui-mermaid-html
npm install
pi install -l .
pi
```

改代码后在 Pi 里 `/reload`，或重启 `pi`。

也可从本地路径安装：

```bash
pi install -l /绝对路径/pi-tui-mermaid-html
```

## 使用

1. VS Code 终端运行 `pi`
2. 对话中出现 ` ```mermaid ` 块
3. 消息完成后，块下方多一行：`HTML: /tmp/pi-markdown-view-mermaid/<hash>.html`
4. 用浏览器或 VS Code Simple Browser 打开该文件

### VS Code 打开 HTML 的几种方式

```bash
# Linux 桌面：系统默认浏览器
xdg-open /tmp/pi-markdown-view-mermaid/xxxx.html

# macOS
open /tmp/pi-markdown-view-mermaid/xxxx.html

# 仅用 VS Code 编辑器打开源码（不是交互预览）
code /tmp/pi-markdown-view-mermaid/xxxx.html
```

推荐预览：

1. `Ctrl+Shift+P`（macOS：`Cmd+Shift+P`）
2. 运行 **Simple Browser: Show**
3. 输入：`file:///tmp/pi-markdown-view-mermaid/xxxx.html`

HTML 落盘目录固定为：

```text
/tmp/pi-markdown-view-mermaid/
```

## 设置

在 Pi TUI 中：

```text
/mermaid-chrome
```

（别名：`/mermaid-config`）

可配置：

| 项 | 说明 |
|----|------|
| 开关 HTML 标注 | `preferImage` 复用为「是否在代码块下写 HTML 路径」，默认开启 |
| Chrome 路径 | **HTML 预览不需要 Chrome**（图在浏览器里由 Mermaid 渲染）；路径仅留给可选/后续 PNG 能力 |

配置文件：

- 用户级：`~/.pi/agent/markdown-view.json`
- 项目级：`.pi/markdown-view.json`

## 限制

- 单条消息最多处理 **12** 个 Mermaid 块
- 单块源码超过约 **80_000** 字符会跳过
- 仅在助手消息正常结束时改写；`error` / `aborted` 不处理
- 依赖本机可写 `/tmp`（或系统临时目录）

## 开发

```bash
npm test
npm run typecheck
# 或
npm run check
```

## 许可证

MIT
