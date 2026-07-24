import { renderMermaidASCII } from "beautiful-mermaid";

export interface MermaidRenderOptions {
  /** Use plain ASCII (+-|>) instead of Unicode box drawing. */
  useAscii?: boolean;
  /** Horizontal gap between diagram nodes. */
  paddingX?: number;
  /** Vertical gap between diagram nodes. */
  paddingY?: number;
}

export interface MermaidRenderResult {
  lines: string[];
  error?: string;
}

function normalizeLines(text: string): string[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length > 0 && lines.at(-1)?.trim() === "") lines.pop();
  return lines.length > 0 ? lines : [""];
}

/**
 * Render Mermaid into terminal-safe text.
 *
 * The renderer is deliberately synchronous: a TUI component can render it
 * without a loading state or an asynchronous mutation of the transcript. If a
 * diagram uses syntax unsupported by the lightweight terminal backend, the
 * caller receives a readable source fallback instead of a blank panel.
 */
export function renderMermaidText(
  source: string,
  options: MermaidRenderOptions = {},
): MermaidRenderResult {
  try {
    const rendered = renderMermaidASCII(source, {
      colorMode: "none",
      useAscii: options.useAscii ?? false,
      paddingX: options.paddingX ?? 3,
      paddingY: options.paddingY ?? 2,
    });

    return { lines: normalizeLines(rendered) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      error: message,
      lines: [
        "Mermaid could not be rendered in the terminal backend.",
        ...normalizeLines(source).map((line) => `  ${line}`),
      ],
    };
  }
}
