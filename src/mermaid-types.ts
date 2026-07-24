export const MERMAID_ENTRY_TYPE = "pi-markdown-view:mermaid";

/** Durable Mermaid diagram entry data (not sent to the model). */
export interface MermaidEntryData {
  key: string;
  source: string;
  blockIndex: number;
  messageTimestamp?: number;
  title?: string;
  /** Prefer plain ASCII box-drawing instead of Unicode. */
  useAscii?: boolean;
  /** Official Mermaid v11 PNG (base64), when headless Chrome rendered successfully. */
  pngBase64?: string;
  /** Optional on-disk path for PNG when the terminal cannot embed images. */
  pngPath?: string;
  /** Render error from the preferred backend (PNG or ASCII). */
  error?: string;
  /** note for the user when PNG exists but terminal cannot display images. */
  note?: string;
  backend?: "image" | "ascii" | "source";
}

/** Short, stable panel title from Mermaid source (diagram kind, not first node line). */
export function mermaidTitleFromSource(source: string, blockIndex: number): string {
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("%%") || line.startsWith("---")) continue;

    const title = line.match(/^title(?:\s+(.+))?$/i);
    if (title?.[1]) return `Mermaid · ${title[1].slice(0, 48)}`;

    const kind =
      /^(flowchart|graph|sequenceDiagram|classDiagram|erDiagram|stateDiagram(?:-v2)?|pie|mindmap|gitGraph|gantt|journey|timeline|quadrantChart|sankey-beta|xychart-beta|block-beta|packet-beta|kanban|architecture-beta|radar-beta|C4Context|C4Container|C4Component|C4Dynamic|C4Deployment)\b/i.exec(
        line,
      );
    if (kind?.[1]) return `Mermaid · ${kind[1]} · #${blockIndex + 1}`;
  }
  return `Mermaid · #${blockIndex + 1}`;
}
