import type { GameAction } from '../../core/protocol';
import { shuffle } from '../../core/ids';
import type { GameHost, GameHostContext } from '../types';
import {
  BLUE_TO_WIN, DECK, ENACTED_MS, MAX_PLAYERS, MAX_REJECTIONS, MIN_PLAYERS, POWER_RESULT_MS, RED_TO_WIN, VOTE_RESULT_MS,
  SHOT_MS, redBoard, redCount,
  type Intel, type Phase, type Policy, type Power, type Role, type SaAction, type SaPrivateState, type SaPublicState, type Team, type WinReason,
} from './rules';

export class SecretAllianceHost implements GameHost {
  phase: Phase = 'setup';
  seats: string[] = [];
  roles: Record<string, Role> = {};
  out: string[] = [];
  presidentId: string | null = null;
  chancellorId: string | null = null;
  votes: Record<string, boolean> = {};
  elected: boolean | null = null;
  blue = 0;
  red = 0;
  tracker = 0;
  /** Draw pile; the top card is the last one. */
  deck: Policy[] = [];
  discardPile: Policy[] = [];
  hand: Policy[] = [];
  board: Power[] = [];
  power: Power | null = null;
  powerTarget: string | null = null;
  enacted: Policy | null = null;
  chaos = false;
  ready = new Set<string>();
  winner: Team | null = null;
  winReason: WinReason | null = null;
  intel: Record<string, Intel[]> = {};
  private presIdx = -1;
  private lastPresident: string | null = null;
  private lastChancellor: string | null = null;
  private chosenNext: number | null = null;
  private investigated = new Set<string>();
  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private ctx: GameHostContext,
    private random: () => number = Math.random,
  ) {}

  dispose(): void {
    clearTimeout(this.timer);
  }

  // ---------- state ----------

  getPublicState(): SaPublicState {
    const over = this.phase === 'gameOver';
    const showVotes = this.phase !== 'vote' && this.elected !== null;
    const reds = redCount(this.seats.length);
    return {
      phase: this.phase,
      seats: [...this.seats],
      out: [...this.out],
      presidentId: this.presidentId,
      chancellorId: this.chancellorId,
      termLimited: this.phase === 'nominate' ? this.termLimited() : [],
      voted: Object.keys(this.votes),
      votes: showVotes ? { ...this.votes } : {},
      elected: this.elected,
      blue: this.blue,
      red: this.red,
      tracker: this.tracker,
      deck: this.deck.length,
      discard: this.discardPile.length,
      board: [...this.board],
      power: this.power,
      powerTarget: this.powerTarget,
      enacted: this.enacted,
      chaos: this.chaos,
      ready: [...this.ready],
      teams: { blue: this.seats.length - reds, red: reds },
      winner: this.winner,
      winReason: this.winReason,
      roles: over ? { ...this.roles } : {},
      seq: this.seq,
    };
  }

  getPrivateState(playerId: string): SaPrivateState | null {
    const role = this.roles[playerId];
    if (this.phase === 'setup' || !role) return null;
    const holding = (this.phase === 'president' && playerId === this.presidentId) || (this.phase === 'chancellor' && playerId === this.chancellorId);
    return {
      role,
      allies: role === 'blue' ? [] : this.seats.filter((id) => id !== playerId && this.roles[id] !== 'blue').map((id) => ({ id, role: this.roles[id] })),
      hand: holding ? [...this.hand] : [],
      intel: (this.intel[playerId] ?? []).map((i) => ({ ...i })),
      myVote: this.votes[playerId] ?? null,
    };
  }

  // ---------- helpers ----------

  private player(id: string | null) {
    return this.ctx.players().find((p) => p.id === id);
  }

  alive(): string[] {
    return this.seats.filter((id) => !this.out.includes(id));
  }

  private isAlive(id: string | null): id is string {
    return !!id && this.seats.includes(id) && !this.out.includes(id);
  }

  private termLimited(): string[] {
    const list = [this.lastChancellor];
    if (this.alive().length > 5) list.push(this.lastPresident);
    return list.filter((id): id is string => this.isAlive(id) && id !== this.presidentId);
  }

  eligibleChancellors(): string[] {
    const others = this.alive().filter((id) => id !== this.presidentId);
    const limited = this.termLimited();
    const ok = others.filter((id) => !limited.includes(id));
    return ok.length > 0 ? ok : others;
  }

  voters(): string[] {
    return this.alive().filter((id) => id !== this.presidentId && id !== this.chancellorId);
  }

  private nextSeat(from: number): number {
    for (let i = 1; i <= this.seats.length; i++) {
      const idx = (from + i) % this.seats.length;
      if (!this.out.includes(this.seats[idx])) return idx;
    }
    return from;
  }

  private schedule(ms: number, fn: () => void): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      fn();
      this.ctx.update();
    }, ms);
  }

  private refill(min: number): void {
    if (this.deck.length >= min) return;
    this.deck = [...shuffle(this.discardPile, this.random), ...this.deck];
    this.discardPile = [];
  }

  /** Puts the current hand back on top of the deck (when a government falls apart). */
  private returnHand(): void {
    this.deck.push(...this.hand.reverse());
    this.hand = [];
  }

  // ---------- flow ----------

  private begin(): void {
    const ids = this.ctx.players().map((p) => p.id);
    this.seats = ids;
    const order = shuffle(ids, this.random);
    const reds = redCount(ids.length);
    this.roles = Object.fromEntries(order.map((id, i): [string, Role] => [id, i === 0 ? 'leader' : i < reds ? 'red' : 'blue']));
    this.board = redBoard(ids.length);
    this.deck = shuffle([...Array<Policy>(DECK.blue).fill('blue'), ...Array<Policy>(DECK.red).fill('red')], this.random);
    this.discardPile = [];
    this.hand = [];
    this.out = [];
    this.blue = 0;
    this.red = 0;
    this.tracker = 0;
    this.intel = {};
    this.investigated.clear();
    this.ready.clear();
    this.lastPresident = null;
    this.lastChancellor = null;
    this.chosenNext = null;
    this.winner = null;
    this.winReason = null;
    this.presIdx = Math.floor(this.random() * ids.length) - 1;
    this.phase = 'roles';
    this.seq++;
    this.ctx.sound('start');
  }

  private checkReady(): void {
    if (this.phase !== 'roles') return;
    if (this.alive().every((id) => this.ready.has(id) || !this.player(id)?.connected)) this.startTerm(this.nextSeat(this.presIdx));
  }

  private startTerm(idx: number): void {
    this.presIdx = idx;
    this.presidentId = this.seats[idx];
    this.chancellorId = null;
    this.votes = {};
    this.elected = null;
    this.power = null;
    this.powerTarget = null;
    this.enacted = null;
    this.chaos = false;
    this.hand = [];
    this.phase = 'nominate';
    this.seq++;
    this.ctx.sound('turn');
  }

  private nextTerm(): void {
    if (this.chosenNext !== null && !this.out.includes(this.seats[this.chosenNext])) {
      const idx = this.chosenNext;
      this.chosenNext = null;
      this.startTerm(idx);
    } else {
      this.chosenNext = null;
      this.startTerm(this.nextSeat(this.presIdx));
    }
  }

  private checkVotes(force = false): void {
    if (this.phase !== 'vote') return;
    const voters = this.voters();
    if (!force && !voters.every((id) => id in this.votes)) return;
    const yes = voters.filter((id) => this.votes[id]).length;
    this.elected = yes * 2 > voters.length;
    this.phase = 'voteResult';
    this.seq++;
    this.ctx.sound(this.elected ? 'correct' : 'skip');
    this.schedule(VOTE_RESULT_MS, () => this.afterVote());
  }

  private afterVote(): void {
    if (this.phase !== 'voteResult') return;
    if (this.elected) {
      if (!this.isAlive(this.presidentId) || !this.isAlive(this.chancellorId)) return this.nextTerm();
      this.tracker = 0;
      this.lastPresident = this.presidentId;
      this.lastChancellor = this.chancellorId;
      this.refill(3);
      this.hand = this.deck.splice(-3).reverse();
      this.phase = 'president';
      this.seq++;
      this.ctx.sound('card');
      return;
    }
    this.tracker++;
    if (this.tracker < MAX_REJECTIONS) return this.nextTerm();
    // Three rejected governments: the top policy is enacted and term limits are forgotten.
    this.tracker = 0;
    this.lastPresident = null;
    this.lastChancellor = null;
    this.refill(1);
    this.enact(this.deck.pop()!, true);
  }

  private enact(policy: Policy, chaos: boolean): void {
    if (policy === 'blue') this.blue++;
    else this.red++;
    this.enacted = policy;
    this.chaos = chaos;
    this.hand = [];
    this.phase = 'enacted';
    this.seq++;
    this.ctx.sound(policy === 'blue' ? 'star' : 'threat');
    this.schedule(ENACTED_MS, () => this.afterEnact());
  }

  private afterEnact(): void {
    if (this.phase !== 'enacted') return;
    if (this.blue >= BLUE_TO_WIN) return this.win('blue', 'bluePolicies');
    if (this.red >= RED_TO_WIN) return this.win('red', 'redPolicies');
    const power = this.enacted === 'red' && !this.chaos ? this.board[this.red - 1] : 'none';
    if ((power === 'investigate' || power === 'choose' || power === 'eliminate') && this.isAlive(this.presidentId) && this.powerTargets(power).length > 0) {
      this.power = power;
      this.powerTarget = null;
      this.phase = 'power';
      this.seq++;
      this.ctx.sound(power === 'eliminate' ? 'threat' : 'select');
      return;
    }
    this.nextTerm();
  }

  powerTargets(power: Power | null = this.power): string[] {
    const others = this.alive().filter((id) => id !== this.presidentId);
    return power === 'investigate' ? others.filter((id) => !this.investigated.has(id)) : others;
  }

  private win(team: Team, reason: WinReason): void {
    clearTimeout(this.timer);
    this.winner = team;
    this.winReason = reason;
    this.phase = 'gameOver';
    this.hand = [];
    this.seq++;
    this.ctx.sound('win');
  }

  // ---------- actions ----------

  handleAction(playerId: string, raw: GameAction): void {
    const action = raw as SaAction;
    const vip = !!this.player(playerId)?.isVip;
    const president = playerId === this.presidentId;
    let changed = false;

    switch (action.type) {
      case 'BEGIN': {
        const n = this.ctx.players().length;
        if (this.phase !== 'setup' || !vip || n < MIN_PLAYERS || n > MAX_PLAYERS) break;
        this.begin();
        changed = true;
        break;
      }
      case 'READY':
        if (this.phase !== 'roles' || !this.roles[playerId] || this.ready.has(playerId)) break;
        this.ready.add(playerId);
        this.ctx.sound('select');
        this.checkReady();
        changed = true;
        break;
      case 'HURRY':
        if (!vip) break;
        changed = this.hurry();
        break;
      case 'NOMINATE':
        if (this.phase !== 'nominate' || !president || typeof action.id !== 'string' || !this.eligibleChancellors().includes(action.id)) break;
        this.chancellorId = action.id;
        this.votes = {};
        this.phase = 'vote';
        this.seq++;
        this.ctx.sound('select');
        changed = true;
        break;
      case 'VOTE':
        if (this.phase !== 'vote' || typeof action.yes !== 'boolean' || playerId in this.votes || !this.voters().includes(playerId)) break;
        this.votes[playerId] = action.yes;
        this.ctx.sound('card');
        this.checkVotes();
        changed = true;
        break;
      case 'DISCARD': {
        const holder = this.phase === 'president' ? this.presidentId : this.phase === 'chancellor' ? this.chancellorId : null;
        const i = action.index;
        if (!holder || playerId !== holder || !Number.isInteger(i) || i < 0 || i >= this.hand.length) break;
        this.discardPile.push(...this.hand.splice(i, 1));
        if (this.phase === 'president') {
          this.phase = 'chancellor';
          this.seq++;
          this.ctx.sound('card');
        } else {
          this.enact(this.hand[0], false);
        }
        changed = true;
        break;
      }
      case 'USE_POWER': {
        const id = action.id;
        if (this.phase !== 'power' || !president || this.powerTarget || typeof id !== 'string' || !this.powerTargets().includes(id)) break;
        this.powerTarget = id;
        if (this.power === 'investigate') {
          this.investigated.add(id);
          (this.intel[playerId] ??= []).push({ id, role: this.roles[id] });
          this.ctx.sound('whoosh');
        } else if (this.power === 'choose') {
          this.chosenNext = this.seats.indexOf(id);
          this.ctx.sound('select');
        } else {
          this.out.push(id);
          this.ctx.sound('gunshot');
          if (this.roles[id] === 'leader') {
            // Let the TV play the shot before revealing that it was the Secret Leader.
            this.seq++;
            this.schedule(SHOT_MS, () => this.win('blue', 'leaderEliminated'));
            changed = true;
            break;
          }
        }
        this.seq++;
        this.schedule(POWER_RESULT_MS, () => this.nextTerm());
        changed = true;
        break;
      }
      case 'PLAY_AGAIN':
        if (this.phase !== 'gameOver' || !vip) break;
        this.phase = 'setup';
        this.seats = [];
        this.roles = {};
        this.out = [];
        this.presidentId = null;
        this.chancellorId = null;
        this.votes = {};
        this.elected = null;
        this.enacted = null;
        this.power = null;
        this.powerTarget = null;
        this.winner = null;
        this.winReason = null;
        this.board = [];
        this.blue = 0;
        this.red = 0;
        this.tracker = 0;
        this.deck = [];
        this.discardPile = [];
        changed = true;
        break;
    }
    if (changed) this.ctx.update();
  }

  /** The VIP moves the game on when someone has dropped out (not used to rush players who are still here). */
  private hurry(): boolean {
    const gone = (id: string | null) => !this.player(id)?.connected;
    switch (this.phase) {
      case 'roles':
        this.startTerm(this.nextSeat(this.presIdx));
        return true;
      case 'vote':
        if (!this.voters().every((id) => id in this.votes || gone(id))) return false;
        this.checkVotes(true);
        return true;
      case 'nominate':
      case 'power':
        if (!gone(this.presidentId) || (this.phase === 'power' && this.powerTarget)) return false;
        this.nextTerm();
        return true;
      case 'president':
      case 'chancellor':
        if (!gone(this.phase === 'president' ? this.presidentId : this.chancellorId)) return false;
        this.returnHand();
        this.nextTerm();
        return true;
      default:
        return false;
    }
  }

  onPlayersChanged(): void {
    if (this.phase === 'setup' || this.phase === 'gameOver') return;
    const ids = new Set(this.ctx.players().map((p) => p.id));
    const left = this.alive().filter((id) => !ids.has(id));
    if (left.length === 0) {
      this.checkReady();
      if (this.phase === 'vote') this.checkVotes();
      return;
    }
    this.out.push(...left);
    if (left.some((id) => this.roles[id] === 'leader')) return this.win('blue', 'leaderLeft');
    const presGone = left.includes(this.presidentId ?? '');
    const chanGone = left.includes(this.chancellorId ?? '');
    switch (this.phase) {
      case 'roles':
        this.checkReady();
        break;
      case 'nominate':
        if (presGone) this.nextTerm();
        break;
      case 'vote':
        if (presGone) this.nextTerm();
        else if (chanGone) {
          this.chancellorId = null;
          this.votes = {};
          this.phase = 'nominate';
          this.seq++;
        } else this.checkVotes();
        break;
      case 'president':
      case 'chancellor':
        if (presGone && this.phase === 'president') {
          this.returnHand();
          this.nextTerm();
        } else if (chanGone) {
          this.returnHand();
          this.nextTerm();
        }
        break;
      case 'power':
        if (presGone && !this.powerTarget) this.nextTerm();
        break;
    }
  }
}

export function createHost(ctx: GameHostContext): GameHost {
  return new SecretAllianceHost(ctx);
}
