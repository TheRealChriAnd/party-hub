export type Tile = { a: number; b: number; id: string };
export type Phase = 'setup' | 'playing' | 'roundEnd' | 'gameOver';
export type Train = { playerId: string | null; tiles: Tile[]; open: boolean };
export type Settings = { maxPip: number };
export type PublicState = {
  phase: Phase; settings: Settings; round: number; starter: number; current: number;
  players: string[]; trains: Train[]; boneyard: number; hasDrawn: boolean;
  pendingDouble: number | null; pendingTrain: number | null; scores: Record<string, number>; roundScores: Record<string, number>;
  winner: string | null; lastAction: string;
};
export type PrivateState = { hand: Tile[] };
export type Action = { type: 'START' | 'PLAY'; tileId?: string; train?: number } | { type: 'DRAW' } | { type: 'NEXT_ROUND' } | { type: 'PASS' };

export const dots = (t: Tile) => t.a + t.b;
export const label = (t: Tile) => `${t.a}|${t.b}`;
export function makeSet(maxPip: number, random: () => number = Math.random) {
  const tiles: Tile[] = [];
  for (let a = 0; a <= maxPip; a++) for (let b = a; b <= maxPip; b++) tiles.push({ a, b, id: `${a}-${b}` });
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  return tiles;
}
export function fits(tile: Tile, end: number) { return tile.a === end || tile.b === end; }