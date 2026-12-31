export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 10;
export const BLUE_TO_WIN = 5;
export const RED_TO_WIN = 6;
export const MAX_REJECTIONS = 3;
/** The classic deck: 6 Blue and 11 Red policies. */
export const DECK = { blue: 6, red: 11 } as const;
/** How long the TV shows a vote result, an enacted policy and a power's outcome. */
export const VOTE_RESULT_MS = 4500;
export const ENACTED_MS = 4000;
export const POWER_RESULT_MS = 4500;
/** How long the elimination shot plays before a hit on the Secret Leader ends the game. */
export const SHOT_MS = 3200;

export type Team = 'blue' | 'red';
export type Role = 'blue' | 'red' | 'leader';
export type Policy = Team;
export type Power = 'none' | 'investigate' | 'choose' | 'eliminate' | 'win';

export type Phase =
  | 'setup'
  | 'roles'
  | 'nominate'
  | 'vote'
  | 'voteResult'
  | 'president'
  | 'chancellor'
  | 'enacted'
  | 'power'
  | 'gameOver';

export type WinReason = 'bluePolicies' | 'redPolicies' | 'leaderEliminated' | 'leaderLeft';

export const teamOf = (role: Role): Team => (role === 'blue' ? 'blue' : 'red');

/** Number of Red players (including the Secret Leader) for a player count. */
export function redCount(players: number): number {
  return players >= 9 ? 4 : players >= 7 ? 3 : 2;
}

/** The Red board's six spaces for a player count. */
export function redBoard(players: number): Power[] {
  if (players >= 9) return ['investigate', 'investigate', 'choose', 'eliminate', 'eliminate', 'win'];
  if (players >= 7) return ['none', 'investigate', 'choose', 'eliminate', 'eliminate', 'win'];
  return ['none', 'none', 'choose', 'eliminate', 'eliminate', 'win'];
}

export interface SaPublicState {
  phase: Phase;
  /** Players with a role, in seating (join) order. Others are spectators. */
  seats: string[];
  /** Eliminated players (or players who left). */
  out: string[];
  presidentId: string | null;
  /** The nominee during the vote, the elected Chancellor afterwards. */
  chancellorId: string | null;
  /** Players who can't be nominated as Chancellor (term limits). */
  termLimited: string[];
  /** Players who have voted (not how). */
  voted: string[];
  /** Everyone's vote, revealed once the vote is over. */
  votes: Record<string, boolean>;
  elected: boolean | null;
  blue: number;
  red: number;
  /** Rejected governments in a row. */
  tracker: number;
  deck: number;
  discard: number;
  board: Power[];
  /** The power being used (or just used) by the President. */
  power: Power | null;
  powerTarget: string | null;
  enacted: Policy | null;
  /** The enacted policy came from the top of the deck after three rejected governments. */
  chaos: boolean;
  /** Players who have looked at their role. */
  ready: string[];
  teams: { blue: number; red: number };
  winner: Team | null;
  winReason: WinReason | null;
  /** Everyone's role, only once the game is over. */
  roles: Record<string, Role>;
  /** Bumps on every new step, so the TV can restart animations. */
  seq: number;
}

export interface Ally {
  id: string;
  role: Role;
}

export interface Intel {
  id: string;
  role: Role;
}

export interface SaPrivateState {
  role: Role;
  /** Red players and the Secret Leader know each other. Empty for Blue. */
  allies: Ally[];
  /** Policy cards to choose from (President: 3, Chancellor: 2). */
  hand: Policy[];
  /** Role cards the player has examined by investigating. */
  intel: Intel[];
  myVote: boolean | null;
}

export type SaAction =
  | { type: 'BEGIN' }
  | { type: 'READY' }
  | { type: 'HURRY' }
  | { type: 'NOMINATE'; id: string }
  | { type: 'VOTE'; yes: boolean }
  | { type: 'DISCARD'; index: number }
  | { type: 'USE_POWER'; id: string }
  | { type: 'PLAY_AGAIN' };
