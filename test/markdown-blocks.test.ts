import test from "node:test";
import assert from "node:assert/strict";
import {
  extractMermaidBlocks,
  formatHtmlAnnotationLine,
  hasHtmlAnnotationAfter,
  injectHtmlAnnotations,
  isMermaidLanguage,
  toFileUrl,
} from "../src/markdown-blocks.ts";

test("recognizes Mermaid fence language without confusing similarly named languages", () => {
  assert.equal(isMermaidLanguage("mermaid"), true);
  assert.equal(isMermaidLanguage("MERMAID"), true);
  assert.equal(isMermaidLanguage("mermaid {theme: dark}"), true);
  assert.equal(isMermaidLanguage("mermaid-js"), false);
  assert.equal(isMermaidLanguage(undefined), false);
});

test("extracts Mermaid blocks while ignoring other code fences", () => {
  const markdown = [
    "# Architecture",
    "",
    "```ts",
    "const answer = 42;",
    "```",
    "",
    "```mermaid",
    "flowchart LR",
    "  A[Client] --> B[API]",
    "```",
    "",
    "Text after.",
  ].join("\n");

  const blocks = extractMermaidBlocks(markdown);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0]?.source, "flowchart LR\n  A[Client] --> B[API]");
  assert.equal(blocks[0]?.index, 0);
});

test("supports tilde fences and leaves unclosed fences unextracted", () => {
  const markdown = [
    "~~~MERMAID ",
    "sequenceDiagram",
    "  Alice->>Bob: hello",
    "~~~",
    "",
    "```mermaid",
    "flowchart TD",
    "  A --> B",
  ].join("\n");

  const blocks = extractMermaidBlocks(markdown);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0]?.language, "mermaid");
  assert.match(blocks[0]?.source ?? "", /sequenceDiagram/);
});

test("does not treat a longer closing fence as an early close", () => {
  const markdown = [
    "````mermaid",
    "flowchart LR",
    "  A --> B",
    "`````",
  ].join("\n");

  const blocks = extractMermaidBlocks(markdown);
  assert.equal(blocks.length, 1);
  assert.match(blocks[0]?.source ?? "", /A --> B/);
});

test("formats annotation as a bare path markdown file:// link", () => {
  const line = formatHtmlAnnotationLine("/tmp/pi-markdown-view-mermaid/abcd.html");
  assert.equal(
    line,
    "[/tmp/pi-markdown-view-mermaid/abcd.html](file:///tmp/pi-markdown-view-mermaid/abcd.html)",
  );
  assert.equal(toFileUrl("/tmp/x.html"), "file:///tmp/x.html");
});

test("injects path link immediately after each mermaid fence", () => {
  const markdown = [
    "intro",
    "```mermaid",
    "flowchart LR",
    "  A --> B",
    "```",
    "middle",
    "```mermaid",
    "pie",
    "  title X",
    "  \"a\" : 1",
    "```",
    "end",
  ].join("\n");

  const out = injectHtmlAnnotations(markdown, [
    { index: 0, htmlPath: "/tmp/pi-markdown-view-mermaid/one.html" },
    { index: 1, htmlPath: "/tmp/pi-markdown-view-mermaid/two.html" },
  ]);

  assert.match(
    out,
    /```\n\[\/tmp\/pi-markdown-view-mermaid\/one\.html\]\(file:\/\/\/tmp\/pi-markdown-view-mermaid\/one\.html\)\nmiddle/,
  );
  assert.match(
    out,
    /```\n\[\/tmp\/pi-markdown-view-mermaid\/two\.html\]\(file:\/\/\/tmp\/pi-markdown-view-mermaid\/two\.html\)\nend/,
  );
});

test("does not double-inject when HTML annotation already exists", () => {
  const markdown = [
    "```mermaid",
    "flowchart LR",
    "  A --> B",
    "```",
    "[/tmp/already.html](file:///tmp/already.html)",
    "after",
  ].join("\n");

  const blocks = extractMermaidBlocks(markdown);
  assert.equal(hasHtmlAnnotationAfter(markdown, blocks[0]!.end), true);

  const out = injectHtmlAnnotations(markdown, [
    { index: 0, htmlPath: "/tmp/new.html" },
  ]);
  assert.equal(out, markdown);
  assert.equal(out.includes("/tmp/new.html"), false);
});

test("never writes fake paths or error placeholders on render failure", () => {
  const markdown = ["```mermaid", "pie", "  title X", "```", "tail"].join("\n");
  const out = injectHtmlAnnotations(markdown, [
    { index: 0, error: "write failed" },
    { index: 0 }, // no htmlPath
  ]);
  assert.equal(out, markdown);
  assert.doesNotMatch(out, /HTML:|render failed|file:\/\//);
});
