import type { GameAction } from '../../core/protocol';
import type { GameHost, GameHostContext } from '../types';
import { canBuild, type Action, type Card, type Phase, type PublicState } from './rules';

export class StackSprintHost implements GameHost {
  private phase: Phase = 'setup';
  private players: string[];
  private current = 0;
  private drawPile: Card[] = [];
  private hands: Record<string, Card[]> = {};
  private stocks: Record<string, Card[]> = {};
  private discards: Record<string, Card[][]> = {};
  private buildPiles = [0, 0, 0, 0];
  private buildCounts = [0, 0, 0, 0];
  private winner: string | null = null;
  private lastMove = '';
  constructor(private ctx: GameHostContext, private random: () => number = Math.random) { this.players = ctx.players().map(p => p.id); }
  dispose() {}
  getPrivateState(id: string) { return this.phase === 'playing' ? { hand: (this.hands[id] ?? []).map(c => ({ ...c })), stockTop: this.stocks[id]?.at(-1)?.value ?? null } : null; }
  getPublicState(): PublicState {
    return { phase: this.phase, players: [...this.players], current: this.current, buildPiles: [...this.buildPiles], buildCounts: [...this.buildCounts], handCounts: Object.fromEntries(this.players.map(id => [id, this.hands[id]?.length ?? 0])), stockCounts: Object.fromEntries(this.players.map(id => [id, this.stocks[id]?.length ?? 0])), stockTops: Object.fromEntries(this.players.map(id => [id, this.stocks[id]?.at(-1)?.value ?? null])), discardTops: Object.fromEntries(this.players.map(id => [id, (this.discards[id] ?? []).map(p => p.at(-1)?.value ?? 0)])), discardCounts: Object.fromEntries(this.players.map(id => [id, (this.discards[id] ?? []).map(p => p.length)])), discardIds: Object.fromEntries(this.players.map(id => [id, (this.discards[id] ?? []).map(p => p.at(-1)?.id ?? -1)])), drawCount: this.drawPile.length, lastMove: this.lastMove, winner: this.winner };
  }
  onPlayersChanged() { if (this.phase === 'setup') this.players = this.ctx.players().map(p => p.id); }
  handleAction(id: string, raw: GameAction) {
    const action = raw as Action;
    if (action.type === 'START') {
      if (this.phase !== 'setup' || !this.ctx.players().find(p => p.id === id)?.isVip || this.players.length < 2) return;
      const cards: Card[] = Array.from({ length: 162 }, (_, i) => ({ id: i, value: (i % 12) + 1 }));
      for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
      this.drawPile = cards;
      this.buildCounts = [0, 0, 0, 0];
      this.players.forEach((pid) => {
        this.stocks[pid] = this.drawPile.splice(0, 20).reverse();
       this.hands[pid] = this.drawPile.splice(0, 5);
        if (!this.hands[pid].some(card => card.value === 1)) {
          const one = this.drawPile.findIndex(card => card.value === 1);
          if (one >= 0) [this.hands[pid][0], this.drawPile[one]] = [this.drawPile[one], this.hands[pid][0]];
        }
        this.discards[pid] = [[], [], [], []];
      });
      for (const pid of this.players) {
        if (!this.stocks[pid].some(card => card.value === 1)) {
          const one = this.drawPile.findIndex(card => card.value === 1);
          if (one >= 0) [this.stocks[pid][0], this.drawPile[one]] = [this.drawPile[one], this.stocks[pid][0]];
        }
      }
      this.phase = 'playing'; this.ctx.sound('start'); this.ctx.update(); return;
    }
    if (this.phase !== 'playing' || this.players[this.current] !== id) return;
    if (action.type === 'END_TURN') {
      if (!Number.isInteger(action.cardId) || !Number.isInteger(action.slot) || action.slot < 0 || action.slot > 3) return;
      const card = this.hands[id].find(c => c.id === action.cardId);
      if (!card) return;
      this.hands[id] = this.hands[id].filter(c => c.id !== card.id);
      this.discards[id][action.slot].push(card); this.finishTurn(id); return;
    }
    if (action.type === 'PLAY_HAND') {
      if (!Number.isInteger(action.cardId) || !Number.isInteger(action.pile) || action.pile < 0 || action.pile > 3) return;
      const card = this.hands[id].find(c => c.id === action.cardId);
      if (!card || !canBuild(card.value, this.buildPiles[action.pile])) return;
      this.hands[id] = this.hands[id].filter(c => c.id !== card.id); this.buildPiles[action.pile] = card.value === 12 ? 0 : card.value; this.buildCounts[action.pile] = card.value === 12 ? 0 : this.buildCounts[action.pile] + 1;
      this.lastMove = `${id} · ${card.value}`;
      if (this.hands[id].length === 0) this.drawHand(id);
      this.ctx.update(); return;
    }
    if (action.type === 'PLAY_STOCK') {
      if (!Number.isInteger(action.pile) || action.pile < 0 || action.pile > 3) return;
      const card = this.stocks[id].at(-1);
      if (!card || !canBuild(card.value, this.buildPiles[action.pile])) return;
      this.stocks[id].pop(); this.buildPiles[action.pile] = card.value === 12 ? 0 : card.value; this.buildCounts[action.pile] = card.value === 12 ? 0 : this.buildCounts[action.pile] + 1;
      this.lastMove = `${id} · ${card.value}`;
      if (!this.stocks[id].length) { this.phase = 'gameOver'; this.winner = id; } this.ctx.update(); return;
    }
    if (action.type === 'PLAY_DISCARD') {
      if (!Number.isInteger(action.slot) || action.slot < 0 || action.slot > 3 || !Number.isInteger(action.pile) || action.pile < 0 || action.pile > 3) return;
      const card = this.discards[id][action.slot].at(-1);
      if (!card || !canBuild(card.value, this.buildPiles[action.pile])) return;
      this.discards[id][action.slot].pop(); this.buildPiles[action.pile] = card.value === 12 ? 0 : card.value; this.buildCounts[action.pile] = card.value === 12 ? 0 : this.buildCounts[action.pile] + 1;
      this.lastMove = `${id} · ${card.value}`; this.ctx.update();
    }
  }
  private drawHand(id: string) { while (this.hands[id].length < 5 && this.drawPile.length) this.hands[id].push(this.drawPile.pop()!); }
  private finishTurn(_id: string) { this.current = (this.current + 1) % this.players.length; this.drawHand(this.players[this.current]); this.ctx.update(); }
}
export function createHost(ctx: GameHostContext): GameHost { return new StackSprintHost(ctx); }