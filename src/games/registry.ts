import type { GameModule } from './types';
import cheekyCards from './cheeky-cards';
import doodleDownhill from './doodle-downhill';
import mexicanTrain from './mexican-train';
import everlands from './everlands';
import secretAlliance from './secret-alliance';
import stockFever from './stock-fever';
import wordRush from './word-rush';
import wreckRally from './wreck-rally';
import stackSprint from './stack-sprint';

/** Register new games here. Each game lives in its own folder under src/games/. */
export const GAMES: GameModule[] = [wordRush, everlands, cheekyCards, stockFever, doodleDownhill, secretAlliance, wreckRally, mexicanTrain, stackSprint];

export function getGame(id: string | null | undefined): GameModule | undefined {
  return GAMES.find((g) => g.id === id);
}
