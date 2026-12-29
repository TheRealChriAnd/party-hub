import type { GameModule } from './types';
import wordRush from './word-rush';

/** Register new games here. Each game lives in its own folder under src/games/. */
export const GAMES: GameModule[] = [wordRush];

export function getGame(id: string | null | undefined): GameModule | undefined {
  return GAMES.find((g) => g.id === id);
}
