export type Phase = 'setup' | 'picking' | 'judging' | 'result' | 'gameOver';
/** `judge`: one player per round picks the winner (rotates). `vote`: everyone votes, not for their own. */
export type JudgeMode = 'judge' | 'vote';

export interface Settings {
  mode: JudgeMode;
  /** Mix the 18+ deck into the family deck. */
  adult: boolean;
  /** Blank answer cards you write yourself. */
  blanks: boolean;
  /** Swap your whole hand for 1 point. */
  swap: boolean;
  targetScore: number;
}

export const TARGET_SCORE_OPTIONS = [5, 7, 10];
export const DEFAULT_SETTINGS: Settings = { mode: 'judge', adult: false, blanks: true, swap: true, targetScore: 7 };
export const HAND_SIZE = 8;
export const MIN_PLAYERS = 3;
export const MAX_BLANK_LENGTH = 70;
/** Roughly one blank card per this many answer cards. */
export const BLANK_EVERY = 14;

export interface Deck {
  questions: string[];
  answers: string[];
}
export interface CardSet {
  family: Deck;
  adult: Deck;
}

export interface Question {
  text: string;
  /** How many answers it takes (1 or 2). */
  pick: number;
}

export interface Card {
  id: number;
  text: string;
  blank?: boolean;
}

/** An anonymous set of answers; the author is only revealed in the result. */
export interface Submission {
  id: string;
  answers: string[];
}

export interface CcPublicState {
  phase: Phase;
  settings: Settings;
  round: number;
  question: Question | null;
  /** Judge mode: who picks this round. */
  judgeId: string | null;
  scores: Record<string, number>;
  /** Players taking part in this round (they play answers). */
  playing: string[];
  submitted: string[];
  voted: string[];
  /** Shown from the judging phase on, in a shuffled order. */
  submissions: Submission[];
  /** Judge mode: how many submissions the judge has turned face up. */
  revealed: number;
  /** In the result: who wrote which submission and the votes. */
  authors: Record<string, string>;
  votes: Record<string, number>;
  /** Players who won this round. */
  roundWinners: string[];
  /** The winning submission(s). */
  winningIds: string[];
  /** Game winners in gameOver. */
  winners: string[];
  /** Bumps when someone submits or a card is revealed, so the TV can animate. */
  seq: number;
}

export interface CcPrivateState {
  hand: Card[];
  /** The submission I played this round. */
  mine: string | null;
  myVote: string | null;
}

export type CcAction =
  | { type: 'SET_SETTINGS'; settings: Partial<Settings> }
  | { type: 'BEGIN' }
  | { type: 'SUBMIT'; cards: number[]; texts?: Record<number, string> }
  | { type: 'SWAP' }
  | { type: 'REVEAL' }
  | { type: 'PICK_WINNER'; id: string }
  | { type: 'VOTE'; id: string }
  /** VIP: stop waiting for the slow ones. */
  | { type: 'HURRY' }
  | { type: 'NEXT_ROUND' }
  | { type: 'PLAY_AGAIN' };

const BLANK = /(^|[^\p{L}\p{N}_])_(?=$|[^\p{L}\p{N}_])/gu;

export function blankCount(text: string): number {
  return [...text.matchAll(BLANK)].length;
}

export function toQuestion(text: string): Question {
  return { text, pick: Math.max(1, Math.min(2, blankCount(text))) };
}

/** An answer as it reads inside the sentence: lower-cased mid-sentence, without its own full stop. */
function fit(answer: string, before: string): string {
  const a = answer.trim().replace(/\.+$/, '');
  const b = before.trimEnd();
  if (b === '' || /[.!?…"“”„«»(–-]$/.test(b)) return a.charAt(0).toUpperCase() + a.slice(1);
  // Keep acronyms ("TV") as they are.
  if (/^\p{Lu}\p{Lu}/u.test(a)) return a;
  return a.charAt(0).toLowerCase() + a.slice(1);
}

export interface Segment {
  text: string;
  /** Index of the answer this segment shows, if it is one. An empty text is an unfilled blank. */
  answer?: number;
}

/** Splits a question into text and answers. A question without a blank gets its answer after it. */
export function fillQuestion(question: string, answers: readonly string[]): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  let n = 0;
  let before = '';
  for (const m of question.matchAll(BLANK)) {
    const at = m.index + m[1].length;
    const text = question.slice(last, at);
    if (text) out.push({ text });
    before += text;
    const shown = answers[n] ? fit(answers[n], before) : '';
    out.push({ text: shown, answer: n });
    before += shown || '_';
    n++;
    last = at + 1;
  }
  const rest = question.slice(last);
  if (rest) out.push({ text: rest });
  if (n === 0) out.push({ text: ' ' }, { text: answers[0] ? fit(answers[0], '') : '', answer: 0 });
  return out;
}

export const sentence = (question: string, answers: readonly string[]) => fillQuestion(question, answers).map((s) => s.text).join('');
