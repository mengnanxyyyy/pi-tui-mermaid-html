import { access, mkdir, readdir, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { createHash } from "node:crypto";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { createRequire } from "node:module";
import type { Browser } from "puppeteer-core";

const require = createRequire(import.meta.url);
const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_RENDER_EDGE_PX = 4_096;

let browserPromise: Promise<Browser> | undefined;
/** Configured Chrome path from TUI settings (overrides env + auto-detect). */
let configuredChromePath: string | undefined;
/** Last executablePath used by the active browserPromise. */
let activeBrowserPath: string | undefined;

export interface MermaidImageOptions {
  signal?: AbortSignal;
  theme?: "default" | "dark" | "forest" | "neutral";
  backgroundColor?: string;
  timeoutMs?: number;
}

export interface MermaidImageResult {
  pngBase64?: string;
  /** Absolute path written for terminals that cannot embed images. */
  pngPath?: string;
  error?: string;
  browserPath?: string;
}

async function isExecutable(path: string | undefined): Promise<boolean> {
  if (!path) return false;
  try {
    await access(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function platformCandidates(platform: NodeJS.Platform, env: NodeJS.ProcessEnv): string[] {
  const candidates = [
    configuredChromePath,
    env.PI_MARKDOWN_VIEW_CHROME,
    env.PUPPETEER_EXECUTABLE_PATH,
  ];

  if (platform === "darwin") {
    candidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    );
  } else if (platform === "win32") {
    for (const root of [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA]) {
      if (!root) continue;
      candidates.push(
        join(root, "Google", "Chrome", "Application", "chrome.exe"),
        join(root, "Chromium", "Application", "chrome.exe"),
        join(root, "Microsoft", "Edge", "Application", "msedge.exe"),
      );
    }
  } else {
    candidates.push(
      "/usr/bin/google-chrome-stable",
      "/usr/bin/google-chrome",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/snap/bin/chromium",
      "/opt/google/chrome/chrome",
    );
  }

  const executableNames = platform === "win32"
    ? ["chrome.exe", "msedge.exe", "chromium.exe"]
    : ["google-chrome-stable", "google-chrome", "chromium", "chromium-browser"];
  for (const directory of (env.PATH ?? "").split(delimiter).filter(Boolean)) {
    for (const executable of executableNames) candidates.push(join(directory, executable));
  }

  return candidates.filter((candidate): candidate is string => Boolean(candidate));
}

async function findCachedChrome(root = join(homedir(), ".cache", "puppeteer")): Promise<string | undefined> {
  const executableNames = process.platform === "win32"
    ? new Set(["chrome.exe", "headless_shell.exe"])
    : new Set(["chrome", "chrome-headless-shell", "headless_shell"]);

  async function walk(directory: string, depth: number): Promise<string | undefined> {
    if (depth < 0) return undefined;
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      return undefined;
    }

    for (const entry of entries) {
      const path = join(directory, entry.name);
      if (entry.isFile() && executableNames.has(entry.name) && await isExecutable(path)) return path;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const result = await walk(join(directory, entry.name), depth - 1);
      if (result) return result;
    }
    return undefined;
  }

  return walk(root, 5);
}

/** Prefer path from /mermaid-chrome config. Empty string clears override. */
export function setConfiguredChromePath(path: string | undefined): void {
  const next = path?.trim() || undefined;
  if (configuredChromePath === next) return;
  configuredChromePath = next;
  // Force next render to re-resolve the browser with the new path.
  void closeMermaidBrowser();
}

export function getConfiguredChromePath(): string | undefined {
  return configuredChromePath;
}

/** Find Chrome without executing project-controlled commands. */
export async function findBrowserExecutable(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): Promise<string | undefined> {
  for (const candidate of platformCandidates(platform, env)) {
    if (await isExecutable(candidate)) return candidate;
  }
  return findCachedChrome();
}

/** List distinct executable Chrome/Chromium candidates for the TUI picker. */
export async function listBrowserCandidates(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): Promise<string[]> {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const candidate of platformCandidates(platform, env)) {
    if (!candidate || seen.has(candidate)) continue;
    seen.add(candidate);
    if (await isExecutable(candidate)) found.push(candidate);
  }
  const cached = await findCachedChrome();
  if (cached && !seen.has(cached)) found.push(cached);
  return found;
}

async function getBrowser(): Promise<{ browser: Browser; browserPath: string }> {
  const browserPath = await findBrowserExecutable();
  if (!browserPath) {
    throw new Error(
      "Chrome/Chromium was not found. Use /mermaid-chrome to set a path, or set PI_MARKDOWN_VIEW_CHROME.",
    );
  }

  if (browserPromise && activeBrowserPath !== browserPath) {
    await closeMermaidBrowser();
  }

  if (!browserPromise) {
    activeBrowserPath = browserPath;
    browserPromise = import("puppeteer-core")
      .then(({ default: puppeteer }) => puppeteer.launch({
        executablePath: browserPath,
        headless: true,
        args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
      }))
      .catch((error) => {
        browserPromise = undefined;
        activeBrowserPath = undefined;
        throw error;
      });
  }

  const browser = await browserPromise;
  return { browser, browserPath };
}

function abortError(): Error {
  const error = new Error("Mermaid rendering was cancelled");
  error.name = "AbortError";
  return error;
}

async function raceAbort<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) throw abortError();

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

/**
 * Render with Mermaid's official browser bundle, covering all diagram parsers
 * available in the installed Mermaid v11 release.
 */
export async function renderMermaidPng(
  source: string,
  options: MermaidImageOptions = {},
): Promise<MermaidImageResult> {
  let browserPath: string | undefined;
  try {
    if (options.signal?.aborted) throw abortError();
    const bundlePath = require.resolve("mermaid/dist/mermaid.min.js");
    const resolved = await getBrowser();
    browserPath = resolved.browserPath;
    const page = await resolved.browser.newPage();

    try {
      const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
      page.setDefaultTimeout(timeout);
      await page.setRequestInterception(true);
      page.on("request", (request) => {
        const url = request.url();
        if (url === "about:blank" || url.startsWith("data:")) void request.continue();
        else void request.abort("blockedbyclient");
      });
      await page.setViewport({ width: 1_600, height: 1_200, deviceScaleFactor: 1 });
      await page.setContent(
        `<main id="diagram"></main><style>
          html,body{margin:0;padding:0;background:${options.backgroundColor ?? "transparent"}}
          #diagram{display:inline-block;padding:16px}
          #diagram>svg{display:block;max-width:none!important;height:auto}
        </style>`,
        { waitUntil: "domcontentloaded", timeout },
      );
      await page.addScriptTag({ path: bundlePath });

      await raceAbort(
        page.evaluate(
          async ({ diagramSource, mermaidTheme, maxEdge }) => {
            type MermaidRuntime = {
              initialize(config: Record<string, unknown>): void;
              render(id: string, source: string): Promise<{ svg: string }>;
            };
            const runtime = (globalThis as typeof globalThis & { mermaid?: MermaidRuntime }).mermaid;
            if (!runtime) throw new Error("Mermaid browser bundle did not initialize");

            runtime.initialize({
              startOnLoad: false,
              securityLevel: "strict",
              suppressErrorRendering: true,
              theme: mermaidTheme,
            });
            const host = document.querySelector("#diagram");
            if (!host) throw new Error("Mermaid render host is missing");
            const rendered = await runtime.render(`pi-md-${Date.now()}`, diagramSource);
            host.innerHTML = rendered.svg;
            const svg = host.querySelector("svg");
            if (!svg) throw new Error("Mermaid did not return an SVG element");

            const viewBox = svg.viewBox.baseVal;
            const naturalWidth = viewBox?.width || svg.getBoundingClientRect().width || 800;
            const naturalHeight = viewBox?.height || svg.getBoundingClientRect().height || 600;
            const scale = Math.min(1, maxEdge / Math.max(naturalWidth, naturalHeight));
            svg.setAttribute("width", String(Math.max(1, Math.ceil(naturalWidth * scale))));
            svg.setAttribute("height", String(Math.max(1, Math.ceil(naturalHeight * scale))));
          },
          {
            diagramSource: source,
            mermaidTheme: options.theme ?? "dark",
            maxEdge: MAX_RENDER_EDGE_PX,
          },
        ),
        options.signal,
      );

      const element = await page.$("#diagram");
      if (!element) throw new Error("Mermaid render host disappeared");
      const screenshot = await raceAbort(
        element.screenshot({ encoding: "base64", omitBackground: !options.backgroundColor }),
        options.signal,
      );
      const pngPath = await writePngCache(source, screenshot);
      return { pngBase64: screenshot, pngPath, browserPath };
    } finally {
      await page.close().catch(() => undefined);
    }
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
      browserPath,
    };
  }
}

async function writePngCache(source: string, pngBase64: string): Promise<string | undefined> {
  try {
    const dir = join(tmpdir(), "pi-markdown-view-mermaid");
    await mkdir(dir, { recursive: true });
    const hash = createHash("sha256").update(source).digest("hex").slice(0, 16);
    const path = join(dir, `${hash}.png`);
    await writeFile(path, Buffer.from(pngBase64, "base64"));
    return path;
  } catch {
    return undefined;
  }
}

/** Close the session-scoped browser process started by Mermaid previews. */
export async function closeMermaidBrowser(): Promise<void> {
  const pending = browserPromise;
  browserPromise = undefined;
  activeBrowserPath = undefined;
  if (!pending) return;
  try {
    const browser = await pending;
    await browser.close();
  } catch {
    // Startup failures are already surfaced by renderMermaidPng().
  }
}
