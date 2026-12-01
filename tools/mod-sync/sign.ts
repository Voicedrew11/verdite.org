// Signs each listed mod's entry (src/data/mod-entry.ts) for launchers that
// install from a mod's page: `holyland://install/<id>` makes the launcher fetch
// /mods/<game>/<id>/entry.json and entry.json.sig, check the signature against
// the mod list key compiled into it, then download the file and check its
// SHA-256. The signature is made as Holyland's release signatures are
// (tools/release_sign.sh there): Ed25519 over the file's exact bytes, written
// as 128 hex digits and a line end. Writes src/data/mod-entries.signed.json
// when anything changed. Run by .github/workflows/mod-sync.yml after the sync.
//
//   MOD_LIST_SIGNING_KEY   the mod list key, PEM (openssl genpkey -algorithm ed25519)
//
//   node tools/mod-sync/sign.ts              sign the listing
//   node tools/mod-sync/sign.ts public-key   the key's public half, 64 hex digits, for launchers

import { createPrivateKey, createPublicKey, sign, type KeyObject } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { modEntryKey, modEntryText, type SignedEntries } from "../../src/data/mod-entry.ts";
import type { ListedMod, ModListing } from "../../src/data/mods.ts";

const LISTING_FILE = new URL("../../src/data/mods.generated.json", import.meta.url);
const SIGNED_FILE = new URL("../../src/data/mod-entries.signed.json", import.meta.url);

/** Every mod's entry and its signature. Ed25519 signatures are deterministic, so an unchanged entry signs the same. */
export function signEntries(mods: ListedMod[], key: KeyObject): SignedEntries {
  const signed: SignedEntries = {};
  for (const mod of mods) {
    const text = modEntryText(mod);
    signed[modEntryKey(mod)] = { text, signature: sign(null, Buffer.from(text, "utf8"), key).toString("hex") };
  }
  return signed;
}

/** The key's public half as 64 hex digits (the last 32 bytes of its SubjectPublicKeyInfo). */
export function publicKeyHex(key: KeyObject): string {
  const der = createPublicKey(key).export({ format: "der", type: "spki" });
  return der.subarray(der.length - 32).toString("hex");
}

function signingKey(): KeyObject | null {
  const pem = process.env.MOD_LIST_SIGNING_KEY;
  if (!pem) return null;
  const key = createPrivateKey(pem);
  if (key.asymmetricKeyType !== "ed25519") throw new Error("MOD_LIST_SIGNING_KEY is not an Ed25519 key");
  return key;
}

async function main(): Promise<void> {
  const key = signingKey();
  if (process.argv[2] === "public-key") {
    if (!key) throw new Error("MOD_LIST_SIGNING_KEY is not set");
    console.log(publicKeyHex(key));
    return;
  }
  if (!key) {
    // Not an error: a fork, or before the secret is added. Install links then fail their check in the launcher.
    console.warn("MOD_LIST_SIGNING_KEY is not set: entries left unsigned");
    return;
  }
  const listing = JSON.parse(await readFile(LISTING_FILE, "utf8")) as ModListing;
  const next = `${JSON.stringify(signEntries(listing.mods, key), null, 2)}\n`;
  if (next === (await readFile(SIGNED_FILE, "utf8"))) return;
  await writeFile(SIGNED_FILE, next);
  console.log(`signed ${listing.mods.length} entr${listing.mods.length === 1 ? "y" : "ies"}`);
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
