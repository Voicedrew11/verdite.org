// Download counts, from GitHub's count for each release file. The daily stats
// job (stats.ts) adds one day of totals; the site reads them to sort by
// popularity. A mod's "recent" count is its downloads over the days kept, so a
// new mod can rank beside an old one. No I/O here (tested in mod-sync.test.ts).

/** src/data/mod-downloads.json */
export interface DownloadStats {
  /** Oldest first, one per day. */
  days: { date: string; totals: Record<string, number> }[];
}

/** 30 days of change, so 31 daily totals. */
export const DAYS_KEPT = 31;

/** The key a mod's counts are kept under. */
export function statsKey(mod: { game: string; id: string }): string {
  return `${mod.game}/${mod.id}`;
}

/** The stats with today's totals added (or replacing today's), oldest days dropped. */
export function addDay(stats: DownloadStats, date: string, totals: Record<string, number>): DownloadStats {
  const days = stats.days.filter((d) => d.date !== date);
  days.push({ date, totals });
  days.sort((a, b) => a.date.localeCompare(b.date));
  return { days: days.slice(-DAYS_KEPT) };
}

/** All-time downloads, and downloads since the oldest day kept. */
export function downloadCounts(stats: DownloadStats, key: string): { total: number; recent: number } {
  const first = stats.days[0];
  const last = stats.days.at(-1);
  const total = last?.totals[key] ?? 0;
  // A mod missing from the oldest day is newer than it: all its downloads are recent.
  const base = first && first !== last ? (first.totals[key] ?? 0) : 0;
  return { total, recent: Math.max(0, total - base) };
}
