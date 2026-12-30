import type { GameAction } from '../../core/protocol';
import { shuffle } from '../../core/ids';
import type { GameHost, GameHostContext } from '../types';
import { NEWS, type NewsCard } from './news';
import {
  AMOUNT_FACES, COMPANIES, DEFAULT_SETTINGS, HISTORY, LOAN_STEP, MAX_LOAN, MAX_ROUNDS, MAX_TRADE, MIN_PLAYERS, MOVE_FACES, PAR,
  ROUND_OPTIONS, START_CASH, START_PRICE, TARGET_OPTIONS,
  clampPrice, dividendPerShare, emptyShares, interestOn, isCompany, netWorth,
  type CompanyId, type Holding, type LogEntry, type LogKind, type Phase, type Roll, type Settings, type SfAction, type SfPublicState,
} from './rules';

const LOG_SIZE = 30;

const startPrices = () => Object.fromEntries(COMPANIES.map((c) => [c, START_PRICE])) as Record<CompanyId, number>;
const startHistory = () => Object.fromEntries(COMPANIES.map((c) => [c, [START_PRICE]])) as Record<CompanyId, number[]>;
const newHolding = (): Holding => ({ cash: START_CASH, loan: 0, shares: emptyShares() });

export class StockFeverHost implements GameHost {
  phase: Phase = 'setup';
  settings: Settings = { ...DEFAULT_SETTINGS };
  round = 0;
  order: string[] = [];
  turn = 0;
  prices = startPrices();
  history = startHistory();
  holdings: Record<string, Holding> = {};
  roll: Roll | null = null;
  log: LogEntry[] = [];
  winners: string[] = [];
  private seq = 0;
  private newsPile: NewsCard[] = [];

  constructor(
    private ctx: GameHostContext,
    private random: () => number = Math.random,
  ) {}

  dispose(): void {}

  getPublicState(): SfPublicState {
    return {
      phase: this.phase,
      settings: { ...this.settings },
      round: this.round,
      order: [...this.order],
      current: this.current,
      prices: { ...this.prices },
      history: Object.fromEntries(COMPANIES.map((c) => [c, [...this.history[c]]])) as Record<CompanyId, number[]>,
      players: Object.fromEntries(Object.entries(this.holdings).map(([id, h]) => [id, { ...h, shares: { ...h.shares } }])),
      roll: this.roll,
      log: [...this.log],
      winners: [...this.winners],
      seq: this.seq,
    };
  }

  /** Everything is public in this game. */
  getPrivateState(): null {
    return null;
  }

  get current(): string | null {
    return this.phase === 'roll' || this.phase === 'trade' ? (this.order[this.turn] ?? null) : null;
  }

  // ---------- helpers ----------

  private player(id: string) {
    return this.ctx.players().find((p) => p.id === id);
  }

  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.random() * list.length) % list.length];
  }

  private addLog(playerId: string, kind: LogKind, amount: number, extra: Partial<LogEntry> = {}): void {
    this.log.push({ seq: ++this.seq, playerId, kind, amount, ...extra });
    if (this.log.length > LOG_SIZE) this.log.splice(0, this.log.length - LOG_SIZE);
  }

  /** Pays money out of a player's cash. What they cannot pay is added to their loan. */
  private charge(h: Holding, amount: number): void {
    h.cash -= amount;
    if (h.cash < 0) {
      h.loan += -h.cash;
      h.cash = 0;
    }
  }

  private movePrice(company: CompanyId, delta: number, changes: Roll['changes']): void {
    const next = clampPrice(this.prices[company] + delta);
    const change = next - this.prices[company];
    this.prices[company] = next;
    if (change) changes[company] = (changes[company] ?? 0) + change;
  }

  private drawNews(): NewsCard {
    if (this.newsPile.length === 0) this.newsPile = shuffle([...NEWS], this.random);
    return this.newsPile.pop()!;
  }

  private doRoll(by: string): void {
    const company = this.pick(COMPANIES);
    const rolled = this.pick(MOVE_FACES);
    const amount = this.pick(AMOUNT_FACES);
    let move = rolled;
    if (move === 'dividend' && !this.settings.dividends) move = 'up';
    if (move === 'news' && !this.settings.news) move = 'down';
    const roll: Roll = { seq: ++this.seq, by, company, rolled, move, amount, news: null, changes: {}, payouts: {} };
    const pay = (id: string, sum: number) => {
      const h = this.holdings[id];
      if (!h || !sum) return;
      if (sum > 0) h.cash += sum;
      else this.charge(h, -sum);
      roll.payouts[id] = (roll.payouts[id] ?? 0) + sum;
    };

    if (move === 'up') this.movePrice(company, amount, roll.changes);
    else if (move === 'down') this.movePrice(company, -amount, roll.changes);
    else if (move === 'dividend') {
      if (this.prices[company] < PAR) roll.noDividend = true;
      else for (const [id, h] of Object.entries(this.holdings)) pay(id, Math.round(h.shares[company] * dividendPerShare(amount)));
    } else {
      const card = this.drawNews();
      roll.news = card.id;
      for (const [key, delta] of Object.entries(card.prices ?? {})) {
        if (key === 'all') for (const c of COMPANIES) this.movePrice(c, delta, roll.changes);
        else if (isCompany(key)) this.movePrice(key, delta, roll.changes);
      }
      if (card.roller) pay(by, card.roller);
      if (card.everyone) for (const id of Object.keys(this.holdings)) pay(id, card.everyone);
    }

    for (const c of COMPANIES) {
      const h = this.history[c];
      h.push(this.prices[c]);
      if (h.length > HISTORY) h.splice(0, h.length - HISTORY);
    }
    this.roll = roll;
    this.phase = 'trade';
    this.ctx.sound('dice');
  }

  private finished(): boolean {
    const done = this.round - 1;
    if (this.settings.length === 'rounds') return done >= this.settings.rounds;
    return done >= MAX_ROUNDS || Object.values(this.holdings).some((h) => netWorth(h, this.prices) >= this.settings.target);
  }

  private endRound(): void {
    for (const id of this.order) {
      const h = this.holdings[id];
      const interest = h ? interestOn(h.loan) : 0;
      if (!h || !interest) continue;
      this.charge(h, interest);
      this.addLog(id, 'interest', interest);
    }
    this.round++;
    this.turn = 0;
    if (this.order.length === 0 || this.finished()) this.endGame();
  }

  private endGame(): void {
    const worth = Object.entries(this.holdings).map(([id, h]) => [id, netWorth(h, this.prices)] as const);
    const best = Math.max(...worth.map(([, w]) => w));
    this.winners = worth.filter(([, w]) => w === best).map(([id]) => id);
    this.phase = 'gameOver';
    this.roll = null;
    this.ctx.sound('win');
  }

  private nextTurn(): void {
    this.turn++;
    this.phase = 'roll';
    this.roll = null;
    if (this.turn >= this.order.length) this.endRound();
    if (this.phase === 'roll') this.ctx.sound('turn');
  }

  private start(): void {
    this.order = shuffle(this.ctx.players().map((p) => p.id), this.random);
    this.holdings = Object.fromEntries(this.order.map((id) => [id, newHolding()]));
    this.prices = startPrices();
    this.history = startHistory();
    this.newsPile = [];
    this.log = [];
    this.winners = [];
    this.roll = null;
    this.round = 1;
    this.turn = 0;
    this.phase = 'roll';
  }

  // ---------- actions ----------

  handleAction(playerId: string, raw: GameAction): void {
    const action = raw as SfAction;
    const vip = !!this.player(playerId)?.isVip;
    const mine = playerId === this.current;
    const h = this.holdings[playerId];
    let changed = false;

    switch (action.type) {
      case 'SET_SETTINGS': {
        const s = action.settings;
        if (this.phase !== 'setup' || !vip || !s || typeof s !== 'object') break;
        if (s.length === 'rounds' || s.length === 'target') this.settings.length = s.length;
        if (typeof s.rounds === 'number' && ROUND_OPTIONS.includes(s.rounds)) this.settings.rounds = s.rounds;
        if (typeof s.target === 'number' && TARGET_OPTIONS.includes(s.target)) this.settings.target = s.target;
        if (typeof s.news === 'boolean') this.settings.news = s.news;
        if (typeof s.dividends === 'boolean') this.settings.dividends = s.dividends;
        if (typeof s.loans === 'boolean') this.settings.loans = s.loans;
        changed = true;
        break;
      }
      case 'BEGIN':
        if (this.phase !== 'setup' || !vip || this.ctx.players().length < MIN_PLAYERS) break;
        this.start();
        this.ctx.sound('start');
        changed = true;
        break;
      case 'ROLL':
        if (this.phase !== 'roll' || !mine) break;
        this.doRoll(playerId);
        changed = true;
        break;
      case 'BUY':
      case 'SELL': {
        if (this.phase !== 'trade' || !mine || !h || !isCompany(action.company)) break;
        const qty = action.qty;
        if (!Number.isInteger(qty) || qty < 1 || qty > MAX_TRADE) break;
        const price = this.prices[action.company];
        const total = qty * price;
        if (action.type === 'BUY') {
          if (total > h.cash) break;
          h.cash -= total;
          h.shares[action.company] += qty;
        } else {
          if (qty > h.shares[action.company]) break;
          h.cash += total;
          h.shares[action.company] -= qty;
        }
        this.addLog(playerId, action.type === 'BUY' ? 'buy' : 'sell', total, { company: action.company, qty, price });
        this.ctx.sound('coins');
        changed = true;
        break;
      }
      case 'BORROW':
        if (this.phase !== 'trade' || !mine || !h || !this.settings.loans || h.loan + LOAN_STEP > MAX_LOAN) break;
        h.loan += LOAN_STEP;
        h.cash += LOAN_STEP;
        this.addLog(playerId, 'borrow', LOAN_STEP);
        this.ctx.sound('coins');
        changed = true;
        break;
      case 'REPAY': {
        if (this.phase !== 'trade' || !mine || !h || h.loan <= 0) break;
        const amount = Math.min(LOAN_STEP, h.loan);
        if (h.cash < amount) break;
        h.cash -= amount;
        h.loan -= amount;
        this.addLog(playerId, 'repay', amount);
        this.ctx.sound('select');
        changed = true;
        break;
      }
      case 'END_TURN':
        if (this.phase !== 'trade' || !mine) break;
        this.nextTurn();
        changed = true;
        break;
      case 'SKIP': {
        const cur = this.current;
        if (!vip || !cur || this.player(cur)?.connected) break;
        this.nextTurn();
        changed = true;
        break;
      }
      case 'PLAY_AGAIN':
        if (this.phase !== 'gameOver' || !vip) break;
        this.phase = 'setup';
        this.order = [];
        this.holdings = {};
        this.roll = null;
        this.round = 0;
        this.winners = [];
        changed = true;
        break;
    }
    if (changed) this.ctx.update();
  }

  onPlayersChanged(): void {
    if (this.phase === 'setup' || this.phase === 'gameOver') return;
    const ids = this.ctx.players().map((p) => p.id);
    const cur = this.order[this.turn];
    for (const id of Object.keys(this.holdings)) if (!ids.includes(id)) delete this.holdings[id];
    this.order = this.order.filter((id) => ids.includes(id));
    // Latecomers start with the same money and take their turn at the end of the round.
    for (const id of ids) {
      if (this.holdings[id]) continue;
      this.holdings[id] = newHolding();
      this.order.push(id);
    }
    const at = this.order.indexOf(cur);
    if (at >= 0) {
      this.turn = at;
      return;
    }
    // The player whose turn it was left: the next one goes.
    this.phase = 'roll';
    this.roll = null;
    if (this.turn >= this.order.length) this.endRound();
  }
}

export function createHost(ctx: GameHostContext): GameHost {
  return new StockFeverHost(ctx);
}