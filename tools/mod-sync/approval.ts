// Approving or declining a modder from their approval issue: a member comments
// /approve or /decline on "Mod approval: <owner>", and
// .github/workflows/mod-approval.yml runs this to update src/data/mod-rules.json.
// The workflow checks who commented; this only reads the issue and the comment.
// See docs/MODS.md.
//
//   ISSUE_TITLE, COMMENT_BODY   from the issue_comment event
//   node tools/mod-sync/approval.ts   prints "<decision> <owner>", or nothing
//
// Prints nothing, and changes nothing, when the comment isn't a command.

import { readFile, writeFile } from "node:fs/promises";
import type { Rules } from "./listing.ts";

const RULES_FILE = new URL("../../src/data/mod-rules.json", import.meta.url);
const TITLE_PREFIX = "Mod approval: ";
// GitHub's own rule for account names: letters, digits and single hyphens, at most 39.
const GITHUB_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

export type Decision = "approve" | "decline";

/** The command on the comment's first line, if it is one. */
export function decisionIn(comment: string): Decision | null {
  const first = comment.trim().split("\n")[0]?.trim().toLowerCase() ?? "";
  if (first === "/approve") return "approve";
  if (first === "/decline") return "decline";
  return null;
}

/** The account an approval issue is about, from the title the sync gave it. */
export function ownerIn(issueTitle: string): string | null {
  if (!issueTitle.startsWith(TITLE_PREFIX)) return null;
  const owner = issueTitle.slice(TITLE_PREFIX.length).trim();
  return GITHUB_LOGIN.test(owner) ? owner : null;
}

/** The rules with the owner in one list and out of the other. */
export function decide(rules: Rules, owner: string, decision: Decision): Rules {
  const without = (list: string[]) => list.filter((o) => o.toLowerCase() !== owner.toLowerCase());
  const approved = without(rules.approved_owners);
  const declined = without(rules.declined_owners);
  if (decision === "approve") approved.push(owner);
  else declined.push(owner);
  return { ...rules, approved_owners: approved, declined_owners: declined };
}

async function main(): Promise<void> {
  const decision = decisionIn(process.env.COMMENT_BODY ?? "");
  const owner = ownerIn(process.env.ISSUE_TITLE ?? "");
  if (!decision || !owner) return;
  const rules = JSON.parse(await readFile(RULES_FILE, "utf8")) as Rules;
  const next = decide({ ...rules, declined_owners: rules.declined_owners ?? [] }, owner, decision);
  await writeFile(RULES_FILE, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`${decision} ${owner}`);
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
