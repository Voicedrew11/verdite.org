// Holyland's mods (docs/port/MODS.md and MODDING.md in holyland): a folder in
// the mods folder, with an optional mod.json naming its settings, keys and
// plugin. The zip holds that one folder.

import { emptyFacts, isObject, objects, readJsonObject, singleTopFolder, text, type ModFormat } from "../download.ts";

const CODE = /\.(dll|so|dylib|exe)$/i;

export const holyland: ModFormat = {
  inspect(zip) {
    const facts = emptyFacts();
    const folder = singleTopFolder(zip.names);
    if (!folder) {
      facts.problems.push("The download must hold exactly one folder, the mod's, with everything inside it (players unzip it into the mods folder).");
      return facts;
    }
    if (folder.startsWith(".") || folder.startsWith("_")) {
      facts.problems.push(`The mod's folder "${folder}" starts with "${folder[0]}", so Holyland would skip it.`);
      return facts;
    }
    facts.folder = folder;
    facts.game_mod_id = folder;
    facts.hasCode = zip.names.some((n) => CODE.test(n));

    const modJson = readJsonObject(zip, `${folder}/mod.json`, facts.problems);
    if (!modJson) return facts;
    facts.name = text(modJson.name, 80);
    if (isObject(modJson.plugin) && Object.keys(modJson.plugin).length > 0) facts.hasCode = true;
    facts.settings = objects(modJson.settings)
      .map((s) => ({ label: text(s.label, 80), help: text(s.help, 240) }))
      .filter((s) => s.label);
    facts.keys = objects(modJson.keys)
      .map((k) => ({ label: text(k.label, 80), default_key: text(k.default, 24) }))
      .filter((k) => k.label);
    return facts;
  },
};
