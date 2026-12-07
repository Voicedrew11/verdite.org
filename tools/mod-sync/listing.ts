// Turns what the sync found in each repo into the site's listing: applies the
// rules (approved and declined owners, hidden repos), settles two repos claiming one id,
// and keeps a repo's earlier listing when GitHub failed to answer for it.
// No I/O here, so it is tested directly (mod-sync.test.ts).

import type { CheckedAsset, ListedMod, ModListing, RepoStatus } from "../../src/data/mods.ts";

/** src/data/mod-rules.json */
export interface Rules {
  approved_owners: string[];
  /** Accounts turned down: never listed, and never asked about again. */
  declined_owners: string[];
  hidden_repos: string[];
}

/** One repo as the sync read it. */
export interface RepoReport {
  repo: string;
  owner: string;
  /** Mods that passed every check. */
  mods: ListedMod[];
  /** Ids the repo lists that failed a check. */
  failedIds: string[];
  problems: string[];
  seen: RepoStatus["seen"];
  /** GitHub didn't answer; the repo's earlier listing is kept as it was. */
  unreachable: boolean;
}

export const NOT_SEEN: RepoStatus["seen"] = { commit: "", commit_etag: "", releases_etag: "" };

export function isApproved(rules: Rules, owner: string): boolean {
  return hasOwner(rules.approved_owners, owner);
}

export function isHidden(rules: Rules, repo: string): boolean {
  const owner = repo.split("/")[0] ?? "";
  return rules.hidden_repos.some((r) => r.toLowerCase() === repo.toLowerCase()) || hasOwner(rules.declined_owners, owner);
}

function hasOwner(owners: string[], owner: string): boolean {
  return owners.some((o) => o.toLowerCase() === owner.toLowerCase());
}

export function assembleListing(
  reports: RepoReport[],
  rules: Rules,
  previous: ModListing,
  checked: CheckedAsset[],
  now: string,
): ModListing {
  const listedBefore = new Map(previous.mods.map((m) => [`${m.game}/${m.id}`, m.repo]));

  const repos: RepoStatus[] = [];
  const candidates: ListedMod[] = [];
  for (const report of [...reports].sort((a, b) => a.repo.localeCompare(b.repo))) {
    const before = previous.repos.find((r) => r.repo === report.repo);
    const kept = report.unreachable ? previous.mods.filter((m) => m.repo === report.repo) : report.mods;
    const status: RepoStatus = {
      repo: report.repo,
      state: "listed",
      mods: report.unreachable ? (before?.mods ?? []) : [...report.mods.map((m) => m.id), ...report.failedIds],
      problems: report.unreachable ? (before?.problems ?? []) : report.problems,
      conflicts: [],
      seen: report.unreachable ? (before?.seen ?? NOT_SEEN) : report.seen,
    };
    repos.push(status);
    if (isHidden(rules, report.repo)) status.state = "hidden";
    else if (!isApproved(rules, report.owner)) status.state = "awaiting-approval";
    else candidates.push(...kept);
  }

  // Two repos with one game/id: the one already listed keeps it, else the first by repo name.
  const mods: ListedMod[] = [];
  const taken = new Map<string, string>();
  const rank = (m: ListedMod) => (listedBefore.get(`${m.game}/${m.id}`) === m.repo ? 0 : 1);
  const ordered = [...candidates].sort((a, b) => rank(a) - rank(b) || a.repo.localeCompare(b.repo));
  for (const mod of ordered) {
    const key = `${mod.game}/${mod.id}`;
    const holder = taken.get(key);
    if (holder) {
      repos.find((r) => r.repo === mod.repo)?.conflicts.push(`"${mod.id}" for ${mod.game} is already ${holder}'s; choose another id.`);
      continue;
    }
    taken.set(key, mod.repo);
    mods.push(mod);
  }
  mods.sort((a, b) => a.game.localeCompare(b.game) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  for (const status of repos) {
    if (status.state === "listed" && !mods.some((m) => m.repo === status.repo)) status.state = "problems";
  }

  const next: ModListing = { updated: previous.updated, mods, repos, checked };
  if (!sameListing(next, previous)) next.updated = now;
  return next;
}

/** Equal apart from `updated`, so an unchanged sync writes nothing. */
export function sameListing(a: ModListing, b: ModListing): boolean {
  return JSON.stringify({ ...a, updated: "" }) === JSON.stringify({ ...b, updated: "" });
}
