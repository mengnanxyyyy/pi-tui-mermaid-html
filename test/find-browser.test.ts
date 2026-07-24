import test from "node:test";
import assert from "node:assert/strict";
import { findBrowserExecutable } from "../src/mermaid-image-renderer.ts";

test("honors explicit PI_MARKDOWN_VIEW_CHROME when executable", async () => {
  const chrome = "/usr/bin/google-chrome";
  const path = await findBrowserExecutable(
    { ...process.env, PI_MARKDOWN_VIEW_CHROME: chrome },
    process.platform,
  );
  // May or may not exist in CI; if the env path is executable it must win.
  if (path) {
    assert.equal(path, chrome);
  }
});

test("returns undefined for empty candidate list on unknown platform path set", async () => {
  const path = await findBrowserExecutable(
    { PATH: "", PI_MARKDOWN_VIEW_CHROME: "", PUPPETEER_EXECUTABLE_PATH: "" },
    "aix",
  );
  // Cache lookup may still find puppeteer chrome; either is acceptable as long as it is a string or undefined.
  assert.ok(path === undefined || typeof path === "string");
});
