import { inkOf, WORLD_H, WORLD_W, type RunResult, type Stroke } from './physics';
import type { Level } from './levels';
import type { VehicleId } from './vehicles';

export type Phase = 'setup' | 'drawing' | 'showcase' | 'roundEnd' | 'gameOver';

export interface Settings {
  rounds: number;
  /** Seconds to draw a track. */
  drawSeconds: number;
}

export const ROUND_OPTIONS = [3, 5, 8];
export const DRAW_OPTIONS = [60, 90, 120];
export const DEFAULT_SETTINGS: Settings = { rounds: 3, drawSeconds: 90 };
export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 12;

/** Limits that keep tracks cheap to simulate and render, even on an old Chromecast. */
export const MAX_STROKES = 60;
export const MAX_POINTS = 1500;
const MARGIN = 50;
/** Submissions are still taken this long after the clock runs out (the phones auto-submit just before). */
export const GRACE_MS = 2000;
/** Showcase timing: the "up next" card, then the run, then a moment to see the result. */
export const INTRO_MS = 2500;
export const OUTRO_MS = 2800;
/** A run that never gets going is cut short. */
export const EMPTY_RUN_MS = 1500;
/** Extra time after a crash for the rider to tumble (slow motion included). */
export const CRASH_MS = 2800;

/** Crowd reactions: every spectator may give each run one, worth style points to the rider. */
export const REACTIONS = ['clean', 'chaos', 'wipeout'] as const;
export type Reaction = (typeof REACTIONS)[number];
export const STYLE_POINTS = 25;
export const isReaction = (v: unknown): v is Reaction => typeof v === 'string' && (REACTIONS as readonly string[]).includes(v);

export const POINTS = { flip: 100, extraFlip: 50, goal: 150, ink: 50, contract: 100 };

export interface Score {
  /** Required flips landed (halved without the goal). */
  flips: number;
  /** Flips beyond the contract (halved without the goal). */
  extra: number;
  goal: number;
  /** Bonus for ink left over (goal only). */
  ink: number;
  /** Bonus for the whole contract and the goal. */
  contract: number;
  total: number;
}

export function scoreRun(level: Level, result: RunResult, inkUsed: number): Score {
  const reqF = Math.min(result.front, level.front);
  const reqB = Math.min(result.back, level.back);
  const extraFlips = result.front - reqF + result.back - reqB;
  const made = result.status === 'goal';
  let flips = (reqF + reqB) * POINTS.flip;
  let extra = extraFlips * POINTS.extraFlip;
  if (!made) {
    flips = Math.floor(flips / 2);
    extra = Math.floor(extra / 2);
  }
  const goal = made ? POINTS.goal : 0;
  const ink = made ? Math.round(POINTS.ink * Math.max(0, 1 - inkUsed / level.ink)) : 0;
  const contract = made && reqF === level.front && reqB === level.back ? POINTS.contract : 0;
  return { flips, extra, goal, ink, contract, total: flips + extra + goal + ink + contract };
}

/** Validates untrusted strokes: integer points inside the world, within the limits and the ink budget. */
export function cleanStrokes(raw: unknown, inkBudget: number): Stroke[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_STROKES) return null;
  const out: Stroke[] = [];
  let points = 0;
  for (const s of raw) {
    if (!s || typeof s !== 'object') return null;
    const pts = (s as { pts?: unknown }).pts;
    if (!Array.isArray(pts) || pts.length < 4 || pts.length % 2 !== 0) return null;
    points += pts.length / 2;
    if (points > MAX_POINTS) return null;
    for (let i = 0; i < pts.length; i++) {
      const v = pts[i];
      const max = i % 2 === 0 ? WORLD_W : WORLD_H;
      if (typeof v !== 'number' || !Number.isInteger(v) || v < -MARGIN || v > max + MARGIN) return null;
    }
    out.push({ pts: [...(pts as number[])], boost: (s as { boost?: unknown }).boost === true });
  }
  // A little slack for rounding differences between devices.
  if (inkOf(out) > inkBudget + 1) return null;
  return out;
}

/** One player's run in the showcase. */
export interface PublicRun {
  playerId: string;
  strokes: Stroke[];
  /** Known to everyone (the TV replays it anyway); only shown once the run has played. */
  result: RunResult;
  score: Score;
  ink: number;
  /** Milliseconds from the start of the run (after the intro) to its end. */
  ms: number;
  vehicle: VehicleId;
  /** Crowd reactions so far, by voter. */
  votes: Record<string, Reaction>;
}

/** Style points from the crowd. */
export const styleOf = (run: PublicRun): number => Object.keys(run.votes).length * STYLE_POINTS;

export interface DdPublicState {
  phase: Phase;
  settings: Settings;
  /** Changes every new game, so phones don't bring back drafts from an earlier one. */
  match: number;
  /** 1-based. */
  round: number;
  levelId: string | null;
  drawEndsAt: number;
  /** Players drawing this round and those who have handed in. */
  drawing: string[];
  submitted: string[];
  /** Showcase order (lowest total first). */
  runs: PublicRun[];
  runIndex: number;
  /** When the current run's intro started (TV clock). */
  runStartsAt: number;
  /** Totals including the runs shown so far. */
  scores: Record<string, number>;
  /** Points per player this round (from runs shown so far). */
  roundScores: Record<string, number>;
  winners: string[];
}

export interface DdPrivateState {
  /** The track I handed in this round, if any. */
  submitted: Stroke[] | null;
}

export type DdAction =
  | { type: 'SET_SETTINGS'; settings: Partial<Settings> }
  | { type: 'BEGIN' }
  | { type: 'SUBMIT'; strokes: Stroke[]; vehicle?: VehicleId }
  /** A spectator reacts to the run being shown. */
  | { type: 'REACT'; reaction: Reaction }
  | { type: 'UNSUBMIT' }
  /** VIP: stop waiting for the slow ones. */
  | { type: 'HURRY' }
  /** VIP: skip the current run in the showcase. */
  | { type: 'SKIP' }
  | { type: 'NEXT_ROUND' }
  | { type: 'PLAY_AGAIN' };

/** How long a run takes in the showcase, intro and outro included. */
export const runLength = (run: PublicRun): number =>
  INTRO_MS + (run.strokes.length === 0 ? EMPTY_RUN_MS : run.ms) + (run.result.status === 'crash' ? CRASH_MS : 0) + OUTRO_MS;
