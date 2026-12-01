// The daily download count: for each listed mod, the downloads of every
// release file matching its "download" pattern, across all its releases, as
// GitHub counts them. Adds today to src/data/mod-downloads.json (download-stats.ts).
// Run once a day by .github/workflows/mod-stats.yml; see docs/MODS.md.
//
//   MOD_APP_ID, MOD_APP_KEY   the app's id and private key (PEM)
//
//   node tools/mod-sync/stats.ts

import { readFile, writeFile } from "node:fs/promises";
import type { ListedMod, ModListing } from "../../src/data/mods.ts";
import { addDay, statsKey, type DownloadStats } from "./download-stats.ts";
import { installedRepos } from "./github.ts";
import { matchesPattern } from "./manifest.ts";

const LISTING_FILE = new URL("../../src/data/mods.generated.json", import.meta.url);
const STATS_FILE = new URL("../../src/data/mod-downloads.json", import.meta.url);

async function main(): Promise<void> {
  const appId = requireEnv("MOD_APP_ID");
  const appKey = requireEnv("MOD_APP_KEY");
  const listing = JSON.parse(await readFile(LISTING_FILE, "utf8")) as ModListing;
  const stats = JSON.parse(await readFile(STATS_FILE, "utf8")) as DownloadStats;
  const yesterday = stats.days.at(-1)?.totals ?? {};

  const byRepo = new Map<string, ListedMod[]>();
  for (const mod of listing.mods) byRepo.set(mod.repo, [...(byRepo.get(mod.repo) ?? []), mod]);

  const totals: Record<string, number> = {};
  for (const { repo, github } of await installedRepos(appId, appKey)) {
    const mods = byRepo.get(repo.full_name);
    if (!mods) continue;
    try {
      const files = await github.releaseDownloads(repo.full_name);
      for (const mod of mods) {
        totals[statsKey(mod)] = files.filter((f) => matchesPattern(f.name, mod.download.pattern)).reduce((n, f) => n + f.downloads, 0);
      }
    } catch (err) {
      // Keep yesterday's numbers rather than dropping the mod to zero.
      console.warn(`${repo.full_name}: ${(err as Error).message}`);
      for (const mod of mods) totals[statsKey(mod)] = yesterday[statsKey(mod)] ?? 0;
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  await writeFile(STATS_FILE, `${JSON.stringify(addDay(stats, today, totals), null, 2)}\n`);
  console.log(`${today}: counts for ${Object.keys(totals).length} mod(s)`);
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
