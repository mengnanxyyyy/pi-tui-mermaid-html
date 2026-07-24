import type { Theme } from "@earendil-works/pi-coding-agent";
import {
  Image,
  type Component,
  truncateToWidth,
  visibleWidth,
} from "@earendil-works/pi-tui";
import { renderMermaidText } from "./mermaid-renderer.ts";
import type { MermaidEntryData } from "./mermaid-types.ts";

function padLine(line: string, width: number): string {
  const clipped = truncateToWidth(line, Math.max(1, width), "");
  return clipped + " ".repeat(Math.max(0, width - visibleWidth(clipped)));
}

function topBorder(theme: Theme, label: string, width: number): string {
  if (width < 2) return theme.fg("borderAccent", "─".repeat(Math.max(1, width)));
  const prefix = truncateToWidth(`╭─ ${label} `, width - 1, "");
  return theme.fg("borderAccent", `${prefix}${"─".repeat(Math.max(0, width - 1 - visibleWidth(prefix)))}╮`);
}

function bottomBorder(theme: Theme, label: string, width: number): string {
  if (width < 2) return theme.fg("borderAccent", "─".repeat(Math.max(1, width)));
  const prefix = truncateToWidth(`╰─ ${label} `, width - 1, "");
  return theme.fg("borderAccent", `${prefix}${"─".repeat(Math.max(0, width - 1 - visibleWidth(prefix)))}╯`);
}

function framedLine(line: string, width: number, theme: Theme): string {
  if (width < 4) return truncateToWidth(line, width, "");
  const innerWidth = width - 4;
  return `${theme.fg("borderMuted", "│ ")}${padLine(line, innerWidth)}${theme.fg("borderMuted", " │")}`;
}

function diagramTitle(data: MermaidEntryData): string {
  return data.title ?? `Mermaid · #${data.blockIndex + 1}`;
}

/**
 * Transcript renderer for one Mermaid fence.
 *
 * Prefer an official Mermaid v11 PNG when present; otherwise draw a
 * terminal ASCII/Unicode diagram, and finally fall back to source text.
 */
export class MermaidPanel implements Component {
  private readonly data: MermaidEntryData;
  private readonly theme: Theme;
  private readonly expanded: boolean;
  private readonly maxRows: number;
  private readonly diagramLines: string[];
  private readonly asciiError?: string;
  private readonly image?: Image;
  private cachedWidth?: number;
  private cachedLines?: string[];

  constructor(data: MermaidEntryData, theme: Theme, options?: { expanded?: boolean; maxRows?: number }) {
    this.data = data;
    this.theme = theme;
    this.expanded = options?.expanded ?? false;
    // Expanded view needs more room for tall sequence/state diagrams.
    this.maxRows = Math.max(8, options?.maxRows ?? (this.expanded ? 80 : 28));

    if (data.pngBase64) {
      this.image = new Image(
        data.pngBase64,
        "image/png",
        { fallbackColor: (text) => theme.fg("warning", text) },
        {
          maxHeightCells: Math.max(6, this.maxRows - 4),
          filename: `mermaid-${data.blockIndex + 1}.png`,
        },
      );
      this.diagramLines = [];
    } else {
      const result = renderMermaidText(data.source, { useAscii: data.useAscii });
      this.diagramLines = result.lines;
      this.asciiError = result.error;
    }
  }

  render(width: number): string[] {
    if (this.cachedWidth === width && this.cachedLines) return this.cachedLines;

    const safeWidth = Math.max(1, width);
    const contentWidth = Math.max(1, safeWidth - 4);
    const backendLabel =
      this.data.backend === "image"
        ? this.image
          ? "mermaid v11 · png"
          : "mermaid v11 · file"
        : this.data.backend === "ascii"
          ? "terminal diagram (limited syntax)"
          : "source fallback";
    const lines = [topBorder(this.theme, diagramTitle(this.data), safeWidth)];

    if (this.data.note) {
      lines.push(framedLine(this.theme.fg("warning", this.data.note), safeWidth, this.theme));
    }

    if (this.image) {
      for (const imageLine of this.image.render(Math.max(1, safeWidth - 2))) {
        lines.push(framedLine(imageLine, safeWidth, this.theme));
      }
    } else if (this.data.pngPath && this.data.backend === "image") {
      lines.push(framedLine(this.theme.fg("success", "Rendered with official Mermaid v11 (headless Chrome)."), safeWidth, this.theme));
      lines.push(framedLine(this.theme.fg("accent", `PNG: ${this.data.pngPath}`), safeWidth, this.theme));
      lines.push(
        framedLine(
          this.theme.fg("dim", "This terminal cannot embed images. Open the PNG, or use Kitty/Ghostty/WezTerm/iTerm2."),
          safeWidth,
          this.theme,
        ),
      );
    } else {
      const sourceRows = this.expanded ? this.data.source.split(/\r?\n/).length + 2 : 0;
      const diagramBudget = Math.max(4, this.maxRows - sourceRows - 4);
      const shown = this.diagramLines.slice(0, diagramBudget);
      const error = this.data.error ?? this.asciiError;
      if (error) {
        lines.push(framedLine(this.theme.fg("error", error), safeWidth, this.theme));
      }
      for (const line of shown) {
        lines.push(framedLine(truncateToWidth(line, contentWidth, ""), safeWidth, this.theme));
      }
      if (this.diagramLines.length > shown.length) {
        lines.push(
          framedLine(
            this.theme.fg(
              "dim",
              `↓ clipped ${this.diagramLines.length - shown.length} lines — expand entry for full diagram/source`,
            ),
            safeWidth,
            this.theme,
          ),
        );
      }
    }

    if (this.expanded) {
      lines.push(framedLine(this.theme.fg("muted", "Mermaid source"), safeWidth, this.theme));
      for (const sourceLine of this.data.source.split(/\r?\n/)) {
        lines.push(
          framedLine(this.theme.fg("mdCodeBlock", truncateToWidth(sourceLine, contentWidth, "")), safeWidth, this.theme),
        );
      }
    }

    lines.push(bottomBorder(this.theme, backendLabel, safeWidth));
    this.cachedWidth = width;
    this.cachedLines = lines.slice(0, this.maxRows).map((line) => truncateToWidth(line, safeWidth, ""));
    return this.cachedLines;
  }

  invalidate(): void {
    this.cachedWidth = undefined;
    this.cachedLines = undefined;
    this.image?.invalidate();
  }
}

export function renderMermaidEntry(data: MermaidEntryData, theme: Theme, expanded = false): Component {
  return new MermaidPanel(data, theme, { expanded });
}
