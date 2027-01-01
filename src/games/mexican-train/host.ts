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
  private pendingTrain: number | null = null;
  private trainOpenBeforeDouble: boolean | null = null;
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
      hasDrawn: this.hasDrawn, pendingDouble: this.pendingDouble, pendingTrain: this.pendingTrain, scores: { ...this.scores }, roundScores: { ...this.roundScores }, winner: this.winner, lastAction: this.lastAction };
  }
  onPlayersChanged() {
    const ids = this.ctx.players().map(p => p.id);
    if (this.phase === 'setup') { this.players = ids; ids.forEach(id => { this.scores[id] ??= 0; }); this.ctx.update(); }
  }
  handleAction(id: string, raw: GameAction) {
    const action = raw as Action;
    const vip = this.ctx.players().find(p => p.id === id)?.isVip;
    if (action.type === 'START' && this.phase === 'setup' && vip && this.players.length >= 2 && this.players.length <= 7) { this.beginRound(12); return; }
    if (action.type === 'NEXT_ROUND' && this.phase === 'roundEnd' && vip) { if (this.round <= 1) { this.phase = 'gameOver'; this.winner = [...this.players].sort((a,b) => this.scores[a]-this.scores[b])[0] ?? null; this.ctx.update(); } else this.beginRound(this.round - 1); return; }
    if (this.phase !== 'playing' || this.players[this.current] !== id) return;
    const playerTrain = this.trains.findIndex(train => train.playerId === id);
    if (action.type === 'PASS' && this.pendingDouble !== null && this.pile.length === 0 && !this.hasDrawn) {
      this.advance();
      return;
    }
    if (action.type === 'DRAW' && !this.hasDrawn && this.pendingDouble !== null) {
      if (this.pile.length === 0) return;
      this.hands[id].push(this.pile.pop()!);
      this.hasDrawn = true;
      if (this.legalMoves(id, this.hands[id].at(-1)!).length === 0) {
        this.current = (this.current + 1) % this.players.length;
        this.hasDrawn = false;
      }
      this.ctx.update();
      return;
    }
    if (action.type === 'DRAW' && this.hasDrawn && this.pile.length === 0 && this.pendingDouble !== null) {
      this.hasDrawn = false;
      this.advance();
      return;
    }
    if (action.type === 'DRAW' && !this.hasDrawn && this.pendingDouble === null && this.legalMoves(id).length === 0) {
      if (!this.pile.length) return;
      const drawn = this.pile.pop()!;
      this.hands[id].push(drawn);
      if (this.legalMoves(id, drawn).length === 0) {
        if (playerTrain >= 0) this.trains[playerTrain].open = true;
        this.advance();
        return;
      }
      this.hasDrawn = true;
      this.ctx.update();
      return;
    }
    if (action.type === 'PASS' && this.hasDrawn) {
      if (this.pendingDouble !== null) return;
      if (this.hands[id].some(t => this.legalMoves(id, t).length)) return;
      if (this.pendingDouble === null && playerTrain >= 0) this.trains[playerTrain].open = true;
      this.advance();
      return;
    }
    if (action.type !== 'PLAY' || typeof action.tileId !== 'string' || !Number.isInteger(action.train)) return;
    const hand = this.hands[id]; const idx = hand.findIndex(t => t.id === action.tileId); const tile = hand[idx];
    const trainIndex = action.train as number; const legal = this.legalMoves(id, tile);
    if (!tile || !legal.includes(trainIndex)) return;
    if (this.pendingDouble !== null && this.hasDrawn && idx !== hand.length - 1) return;
    if (this.pendingDouble !== null && this.hasDrawn) this.hasDrawn = false;
    this.play(id, tile, idx, trainIndex);
  }
  private beginRound(max: number) {
    this.round = max; this.phase = 'playing'; this.hasDrawn = false; this.pendingDouble = null; this.pendingTrain = null; this.trainOpenBeforeDouble = null; this.winner = null; this.lastAction = '';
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
    if (this.pendingDouble !== null) {
      const train = this.pendingTrain === null ? undefined : this.trains[this.pendingTrain];
      return train && fits(tile, train.tiles.at(-1)?.b ?? this.round) ? [this.pendingTrain!] : [];
    }
    return this.trains.flatMap((t,i) => {
      const allowed = t.playerId === this.players[this.current] || t.open || t.playerId === null;
      const end = t.tiles.at(-1)?.b ?? this.round;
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
    const hand = this.hands[id]; const line = this.trains[train];
    const end = line.tiles.at(-1)?.b ?? this.round;
    hand.splice(idx,1);
    if (tile.a !== end) [tile.a,tile.b] = [tile.b,tile.a];
    line.tiles.push(tile); if (line.playerId === id) line.open = false; this.lastAction = `${id} played ${tile.a}|${tile.b}`; this.hasDrawn = false;
    if (tile.a === tile.b) {
      this.pendingDouble = tile.a;
      this.pendingTrain = train;
      this.trainOpenBeforeDouble = line.open;
      line.open = true;
      this.hasDrawn = false;
      this.ctx.sound('correct');
    } else if (this.pendingDouble !== null) {
      this.pendingDouble = null; this.pendingTrain = null;
      if (this.trainOpenBeforeDouble !== null) line.open = this.trainOpenBeforeDouble;
      this.trainOpenBeforeDouble = null;
      this.advance();
    }
    else { this.advance(); }
    if (!hand.length) this.endRound(); else this.ctx.update();
  }
  private advance() { this.current = (this.current + 1) % this.players.length; this.hasDrawn = false; this.ctx.update(); }
  private endRound() {
    this.phase = 'roundEnd'; this.pendingDouble = null; this.pendingTrain = null;
    this.roundScores = Object.fromEntries(this.players.map(id => [id, this.hands[id].reduce((s,t) => s + dots(t), 0)]));
    this.players.forEach(id => { this.scores[id] = (this.scores[id] ?? 0) + this.roundScores[id]; });
    this.ctx.sound('end'); this.ctx.update();
  }
}
export function createHost(ctx: GameHostContext) { return new MexicanTrainHost(ctx); }