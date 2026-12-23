// Zeptar's mods (docs/MODS.md in zeptar): one file, NAME.stmod, which is a zip of the mod's folder with its mod.json.
// The game takes the file as it is and unpacks it itself. The rules are the game's own for a package
// (port/mods/mod_package.cpp there), so nothing is listed that it would refuse.

import { emptyFacts, isObject, objects, readJsonObject, singleTopFolder, text, type ModFormat } from "../download.ts";

const MAX_BYTES = 512 * 1024 * 1024;
const MAX_PATH = 200;
/** Scripts and native plugins: both run with the game's rights. */
const CODE = /\.(gd|gdc|dll|so|dylib|exe)$/i;
const FOLDER = /^[A-Za-z0-9-][A-Za-z0-9._-]{0,59}$/;
// Names not every system can write: control and reserved characters, a dot or space at the end, Windows' device names.
const UNWRITABLE = /[\x00-\x1f\\:*?"<>|]|[. ]$|^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i;

function writable(path: string): boolean {
  return path.length <= MAX_PATH && path.split("/").every((part) => part !== "" && !UNWRITABLE.test(part));
}

export const zeptar: ModFormat = {
  inspect(zip) {
    const facts = emptyFacts();
    facts.install_as = "zip";
    const refuse = (problem: string) => {
      facts.problems.push(problem);
      return facts;
    };
    const folder = singleTopFolder(zip.names);
    if (!folder) return refuse("The .stmod must hold exactly one folder, the mod's, as Verdot's Make Mod writes it.");
    if (!FOLDER.test(folder) || folder.endsWith(".") || !writable(folder)) {
      return refuse(`The mod's folder "${folder.slice(0, 80)}" must be at most 60 letters, digits, dots, dashes and underscores, and not start with a dot or an underscore.`);
    }
    const files = zip.names.filter((n) => !n.endsWith("/")).map((n) => n.slice(folder.length + 1));
    if (!files.includes("mod.json")) return refuse("The mod's folder needs a mod.json directly in it.");
    if (zip.unpacked_bytes > MAX_BYTES) return refuse("The mod is larger than 512 MB unpacked, the most Zeptar takes.");
    const unwritable = files.find((n) => !writable(n));
    if (unwritable !== undefined) return refuse(`Not every system can write a file named "${unwritable.slice(0, 120)}".`);
    facts.folder = folder;
    facts.game_mod_id = folder;

    const modJson = readJsonObject(zip, `${folder}/mod.json`, facts.problems);
    if (!modJson) return facts;
    if (modJson.game !== "zeptar") return refuse(`mod.json needs "game": "zeptar", or Zeptar leaves the mod out.`);
    facts.name = text(modJson.name, 80);
    facts.hasCode = isObject(modJson.plugin) || text(modJson.script, 1) !== "" || files.some((n) => CODE.test(n));
    facts.requires = (Array.isArray(modJson.needs) ? modJson.needs : []).slice(0, 64).map((n) => text(n, 60)).filter((n) => n);
    facts.settings = objects(modJson.settings)
      .map((s) => ({ label: text(s.label, 80), help: text(s.help, 240) }))
      .filter((s) => s.label);
    facts.keys = objects(modJson.keys)
      .map((k) => ({ label: text(k.label, 80), default_key: text(k.default, 24) }))
      .filter((k) => k.label);
    return facts;
  },
};
