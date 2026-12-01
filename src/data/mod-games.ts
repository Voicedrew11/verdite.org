// The ports that take mods, and what each one's mods look like. Read by the
// site and by the mod sync (tools/mod-sync), so it imports nothing.
// Ports in games.ts without an entry here show "Coming soon" on /mods/.
// To open mods for one: add an entry (its slug is the port's gameSlug in
// games.ts) and, if its mods are packed differently from an existing format,
// a checker in tools/mod-sync/formats/ and its name below.

/** How a port loads mods; each has a checker in tools/mod-sync/formats/. */
export type ModFormatName =
  /** Holyland: one folder per mod, optional mod.json, plugins as .dll/.so. */
  "holyland";

export interface ModGame {
  slug: string;
  format: ModFormatName;
  /** The mods folder on each system. */
  folders: { system: string; path: string }[];
  /** The last install step: how the player turns a mod on. */
  turn_on: string;
}

export const modGames: ModGame[] = [
  {
    slug: "holyland",
    format: "holyland",
    folders: [
      { system: "Windows", path: "%APPDATA%\\holyland\\mods\\" },
      { system: "Linux", path: "~/.local/share/holyland/mods/" },
    ],
    turn_on: "Start Holyland and turn the mod on in the player menu's Mods page. Mods with code start switched off. Changes take effect at the next start.",
  },
];

export const modGameSlugs: string[] = modGames.map((g) => g.slug);

export function modGame(slug: string): ModGame | undefined {
  return modGames.find((g) => g.slug === slug);
}
