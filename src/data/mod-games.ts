// The ports that take mods, and what each one's mods look like. Read by the
// site and by the mod sync (tools/mod-sync), so it imports nothing.
// Ports in games.ts without an entry here show "Coming soon" on /mods/.
// To open mods for one: add an entry (its slug is the port's gameSlug in
// games.ts) and, if its mods are packed differently from an existing format,
// a checker in tools/mod-sync/formats/ and its name below.

/** How a port loads mods; each has a checker in tools/mod-sync/formats/. */
export type ModFormatName =
  /** Holyland: one folder per mod, optional mod.json, plugins as .dll/.so. */
  | "holyland"
  /** Verdite1: one folder per mod, Lua scripts and replacement files, optional mod.json. */
  | "verdite1"
  /** Zeptar: one .stmod file per mod, a zip of its folder, installed as it is. */
  | "zeptar";

export interface ModGame {
  slug: string;
  format: ModFormatName;
  /** What its mods' release files end in: ".zip" when left out. */
  package_ending?: ".stmod";
  /** The mods folder on each system. */
  folders: { system: string; path: string }[];
  /** The last install step: how the player turns a mod on. */
  turn_on: string;
  /** What its mods' scripts are, when they run in a sandbox rather than as code with the game's rights. */
  scripts?: string;
  /** The launcher's link scheme, when it installs from a mod's page: `<scheme>://install/<id>` (docs/MODS.md). */
  link_scheme?: string;
}

export const modGames: ModGame[] = [
  {
    slug: "verdite1",
    format: "verdite1",
    folders: [
      { system: "Windows", path: "%APPDATA%\\Verdite\\Verdite1\\mods\\" },
      { system: "Linux", path: "~/.local/share/Verdite/Verdite1/mods/" },
      { system: "macOS", path: "~/Library/Application Support/Verdite/Verdite1/mods/" },
    ],
    turn_on: "Turn the mod on under MODS on the title screen. No restart needed. On Android, don't unzip it: open the menu, then Mods, Install mod..., and pick the zip.",
    scripts: "Lua, sandboxed",
  },
  {
    slug: "holyland",
    format: "holyland",
    folders: [
      { system: "Windows", path: "%APPDATA%\\holyland\\mods\\" },
      { system: "Linux", path: "~/.local/share/holyland/mods/" },
    ],
    turn_on: "Open the player menu's Mods page in Holyland and turn the mod on. Mods with code are off by default. Restart the game to apply changes.",
    link_scheme: "holyland",
  },
  {
    slug: "zeptar",
    format: "zeptar",
    package_ending: ".stmod",
    folders: [
      { system: "Windows", path: "%APPDATA%\\zeptar\\mods\\" },
      { system: "Linux", path: "~/.local/share/zeptar/mods/" },
    ],
    turn_on: "Start Zeptar: it installs the file. Mods with code are off by default: press F1, open Mods, turn the mod on and restart Zeptar.",
    link_scheme: "zeptar",
  },
];

export const modGameSlugs: string[] = modGames.map((g) => g.slug);

/** What a release file of a game's mods ends in. */
export function packageEnding(slug: string): string {
  return modGame(slug)?.package_ending ?? ".zip";
}

export function modGame(slug: string): ModGame | undefined {
  return modGames.find((g) => g.slug === slug);
}
