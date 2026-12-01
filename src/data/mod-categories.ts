// The fixed set of categories a mod can be filed under, in the order the mod
// lists show them. A mod picks up to MAX_CATEGORIES in verdite-mods.json
// ("categories"). Read by the site, the schema and the mod sync, so it imports
// nothing. To add one, add a row: the schema, the checks and the filters follow.

export interface ModCategory {
  /** What verdite-mods.json says. Never rename one: listed mods would drop off. */
  id: string;
  label: string;
}

export const modCategories: readonly ModCategory[] = [
  { id: "gameplay", label: "Gameplay" },
  { id: "content", label: "Content" },
  { id: "graphics", label: "Graphics" },
  { id: "audio", label: "Audio" },
  { id: "interface", label: "Interface" },
  { id: "translation", label: "Translation" },
  { id: "fixes", label: "Fixes" },
  { id: "tools", label: "Tools" },
];

export const MAX_CATEGORIES = 3;

export const modCategoryIds: string[] = modCategories.map((c) => c.id);

/** The label for an id; the id itself if it isn't one (never for a listed mod). */
export function categoryLabel(id: string): string {
  return modCategories.find((c) => c.id === id)?.label ?? id;
}
