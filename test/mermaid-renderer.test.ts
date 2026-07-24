import test from "node:test";
import assert from "node:assert/strict";
import { renderMermaidText } from "../src/mermaid-renderer.ts";

test("renders a Mermaid flowchart as terminal box drawing", () => {
  const result = renderMermaidText("flowchart LR\n  A[Client] --> B[API]");

  assert.equal(result.error, undefined);
  assert.match(result.lines.join("\n"), /Client/);
  assert.match(result.lines.join("\n"), /API/);
  assert.match(result.lines.join("\n"), /[┌┐└┘─│►]/);
});

test("can force a seven-bit ASCII diagram", () => {
  const result = renderMermaidText("flowchart LR\n  A --> B", { useAscii: true });

  assert.equal(result.error, undefined);
  assert.match(result.lines.join("\n"), /\+/);
  assert.doesNotMatch(result.lines.join("\n"), /[┌┐└┘─│►]/);
});

test("returns a visible source fallback when the terminal backend rejects a diagram", () => {
  const source = "not-a-mermaid-diagram\n  A --> B";
  const result = renderMermaidText(source);

  assert.ok(result.error);
  assert.match(result.lines[0] ?? "", /could not be rendered/i);
  assert.match(result.lines.join("\n"), /not-a-mermaid-diagram/);
});
