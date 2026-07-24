import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  clearChromePath,
  loadChromeConfig,
  saveChromeConfig,
} from "../src/chrome-config.ts";
import {
  getConfiguredChromePath,
  setConfiguredChromePath,
} from "../src/mermaid-image-renderer.ts";

test("save and load chrome path for project scope", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "pi-md-chrome-"));
  try {
    const path = await saveChromeConfig("project", cwd, {
      chromePath: "/usr/bin/google-chrome",
      preferImage: true,
    });
    assert.match(path, /\.pi\/markdown-view\.json$/);

    const raw = await readFile(path, "utf8");
    assert.match(raw, /google-chrome/);

    const resolved = await loadChromeConfig(cwd, {});
    assert.equal(resolved.config.chromePath, "/usr/bin/google-chrome");
    assert.equal(resolved.config.preferImage, true);
    assert.equal(resolved.chromePathSource, "project");

    await clearChromePath("project", cwd);
    const cleared = await loadChromeConfig(cwd, {});
    // chromePath may still come from user scope; for empty user it is undefined.
    assert.equal(cleared.projectConfig.chromePath, undefined);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("configured chrome path override is readable via getter", () => {
  setConfiguredChromePath("/tmp/fake-chrome");
  assert.equal(getConfiguredChromePath(), "/tmp/fake-chrome");
  setConfiguredChromePath(undefined);
  assert.equal(getConfiguredChromePath(), undefined);
});
