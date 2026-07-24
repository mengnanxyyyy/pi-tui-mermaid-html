import test from "node:test";
import assert from "node:assert/strict";
import extensionFactory from "../extensions/markdown-view.ts";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

type Handler = (...args: unknown[]) => unknown;

function createFakePi() {
  const tools: string[] = [];
  const commands: string[] = [];
  const handlers = new Map<string, Handler[]>();
  const entryRenderers = new Map<string, Handler>();

  const pi = {
    on(event: string, handler: Handler) {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
    },
    registerTool(tool: { name: string }) {
      tools.push(tool.name);
    },
    registerCommand(name: string) {
      commands.push(name);
    },
    registerEntryRenderer(customType: string, renderer: Handler) {
      entryRenderers.set(customType, renderer);
    },
    appendEntry() {},
  } as unknown as ExtensionAPI;

  return { pi, tools, commands, handlers, entryRenderers };
}

test("extension rewrites messages in place and exposes chrome config only", () => {
  const fake = createFakePi();
  extensionFactory(fake.pi);

  assert.ok(fake.commands.includes("mermaid-chrome"));
  assert.ok(fake.commands.includes("mermaid-config"));
  assert.equal(fake.tools.length, 0);
  assert.equal(fake.entryRenderers.size, 0);
  assert.ok(fake.handlers.has("message_end"));
  assert.ok(fake.handlers.has("session_start"));
  assert.ok(fake.handlers.has("session_shutdown"));
  assert.equal(fake.handlers.has("agent_end"), false);
});
