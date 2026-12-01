// /mods.json: every listed mod, for launchers (src/data/mod-feed.ts).
import type { APIRoute } from "astro";
import { listing } from "../data/mods";
import { modFeed } from "../data/mod-feed";

export const GET: APIRoute = () => modFeed(listing.mods);
