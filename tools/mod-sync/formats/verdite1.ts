// Verdite1's mods (docs/MODDING.md in verdite1): a folder of Lua scripts and
// replacement files, with an optional mod.json naming it and its menu. The zip
// holds that one folder. The rules are the game's own for a mod it installs
// (libverdite/src/mod_archive.cpp), so nothing is listed that it would refuse.

import { emptyFacts, objects, readJsonObject, singleTopFolder, text, type ModFormat } from "../download.ts";

const MAX_FILES = 4096;
const MAX_BYTES = 64 * 1024 * 1024;
const NATIVE_CODE = /\.(dll|so|dylib|exe)$/i;
const FOLDER = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}$/;
/** What a Mac's archiver adds; the game leaves it out too. */
const MAC_LITTER = /^__MACOSX\/|(^|\/)(\.DS_Store|\._[^/]*)$/;

// Names not every system can write: control and reserved characters, a dot or
// space at the end, Windows' device names.
const UNWRITABLE = /[\x00-\x1f\\:*?"<>|]|[. ]$|^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

function writable(path: string): boolean {
  return path.length <= 1024 && path.split("/").every((part) => part !== "" && part.length <= 255 && !UNWRITABLE.test(part));
}

export const verdite1: ModFormat = {
  inspect(zip) {
    const facts = emptyFacts();
    const refuse = (problem: string) => {
      facts.problems.push(problem);
      return facts;
    };
    const names = zip.names.filter((n) => !MAC_LITTER.test(n));
    const files = names.filter((n) => !n.endsWith("/"));
    const folder = singleTopFolder(names);
    if (!folder) {
      return refuse("The download must hold exactly one folder, the mod's, with everything inside it (players unzip it into the mods folder).");
    }
    if (!FOLDER.test(folder) || !writable(folder)) {
      return refuse(`The mod's folder "${folder.slice(0, 80)}" must be at most 64 letters, digits, dots, dashes and underscores, and not start with a dot.`);
    }
    if (!files.includes(`${folder}/mod.json`) && !files.includes(`${folder}/main.lua`)) {
      return refuse(`The mod's folder needs a mod.json or a main.lua directly in it.`);
    }
    if (files.length > MAX_FILES) return refuse(`The download holds ${files.length} files; Verdite1 takes at most ${MAX_FILES}.`);
    if (zip.unpacked_bytes > MAX_BYTES) return refuse("The download is larger than 64 MB unpacked, the most Verdite1 takes.");
    const native = files.find((n) => NATIVE_CODE.test(n));
    if (native) return refuse(`Verdite1 mods are Lua: take out "${native.slice(0, 120)}".`);
    const unwritable = files.find((n) => !writable(n));
    if (unwritable) return refuse(`Not every system can write a file named "${unwritable.slice(0, 120)}".`);
    const seen = new Set<string>();
    for (const name of files) {
      const lower = name.toLowerCase();
      if (seen.has(lower)) return refuse(`The download holds two files named "${name.slice(0, 120)}" (capitals don't count).`);
      seen.add(lower);
    }
    facts.folder = folder;
    facts.game_mod_id = folder;

    const modJson = readJsonObject(zip, `${folder}/mod.json`, facts.problems);
    if (!modJson) return facts;
    // The game installs a mod under its id: another folder name would give
    // players who unzip it by hand a second copy.
    if (typeof modJson.id === "string" && modJson.id !== "" && modJson.id !== folder) {
      return refuse(`mod.json's "id" is "${modJson.id.slice(0, 80)}" but the folder is "${folder}"; give them the same name.`);
    }
    facts.name = text(modJson.name, 80);
    facts.settings = objects(modJson.menu)
      .map((row) => ({ label: text(row.label, 80), help: "" }))
      .filter((row) => row.label);
    return facts;
  },
};
