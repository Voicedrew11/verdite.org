// /mods/<game>/<id>/entry.json: the one mod a launcher installs from its page
// (src/data/mod-entry.ts; signed beside it as entry.json.sig).
import type { APIRoute } from "astro";
import { listing, type ListedMod } from "../../../../data/mods";
import { servedEntry } from "../../../../data/mod-entries";

export function getStaticPaths() {
  return listing.mods.map((mod) => ({ params: { game: mod.game, mod: mod.id }, props: { mod } }));
}

export const GET: APIRoute<{ mod: ListedMod }> = ({ props }) =>
  new Response(servedEntry(props.mod).text, { headers: { "Content-Type": "application/json; charset=utf-8" } });
