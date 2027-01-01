export type Phase = 'setup' | 'playing' | 'gameOver';
export type Card = { id: number; value: number };
export type PublicState = {
  phase: Phase;
  players: string[];
  current: number;
  buildPiles: number[];
  handCounts: Record<string, number>;
  stockCounts: Record<string, number>;
  discardTops: Record<string, number[]>;
  discardCounts: Record<string, number[]>;
  discardIds: Record<string, number[]>;
  stockTops: Record<string, number | null>;
  buildCounts: number[];
  drawCount: number;
  lastMove: string;
  winner: string | null;
};
export type PrivateState = { hand: Card[]; stockTop: number | null };
export type Action = { type: 'START' } | { type: 'PLAY_HAND'; cardId: number; pile: number } | { type: 'PLAY_STOCK'; pile: number } | { type: 'PLAY_DISCARD'; slot: number; pile: number } | { type: 'END_TURN'; cardId: number; slot: number };

export function canBuild(value: number, top: number): boolean {
  return value === (top === 12 ? 1 : top + 1);
}