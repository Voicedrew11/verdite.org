// The ports that take mods, with their site details (games.ts) and mod
// details (mod-games.ts) together, in games.ts's order. Site only.

import { games, gameSlug, type Game } from "./games";
import { modGame, modGames, type ModGame } from "./mod-games";

export interface ModPort {
  game: Game;
  mods: ModGame;
}

export const modPorts: ModPort[] = games.flatMap((game) => {
  const mods = modGame(gameSlug(game));
  return mods ? [{ game, mods }] : [];
});

for (const g of modGames) {
  if (!modPorts.some((p) => p.mods === g)) throw new Error(`mod-games.ts: "${g.slug}" is not a port in games.ts`);
}

export function modPort(slug: string): ModPort {
  const port = modPorts.find((p) => p.mods.slug === slug);
  if (!port) throw new Error(`no port "${slug}" takes mods (mod-games.ts)`);
  return port;
}
