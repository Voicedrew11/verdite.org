// Mods' download counts for the site, from mod-downloads.json, which the daily
// stats job writes (tools/mod-sync/stats.ts).

import stats from "./mod-downloads.json";
import { downloadCounts, statsKey, type DownloadStats } from "../../tools/mod-sync/download-stats";
import type { ListedMod } from "./mods";

const all = stats as DownloadStats;

/** All-time downloads, and downloads in about the last 30 days. */
export function modDownloads(mod: ListedMod): { total: number; recent: number } {
  return downloadCounts(all, statsKey(mod));
}

/** 1234 → "1.2k", for cards. */
export function shortCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, "")}k`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}
