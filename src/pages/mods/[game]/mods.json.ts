// /mods/<game>/mods.json: one port's mods, for its launcher (src/data/mod-feed.ts).
import type { APIRoute } from "astro";
import { modsForGame } from "../../../data/mods";
import { modFeed } from "../../../data/mod-feed";
import { modGameSlugs } from "../../../data/mod-games";

export function getStaticPaths() {
  return modGameSlugs.map((game) => ({ params: { game } }));
}

export const GET: APIRoute = ({ params }) => modFeed(modsForGame(params.game ?? ""));
