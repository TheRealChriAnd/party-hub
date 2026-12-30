export type Phase = 'setup' | 'roll' | 'trade' | 'gameOver';

export const COMPANIES = ['energy', 'mining', 'forest', 'tech', 'shipping', 'food'] as const;
export type CompanyId = (typeof COMPANIES)[number];

/** What the market die says. */
export type Move = 'up' | 'down' | 'dividend' | 'news';
export const MOVE_FACES: readonly Move[] = ['up', 'up', 'down', 'down', 'dividend', 'news'];
export const AMOUNT_FACES: readonly number[] = [5, 10, 15, 20, 25, 30];

export const START_PRICE = 100;
/** Dividends are only paid while a stock trades at or above this. */
export const PAR = 100;
export const MIN_PRICE = 10;
export const MAX_PRICE = 300;
export const START_CASH = 10_000;
/** Dividend per share is this times the amount die. */
export const DIVIDEND_RATE = 1;
export const LOAN_STEP = 1_000;
export const MAX_LOAN = 10_000;
/** Interest on loans, charged at the end of every round. */
export const INTEREST = 0.1;
export const MAX_TRADE = 10_000;
/** Price points kept for the charts. */
export const HISTORY = 40;
/** A race to a target fortune still ends after this many rounds. */
export const MAX_ROUNDS = 30;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;

export type LengthMode = 'rounds' | 'target';
export interface Settings {
  length: LengthMode;
  rounds: number;
  target: number;
  news: boolean;
  dividends: boolean;
  loans: boolean;
}
export const ROUND_OPTIONS = [5, 8, 10, 15];
export const TARGET_OPTIONS = [20_000, 30_000, 50_000];
export const DEFAULT_SETTINGS: Settings = { length: 'rounds', rounds: 8, target: 30_000, news: true, dividends: true, loans: true };

export interface Holding {
  cash: number;
  loan: number;
  shares: Record<CompanyId, number>;
}

export interface Roll {
  seq: number;
  by: string;
  company: CompanyId;
  /** The face that was rolled. */
  rolled: Move;
  /** What happened: a switched-off dividend face counts as up, a switched-off news face as down. */
  move: Move;
  amount: number;
  /** News card id. */
  news: string | null;
  /** Price changes after limits. */
  changes: Partial<Record<CompanyId, number>>;
  /** Money paid to players (dividends, news). Negative = paid by them. */
  payouts: Record<string, number>;
  /** Dividend rolled while the stock is below par. */
  noDividend?: boolean;
}

export type LogKind = 'buy' | 'sell' | 'borrow' | 'repay' | 'interest';
export interface LogEntry {
  seq: number;
  playerId: string;
  kind: LogKind;
  company?: CompanyId;
  qty?: number;
  price?: number;
  amount: number;
}

export interface SfPublicState {
  phase: Phase;
  settings: Settings;
  round: number;
  order: string[];
  current: string | null;
  prices: Record<CompanyId, number>;
  history: Record<CompanyId, number[]>;
  players: Record<string, Holding>;
  roll: Roll | null;
  log: LogEntry[];
  winners: string[];
  seq: number;
}

export type SfAction =
  | { type: 'SET_SETTINGS'; settings: Partial<Settings> }
  | { type: 'BEGIN' }
  | { type: 'ROLL' }
  | { type: 'BUY'; company: CompanyId; qty: number }
  | { type: 'SELL'; company: CompanyId; qty: number }
  | { type: 'BORROW' }
  | { type: 'REPAY' }
  | { type: 'END_TURN' }
  /** VIP: skip a player who dropped out on their turn. */
  | { type: 'SKIP' }
  | { type: 'PLAY_AGAIN' };

export const emptyShares = (): Record<CompanyId, number> => ({ energy: 0, mining: 0, forest: 0, tech: 0, shipping: 0, food: 0 });

export const isCompany = (c: unknown): c is CompanyId => typeof c === 'string' && (COMPANIES as readonly string[]).includes(c);

export function shareValue(h: Holding, prices: Record<CompanyId, number>): number {
  return COMPANIES.reduce((sum, c) => sum + h.shares[c] * prices[c], 0);
}

/** Cash plus shares at today's prices, minus loans. */
export function netWorth(h: Holding, prices: Record<CompanyId, number>): number {
  return h.cash + shareValue(h, prices) - h.loan;
}

export const clampPrice = (p: number) => Math.max(MIN_PRICE, Math.min(MAX_PRICE, p));

export const interestOn = (loan: number) => Math.ceil((loan * INTEREST) / 10) * 10;

export const dividendPerShare = (amount: number) => amount * DIVIDEND_RATE;