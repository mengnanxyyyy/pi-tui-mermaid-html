import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildMermaidViewerHtml, writeMermaidHtmlViewer } from "../src/mermaid-html-viewer.ts";

test("builds interactive html with zoom/pan hooks and escaped source", () => {
  const html = buildMermaidViewerHtml("flowchart LR\n  A --> B\n  C[`tick`]", "Demo", "/*fake mermaid*/ globalThis.mermaid = { render: async () => ({ svg: '<svg></svg>' }), initialize() {} };");
  assert.match(html, /wheel/);
  assert.match(html, /pointerdown/);
  assert.match(html, /__MERMAID_SOURCE__/);
  assert.match(html, /flowchart LR/);
  assert.match(html, /复制源码|copySource/);
  assert.match(html, /geometricPrecision/);
  assert.match(html, /clipboard/);
  // Inlined bundle, not external script src
  assert.doesNotMatch(html, /src=["']\.\/mermaid\.min\.js["']/);
  assert.match(html, /fake mermaid/);
});

test("writes self-contained html with inlined mermaid and no external script dependency", async () => {
  const source = "flowchart LR\n  Client --> API";
  const result = await writeMermaidHtmlViewer(source, { title: "Mermaid · flowchart · #1" });
  assert.equal(result.error, undefined);
  assert.ok(result.htmlPath);
  assert.match(result.htmlPath!, /\/pi-markdown-view-mermaid\/[a-f0-9]{16}\.html$/);

  const html = await readFile(result.htmlPath!, "utf8");
  assert.match(html, /Client --> API/);
  assert.match(html, /globalThis\["mermaid"\]|globalThis\.mermaid|window\.mermaid/);
  assert.doesNotMatch(html, /src=["']\.\/mermaid\.min\.js["']/);
  // Bundle is large when inlined
  assert.ok(html.length > 1_000_000);

  const again = await writeMermaidHtmlViewer(source);
  assert.equal(again.htmlPath, result.htmlPath);
});
