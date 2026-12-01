// One mod as launchers read it: each entry of the feeds (mod-feed.ts), and the
// entry a launcher installs from, signed, at /mods/<game>/<id>/entry.json
// (tools/mod-sync/sign.ts). Version 1: add fields freely, but never change
// one's meaning. Read by the site and by the mod sync, so it imports only types.

import type { ListedMod } from "./mods";

const SITE = "https://verdite.org";

export function modEntry(m: ListedMod) {
  return {
    id: m.id,
    game: m.game,
    game_mod_id: m.game_mod_id,
    name: m.name,
    summary: m.summary,
    author: m.owner,
    version: m.version,
    published: m.published,
    has_code: m.hasCode,
    requires: m.requires,
    // Named "tags" since version 1; now always category ids (mod-categories.ts).
    tags: m.categories,
    page: `${SITE}/mods/${m.game}/${m.id}/`,
    source: `https://github.com/${m.repo}`,
    download: {
      url: m.download.url,
      size_bytes: m.download.size_bytes,
      sha256: m.download.sha256,
      install_as: m.download.install_as,
      folder: m.download.folder,
    },
  };
}

/** The exact bytes of a mod's entry.json: what its signature is made over. */
export function modEntryText(m: ListedMod): string {
  return `${JSON.stringify(modEntry(m), null, 2)}\n`;
}

/** Where a mod's signed entry is kept (mod-entries.signed.json). */
export function modEntryKey(m: Pick<ListedMod, "game" | "id">): string {
  return `${m.game}/${m.id}`;
}

/** A signed entry: the text signed, and its Ed25519 signature as 128 hex digits. */
export interface SignedEntry {
  text: string;
  signature: string;
}
export type SignedEntries = Record<string, SignedEntry>;
