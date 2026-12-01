// A mod's entry.json and its signature as the site serves them. The signature
// is only served while it is for this entry: a listing changed since the last
// signing (tools/mod-sync/sign.ts) serves the new entry unsigned, which a
// launcher refuses, rather than the old one. Site only.

import signed from "./mod-entries.signed.json";
import { modEntryKey, modEntryText, type SignedEntries } from "./mod-entry";
import type { ListedMod } from "./mods";

const entries = signed as SignedEntries;

export function servedEntry(mod: ListedMod): { text: string; signature: string | null } {
  const text = modEntryText(mod);
  const stored = entries[modEntryKey(mod)];
  return { text, signature: stored && stored.text === text ? stored.signature : null };
}
