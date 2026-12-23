// node --test tools/mod-sync/   (npm run test:mods)

import assert from "node:assert/strict";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";
import type { ListedMod, ModListing } from "../../src/data/mods.ts";
import { decide, decisionIn, ownerIn } from "./approval.ts";
import { addDay, downloadCounts, DAYS_KEPT } from "./download-stats.ts";
import { checkDownload, sha256Hex } from "./download.ts";
import { formats } from "./formats/index.ts";
import { assembleListing, NOT_SEEN, type RepoReport, type Rules } from "./listing.ts";
import { matchesPattern, parseManifest, repoPath } from "./manifest.ts";
import { modVersion, newestDownload } from "./sync.ts";
import { publicKeyHex, signEntries } from "./sign.ts";
import { generateKeyPairSync, verify } from "node:crypto";
import { modEntryText } from "../../src/data/mod-entry.ts";

const GAMES = ["holyland"];

test("manifest: a full mod is read", () => {
  const result = parseManifest(JSON.stringify({
    mods: [{
      id: "kf4-journal", game: "holyland", summary: "A journal.", about: "One\nline.\n\nTwo.",
      categories: ["interface"], screenshots: ["shots/a.png", { file: "./shots/b.webp", caption: "B" }], download: "journal-*.zip",
    }],
  }), GAMES);
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.mods[0], {
    id: "kf4-journal", game: "holyland", name: "", summary: "A journal.", about: ["One line.", "Two."], categories: ["interface"],
    screenshots: [{ file: "shots/a.png", caption: "" }, { file: "shots/b.webp", caption: "B" }], download: "journal-*.zip",
  });
});

test("manifest: categories come from the fixed set", () => {
  const read = (extra: object) => parseManifest(JSON.stringify({ mods: [{ id: "m1", game: "holyland", summary: "S.", ...extra }] }), GAMES);
  assert.deepEqual(read({ categories: ["graphics", "fixes", "graphics"] }).mods[0]?.categories, ["graphics", "fixes"]);
  assert.deepEqual(read({}).mods[0]?.categories, []);
  assert.match(read({ categories: ["shaders"] }).problems[0] ?? "", /isn't one of the categories/);
  assert.match(read({ categories: ["gameplay", "audio", "tools", "fixes"] }).problems[0] ?? "", /at most 3/);
  // Old free tags: the ones that are categories still count, the rest are dropped.
  assert.deepEqual(read({ tags: ["translation", "text"] }).mods[0]?.categories, ["translation"]);
});

test("manifest: bad JSON and missing list are problems, not crashes", () => {
  assert.equal(parseManifest("{", GAMES).mods.length, 0);
  assert.match(parseManifest("{", GAMES).problems[0] ?? "", /not valid JSON/);
  assert.match(parseManifest("[]", GAMES).problems[0] ?? "", /"mods" list/);
});

test("manifest: a bad mod is left out, the good one kept", () => {
  const result = parseManifest(JSON.stringify({
    mods: [
      { id: "Bad Id", game: "holyland", summary: "x" },
      { id: "ok", game: "verdite9", summary: "x" },
      { id: "fine", game: "holyland", summary: "x" },
      { id: "fine", game: "holyland", summary: "again" },
    ],
  }), GAMES);
  assert.deepEqual(result.mods.map((m) => m.id), ["fine"]);
  assert.equal(result.problems.length, 3);
});

test("manifest: screenshots must stay inside the repo", () => {
  for (const file of ["../x.png", "/etc/x.png", "a\\b.png", "shots/x.gif", "a/../../b.png"]) {
    const result = parseManifest(JSON.stringify({ mods: [{ id: "m1", game: "holyland", summary: "x", screenshots: [file] }] }), GAMES);
    assert.equal(result.mods.length, 0, file);
  }
  assert.equal(repoPath("./a//b.png"), "a/b.png");
});

test("manifest: download patterns", () => {
  assert.ok(matchesPattern("journal-1.2.zip", "journal-*.zip"));
  assert.ok(!matchesPattern("journal-1.2.zip.sig", "journal-*.zip"));
  assert.ok(!matchesPattern("journalX1.zip", "journal.1.zip"));
  const bad = parseManifest(JSON.stringify({ mods: [{ id: "m1", game: "holyland", summary: "x", download: "x.7z" }] }), GAMES);
  assert.equal(bad.mods.length, 0);
});

function zip(files: Record<string, string>): Uint8Array {
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}
function holyland(bytes: Uint8Array, sha = "") {
  return checkDownload("k", bytes, sha, formats.holyland);
}


test("download: one folder with mod.json is read", () => {
  const bytes = zip({
    "kf4-journal/mod.json": JSON.stringify({
      name: "Journal", plugin: { "windows-x64": "bin/j.dll" },
      settings: [{ key: "a", label: "Show All", help: "h" }], keys: [{ key: "o", label: "Open", default: "B" }],
    }),
    "kf4-journal/bin/j.dll": "MZ",
  });
  const facts = holyland(bytes, sha256Hex(bytes));
  assert.deepEqual(facts.problems, []);
  assert.equal(facts.folder, "kf4-journal");
  assert.equal(facts.install_as, "folder");
  assert.equal(facts.game_mod_id, "kf4-journal");
  assert.equal(facts.name, "Journal");
  assert.equal(facts.hasCode, true);
  assert.deepEqual(facts.settings, [{ label: "Show All", help: "h" }]);
  assert.deepEqual(facts.keys, [{ label: "Open", default_key: "B" }]);
});

test("download: a data mod without mod.json has no code", () => {
  const facts = holyland(zip({ "signs/signs/m0034.png": "x" }));
  assert.deepEqual(facts.problems, []);
  assert.equal(facts.hasCode, false);
});

test("download: layouts players can't unzip into mods/ are refused", () => {
  assert.match(holyland(zip({ "a/x": "1", "b/y": "2" })).problems[0] ?? "", /exactly one folder/);
  assert.match(holyland(zip({ "mod.json": "{}" })).problems[0] ?? "", /exactly one folder/);
  assert.match(holyland(zip({ "_off/x": "1" })).problems[0] ?? "", /skip it/);
  assert.match(holyland(zip({ "a/../../x": "1" })).problems[0] ?? "", /unsafe path/);
  assert.match(holyland(strToU8("not a zip")).problems[0] ?? "", /zip/);
});

test("download: a checksum mismatch is refused", () => {
  const bytes = zip({ "a/x": "1" });
  assert.match(holyland(bytes, "00".repeat(32)).problems[0] ?? "", /checksum/);
});

test("download: plugins are found without mod.json", () => {
  assert.equal(holyland(zip({ "a/bin/x.so": "1" })).hasCode, true);
});

function verdite1(files: Record<string, string>) {
  return checkDownload("k", zip(files), "", formats.verdite1);
}

test("verdite1: a Lua mod is read, and is not code with the game's rights", () => {
  const facts = verdite1({
    "compass/mod.json": JSON.stringify({ id: "compass", name: "Compass", menu: [{ key: "size", label: "SIZE", type: "number" }, { key: "x" }] }),
    "compass/main.lua": "", "compass/lib/util.lua": "",
  });
  assert.deepEqual(facts.problems, []);
  assert.equal(facts.folder, "compass");
  assert.equal(facts.game_mod_id, "compass");
  assert.equal(facts.name, "Compass");
  assert.equal(facts.hasCode, false);
  assert.deepEqual(facts.settings, [{ label: "SIZE", help: "" }]);
});

test("verdite1: main.lua alone is a mod, and a Mac's extra files are ignored", () => {
  assert.deepEqual(verdite1({ "a1/main.lua": "", "a1/.DS_Store": "x", "__MACOSX/a1/._main.lua": "x" }).problems, []);
});

test("verdite1: what the game would refuse is not listed", () => {
  const problem = (files: Record<string, string>) => verdite1(files).problems[0] ?? "";
  assert.match(problem({ "main.lua": "" }), /exactly one folder/);
  assert.match(problem({ "a/main.lua": "", "b/main.lua": "" }), /exactly one folder/);
  assert.match(problem({ "a/assets/KF/X.TIM": "x" }), /mod\.json or a main\.lua/);
  assert.match(problem({ "a/b/main.lua": "" }), /mod\.json or a main\.lua/);
  assert.match(problem({ ".a/main.lua": "" }), /not start with a dot/);
  assert.match(problem({ "my mod/main.lua": "" }), /letters, digits/);
  assert.match(problem({ "nul/main.lua": "" }), /letters, digits/);
  assert.match(problem({ "a/main.lua": "", "a/x.DLL": "MZ" }), /Lua: take out/);
  assert.match(problem({ "a/main.lua": "", "a/aux.txt": "" }), /Not every system/);
  assert.match(problem({ "a/main.lua": "", "a/Main.lua": "" }), /two files named/);
  assert.match(problem({ "a/mod.json": '{"id":"b"}' }), /same name/);
  assert.match(problem({ "a/mod.json": "[]" }), /must be an object/);
});

test("verdite1: too many files or too many bytes are refused", () => {
  const view = (names: string[], unpacked_bytes: number) => ({ names, unpacked_bytes, read: () => null });
  const many = ["a/main.lua", ...Array.from({ length: 4096 }, (_, i) => `a/${i}.txt`)];
  assert.match(formats.verdite1.inspect(view(many, 1)).problems[0] ?? "", /at most 4096/);
  assert.match(formats.verdite1.inspect(view(["a/main.lua"], 64 * 1024 * 1024 + 1)).problems[0] ?? "", /64 MB/);
});

function zeptar(files: Record<string, string>) {
  return checkDownload("k", zip(files), "", formats.zeptar);
}
const ZEPTAR_JSON = JSON.stringify({ game: "zeptar", name: "Outfits", script: "scripts/main.gd", needs: ["base"], settings: [{ key: "outfit", label: "Outfit", type: "choice" }] });

test("zeptar: a mod is read, installed as the file it is, and scripts are code", () => {
  const facts = zeptar({ "outfits/mod.json": ZEPTAR_JSON, "outfits/scripts/main.gd": "", "outfits/files/CHR1/M17.T/0005.delta": "x" });
  assert.deepEqual(facts.problems, []);
  assert.equal(facts.install_as, "zip");
  assert.equal(facts.folder, "outfits");
  assert.equal(facts.game_mod_id, "outfits");
  assert.equal(facts.name, "Outfits");
  assert.equal(facts.hasCode, true);
  assert.deepEqual(facts.requires, ["base"]);
  assert.deepEqual(facts.settings, [{ label: "Outfit", help: "" }]);
  assert.equal(zeptar({ "a/mod.json": '{"game":"zeptar"}', "a/files/x.delta": "x" }).hasCode, false);
  assert.equal(zeptar({ "a/mod.json": '{"game":"zeptar"}', "a/scripts/areas/017.gd": "" }).hasCode, true);
  assert.equal(zeptar({ "a/mod.json": '{"game":"zeptar","plugin":{}}' }).hasCode, true);
});

test("zeptar: what the game would refuse is not listed", () => {
  const ok = '{"game":"zeptar"}';
  const problem = (files: Record<string, string>) => zeptar(files).problems[0] ?? "";
  assert.match(problem({ "mod.json": ok }), /exactly one folder/);
  assert.match(problem({ "a/mod.json": ok, "b/x": "" }), /exactly one folder/);
  assert.match(problem({ "a/b/mod.json": ok }), /needs a mod\.json/);
  assert.match(problem({ "a/mod.json": '{"game":"holyland"}' }), /"game": "zeptar"/);
  assert.match(problem({ "a/mod.json": "{}" }), /"game": "zeptar"/);
  assert.match(problem({ "_a/mod.json": ok }), /not start with/);
  assert.match(problem({ "my mod/mod.json": ok }), /letters, digits/);
  assert.match(problem({ "a/mod.json": ok, "a/aux.txt": "" }), /Not every system/);
  assert.match(problem({ "a/mod.json": ok, [`a/${"x".repeat(201)}`]: "" }), /Not every system/);
  const view = { names: ["a/mod.json"], unpacked_bytes: 512 * 1024 * 1024 + 1, read: () => null };
  assert.match(formats.zeptar.inspect(view).problems[0] ?? "", /512 MB/);
});

test("manifest: a Zeptar mod's file ends in .stmod", () => {
  const read = (download?: string) => parseManifest(JSON.stringify({ mods: [{ id: "aa", game: "zeptar", summary: "s", download }] }), ["zeptar"]);
  assert.equal(read().mods[0]?.download, "*.stmod");
  assert.equal(read("a-*.stmod").mods[0]?.download, "a-*.stmod");
  assert.match(read("a.zip").problems[0] ?? "", /ending in \.stmod/);
});

test("release: newest with exactly one match", () => {
  const asset = (id: number, name: string) => ({ id, name, url: "", size_bytes: 1, updated_at: "", sha256: "" });
  const releases = [
    { tag: "v3", published: "", page: "", assets: [asset(1, "other.zip")] },
    { tag: "v2", published: "", page: "", assets: [asset(2, "mine-2.zip")] },
    { tag: "v1", published: "", page: "", assets: [asset(3, "mine-1.zip")] },
  ];
  const found = newestDownload(releases, "mine-*.zip");
  assert.ok(typeof found !== "string");
  assert.equal(found.release.tag, "v2");
  assert.match(newestDownload([{ tag: "v1", published: "", page: "", assets: [asset(1, "a.zip"), asset(2, "b.zip")] }], "*.zip") as string, /2 files/);
  assert.match(newestDownload([], "*.zip") as string, /no published release/);
});

function mod(repo: string, id: string): ListedMod {
  return {
    id, game: "holyland", repo, owner: repo.split("/")[0] ?? "", name: id, summary: "", about: [], categories: [], version: "v1",
    published: "", releaseUrl: "", download: { name: "", pattern: "*.zip", url: "", size_bytes: 0, sha256: "", install_as: "folder", folder: id },
    hasCode: false, game_mod_id: id, requires: [], settings: [], keys: [], screenshots: [], sourceCommit: "",
  };
}
function report(repo: string, mods: ListedMod[], unreachable = false): RepoReport {
  return { repo, owner: repo.split("/")[0] ?? "", mods, failedIds: [], problems: [], seen: NOT_SEEN, unreachable };
}
const EMPTY: ModListing = { updated: "then", mods: [], repos: [], checked: [] };
const RULES: Rules = { approved_owners: ["Alice", "bob"], declined_owners: ["Mallory"], hidden_repos: ["bob/hidden"] };

test("release: a tag's version, with or without the mod's id", () => {
  assert.equal(modVersion("my-mod-1.2", "my-mod"), "1.2");
  assert.equal(modVersion("my-mod-v1.2", "my-mod"), "v1.2");
  assert.equal(modVersion("v3", "my-mod"), "v3");
  assert.equal(modVersion("my-mod-extra-1.0", "my-mod"), "my-mod-extra-1.0");
});

test("listing: approval and hiding", () => {
  const listing = assembleListing(
    [report("alice/a", [mod("alice/a", "a")]), report("eve/e", [mod("eve/e", "e")]), report("bob/hidden", [mod("bob/hidden", "h")]), report("mallory/m", [mod("mallory/m", "m")])],
    RULES, EMPTY, [], "now",
  );
  assert.deepEqual(listing.mods.map((m) => m.id), ["a"]);
  assert.deepEqual(listing.repos.map((r) => [r.repo, r.state]), [["alice/a", "listed"], ["bob/hidden", "hidden"], ["eve/e", "awaiting-approval"], ["mallory/m", "hidden"]]);
  assert.equal(listing.updated, "now");
});

test("listing: the repo that had an id keeps it", () => {
  const previous: ModListing = { ...EMPTY, mods: [mod("bob/b", "same")] };
  const listing = assembleListing([report("alice/a", [mod("alice/a", "same")]), report("bob/b", [mod("bob/b", "same")])], RULES, previous, [], "now");
  assert.deepEqual(listing.mods.map((m) => m.repo), ["bob/b"]);
  const alice = listing.repos.find((r) => r.repo === "alice/a");
  assert.equal(alice?.state, "problems");
  assert.match(alice?.conflicts[0] ?? "", /already bob\/b's/);
});

test("listing: an unreachable repo keeps its earlier mods, and nothing new means no change", () => {
  const previous = assembleListing([report("alice/a", [mod("alice/a", "a")])], RULES, EMPTY, [], "first");
  const again = assembleListing([report("alice/a", [], true)], RULES, previous, [], "second");
  assert.deepEqual(again.mods.map((m) => m.id), ["a"]);
  assert.equal(again.updated, "first");
});

test("downloads: recent is the change since the oldest day kept", () => {
  let stats = addDay({ days: [] }, "2026-11-01", { "g/old": 100 });
  assert.deepEqual(downloadCounts(stats, "g/old"), { total: 100, recent: 100 });
  stats = addDay(stats, "2026-11-30", { "g/old": 130, "g/new": 50 });
  assert.deepEqual(downloadCounts(stats, "g/old"), { total: 130, recent: 30 });
  assert.deepEqual(downloadCounts(stats, "g/new"), { total: 50, recent: 50 });
  assert.deepEqual(downloadCounts(stats, "g/none"), { total: 0, recent: 0 });
});

test("downloads: one entry a day, and only the last 31 days kept", () => {
  let stats = { days: [] as { date: string; totals: Record<string, number> }[] };
  for (let day = 1; day <= 40; day++) stats = addDay(stats, `2026-01-${String(day).padStart(2, "0")}`, { k: day });
  stats = addDay(stats, "2026-01-40", { k: 99 });
  assert.equal(stats.days.length, DAYS_KEPT);
  assert.equal(stats.days.at(-1)?.totals.k, 99);
  assert.equal(stats.days[0]?.date, "2026-01-10");
});

test("sign: each entry is signed over its exact text, and signs the same again", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const mods = [mod("alice/a", "one"), mod("alice/a", "two")];
  const signed = signEntries(mods, privateKey);
  assert.deepEqual(Object.keys(signed), ["holyland/one", "holyland/two"]);
  const one = signed["holyland/one"]!;
  assert.equal(one.text, modEntryText(mods[0]!));
  assert.match(one.signature, /^[0-9a-f]{128}$/);
  assert.ok(verify(null, Buffer.from(one.text, "utf8"), publicKey, Buffer.from(one.signature, "hex")));
  assert.deepEqual(signEntries(mods, privateKey), signed);
  // A launcher holds only the 32-byte public key: rebuild it from the hex as Holyland's release_sign.sh does.
  const der = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(publicKeyHex(privateKey), "hex")]);
  const rebuilt = { key: der, format: "der" as const, type: "spki" as const };
  assert.ok(verify(null, Buffer.from(one.text, "utf8"), rebuilt, Buffer.from(one.signature, "hex")));
});

test("approval: commands, owners and the rules they make", () => {
  assert.equal(decisionIn("/approve"), "approve");
  assert.equal(decisionIn("  /Decline\nnot this one"), "decline");
  assert.equal(decisionIn("Looks good, /approve"), null);
  assert.equal(ownerIn("Mod approval: PerdueEgg"), "PerdueEgg");
  assert.equal(ownerIn("Mod approval: a b"), null);
  assert.equal(ownerIn("Mod approval: x\"; rm -rf /"), null);
  assert.equal(ownerIn("Something else: alice"), null);

  const approved = decide(RULES, "mallory", "approve");
  assert.deepEqual(approved.approved_owners, ["Alice", "bob", "mallory"]);
  assert.deepEqual(approved.declined_owners, []);
  const declined = decide(RULES, "BOB", "decline");
  assert.deepEqual(declined.approved_owners, ["Alice"]);
  assert.deepEqual(declined.declined_owners, ["Mallory", "BOB"]);
  assert.deepEqual(decide(RULES, "alice", "approve").approved_owners, ["bob", "alice"]);
});
