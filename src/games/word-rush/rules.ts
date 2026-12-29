export type Phase = 'setup' | 'turnIntro' | 'playing' | 'turnSummary' | 'gameOver';
export type WordResult = 'CORRECT' | 'SKIP' | 'TIMEOUT';

export interface Settings {
  roundSeconds: number;
  targetScore: number;
  /** Points lost per PASS (0 = free skips). */
  skipPenalty: number;
}

export const ROUND_SECONDS_OPTIONS = [30, 45, 60, 90, 120];
export const TARGET_SCORE_OPTIONS = [10, 20, 30, 50];
export const SKIP_PENALTY_OPTIONS = [0, 1];
export const DEFAULT_SETTINGS: Settings = { roundSeconds: 60, targetScore: 20, skipPenalty: 0 };
export const MAX_TEAMS = 6;

/** Team colors; team names are translated in strings.ts. */
export const TEAM_COLORS = ['#fb7185', '#60a5fa', '#34d399', '#facc15', '#a78bfa', '#fb923c'];

export interface TeamState {
  playerIds: string[];
  score: number;
}

export interface TurnEntry {
  word: string;
  result: WordResult;
}

export interface WrPublicState {
  phase: Phase;
  settings: Settings;
  teams: TeamState[];
  currentTeam: number;
  giverId: string | null;
  /** In TV clock time. */
  turnEndsAt: number;
  correctCount: number;
  skipCount: number;
  /** Increments on every CORRECT/PASS so views can animate. */
  lastEvent: { seq: number; result: 'CORRECT' | 'SKIP' } | null;
  /** Words already played this turn (live during the turn). The word being described is never included. */
  words: TurnEntry[];
  winners: number[];
}

export interface WrPrivateState {
  word: string;
}

export type WrAction =
  | { type: 'JOIN_TEAM'; team: number }
  | { type: 'SET_TEAM_COUNT'; count: number }
  | { type: 'SHUFFLE_TEAMS' }
  | { type: 'SET_SETTINGS'; settings: Partial<Settings> }
  | { type: 'BEGIN' }
  | { type: 'START_TURN' }
  | { type: 'NEXT_GIVER' }
  | { type: 'WORD_RESULT'; result: 'CORRECT' | 'SKIP' }
  | { type: 'TOGGLE_RESULT'; index: number }
  | { type: 'NEXT_TURN' }
  | { type: 'PLAY_AGAIN' };

/** Every team needs a clue-giver and at least one guesser. */
export function canBegin(teams: TeamState[]): boolean {
  return teams.length > 0 && teams.every((t) => t.playerIds.length >= 2);
}

export function maxTeamsFor(playerCount: number): number {
  return Math.max(1, Math.min(MAX_TEAMS, Math.floor(playerCount / 2)));
}

export function wordDelta(result: WordResult, settings: Settings): number {
  if (result === 'CORRECT') return 1;
  if (result === 'SKIP') return -settings.skipPenalty;
  return 0;
}
