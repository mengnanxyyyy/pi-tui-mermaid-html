import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);

export interface MermaidHtmlResult {
  htmlPath?: string;
  error?: string;
}

function cacheDir(): string {
  return join(tmpdir(), "pi-markdown-view-mermaid");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Escape for embedding inside a JS template string delimited by backticks. */
function escapeForJsTemplate(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/`/g, "\\`")
    .replace(/\$\{/g, "\\${");
}

/** mermaid.min.js is safe to inline: it does not contain the substring </script. */
function loadMermaidBundleSync(): string {
  return readFileSync(require.resolve("mermaid/dist/mermaid.min.js"), "utf8");
}

/**
 * Build a self-contained HTML page for one Mermaid diagram.
 *
 * - Inlined Mermaid (works under file:// / VS Code Simple Browser)
 * - Wheel zoom + drag pan (vector-friendly; text stays selectable)
 * - Copy source / copy node labels
 */
export function buildMermaidViewerHtml(
  source: string,
  title = "Mermaid diagram",
  mermaidBundle = loadMermaidBundleSync(),
): string {
  const safeTitle = escapeHtml(title);
  const sourceForJs = escapeForJsTemplate(source);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #11111b;
      --panel: #1e1e2e;
      --text: #cdd6f4;
      --muted: #a6adc8;
      --accent: #89b4fa;
      --border: #313244;
      --ok: #a6e3a1;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      height: 100%;
      overflow: hidden;
      background: var(--bg);
      color: var(--text);
      font: 14px/1.4 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
      -webkit-font-smoothing: antialiased;
      text-rendering: geometricPrecision;
    }
    .toolbar {
      position: fixed;
      inset: 0 0 auto 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      padding: 10px 12px;
      background: color-mix(in srgb, var(--panel) 92%, black);
      border-bottom: 1px solid var(--border);
      backdrop-filter: blur(8px);
    }
    .toolbar strong { color: var(--accent); font-weight: 600; margin-right: 4px; }
    .toolbar .hint { color: var(--muted); font-size: 12px; margin-left: auto; }
    button {
      appearance: none;
      border: 1px solid var(--border);
      background: var(--panel);
      color: var(--text);
      border-radius: 8px;
      padding: 6px 10px;
      cursor: pointer;
    }
    button:hover { border-color: var(--accent); color: var(--accent); }
    button.primary { border-color: var(--accent); color: var(--accent); }
    button.ok { border-color: var(--ok); color: var(--ok); }
    #zoomLabel {
      min-width: 4.5em;
      text-align: center;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    #toast {
      position: fixed;
      right: 16px;
      bottom: 16px;
      z-index: 40;
      display: none;
      padding: 10px 14px;
      border-radius: 10px;
      background: #313244;
      border: 1px solid var(--border);
      color: var(--text);
      box-shadow: 0 8px 24px rgba(0,0,0,.35);
    }
    #toast.show { display: block; }
    .viewport {
      position: fixed;
      inset: 52px 0 0 0;
      overflow: hidden;
      cursor: grab;
      touch-action: none;
      background:
        radial-gradient(circle at 1px 1px, #313244 1px, transparent 0) 0 0 / 24px 24px,
        var(--bg);
    }
    .viewport.dragging { cursor: grabbing; }
    .viewport.select-mode { cursor: text; }
    .stage {
      transform-origin: 0 0;
      display: inline-block;
      padding: 48px;
      min-width: 100%;
      min-height: 100%;
      /* Avoid layer rasterization blur while zooming vectors */
      backface-visibility: hidden;
    }
    .diagram-wrap {
      display: inline-block;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 24px;
      box-shadow: 0 12px 40px rgba(0,0,0,.35);
    }
    /* Keep SVG text sharp when CSS-scaled */
    .diagram-wrap svg {
      max-width: none !important;
      height: auto;
      overflow: visible;
      shape-rendering: geometricPrecision;
      text-rendering: geometricPrecision;
      image-rendering: -webkit-optimize-contrast;
    }
    .diagram-wrap svg text,
    .diagram-wrap svg tspan {
      user-select: text;
      -webkit-user-select: text;
      cursor: text;
      text-rendering: geometricPrecision;
      paint-order: stroke fill;
    }
    .error {
      max-width: 720px;
      padding: 16px 18px;
      border-radius: 12px;
      border: 1px solid #f38ba8;
      background: #45253a;
      color: #f5c2e7;
      white-space: pre-wrap;
    }
    .source-panel {
      position: fixed;
      left: 12px;
      right: 12px;
      bottom: 12px;
      z-index: 30;
      max-height: 36vh;
      display: none;
      flex-direction: column;
      gap: 8px;
      padding: 12px;
      border-radius: 12px;
      background: color-mix(in srgb, var(--panel) 96%, black);
      border: 1px solid var(--border);
      box-shadow: 0 12px 40px rgba(0,0,0,.4);
    }
    .source-panel.open { display: flex; }
    .source-panel header {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--muted);
      font-size: 12px;
    }
    .source-panel pre {
      margin: 0;
      overflow: auto;
      max-height: 28vh;
      padding: 12px 14px;
      border-radius: 10px;
      background: #181825;
      border: 1px solid var(--border);
      color: var(--text);
      font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      white-space: pre-wrap;
      user-select: text;
      -webkit-user-select: text;
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <strong>${safeTitle}</strong>
    <button type="button" id="zoomOut" title="缩小">−</button>
    <span id="zoomLabel">100%</span>
    <button type="button" id="zoomIn" title="放大">+</button>
    <button type="button" id="reset" title="重置视图">Reset</button>
    <button type="button" id="fit" title="适应窗口">Fit</button>
    <button type="button" id="copySource" class="primary" title="复制 Mermaid 源码">复制源码</button>
    <button type="button" id="copyLabels" title="复制图中文字">复制文字</button>
    <button type="button" id="toggleSource" title="显示/隐藏源码面板">源码</button>
    <button type="button" id="toggleSelect" title="切换选择文字 / 拖拽模式">选择文字</button>
    <span class="hint">滚轮缩放（矢量清晰）· 拖拽平移 · 点文字可选中复制</span>
  </div>
  <div class="viewport" id="viewport" aria-label="Mermaid canvas">
    <div class="stage" id="stage">
      <div class="diagram-wrap" id="diagramWrap">
        <div id="diagramHost"></div>
      </div>
    </div>
  </div>
  <div class="source-panel" id="sourcePanel">
    <header>
      <span>Mermaid 源码（可选中复制）</span>
      <button type="button" id="copySource2" class="primary">复制源码</button>
      <button type="button" id="closeSource">关闭</button>
    </header>
    <pre id="sourceBox"></pre>
  </div>
  <div id="toast"></div>
  <script>
    window.__MERMAID_SOURCE__ = \`${sourceForJs}\`;
  </script>
  <script>
${mermaidBundle}
  </script>
  <script>
    (function () {
      const source = window.__MERMAID_SOURCE__ || "";
      const viewport = document.getElementById("viewport");
      const stage = document.getElementById("stage");
      const host = document.getElementById("diagramHost");
      const sourceBox = document.getElementById("sourceBox");
      const sourcePanel = document.getElementById("sourcePanel");
      const zoomLabel = document.getElementById("zoomLabel");
      const toast = document.getElementById("toast");
      const mermaidApi = globalThis.mermaid || window.mermaid;

      let scale = 1;
      let tx = 40;
      let ty = 40;
      let dragging = false;
      let selectMode = false;
      let moved = false;
      let lastX = 0;
      let lastY = 0;
      let toastTimer = 0;

      sourceBox.textContent = source;

      function showToast(message, ok) {
        toast.textContent = message;
        toast.className = "show" + (ok ? " ok" : "");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { toast.className = ""; }, 1600);
      }

      async function copyText(text, okMessage) {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
          } else {
            const ta = document.createElement("textarea");
            ta.value = text;
            ta.style.position = "fixed";
            ta.style.left = "-9999px";
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            document.body.removeChild(ta);
          }
          showToast(okMessage || "已复制", true);
          return true;
        } catch (error) {
          showToast("复制失败: " + (error && error.message ? error.message : String(error)), false);
          return false;
        }
      }

      function collectSvgLabels() {
        const svg = host.querySelector("svg");
        if (!svg) return "";
        const nodes = svg.querySelectorAll("text");
        const lines = [];
        const seen = new Set();
        for (const node of nodes) {
          const raw = (node.textContent || "").replace(/\\s+/g, " ").trim();
          if (!raw || seen.has(raw)) continue;
          seen.add(raw);
          lines.push(raw);
        }
        return lines.join("\\n");
      }

      function applyTransform() {
        // translate3d keeps compositing stable; geometricPrecision keeps text vector-sharp.
        stage.style.transform =
          "translate3d(" + tx + "px," + ty + "px,0) scale(" + scale + ")";
        zoomLabel.textContent = Math.round(scale * 100) + "%";
      }

      function setScale(next, cx, cy) {
        const prev = scale;
        scale = Math.min(8, Math.max(0.15, next));
        if (cx != null && cy != null) {
          tx = cx - ((cx - tx) * scale) / prev;
          ty = cy - ((cy - ty) * scale) / prev;
        }
        applyTransform();
      }

      function fit() {
        const wrap = document.getElementById("diagramWrap");
        const vw = viewport.clientWidth;
        const vh = viewport.clientHeight;
        const naturalW = Math.max(wrap.offsetWidth, 1);
        const naturalH = Math.max(wrap.offsetHeight, 1);
        const pad = 48;
        const s = Math.min((vw - pad) / naturalW, (vh - pad) / naturalH, 1.5);
        scale = Math.max(0.15, s);
        tx = (vw - naturalW * scale) / 2;
        ty = (vh - naturalH * scale) / 2;
        applyTransform();
      }

      function isTextTarget(target) {
        if (!target || !target.closest) return false;
        return Boolean(target.closest("text, tspan, .source-panel, pre, button, a"));
      }

      document.getElementById("zoomIn").onclick = function () {
        setScale(scale * 1.2, viewport.clientWidth / 2, viewport.clientHeight / 2);
      };
      document.getElementById("zoomOut").onclick = function () {
        setScale(scale / 1.2, viewport.clientWidth / 2, viewport.clientHeight / 2);
      };
      document.getElementById("reset").onclick = function () {
        scale = 1; tx = 40; ty = 40; applyTransform();
      };
      document.getElementById("fit").onclick = fit;

      function doCopySource() {
        return copyText(source, "源码已复制");
      }
      document.getElementById("copySource").onclick = doCopySource;
      document.getElementById("copySource2").onclick = doCopySource;
      document.getElementById("copyLabels").onclick = function () {
        const labels = collectSvgLabels();
        if (!labels) {
          showToast("图中没有可复制的文字", false);
          return;
        }
        copyText(labels, "图中文字已复制");
      };
      document.getElementById("toggleSource").onclick = function () {
        sourcePanel.classList.toggle("open");
      };
      document.getElementById("closeSource").onclick = function () {
        sourcePanel.classList.remove("open");
      };
      document.getElementById("toggleSelect").onclick = function () {
        selectMode = !selectMode;
        viewport.classList.toggle("select-mode", selectMode);
        this.textContent = selectMode ? "拖拽模式" : "选择文字";
        this.classList.toggle("ok", selectMode);
        showToast(selectMode ? "选择文字模式：可选中图中文字" : "拖拽模式：拖动画布", true);
      };

      viewport.addEventListener("wheel", function (event) {
        event.preventDefault();
        const rect = viewport.getBoundingClientRect();
        const cx = event.clientX - rect.left;
        const cy = event.clientY - rect.top;
        const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
        setScale(scale * factor, cx, cy);
      }, { passive: false });

      viewport.addEventListener("pointerdown", function (event) {
        if (event.button !== 0) return;
        // Allow native text selection on SVG labels / source panel.
        if (selectMode || isTextTarget(event.target)) return;
        dragging = true;
        moved = false;
        lastX = event.clientX;
        lastY = event.clientY;
        viewport.classList.add("dragging");
        viewport.setPointerCapture(event.pointerId);
      });
      viewport.addEventListener("pointermove", function (event) {
        if (!dragging) return;
        const dx = event.clientX - lastX;
        const dy = event.clientY - lastY;
        if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
        tx += dx;
        ty += dy;
        lastX = event.clientX;
        lastY = event.clientY;
        applyTransform();
      });
      function endDrag(event) {
        if (!dragging) return;
        dragging = false;
        viewport.classList.remove("dragging");
        try { viewport.releasePointerCapture(event.pointerId); } catch (_) {}
        void moved;
      }
      viewport.addEventListener("pointerup", endDrag);
      viewport.addEventListener("pointercancel", endDrag);

      // Double-click a label to copy that single label quickly.
      host.addEventListener("dblclick", function (event) {
        const textEl = event.target && event.target.closest ? event.target.closest("text, tspan") : null;
        if (!textEl) return;
        const raw = (textEl.textContent || "").replace(/\\s+/g, " ").trim();
        if (raw) copyText(raw, "已复制: " + raw.slice(0, 40));
      });

      async function render() {
        if (!mermaidApi || typeof mermaidApi.render !== "function") {
          host.innerHTML = '<div class="error">Mermaid library failed to load (inline bundle missing).</div>';
          sourcePanel.classList.add("open");
          return;
        }
        try {
          mermaidApi.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            theme: "dark",
            suppressErrorRendering: false,
            fontFamily: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
          });
          const id = "mmd-" + Date.now().toString(36);
          const result = await mermaidApi.render(id, source);
          host.innerHTML = result.svg;
          // Force crisp vector painting hints on generated SVG.
          const svg = host.querySelector("svg");
          if (svg) {
            svg.setAttribute("shape-rendering", "geometricPrecision");
            svg.setAttribute("text-rendering", "geometricPrecision");
          }
          applyTransform();
          requestAnimationFrame(function () { requestAnimationFrame(fit); });
        } catch (error) {
          const message = error && error.message ? error.message : String(error);
          host.innerHTML = '<div class="error">Render failed:\\n' + message.replace(/</g, "&lt;") + "</div>";
          sourcePanel.classList.add("open");
          applyTransform();
        }
      }

      applyTransform();
      render();
    })();
  </script>
</body>
</html>
`;
}

/**
 * Write one self-contained interactive Mermaid HTML page (mermaid inlined).
 */
export async function writeMermaidHtmlViewer(
  source: string,
  options: { title?: string } = {},
): Promise<MermaidHtmlResult> {
  try {
    const dir = cacheDir();
    await mkdir(dir, { recursive: true });

    // Include viewer version in hash so old blurry/copy-poor pages are regenerated.
    const hash = createHash("sha256").update(`v2|${source}`).digest("hex").slice(0, 16);
    const htmlPath = join(dir, `${hash}.html`);
    const html = buildMermaidViewerHtml(source, options.title ?? `Mermaid ${hash}`);
    await writeFile(htmlPath, html, "utf8");
    return { htmlPath };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
