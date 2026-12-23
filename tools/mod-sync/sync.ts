// The mod sync: reads every repo the Verdite Mods GitHub App is installed on,
// checks each mod and its download with its game's format (formats/), and
// rewrites src/data/mods.generated.json when anything changed. Owners not yet
// approved get an issue in this repo. Run by .github/workflows/mod-sync.yml;
// see docs/MODS.md.
//
// A repo whose branch and releases haven't changed since the last run is not
// read again (GitHub's ETags), and a download already checked is never fetched
// again, so a run over many repos stays cheap.
//
//   MOD_APP_ID, MOD_APP_KEY           the app's id and private key (PEM)
//   GITHUB_TOKEN, GITHUB_REPOSITORY   (optional) to open approval issues
//
//   node tools/mod-sync/sync.ts

import { readFile, writeFile } from "node:fs/promises";
import { modGame, modGameSlugs } from "../../src/data/mod-games.ts";
import type { CheckedAsset, ListedMod, ModListing, RepoStatus } from "../../src/data/mods.ts";
import { checkDownload, emptyFacts } from "./download.ts";
import { formats } from "./formats/index.ts";
import { GitHub, installedRepos, type Release, type ReleaseAsset, type Repo } from "./github.ts";
import { assembleListing, isApproved, isHidden, NOT_SEEN, type RepoReport, type Rules } from "./listing.ts";
import { MANIFEST_FILE, matchesPattern, parseManifest, type ManifestMod } from "./manifest.ts";

const LISTING_FILE = new URL("../../src/data/mods.generated.json", import.meta.url);
const RULES_FILE = new URL("../../src/data/mod-rules.json", import.meta.url);
const MANIFEST_MAX_BYTES = 64 * 1024;
const DOWNLOAD_MAX_BYTES = 256 * 1024 * 1024;
const SCREENSHOT_MAX_BYTES = 8 * 1024 * 1024;
const REPOS_AT_ONCE = 6;

/** What every repo's read shares: the last listing, and the downloads checked. */
interface Run {
  rules: Rules;
  previous: ModListing;
  checkedBefore: Map<string, CheckedAsset>;
  checked: Map<string, CheckedAsset>;
}

async function main(): Promise<void> {
  const appId = requireEnv("MOD_APP_ID");
  const appKey = requireEnv("MOD_APP_KEY");
  const previous = JSON.parse(await readFile(LISTING_FILE, "utf8")) as ModListing;
  const run: Run = {
    rules: JSON.parse(await readFile(RULES_FILE, "utf8")) as Rules,
    previous,
    checkedBefore: new Map(previous.checked.map((c) => [c.key, c])),
    checked: new Map(),
  };

  const installed = await installedRepos(appId, appKey);
  const reports = await inBatches(installed, REPOS_AT_ONCE, async ({ repo, github }) => {
    const report = await readRepo(repo, github, run);
    console.log(`${repo.full_name}: ${report.mods.length} ok, ${report.problems.length} problem(s)${report.unreachable ? ", unreachable" : ""}`);
    return report;
  });

  const listing = assembleListing(reports, run.rules, previous, [...run.checked.values()], new Date().toISOString());
  if (listing.updated !== previous.updated) {
    await writeFile(LISTING_FILE, `${JSON.stringify(listing, null, 2)}\n`);
    console.log(`listing changed: ${listing.mods.length} mod(s) from ${listing.repos.length} repo(s)`);
  } else {
    console.log(`listing unchanged: ${listing.mods.length} mod(s) from ${listing.repos.length} repo(s)`);
  }
  await askForApprovals(listing);
}

async function readRepo(repo: Repo, github: GitHub, run: Run): Promise<RepoReport> {
  const report: RepoReport = { repo: repo.full_name, owner: repo.owner, mods: [], failedIds: [], problems: [], seen: NOT_SEEN, unreachable: false };
  if (repo.private) {
    report.problems.push("The repo is private; mods must be in public repos so players can download them.");
    return report;
  }
  try {
    const before = run.previous.repos.find((r) => r.repo === repo.full_name);
    const seen = before?.seen ?? NOT_SEEN;
    const head = await github.headCommit(repo.full_name, repo.default_branch, seen.commit_etag);
    const releases = await github.releases(repo.full_name, seen.releases_etag);
    if (head === "same" && releases === "same" && before && canReuse(before, repo, run.rules)) {
      return reuse(report, before, run);
    }

    const commit = head === "same" ? seen.commit : head.sha;
    const fresh = releases === "same" ? await github.releases(repo.full_name, "") : releases;
    if (fresh === "same") throw new Error("GitHub answered 304 to a request without an ETag");
    report.seen = { commit, commit_etag: head === "same" ? seen.commit_etag : head.etag, releases_etag: fresh.etag };

    const text = await github.fileText(repo.full_name, MANIFEST_FILE, commit, MANIFEST_MAX_BYTES);
    if (text === null) {
      report.problems.push(`No ${MANIFEST_FILE} in the root of the ${repo.default_branch} branch.`);
      return report;
    }
    const manifest = parseManifest(text, modGameSlugs);
    report.problems.push(...manifest.problems);
    for (const mod of manifest.mods) {
      const listed = await readMod(repo, github, commit, mod, fresh.releases, report.problems, run);
      if (listed) report.mods.push(listed);
      else report.failedIds.push(mod.id);
    }
  } catch (err) {
    console.warn(`${repo.full_name}: ${(err as Error).message}`);
    report.unreachable = true;
  }
  return report;
}

/** An unchanged repo is reused as it was listed, unless the rules now treat it differently. */
function canReuse(before: RepoStatus, repo: Repo, rules: Rules): boolean {
  const wasRead = before.state === "listed" || before.state === "problems";
  return wasRead && isApproved(rules, repo.owner) && !isHidden(rules, repo.full_name);
}

function reuse(report: RepoReport, before: RepoStatus, run: Run): RepoReport {
  report.mods = run.previous.mods.filter((m) => m.repo === before.repo);
  report.failedIds = before.mods.filter((id) => !report.mods.some((m) => m.id === id));
  report.problems = before.problems;
  report.seen = before.seen;
  // Keep the checked downloads this repo's mods rest on.
  for (const c of run.previous.checked) {
    if (report.mods.some((m) => c.sha256 === m.download.sha256)) run.checked.set(c.key, c);
  }
  return report;
}

async function readMod(
  repo: Repo,
  github: GitHub,
  commit: string,
  mod: ManifestMod,
  releases: Release[],
  problems: string[],
  run: Run,
): Promise<ListedMod | null> {
  const game = modGame(mod.game);
  if (!game) return null; // parseManifest only passes games in mod-games.ts
  const found = newestDownload(releases, mod.download);
  if (typeof found === "string") {
    problems.push(`${mod.id}: ${found}`);
    return null;
  }
  const { release, asset } = found;
  const facts = await checkedDownload(github, asset, game.format, run);
  if (facts.problems.length > 0) {
    problems.push(...facts.problems.map((p) => `${mod.id} (${asset.name}): ${p}`));
    return null;
  }

  const screenshots = [];
  for (const shot of mod.screenshots) {
    const size = await github.fileSize(repo.full_name, shot.file, commit);
    if (size === null) problems.push(`${mod.id}: screenshot ${shot.file} isn't in the repo.`);
    else if (size > SCREENSHOT_MAX_BYTES) problems.push(`${mod.id}: screenshot ${shot.file} is larger than 8 MB.`);
    else screenshots.push({ url: rawUrl(repo.full_name, commit, shot.file), caption: shot.caption });
  }

  return {
    id: mod.id,
    game: mod.game,
    repo: repo.full_name,
    owner: repo.owner,
    name: mod.name || facts.name || mod.id,
    summary: mod.summary,
    about: mod.about,
    categories: mod.categories,
    version: modVersion(release.tag, mod.id),
    published: release.published,
    releaseUrl: release.page,
    download: {
      name: asset.name,
      pattern: mod.download,
      url: asset.url,
      size_bytes: asset.size_bytes,
      sha256: facts.sha256,
      install_as: facts.install_as,
      folder: facts.folder,
    },
    hasCode: facts.hasCode,
    game_mod_id: facts.game_mod_id,
    requires: facts.requires,
    settings: facts.settings,
    keys: facts.keys,
    screenshots,
    sourceCommit: commit,
  };
}

/** The version a release's tag says. A repo of several mods names the mod in its tags: "my-mod-1.2" of "my-mod" is "1.2". */
export function modVersion(tag: string, id: string): string {
  const rest = tag.startsWith(`${id}-`) ? tag.slice(id.length + 1) : "";
  return /^v?\d/.test(rest) ? rest : tag;
}

/** The newest release with exactly one file matching the pattern, or why there is none. */
export function newestDownload(releases: Release[], pattern: string): { release: Release; asset: ReleaseAsset } | string {
  for (const release of releases) {
    const matches = release.assets.filter((a) => matchesPattern(a.name, pattern));
    if (matches.length > 1) return `release ${release.tag} has ${matches.length} files matching "${pattern}"; make "download" match one.`;
    const [asset] = matches;
    if (asset) return { release, asset };
  }
  return `no published release has a file matching "${pattern}".`;
}

async function checkedDownload(github: GitHub, asset: ReleaseAsset, format: keyof typeof formats, run: Run): Promise<CheckedAsset> {
  const key = `${format}:${asset.id}:${asset.updated_at}@${asset.name}`;
  const known = run.checked.get(key) ?? run.checkedBefore.get(key);
  if (known) {
    run.checked.set(key, known);
    return known;
  }
  if (asset.size_bytes > DOWNLOAD_MAX_BYTES) {
    return { key, sha256: "", ...emptyFacts(), problems: ["the download is larger than 256 MB."] };
  }
  // A failed download throws, so the repo counts as unreachable and keeps its earlier listing.
  const bytes = await github.download(asset.url, DOWNLOAD_MAX_BYTES);
  const result = checkDownload(key, bytes, asset.sha256, formats[format]);
  run.checked.set(key, result);
  return result;
}

/** One open issue per owner awaiting approval, in the repo this runs in. */
async function askForApprovals(listing: ModListing): Promise<void> {
  const token = process.env.GITHUB_TOKEN;
  const here = process.env.GITHUB_REPOSITORY;
  if (!token || !here) return;
  const waiting = listing.repos.filter((r) => r.state === "awaiting-approval");
  if (waiting.length === 0) return;

  const github = new GitHub(token);
  const open = (await github.json(`/repos/${here}/issues?labels=mod-approval&state=open&per_page=100`)) as { title: string }[];
  const owners = [...new Set(waiting.map((r) => r.repo.split("/")[0] ?? ""))];
  for (const owner of owners) {
    const title = `Mod approval: ${owner}`;
    if (open.some((i) => i.title === title)) continue;
    const repos = waiting.filter((r) => r.repo.startsWith(`${owner}/`));
    const body = [
      `\`${owner}\` installed the Verdite Mods app and isn't approved yet.`,
      "",
      ...repos.map((r) => `- [${r.repo}](https://github.com/${r.repo}): ${r.mods.join(", ") || "no mods read yet"}${r.problems.length ? ` (${r.problems.length} problem(s))` : ""}`),
      "",
      "Comment `/approve` to list their mods: they appear within a few minutes, and later releases publish on their own.",
      "Comment `/decline` to leave them off: their repos show as hidden and they aren't asked about again.",
      "",
      "Either one updates `src/data/mod-rules.json` and closes this issue (`.github/workflows/mod-approval.yml`).",
    ].join("\n");
    await github.json(`/repos/${here}/issues`, {
      method: "POST",
      body: JSON.stringify({ title, body, labels: ["mod-approval"] }),
    });
    console.log(`opened ${title}`);
  }
}

/** fn over items, `size` at a time, results in the items' order. */
async function inBatches<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    results.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  }
  return results;
}

function rawUrl(repo: string, commit: string, path: string): string {
  return `https://raw.githubusercontent.com/${repo}/${commit}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
