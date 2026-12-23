// The mod listing: what the mod sync (tools/mod-sync) saw in modders' repos,
// written to mods.generated.json and committed, so each change is a commit and
// a site build. Pages read it here; nothing else is fetched to list mods.
//
// Who may list: mod-rules.json (by /approve and /decline comments, or by hand). Which ports take mods, and
// their formats: mod-games.ts.

import generated from "./mods.generated.json";

/** A mod as its page shows it. Text is the modder's; pages escape it. */
export interface ListedMod {
  /** Unique within its game; the page is /mods/<game>/<id>/. */
  id: string;
  /** A port's slug (gameSlug in games.ts). */
  game: string;
  /** owner/name on GitHub. */
  repo: string;
  /** The GitHub account the repo belongs to: who the approval vouches for. */
  owner: string;
  name: string;
  summary: string;
  /** Paragraphs of plain text. */
  about: string[];
  /** Ids from mod-categories.ts. */
  categories: string[];
  /** From the release tag the download comes from, without the mod's id in front. */
  version: string;
  /** ISO date the release was published. */
  published: string;
  releaseUrl: string;
  download: ModDownload;
  /** The download holds code (a plugin, C# sources): it runs with the game's rights. */
  hasCode: boolean;
  /** The id the game itself knows the mod by (its mod.json id, or its folder). */
  game_mod_id: string;
  /** game_mod_ids of mods it needs installed too. */
  requires: string[];
  /** From the mod's own mod.json inside the download, where the game's format has them. */
  settings: ModSetting[];
  keys: ModKey[];
  /** Pinned to sourceCommit, so they show what was checked. */
  screenshots: ModScreenshot[];
  /** The commit of the repo's default branch the listing was read from. */
  sourceCommit: string;
}

export interface ModDownload {
  name: string;
  /** verdite-mods.json's "download": which release files are this mod (for download counts). */
  pattern: string;
  url: string;
  size_bytes: number;
  /** Hex, from GitHub's digest of the asset, checked against the bytes. */
  sha256: string;
  /** "folder": unzip it into the mods folder, giving `folder`. "zip": put the file there as it is. */
  install_as: "folder" | "zip";
  /** The one top-level folder in the zip. */
  folder: string;
}

export interface ModSetting {
  label: string;
  help: string;
}

export interface ModKey {
  label: string;
  /** The key's name, such as "B" or "F7". */
  default_key: string;
}

export interface ModScreenshot {
  url: string;
  caption: string;
}

/** Each repo the Verdite Mods app is installed on, listed or not, for /mods/status/. */
export interface RepoStatus {
  repo: string;
  state: "listed" | "awaiting-approval" | "hidden" | "problems";
  /** Ids of the mods it lists (or would list once approved). */
  mods: string[];
  /** What kept a mod off the site or partly listed, in words for the modder. */
  problems: string[];
  /** Ids another repo already holds (settled when the listing is assembled). */
  conflicts: string[];
  /** What the sync last read, so an unchanged repo is skipped (GitHub's ETags). */
  seen: { commit: string; commit_etag: string; releases_etag: string };
}

/** What a game's format found in a download (tools/mod-sync/formats). */
export interface DownloadFacts {
  install_as: "folder" | "zip";
  folder: string;
  game_mod_id: string;
  hasCode: boolean;
  /** mod.json's name, or "". */
  name: string;
  requires: string[];
  settings: ModSetting[];
  keys: ModKey[];
  /** Any problem keeps the mod off the site. */
  problems: string[];
}

/** One download already checked, kept so an unchanged release isn't fetched again. */
export interface CheckedAsset extends DownloadFacts {
  /** The format, GitHub's asset id and its updated_at: a new upload changes the key. */
  key: string;
  sha256: string;
}

export interface ModListing {
  /** When the listing last changed (not when the sync last ran). */
  updated: string;
  mods: ListedMod[];
  repos: RepoStatus[];
  checked: CheckedAsset[];
}

export const listing = generated as ModListing;

export function modPath(mod: Pick<ListedMod, "game" | "id">): string {
  return `/mods/${mod.game}/${mod.id}/`;
}

export function modsForGame(game: string): ListedMod[] {
  return listing.mods.filter((m) => m.game === game);
}
