// /mods/<game>/<id>/entry.json.sig: entry.json's Ed25519 signature, 128 hex
// digits and a line end (tools/mod-sync/sign.ts). Only for signed entries.
import type { APIRoute } from "astro";
import { listing, type ListedMod } from "../../../../data/mods";
import { servedEntry } from "../../../../data/mod-entries";

export function getStaticPaths() {
  return listing.mods.flatMap((mod) => {
    const { signature } = servedEntry(mod);
    return signature ? [{ params: { game: mod.game, mod: mod.id }, props: { signature } }] : [];
  });
}

export const GET: APIRoute<{ signature: string }> = ({ props }) =>
  new Response(`${props.signature}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
