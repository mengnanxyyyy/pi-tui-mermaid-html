# pi-markdown-view

Detect ` ```mermaid ` fences in assistant replies and annotate **each** fence with its own interactive HTML viewer:

```markdown
```mermaid
flowchart LR
  A[Client] --> B[API]
```
[/tmp/pi-markdown-view-mermaid/a10d26360b40554f.html](file:///tmp/pi-markdown-view-mermaid/a10d26360b40554f.html)
```

Only a real on-disk path is written (no "打开图表" label, no failure placeholder).
If rendering fails, the fence is left unchanged.

```bash
xdg-open /tmp/pi-markdown-view-mermaid/xxxx.html
```

- 滚轮 / 触控板缩放
- 拖拽平移
- Fit / Reset
- 使用官方 Mermaid（浏览器内渲染，支持 pie / mindmap / gitGraph 等）

**不是**多图汇总页；每个图表一份独立 HTML。

## Install

```bash
cd /path/to/pi-markdown-view
npm install
pi install -l .
pi
```

After code changes: `/reload` or restart `pi`.

## Usage

1. 助手回复含 ` ```mermaid `
2. 消息被改写，代码块下出现 `HTML: /tmp/.../xxxx.html`
3. 打开该文件：

```bash
xdg-open /tmp/pi-markdown-view-mermaid/xxxx.html
# 或在资源管理器中双击
```

## Settings

```text
/mermaid-chrome
```

可开关 HTML 标注（`preferImage` 字段复用为“是否生成 HTML 标注”）。  
Chrome **不是** HTML 浏览所必需（图在浏览器里由 Mermaid 渲染）。

## Develop

```bash
npm test
npm run typecheck
```
