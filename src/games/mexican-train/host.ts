import type { GameAction } from '../../core/protocol';
import type { GameHost, GameHostContext } from '../types';
import { dots, fits, makeSet, type Action, type Phase, type PrivateState, type PublicState, type Tile, type Train } from './rules';

export class MexicanTrainHost implements GameHost {
  private phase: Phase = 'setup';
  private round = 0;
  private players: string[];
  private trains: Train[] = [];
  private hands: Record<string, Tile[]> = {};
  private pile: Tile[] = [];
  private current = 0;
  private hasDrawn = false;
  private pendingDouble: number | null = null;
  private scores: Record<string, number> = {};
  private roundScores: Record<string, number> = {};
  private winner: string | null = null;
  private lastAction = '';
  private random: () => number;

  constructor(private ctx: GameHostContext, random: () => number = Math.random) {
    this.random = random;
    this.players = ctx.players().map(p => p.id);
    this.players.forEach(id => { this.scores[id] = 0; });
  }
  dispose() {}
  getPrivateState(id: string): PrivateState | null { return this.hands[id] ? { hand: this.hands[id].map(t => ({ ...t })) } : null; }
  getPublicState(): PublicState {
    return { phase: this.phase, settings: { maxPip: 12 }, round: this.round, starter: Math.max(0, 12 - this.round), current: this.current,
      players: [...this.players], trains: this.trains.map(t => ({ ...t, tiles: t.tiles.map(x => ({ ...x })) })), boneyard: this.pile.length,
      hasDrawn: this.hasDrawn, pendingDouble: this.pendingDouble, scores: { ...this.scores }, roundScores: { ...this.roundScores }, winner: this.winner, lastAction: this.lastAction };
  }
  onPlayersChanged() {
    const ids = this.ctx.players().map(p => p.id);
    if (this.phase === 'setup') { this.players = ids; ids.forEach(id => { this.scores[id] ??= 0; }); this.ctx.update(); }
  }
  handleAction(id: string, raw: GameAction) {
    const action = raw as Action;
    const vip = this.ctx.players().find(p => p.id === id)?.isVip;
    if (action.type === 'START' && this.phase === 'setup' && vip && this.players.length >= 2) { this.beginRound(12); return; }
    if (action.type === 'NEXT_ROUND' && this.phase === 'roundEnd' && vip) { if (this.round <= 1) { this.phase = 'gameOver'; this.winner = [...this.players].sort((a,b) => this.scores[a]-this.scores[b])[0] ?? null; this.ctx.update(); } else this.beginRound(this.round - 1); return; }
    if (this.phase !== 'playing' || this.players[this.current] !== id) return;
    if (action.type === 'DRAW' && !this.hasDrawn && this.legalMoves(id).length === 0) {
      if (this.pile.length) this.hands[id].push(this.pile.pop()!);
      this.hasDrawn = true;
      if (!this.hands[id].some(t => this.legalMoves(id, t).length)) {
        if (this.pendingDouble !== null) { this.pendingDouble = null; this.trains[this.current].open = true; this.advance(); }
        else { this.trains[this.current].open = true; this.advance(); }
      }
      else this.ctx.update();
      return;
    }
    if (action.type === 'PASS' && this.hasDrawn) {
      if (this.hands[id].some(t => this.legalMoves(id, t).length)) return;
      if (this.pendingDouble !== null) { this.pendingDouble = null; this.trains[this.current].open = true; }
      else this.trains[this.current].open = true;
      this.advance();
      return;
    }
    if (action.type !== 'PLAY' || typeof action.tileId !== 'string' || !Number.isInteger(action.train)) return;
    const hand = this.hands[id]; const idx = hand.findIndex(t => t.id === action.tileId); const tile = hand[idx];
    const trainIndex = action.train as number; const legal = this.legalMoves(id, tile);
    if (!tile || !legal.includes(trainIndex) || (this.hasDrawn && !this.pile.length)) return;
    this.play(id, tile, idx, trainIndex);
  }
  private beginRound(max: number) {
    this.round = max; this.phase = 'playing'; this.hasDrawn = false; this.pendingDouble = null; this.winner = null; this.lastAction = '';
    this.players = this.ctx.players().map(p => p.id);
    const tiles = makeSet(max, this.random);
    const engineIndex = tiles.findIndex(t => t.a === max && t.b === max);
    const engine = tiles.splice(engineIndex, 1)[0];
    const count = this.players.length <= 4 ? 15 : this.players.length <= 6 ? 12 : 10;
    this.hands = Object.fromEntries(this.players.map(id => [id, tiles.splice(0, count)])); this.pile = tiles;
    this.trains = [...this.players.map(id => ({ playerId: id, tiles: [] as Tile[], open: false })), { playerId: null, tiles: [engine], open: false }];
    this.current = 0; this.ctx.sound('start'); this.ctx.update();
  }
  private legal(tile: Tile): number[] {
    if (!tile) return [];
    if (this.pendingDouble !== null) return this.trains.map((t,i) => t.tiles.length && t.tiles[t.tiles.length-1].a === this.pendingDouble && t.tiles[t.tiles.length-1].b === this.pendingDouble ? i : -1).filter(i => i >= 0);
    return this.trains.flatMap((t,i) => {
      const allowed = t.playerId === this.players[this.current] || t.open || t.playerId === null;
      const end = t.tiles.length ? t.tiles[t.tiles.length - 1].b : this.round;
      return allowed && fits(tile,end) ? [i] : [];
    });
  }
  private legalMoves(id: string, tile?: Tile): number[] {
    const turn = this.current;
    this.current = this.players.indexOf(id);
    const moves = tile ? this.legal(tile) : this.hands[id].flatMap(t => this.legal(t));
    this.current = turn;
    return moves;
  }
  private play(id: string, tile: Tile, idx: number, train: number) {
    const hand = this.hands[id]; hand.splice(idx,1); const line = this.trains[train];
    if (line.tiles.length && line.tiles[line.tiles.length-1].b !== tile.a) [tile.a,tile.b] = [tile.b,tile.a];
    line.tiles.push(tile); line.open = false; this.lastAction = `${id} played ${tile.a}|${tile.b}`; this.hasDrawn = false;
    if (tile.a === tile.b) { this.pendingDouble = train; this.current = (this.current + 1) % this.players.length; this.hasDrawn = false; this.ctx.sound('correct'); }
    else if (this.pendingDouble !== null) { this.pendingDouble = null; this.hasDrawn = false; this.trains[train].open = false; }
    else { this.advance(); }
    if (!hand.length) this.endRound(); else this.ctx.update();
  }
  private advance() { this.current = (this.current + 1) % this.players.length; this.hasDrawn = false; this.ctx.update(); }
  private endRound() {
    this.phase = 'roundEnd'; this.pendingDouble = null;
    this.roundScores = Object.fromEntries(this.players.map(id => [id, this.hands[id].reduce((s,t) => s + dots(t), 0)]));
    this.players.forEach(id => { this.scores[id] = (this.scores[id] ?? 0) + this.roundScores[id]; });
    this.ctx.sound('end'); this.ctx.update();
  }
}
export function createHost(ctx: GameHostContext) { return new MexicanTrainHost(ctx); }