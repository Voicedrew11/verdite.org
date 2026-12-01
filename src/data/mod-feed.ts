// The mod feeds launchers read: /mods.json (every port) and
// /mods/<game>/mods.json (one port). Version 1: add fields freely, but never
// change one's meaning.

import { listing, modPath, type ListedMod } from "./mods";

export function modFeed(mods: ListedMod[]): Response {
  const entries = mods.map((m) => ({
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
    tags: m.tags,
    page: new URL(modPath(m), "https://verdite.org").href,
    source: `https://github.com/${m.repo}`,
    download: {
      url: m.download.url,
      size_bytes: m.download.size_bytes,
      sha256: m.download.sha256,
      install_as: m.download.install_as,
      folder: m.download.folder,
    },
  }));
  return new Response(JSON.stringify({ version: 1, updated: listing.updated, mods: entries }, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
