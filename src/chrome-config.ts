import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, join } from "node:path";
import { CONFIG_DIR_NAME, getAgentDir } from "@earendil-works/pi-coding-agent";

export const CONFIG_FILE_NAME = "markdown-view.json";

export interface MarkdownViewConfig {
  /** Absolute path to Chrome/Chromium used for Mermaid v11 PNG rendering. */
  chromePath?: string;
  /**
   * When true (default), try headless Chrome PNG first if the terminal supports images.
   * When false, always use the terminal ASCII backend.
   */
  preferImage?: boolean;
}

export type ConfigScope = "user" | "project";

export interface ResolvedChromeConfig {
  config: MarkdownViewConfig;
  /** Path that provided chromePath, if any. */
  chromePathSource?: ConfigScope | "env" | "auto";
  userPath: string;
  projectPath: string;
  userConfig: MarkdownViewConfig;
  projectConfig: MarkdownViewConfig;
}

function userConfigPath(): string {
  return join(getAgentDir(), CONFIG_FILE_NAME);
}

function projectConfigPath(cwd: string): string {
  return join(cwd, CONFIG_DIR_NAME, CONFIG_FILE_NAME);
}

async function readConfigFile(path: string): Promise<MarkdownViewConfig> {
  try {
    const raw = await readFile(path, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const record = parsed as Record<string, unknown>;
    const config: MarkdownViewConfig = {};
    if (typeof record.chromePath === "string" && record.chromePath.trim()) {
      config.chromePath = record.chromePath.trim();
    }
    if (typeof record.preferImage === "boolean") {
      config.preferImage = record.preferImage;
    }
    return config;
  } catch {
    return {};
  }
}

export async function isExecutablePath(path: string | undefined): Promise<boolean> {
  if (!path) return false;
  try {
    await access(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** Load user + project config and resolve effective Chrome preference. */
export async function loadChromeConfig(cwd: string, env: NodeJS.ProcessEnv = process.env): Promise<ResolvedChromeConfig> {
  const userPath = userConfigPath();
  const projectPath = projectConfigPath(cwd);
  const userConfig = await readConfigFile(userPath);
  const projectConfig = await readConfigFile(projectPath);

  const config: MarkdownViewConfig = {
    preferImage: projectConfig.preferImage ?? userConfig.preferImage ?? true,
    chromePath: projectConfig.chromePath ?? userConfig.chromePath,
  };

  let chromePathSource: ResolvedChromeConfig["chromePathSource"];
  if (projectConfig.chromePath) chromePathSource = "project";
  else if (userConfig.chromePath) chromePathSource = "user";
  else if (env.PI_MARKDOWN_VIEW_CHROME || env.PUPPETEER_EXECUTABLE_PATH) chromePathSource = "env";
  else chromePathSource = "auto";

  return {
    config,
    chromePathSource: config.chromePath || chromePathSource === "env" ? chromePathSource : "auto",
    userPath,
    projectPath,
    userConfig,
    projectConfig,
  };
}

/** Persist chrome settings for a scope. Pass undefined chromePath to remove it. */
export async function saveChromeConfig(
  scope: ConfigScope,
  cwd: string,
  patch: MarkdownViewConfig,
): Promise<string> {
  const path = scope === "user" ? userConfigPath() : projectConfigPath(cwd);
  const current = await readConfigFile(path);
  const next: MarkdownViewConfig = { ...current };

  if ("chromePath" in patch) {
    if (patch.chromePath && patch.chromePath.trim()) next.chromePath = patch.chromePath.trim();
    else delete next.chromePath;
  }
  if ("preferImage" in patch) {
    if (typeof patch.preferImage === "boolean") next.preferImage = patch.preferImage;
    else delete next.preferImage;
  }

  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return path;
}

/** Clear chromePath (and optionally preferImage) for a scope. */
export async function clearChromePath(scope: ConfigScope, cwd: string): Promise<string> {
  return saveChromeConfig(scope, cwd, { chromePath: undefined });
}
