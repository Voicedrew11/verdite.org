// verdite-mods.json, the file in the root of a modder's repo that lists its
// mods for verdite.org. It is untrusted: everything is checked and limited
// here, and a mod with a problem is left out with the problem in words.
// The published schema (src/pages/schema/verdite-mods-1.json.ts) says the
// same for editors; keep them alike.

export const MANIFEST_FILE = "verdite-mods.json";

/** A mod as its repo describes it, checked. */
export interface ManifestMod {
  id: string;
  game: string;
  /** Empty when the repo doesn't name it: mod.json's name, else the id, is used. */
  name: string;
  summary: string;
  about: string[];
  tags: string[];
  screenshots: { file: string; caption: string }[];
  /** Which release asset is the download: a file name where * matches anything. */
  download: string;
}

export interface ManifestResult {
  mods: ManifestMod[];
  problems: string[];
}

export const LIMITS = {
  mods: 20,
  name_chars: 60,
  summary_chars: 160,
  about_chars: 4000,
  tags: 6,
  tag_chars: 24,
  screenshots: 8,
  caption_chars: 120,
  path_chars: 200,
};

const ID = /^[a-z0-9][a-z0-9-]{1,39}$/;
const TAG = /^[a-z0-9][a-z0-9-]*$/;
const PATTERN = /^[A-Za-z0-9._+*-]+\.zip$/;
const PICTURE = /\.(png|jpe?g|webp)$/i;

/** Reads the manifest's text. `games` are the slugs that take mods. */
export function parseManifest(text: string, games: readonly string[]): ManifestResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    return { mods: [], problems: [`${MANIFEST_FILE} is not valid JSON: ${(err as Error).message}`] };
  }
  if (!isObject(json) || !Array.isArray(json.mods)) {
    return { mods: [], problems: [`${MANIFEST_FILE} needs a "mods" list.`] };
  }
  const problems: string[] = [];
  if (json.mods.length > LIMITS.mods) {
    problems.push(`${MANIFEST_FILE} lists ${json.mods.length} mods; only the first ${LIMITS.mods} are read.`);
  }
  const mods: ManifestMod[] = [];
  const seen = new Set<string>();
  json.mods.slice(0, LIMITS.mods).forEach((entry, index) => {
    const mod = parseMod(entry, games, `mods[${index}]`, problems);
    if (!mod) return;
    const key = `${mod.game}/${mod.id}`;
    if (seen.has(key)) {
      problems.push(`mods[${index}]: "${mod.id}" is listed twice for ${mod.game}.`);
      return;
    }
    seen.add(key);
    mods.push(mod);
  });
  return { mods, problems };
}

function parseMod(entry: unknown, games: readonly string[], where: string, problems: string[]): ManifestMod | null {
  if (!isObject(entry)) {
    problems.push(`${where}: each mod is an object.`);
    return null;
  }
  const before = problems.length;
  const fail = (message: string) => problems.push(`${where}: ${message}`);

  const id = typeof entry.id === "string" ? entry.id : "";
  if (!ID.test(id)) fail(`"id" must be 2 to 40 lower-case letters, digits and dashes, starting with a letter or digit.`);
  const label = id ? `${where} (${id})` : where;
  const failMod = (message: string) => problems.push(`${label}: ${message}`);

  const game = typeof entry.game === "string" ? entry.game : "";
  if (!games.includes(game)) failMod(`"game" must be one of: ${games.join(", ")}.`);

  const name = optionalText(entry.name, "name", LIMITS.name_chars, failMod);
  const summary = optionalText(entry.summary, "summary", LIMITS.summary_chars, failMod);
  if (!summary) failMod(`"summary" is needed: one line for the mod's card.`);
  const about = paragraphs(optionalText(entry.about, "about", LIMITS.about_chars, failMod));
  const tags = parseTags(entry.tags, failMod);
  const screenshots = parseScreenshots(entry.screenshots, failMod);

  const download = entry.download === undefined ? "*.zip" : entry.download;
  if (typeof download !== "string" || !PATTERN.test(download)) {
    failMod(`"download" is a release file name ending in .zip, where * matches anything (like "my-mod-*.zip").`);
  }

  if (problems.length > before) return null;
  return { id, game, name, summary, about, tags, screenshots, download: download as string };
}

function optionalText(value: unknown, field: string, max: number, fail: (m: string) => void): string {
  if (value === undefined) return "";
  if (typeof value !== "string") {
    fail(`"${field}" must be text.`);
    return "";
  }
  const text = value.replace(/\r\n?/g, "\n").trim();
  if (text.length > max) fail(`"${field}" is ${text.length} characters; at most ${max}.`);
  return text;
}

/** Blank lines split paragraphs; single line breaks are kept as spaces. */
function paragraphs(text: string): string[] {
  if (!text) return [];
  return text.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
}

function parseTags(value: unknown, fail: (m: string) => void): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > LIMITS.tags) {
    fail(`"tags" is a list of at most ${LIMITS.tags} words.`);
    return [];
  }
  const tags: string[] = [];
  for (const tag of value) {
    if (typeof tag !== "string" || !TAG.test(tag) || tag.length > LIMITS.tag_chars) {
      fail(`each tag is lower-case letters, digits and dashes, at most ${LIMITS.tag_chars} long.`);
      return [];
    }
    if (!tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

function parseScreenshots(value: unknown, fail: (m: string) => void): ManifestMod["screenshots"] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > LIMITS.screenshots) {
    fail(`"screenshots" is a list of at most ${LIMITS.screenshots}.`);
    return [];
  }
  const shots: ManifestMod["screenshots"] = [];
  for (const shot of value) {
    const item = typeof shot === "string" ? { file: shot } : shot;
    if (!isObject(item) || typeof item.file !== "string") {
      fail(`each screenshot is a path in the repo, or {"file": path, "caption": text}.`);
      return [];
    }
    const file = repoPath(item.file);
    if (!file || !PICTURE.test(file)) {
      fail(`screenshot "${String(item.file).slice(0, LIMITS.path_chars)}" must be a .png, .jpg or .webp path inside the repo.`);
      return [];
    }
    const caption = optionalText(item.caption, "caption", LIMITS.caption_chars, fail);
    shots.push({ file, caption });
  }
  return shots;
}

/** A relative path inside the repo, normalised, or "" when it isn't one. */
export function repoPath(path: string): string {
  if (path.length > LIMITS.path_chars || path.includes("\\") || path.startsWith("/")) return "";
  const parts = path.split("/").filter((p) => p !== "" && p !== ".");
  if (parts.length === 0 || parts.some((p) => p === ".." || !/^[A-Za-z0-9._ +-]+$/.test(p))) return "";
  return parts.join("/");
}

/** Whether a release file name matches a download pattern (* matches anything). */
export function matchesPattern(fileName: string, pattern: string): boolean {
  const regex = pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\-]/g, "\\$&")).join(".*");
  return new RegExp(`^${regex}$`).test(fileName);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
