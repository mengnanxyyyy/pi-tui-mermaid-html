import test from "node:test";
import assert from "node:assert/strict";
import { mermaidTitleFromSource } from "../src/mermaid-types.ts";

test("titles use diagram kind instead of first node line", () => {
  assert.equal(
    mermaidTitleFromSource("flowchart LR\n  A@{ shape: stadium, label: \"用户打开文档\" } --> B", 0),
    "Mermaid · flowchart · #1",
  );
  assert.equal(
    mermaidTitleFromSource("sequenceDiagram\n  actor U as 用户\n  U->>V: hi", 2),
    "Mermaid · sequenceDiagram · #3",
  );
  assert.equal(
    mermaidTitleFromSource("pie showData\n  title 文档内容构成\n  \"正文\" : 55", 1),
    "Mermaid · pie · #2",
  );
  assert.equal(
    mermaidTitleFromSource("mindmap\n  root((Markdown View))", 0),
    "Mermaid · mindmap · #1",
  );
});
