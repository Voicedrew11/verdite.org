// /schema/verdite-mods-1.json: the JSON Schema of verdite-mods.json, for
// modders' editors. Built from the same limits and game list the sync checks
// with (tools/mod-sync/manifest.ts, src/data/mod-games.ts).
import type { APIRoute } from "astro";
import { modGameSlugs } from "../../data/mod-games";
import { MAX_CATEGORIES, modCategories } from "../../data/mod-categories";
import { LIMITS } from "../../../tools/mod-sync/manifest";

const picture = "\\.([Pp][Nn][Gg]|[Jj][Pp][Ee]?[Gg]|[Ww][Ee][Bb][Pp])$";

const schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://verdite.org/schema/verdite-mods-1.json",
  title: "verdite-mods.json",
  description: "Lists a repo's mods for verdite.org. Put it in the root of the repo's default branch. See https://verdite.org/mods/add/.",
  type: "object",
  required: ["mods"],
  additionalProperties: false,
  properties: {
    $schema: { type: "string" },
    mods: {
      type: "array",
      maxItems: LIMITS.mods,
      items: {
        type: "object",
        required: ["id", "game", "summary"],
        additionalProperties: false,
        properties: {
          id: { type: "string", pattern: "^[a-z0-9][a-z0-9-]{1,39}$", description: "The page's address: /mods/<game>/<id>/." },
          game: { enum: modGameSlugs, description: "The port the mod is for." },
          name: { type: "string", maxLength: LIMITS.name_chars, description: "Defaults to mod.json's name, then the id." },
          summary: { type: "string", minLength: 1, maxLength: LIMITS.summary_chars, description: "One line for the mod's card." },
          about: { type: "string", maxLength: LIMITS.about_chars, description: "Plain text for the mod's page; a blank line starts a paragraph." },
          categories: {
            type: "array",
            maxItems: MAX_CATEGORIES,
            uniqueItems: true,
            items: { enum: modCategories.map((c) => c.id) },
            description: `Where the mod is filed: up to ${MAX_CATEGORIES} of ${modCategories.map((c) => c.id).join(", ")}.`,
          },
          screenshots: {
            type: "array",
            maxItems: LIMITS.screenshots,
            items: {
              oneOf: [
                { type: "string", pattern: picture },
                {
                  type: "object",
                  required: ["file"],
                  additionalProperties: false,
                  properties: {
                    file: { type: "string", pattern: picture, description: "A path in the repo, at most 8 MB." },
                    caption: { type: "string", maxLength: LIMITS.caption_chars },
                  },
                },
              ],
            },
          },
          download: { type: "string", pattern: "^[A-Za-z0-9._+*-]+\\.(zip|stmod)$", description: "The release file that is the mod; * matches anything. Left out: *.zip, or *.stmod for Zeptar." },
        },
      },
    },
  },
};

export const GET: APIRoute = () =>
  new Response(JSON.stringify(schema, null, 2), { headers: { "Content-Type": "application/schema+json" } });
