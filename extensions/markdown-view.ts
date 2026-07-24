import type {
  ExtensionAPI,
  ExtensionCommandContext,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import {
  clearChromePath,
  isExecutablePath,
  loadChromeConfig,
  saveChromeConfig,
  type ConfigScope,
  type MarkdownViewConfig,
  type ResolvedChromeConfig,
} from "../src/chrome-config.ts";
import {
  extractMermaidBlocks,
  injectHtmlAnnotations,
  type MermaidAnnotation,
} from "../src/markdown-blocks.ts";
import {
  closeMermaidBrowser,
  findBrowserExecutable,
  listBrowserCandidates,
  setConfiguredChromePath,
} from "../src/mermaid-image-renderer.ts";
import { writeMermaidHtmlViewer } from "../src/mermaid-html-viewer.ts";
import { mermaidTitleFromSource } from "../src/mermaid-types.ts";

const MAX_MERMAID_CHARS = 80_000;
const MAX_BLOCKS_PER_MESSAGE = 12;
const STATUS_KEY = "mermaid-html";

type TextPart = { type: "text"; text: string };
type MessageLike = {
  role?: string;
  content?: unknown;
  stopReason?: string;
};

let runtimeConfig: MarkdownViewConfig = { preferImage: true };

function isTextPart(part: unknown): part is TextPart {
  return (
    typeof part === "object" &&
    part !== null &&
    (part as { type?: unknown }).type === "text" &&
    typeof (part as { text?: unknown }).text === "string"
  );
}

function textHasMermaid(text: string): boolean {
  return extractMermaidBlocks(text).length > 0;
}

function updateStatus(ctx: ExtensionContext, resolvedPath?: string): void {
  if (!ctx.hasUI) return;
  if (runtimeConfig.preferImage === false) {
    ctx.ui.setStatus(STATUS_KEY, ctx.ui.theme.fg("muted", "mermaid: off"));
    return;
  }
  ctx.ui.setStatus(STATUS_KEY, ctx.ui.theme.fg("accent", "mermaid: html"));
  void resolvedPath;
}

async function refreshConfig(ctx: ExtensionContext): Promise<ResolvedChromeConfig> {
  const resolved = await loadChromeConfig(ctx.cwd);
  runtimeConfig = { ...resolved.config };
  setConfiguredChromePath(runtimeConfig.chromePath);
  const effective = runtimeConfig.chromePath ?? (await findBrowserExecutable());
  updateStatus(ctx, effective);
  return resolved;
}

async function annotateMarkdown(text: string, signal?: AbortSignal): Promise<string> {
  if (runtimeConfig.preferImage === false) return text;

  const blocks = extractMermaidBlocks(text).slice(0, MAX_BLOCKS_PER_MESSAGE);
  if (blocks.length === 0) return text;

  const annotations: MermaidAnnotation[] = [];
  for (const block of blocks) {
    if (signal?.aborted) break;
    // Skip oversized / failed diagrams — never write a fake path or error line.
    if (block.source.length > MAX_MERMAID_CHARS) continue;

    const title = mermaidTitleFromSource(block.source, block.index);
    const written = await writeMermaidHtmlViewer(block.source, { title });
    if (!written.htmlPath) continue;
    annotations.push({ index: block.index, htmlPath: written.htmlPath });
  }

  return injectHtmlAnnotations(text, annotations);
}

/**
 * Rewrite assistant message content in place:
 * keep original ```mermaid fences and append `HTML: /path` under each fence.
 * Each HTML file is a single interactive diagram (zoom + pan).
 */
async function rewriteAssistantMessage(
  message: MessageLike,
  signal?: AbortSignal,
): Promise<MessageLike | undefined> {
  if (message.role !== "assistant") return undefined;
  if (message.stopReason === "error" || message.stopReason === "aborted") return undefined;

  if (typeof message.content === "string") {
    if (!textHasMermaid(message.content)) return undefined;
    const next = await annotateMarkdown(message.content, signal);
    if (next === message.content) return undefined;
    return { ...message, content: next };
  }

  if (!Array.isArray(message.content)) return undefined;

  let changed = false;
  const nextContent = [];
  for (const part of message.content) {
    if (!isTextPart(part) || !textHasMermaid(part.text)) {
      nextContent.push(part);
      continue;
    }
    const nextText = await annotateMarkdown(part.text, signal);
    if (nextText !== part.text) {
      changed = true;
      nextContent.push({ ...part, text: nextText });
    } else {
      nextContent.push(part);
    }
  }

  if (!changed) return undefined;
  return { ...message, content: nextContent };
}

async function askScope(ctx: ExtensionCommandContext): Promise<ConfigScope | undefined> {
  const choice = await ctx.ui.select("Save Chrome path where?", [
    "User (~/.pi/agent/markdown-view.json)",
    "Project (.pi/markdown-view.json)",
    "Cancel",
  ]);
  if (!choice || choice.startsWith("Cancel")) return undefined;
  return choice.startsWith("User") ? "user" : "project";
}

async function applyChromePath(ctx: ExtensionCommandContext, path: string): Promise<void> {
  const trimmed = path.trim();
  if (!(await isExecutablePath(trimmed))) {
    ctx.ui.notify(`Not an executable Chrome path: ${trimmed}`, "error");
    return;
  }

  const saveScope = await askScope(ctx);
  if (!saveScope) return;

  const savedPath = await saveChromeConfig(saveScope, ctx.cwd, { chromePath: trimmed });
  runtimeConfig.chromePath = trimmed;
  setConfiguredChromePath(trimmed);
  updateStatus(ctx, trimmed);
  ctx.ui.notify(`Saved Chrome path to ${savedPath}`, "info");
}

/** Optional Chrome config (kept for PNG tooling / future); HTML viewer does not require Chrome. */
async function openChromeConfig(ctx: ExtensionCommandContext): Promise<void> {
  if (ctx.mode !== "tui" && !ctx.hasUI) {
    ctx.ui.notify("/mermaid-chrome requires interactive UI", "error");
    return;
  }

  const resolved = await refreshConfig(ctx);
  const detected = await findBrowserExecutable();
  const candidates = await listBrowserCandidates();

  const statusLines = [
    `Mode: per-diagram interactive HTML under each fence`,
    `HTML cache: /tmp/pi-markdown-view-mermaid/*.html`,
    `Configured chrome: ${runtimeConfig.chromePath ?? "(none, not required for HTML)"}`,
    `Detected chrome: ${detected ?? "(none)"}`,
    `Prefer render: ${runtimeConfig.preferImage !== false ? "on" : "off"}`,
    `User file: ${resolved.userPath}`,
    `Project file: ${resolved.projectPath}`,
  ].join("\n");

  const action = await ctx.ui.select(`Mermaid viewer\n\n${statusLines}`, [
    "Pick detected Chrome (optional)",
    "Type Chrome path (optional)",
    "Use auto-detect only (clear saved path)",
    runtimeConfig.preferImage === false ? "Enable HTML annotations" : "Disable HTML annotations",
    "Show current status",
    "Cancel",
  ]);

  if (!action || action === "Cancel") return;

  if (action === "Show current status") {
    ctx.ui.notify(statusLines, "info");
    return;
  }

  if (action.startsWith("Disable HTML") || action.startsWith("Enable HTML")) {
    const preferImage = action.startsWith("Enable HTML");
    const scope = await askScope(ctx);
    if (!scope) return;
    const savedPath = await saveChromeConfig(scope, ctx.cwd, { preferImage });
    runtimeConfig.preferImage = preferImage;
    updateStatus(ctx, runtimeConfig.chromePath ?? detected);
    ctx.ui.notify(`annotations=${preferImage ? "on" : "off"} saved to ${savedPath}`, "info");
    return;
  }

  if (action.startsWith("Use auto-detect")) {
    const scope = await askScope(ctx);
    if (!scope) return;
    const savedPath = await clearChromePath(scope, ctx.cwd);
    await refreshConfig(ctx);
    ctx.ui.notify(`Cleared chromePath in ${savedPath}`, "info");
    return;
  }

  if (action.startsWith("Type Chrome")) {
    const typed = await ctx.ui.input(
      "Chrome executable path",
      runtimeConfig.chromePath ?? detected ?? "/usr/bin/google-chrome",
    );
    if (!typed) return;
    await applyChromePath(ctx, typed);
    return;
  }

  if (action.startsWith("Pick detected")) {
    if (candidates.length === 0) {
      const typed = await ctx.ui.input(
        "No Chrome auto-detected. Enter executable path",
        runtimeConfig.chromePath ?? "/usr/bin/google-chrome",
      );
      if (!typed) return;
      await applyChromePath(ctx, typed);
      return;
    }
    const picked = await ctx.ui.select("Select Chrome executable", [...candidates, "Cancel"]);
    if (!picked || picked === "Cancel") return;
    await applyChromePath(ctx, picked);
  }
}

export default function (pi: ExtensionAPI): void {
  pi.registerCommand("mermaid-chrome", {
    description: "Mermaid HTML viewer settings (Chrome optional)",
    handler: async (_args, ctx) => {
      await openChromeConfig(ctx);
    },
  });

  pi.registerCommand("mermaid-config", {
    description: "Alias for /mermaid-chrome",
    handler: async (_args, ctx) => {
      await openChromeConfig(ctx);
    },
  });

  pi.on("session_start", async (_event, ctx) => {
    await refreshConfig(ctx);
  });

  pi.on("session_shutdown", async () => {
    await closeMermaidBrowser();
  });

  // Rewrite the finalized assistant message so each ```mermaid fence is
  // followed by `HTML: /path/to/that-diagram.html` (one interactive page per chart).
  pi.on("message_end", async (event, ctx) => {
    const original = event.message as MessageLike;
    const rewritten = await rewriteAssistantMessage(original, ctx.signal);
    if (!rewritten) return;
    return { message: rewritten as typeof event.message };
  });
}
