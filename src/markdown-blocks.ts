import { pathToFileURL } from "node:url";

export interface MermaidBlock {
  index: number;
  language: "mermaid";
  source: string;
  /** Character offset of the opening fence in the original Markdown. */
  start: number;
  /** Character offset immediately after the closing fence. */
  end: number;
}

export interface MermaidAnnotation {
  index: number;
  /** Absolute HTML viewer path for this single diagram. */
  htmlPath?: string;
  /** Optional short error when no HTML is available. */
  error?: string;
}

interface Fence {
  marker: "`" | "~";
  length: number;
  info: string;
  start: number;
  contentStart: number;
  closeStart: number;
  end: number;
}

/** Return true only when the first fence info token is exactly `mermaid`. */
export function isMermaidLanguage(info: string | undefined): boolean {
  if (!info) return false;
  const [language] = info.trim().split(/\s+/, 1);
  return language?.toLowerCase() === "mermaid";
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findFences(markdown: string): Fence[] {
  const fences: Fence[] = [];
  const opening = /^ {0,3}(`{3,}|~{3,})[^\r\n]*(?:\r?\n|$)/gm;

  while (true) {
    const match = opening.exec(markdown);
    if (!match) break;

    const fenceRun = match[1];
    if (!fenceRun) continue;

    const marker = fenceRun[0] as "`" | "~";
    const openingLine = match[0];
    const runOffset = openingLine.indexOf(fenceRun);
    const infoStart = runOffset + fenceRun.length;
    const info = openingLine
      .slice(infoStart)
      .replace(/\r?\n$/, "")
      .trim();

    if (marker === "`" && info.includes("`")) continue;

    const contentStart = opening.lastIndex;
    const closing = new RegExp(
      `^ {0,3}${escapeRegExp(marker)}{${fenceRun.length},}[ \\t]*(?:\\r?\\n|$)`,
      "gm",
    );
    closing.lastIndex = contentStart;
    const close = closing.exec(markdown);
    if (!close) break;

    fences.push({
      marker,
      length: fenceRun.length,
      info,
      start: match.index,
      contentStart,
      closeStart: close.index,
      end: closing.lastIndex,
    });
    opening.lastIndex = closing.lastIndex;
  }

  return fences;
}

/** Extract every closed `mermaid` fenced code block from Markdown text. */
export function extractMermaidBlocks(markdown: string): MermaidBlock[] {
  const blocks: MermaidBlock[] = [];

  for (const fence of findFences(markdown)) {
    if (!isMermaidLanguage(fence.info)) continue;

    blocks.push({
      index: blocks.length,
      language: "mermaid",
      source: markdown.slice(fence.contentStart, fence.closeStart).replace(/\r?\n$/, ""),
      start: fence.start,
      end: fence.end,
    });
  }

  return blocks;
}

/** Convert absolute path to a markdown-safe file:// URL. */
export function toFileUrl(absolutePath: string): string {
  return pathToFileURL(absolutePath).href;
}

/**
 * Build a minimal clickable markdown link to a real on-disk HTML file.
 * No extra labels or failure placeholders.
 */
export function formatHtmlAnnotationLine(htmlPath: string): string {
  const href = toFileUrl(htmlPath);
  // Path as both label and file:// target — OSC 8 when supported, plain path otherwise.
  return `[${htmlPath}](${href})`;
}

/** True when the text already has an HTML annotation line after a mermaid fence. */
export function hasHtmlAnnotationAfter(markdown: string, fenceEnd: number): boolean {
  const tail = markdown.slice(fenceEnd);
  // Matches: [/abs/path.html](file:///abs/path.html) or legacy HTML: ... lines.
  return /^(?:\r?\n)?(?:HTML: |\[[^\]]+\]\(file:\/\/[^)]+\))/.test(tail);
}

/**
 * Inject clickable HTML annotation immediately after each mermaid fence.
 * Only real successful htmlPath values are written — never fake paths or error lines.
 * Existing annotations for a fence are left untouched.
 */
export function injectHtmlAnnotations(markdown: string, annotations: MermaidAnnotation[]): string {
  if (annotations.length === 0) return markdown;

  const blocks = extractMermaidBlocks(markdown);
  if (blocks.length === 0) return markdown;

  const byIndex = new Map(annotations.map((item) => [item.index, item]));
  let result = markdown;

  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i];
    if (!block) continue;
    const annotation = byIndex.get(block.index);
    if (!annotation?.htmlPath) continue;
    if (hasHtmlAnnotationAfter(result, block.end)) continue;

    const line = formatHtmlAnnotationLine(annotation.htmlPath);
    const before = result.slice(0, block.end);
    const after = result.slice(block.end);
    const lead = before.endsWith("\n") ? "" : "\n";
    result = `${before}${lead}${line}\n${after.replace(/^\r?\n/, "")}`;
  }

  return result;
}
