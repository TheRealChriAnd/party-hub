import type { VehicleId } from './vehicles';

export const MIN_PLAYERS = 1;
/** Physics on a Chromecast: every rider is a dozen bodies. */
export const MAX_PLAYERS = 8;
export const ROUND_OPTIONS = [3, 5, 7] as const;
export const DEFAULT_ROUNDS = 3;
export const COUNTDOWN_MS = 3500;
/** Hard cap on a race. */
export const RACE_MS = 150_000;
/** After the first finisher the rest have this long. */
export const CLOSE_MS = 20_000;
export const PLACE_POINTS = [10, 7, 5, 4, 3, 2];
export const FINISH_POINTS = 1;
export const KILL_POINTS = 2;

export type Phase = 'setup' | 'countdown' | 'race' | 'roundEnd' | 'gameOver';
export type Status = 'ride' | 'loose' | 'dead' | 'done';
export type Cause = 'impact' | 'saw' | 'spike' | 'crush' | 'ball' | 'shot' | 'boom' | 'acid' | 'fall' | 'player' | 'mower';
export const CAUSES: Cause[] = ['impact', 'saw', 'spike', 'crush', 'ball', 'shot', 'boom', 'acid', 'fall', 'player', 'mower'];

export interface Settings {
  rounds: number;
}

export interface LiveRacer {
  /** Progress 0–1 along the course. */
  p: number;
  s: Status;
  /** Finishing place, 0 when not finished. */
  place: number;
  deaths: number;
  kills: number;
}

export interface FeedItem {
  id: number;
  victim: string;
  killer: string | null;
  cause: Cause;
}

export interface Result {
  id: string;
  place: number;
  points: number;
  kills: number;
  deaths: number;
}

export interface WrPublicState {
  phase: Phase;
  settings: Settings;
  match: number;
  round: number;
  courseId: string | null;
  vehicles: Record<string, VehicleId>;
  /** Countdown ends / race starts (TV clock). */
  startAt: number;
  /** Hard end of the race. */
  endsAt: number;
  /** Set when the first player finishes: the race closes then. */
  closeAt: number;
  live: Record<string, LiveRacer>;
  feed: FeedItem[];
  results: Result[];
  scores: Record<string, number>;
  winners: string[];
}

export type WrAction =
  | { type: 'SET_SETTINGS'; settings: Partial<Settings> }
  | { type: 'PICK_VEHICLE'; vehicle: VehicleId }
  | { type: 'BEGIN' }
  | { type: 'INPUT'; gas: number; lean: number }
  | { type: 'SPECIAL' }
  | { type: 'EJECT' }
  | { type: 'RESPAWN' }
  | { type: 'END_RACE' }
  | { type: 'NEXT_ROUND' }
  | { type: 'PLAY_AGAIN' };

/** -1, 0 or 1 from untrusted input. */
export function axis(v: unknown): -1 | 0 | 1 {
  return v === 1 ? 1 : v === -1 ? -1 : 0;
}

export function placePoints(place: number): number {
  if (place <= 0) return 0;
  return PLACE_POINTS[place - 1] ?? FINISH_POINTS;
}

export function score(place: number, kills: number): number {
  return placePoints(place) + kills * KILL_POINTS;
}
