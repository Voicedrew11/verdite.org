// The mod feeds launchers read: /mods.json (every port) and
// /mods/<game>/mods.json (one port). Each entry is mod-entry.ts's.

import { listing, type ListedMod } from "./mods";
import { modEntry } from "./mod-entry";

export function modFeed(mods: ListedMod[]): Response {
  const entries = mods.map(modEntry);
  return new Response(JSON.stringify({ version: 1, updated: listing.updated, mods: entries }, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
