// Checks a mod's download, a zip from its GitHub release, so the page says
// what the player actually gets. This part is the same for every game: the
// checksum, a readable zip, no unsafe paths. What a game expects inside it is
// that game's format (formats/). The zip is untrusted; files are read one at
// a time, only when a format asks, and only up to a size limit.

import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import type { CheckedAsset, DownloadFacts } from "../../src/data/mods.ts";

/** A zip's names, and its files read on request. */
export interface ZipView {
  names: string[];
  /** All its files together, unpacked, as the zip says. */
  unpacked_bytes: number;
  /** A file's bytes, or null when it's missing or larger than maxBytes. */
  read(name: string, maxBytes: number): Uint8Array | null;
}

/** A game's mod format: what it expects in a download. */
export interface ModFormat {
  inspect(zip: ZipView): DownloadFacts;
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** `expectedSha256` is GitHub's digest of the asset ("" when it has none). */
export function checkDownload(key: string, bytes: Uint8Array, expectedSha256: string, format: ModFormat): CheckedAsset {
  const sha256 = sha256Hex(bytes);
  const refuse = (problem: string): CheckedAsset => ({ key, sha256, ...emptyFacts(), problems: [problem] });
  if (expectedSha256 && expectedSha256.toLowerCase() !== sha256) {
    return refuse("The download's bytes don't match GitHub's checksum for it; upload it again.");
  }
  const zip = openZip(bytes);
  if (typeof zip === "string") return refuse(zip);
  return { key, sha256, ...format.inspect(zip) };
}

/** The zip's view, or why it can't be used. */
export function openZip(bytes: Uint8Array): ZipView | string {
  const names: string[] = [];
  let unpacked_bytes = 0;
  try {
    unzipSync(bytes, { filter: (file) => {
      names.push(file.name);
      unpacked_bytes += file.originalSize;
      return false;
    } });
  } catch (err) {
    return `The download isn't a zip that can be read: ${(err as Error).message}`;
  }
  if (names.length === 0) return "The download is an empty zip.";
  const bad = names.find((n) => n.startsWith("/") || n.includes("\\") || n.split("/").includes(".."));
  if (bad !== undefined) return `The download has an unsafe path in it: "${bad.slice(0, 120)}".`;
  return {
    names,
    unpacked_bytes,
    read(name, maxBytes) {
      const files = unzipSync(bytes, { filter: (f) => f.name === name && f.originalSize <= maxBytes });
      return files[name] ?? null;
    },
  };
}

export function emptyFacts(): DownloadFacts {
  return { install_as: "folder", folder: "", game_mod_id: "", hasCode: false, name: "", requires: [], settings: [], keys: [], problems: [] };
}

/** The folder every entry is in, or "" when there isn't exactly one. */
export function singleTopFolder(names: string[]): string {
  const tops = new Set(names.map((n) => n.split("/")[0] ?? ""));
  const [top] = tops;
  return tops.size === 1 && top && names.every((n) => n.includes("/")) ? top : "";
}

const JSON_MAX_BYTES = 256 * 1024;

/** A JSON object from the zip, or null with a problem (a missing file is no problem). */
export function readJsonObject(zip: ZipView, name: string, problems: string[]): Record<string, unknown> | null {
  if (!zip.names.includes(name)) return null;
  const bytes = zip.read(name, JSON_MAX_BYTES);
  if (!bytes) {
    problems.push(`${name} is larger than 256 KB.`);
    return null;
  }
  try {
    const json: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (isObject(json)) return json;
    problems.push(`${name} must be an object.`);
  } catch (err) {
    problems.push(`${name} can't be read: ${(err as Error).message}`);
  }
  return null;
}

/** Up to 64 objects from a JSON list. */
export function objects(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.slice(0, 64).filter(isObject) : [];
}

/** Trimmed text, cut to max characters; "" for anything else. */
export function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
