import type { GameAction } from '../../core/protocol';
import { shuffle } from '../../core/ids';
import type { GameHost, GameHostContext } from '../types';
import {
  BANKS, BID_SECONDS_OPTIONS, BID_STEP, BLUFF_FINE, CARDS, CARS, COMPANIES, DECKS, DEFAULT_SETTINGS, DEPOSIT_STEP, FUNDS_PER_BANK, GROUPS,
  GROUP_TARGET_OPTIONS, INSURANCE, LOAN_SIZE, MAX_DEPOSIT, MAX_LOANS, MIN_PLAYERS, PASSES_OUT, PRIVATE_KINDS, RATE_HISTORY, START_CASH, TARGET_OPTIONS,
  assetValue, auctionable, capital, findCard, interest, isDeck, isInt, moveTarget, ownedCompanies, ownsGroup, rentFor, square,
  type Auction, type CardDef, type ClaimSeat, type Deck, type GroupId, type HostPlayer, type LogEntry, type Mod, type Pending,
  type RollKind, type Settings, type SfSave, type Step, type WsAction, type WsPrivateState, type WsPublicState,
} from './rules';
import { parseSave } from './save';

const LOG_SIZE = 40;
const NOTES_SIZE = 12;

const newPlayer = (): HostPlayer => ({ pos: 40, cash: START_CASH, bank: 0, loans: 0, car: null, insured: false });
const emptyShares = () => BANKS.map(() => Array<string | null>(6).fill(null));
const emptyFunds = () => BANKS.map(() => ({}) as Record<string, number>);

export class StockFeverHost implements GameHost {
  phase: WsPublicState['phase'] = 'setup';
  settings: Settings = { ...DEFAULT_SETTINGS };
  order: string[] = [];
  turn = 0;
  round = 0;
  step: Step = 'pre';
  pending: Pending | null = null;
  rate = 1;
  /** Interest rate over time, for the chart in the middle of the TV. */
  rates: number[] = [];
  players: Record<string, HostPlayer> = {};
  owner: (string | null)[] = COMPANIES.map(() => null);
  built: boolean[] = COMPANIES.map(() => false);
  shares = emptyShares();
  funds = emptyFunds();
  bankVisit: WsPublicState['bankVisit'] = null;
  sales = 0;
  mod: WsPublicState['mod'] = null;
  auction: Auction | null = null;
  log: LogEntry[] = [];
  notes: Record<string, LogEntry[]> = {};
  winners: string[] = [];
  results: WsPublicState['results'] = null;
  private final: Record<string, { capital: number; worth: number }> = {};
  claim: { seats: ClaimSeat[]; save: SfSave } | null = null;
  save: SfSave | null = null;
  private gameId = '';
  private seq = 0;
  private piles: Record<Deck, string[]> = { atm: [], inspection: [], news: [] };
  private bidTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private ctx: GameHostContext,
    private random: () => number = Math.random,
  ) {}

  dispose(): void {
    clearTimeout(this.bidTimer);
  }

  get current(): string | null {
    return this.phase === 'play' ? (this.order[this.turn] ?? null) : null;
  }

  getPublicState(): WsPublicState {
    return {
      phase: this.phase,
      settings: { ...this.settings },
      order: [...this.order],
      current: this.current,
      step: this.step,
      pending: this.pending ? { ...this.pending } : null,
      round: this.round,
      rate: this.rate,
      rates: [...this.rates],
      players: Object.fromEntries(Object.entries(this.players).map(([id, p]) => [id, { pos: p.pos, car: p.car }])),
      owner: [...this.owner],
      built: [...this.built],
      shares: this.shares.map((s) => [...s]),
      funds: this.funds.map((f) => ({ ...f })),
      bankVisit: this.bankVisit ? { ...this.bankVisit } : null,
      mod: this.mod ? { card: this.mod.card, mod: { ...this.mod.mod } } : null,
      auction: this.auction ? { ...this.auction, bidders: [...this.auction.bidders], passes: { ...this.auction.passes }, waiting: [...this.auction.waiting], bluffers: [...this.auction.bluffers] } : null,
      log: this.log.map((e) => ({ ...e })),
      winners: [...this.winners],
      results: this.results ? [...this.results] : null,
      claim: this.claim ? this.claim.seats.map((s) => ({ ...s })) : null,
      seq: this.seq,
    };
  }

  getPrivateState(playerId: string): WsPrivateState | null {
    const p = this.players[playerId];
    if (!p || this.phase === 'setup' || this.phase === 'claim') return null;
    const priv: WsPrivateState = {
      cash: p.cash,
      bank: p.bank,
      loans: p.loans,
      insured: p.insured,
      sales: playerId === this.current ? this.sales : 0,
      notes: (this.notes[playerId] ?? []).map((e) => ({ ...e })),
    };
    if (this.player(playerId)?.isVip) priv.save = this.phase === 'play' ? this.save : null;
    if (this.results && this.final[playerId]) priv.result = { ...this.final[playerId] };
    return priv;
  }

  // ---------- helpers ----------

  private player(id: string) {
    return this.ctx.players().find((p) => p.id === id);
  }

  private die(): number {
    return (Math.floor(this.random() * 6) % 6) + 1;
  }

  private roll(by: string, count: number, kind: RollKind): number[] {
    const values = Array.from({ length: count }, () => this.die());
    this.addLog({ kind: 'roll', by, dice: values, roll: kind });
    return values;
  }

  /** Private kinds only go to the player's own notes. */
  private addLog(entry: Omit<LogEntry, 'seq'>): void {
    const e = { seq: ++this.seq, ...entry };
    if (PRIVATE_KINDS.has(e.kind)) {
      this.notes[e.by] = [...(this.notes[e.by] ?? []), e].slice(-NOTES_SIZE);
      return;
    }
    this.log.push(e);
    if (this.log.length > LOG_SIZE) this.log.splice(0, this.log.length - LOG_SIZE);
  }

  private get foreignMul(): number {
    return this.mod?.mod.foreign ?? 1;
  }

  private dividendMul(g: GroupId): number {
    const m = this.mod?.mod;
    return m?.dividend && (!m.group || m.group === g) ? m.dividend : 1;
  }

  private draw(id: string, deck: Deck): void {
    const pile = this.piles[deck];
    if (pile.length === 0) pile.push(...shuffle(CARDS[deck].map((c) => c.id), this.random));
    const cardId = pile.shift()!;
    // Used cards go to the bottom of the pile.
    pile.push(cardId);
    const card = findCard(deck, cardId)!;
    const p = this.players[id];
    const insured = !!card.bad && p.insured;
    if (deck === 'news') this.mod = null;
    this.addLog({ kind: insured ? 'insured' : 'card', by: id, deck, card: cardId });
    this.step = 'post';
    if (!insured) this.apply(id, card);
  }

  private cardCash(id: string, amount: number): void {
    if (!amount) return;
    this.players[id].cash += amount;
    this.addLog({ kind: 'cardCash', by: id, amount });
  }

  private apply(id: string, card: CardDef): void {
    const p = this.players[id];
    const mine = ownedCompanies(this.owner, id);
    for (const fx of card.fx) {
      switch (fx.k) {
        case 'cash':
          this.cardCash(id, fx.n);
          break;
        case 'perBuilding':
          this.cardCash(id, fx.n * mine.filter((c) => this.built[c]).length);
          break;
        case 'perCompany':
          this.cardCash(id, fx.n * mine.length);
          break;
        case 'perFund':
          this.cardCash(id, fx.n * this.funds.reduce((sum, f) => sum + (f[id] ?? 0), 0));
          break;
        case 'fromEach':
          for (const other of this.order) {
            if (other === id || !this.players[other]) continue;
            this.players[other].cash -= fx.n;
            p.cash += fx.n;
            this.addLog({ kind: 'cardPay', by: other, other: id, amount: fx.n });
          }
          break;
        case 'everyone':
          for (const other of this.order) if (this.players[other]) this.players[other].cash += fx.n;
          this.addLog({ kind: 'cardAll', by: id, amount: fx.n });
          break;
        case 'depositPct': {
          const amount = Math.round((p.bank * fx.pct) / 100);
          if (amount > 0) p.cash += amount;
          else p.bank += amount;
          if (amount) this.addLog({ kind: 'cardSavings', by: id, amount });
          break;
        }
        case 'rateRoll':
          this.step = 'roll';
          this.pending = { kind: 'rate' };
          break;
        case 'rateStep':
          this.setRate(Math.max(1, Math.min(6, this.rate + fx.n)));
          this.addLog({ kind: 'rate', by: id, rate: this.rate });
          break;
        case 'freeBuild': {
          const c = mine.filter((i) => !this.built[i]).sort((a, b) => COMPANIES[b].build - COMPANIES[a].build)[0];
          if (c !== undefined) this.built[c] = true;
          break;
        }
        case 'loseBuilding': {
          const c = mine.filter((i) => this.built[i]).sort((a, b) => COMPANIES[b].build - COMPANIES[a].build)[0];
          if (c !== undefined) this.built[c] = false;
          break;
        }
        case 'cancelLoan':
          if (p.loans > 0) p.loans--;
          break;
        case 'mod':
          this.mod = { card: card.id, mod: { ...fx.mod } as Mod };
          break;
        case 'goto':
          p.pos = fx.sq;
          this.land(id);
          break;
      }
    }
  }

  private waitRoll(pending: Pending): void {
    this.step = 'roll';
    this.pending = pending;
  }

  /** Resolves the square the current player is on. */
  private land(id: string): void {
    const p = this.players[id];
    const sq = square(p.pos);
    this.step = 'post';
    switch (sq.kind) {
      case 'company': {
        const o = this.owner[sq.c];
        if (!o) {
          this.step = 'buy';
          break;
        }
        if (o === id || !this.players[o]) break;
        const rent = rentFor(this, sq.c);
        if (rent > 0) {
          p.cash -= rent;
          this.players[o].cash += rent;
          this.addLog({ kind: 'rent', by: id, other: o, company: sq.c, amount: rent });
        }
        break;
      }
      case 'bank': {
        const funds = this.funds[sq.b][id] ?? 0;
        if (funds) {
          const amount = Math.round(funds * BANKS[sq.b].fund.div * this.foreignMul);
          p.cash += amount;
          this.addLog({ kind: 'fundDiv', by: id, bank: sq.b, amount });
        }
        this.bankVisit = { b: sq.b, share: false, fund: false };
        if (this.shares[sq.b].includes(id)) this.waitRoll({ kind: 'shareHit', bank: sq.b });
        else this.step = 'bank';
        break;
      }
      case 'build':
        if (ownedCompanies(this.owner, id).some((c) => !this.built[c])) this.step = 'build';
        break;
      case 'atm':
        this.step = 'atm';
        break;
      case 'inspection':
        this.draw(id, 'inspection');
        break;
      case 'dividend':
        if (ownedCompanies(this.owner, id).length) this.waitRoll({ kind: 'swGroup' });
        else this.addLog({ kind: 'noSwDiv', by: id });
        break;
      case 'auction':
        if (ownedCompanies(this.owner, id).length) this.step = 'auctionPick';
        break;
      case 'anyCard':
        this.step = 'pickDeck';
        break;
      case 'rate':
        this.waitRoll({ kind: 'rate' });
        break;
      case 'fund':
        this.waitRoll({ kind: 'fund' });
        break;
      case 'news': {
        const earned = interest(p.bank, this.rate);
        if (earned > 0) {
          p.cash += earned;
          this.addLog({ kind: 'interestIn', by: id, amount: earned, rate: this.rate });
        }
        const owed = interest(p.loans * LOAN_SIZE, this.rate);
        if (owed > 0) {
          p.cash -= owed;
          this.addLog({ kind: 'interestOut', by: id, amount: owed, rate: this.rate });
        }
        this.draw(id, 'news');
        break;
      }
    }
  }

  private swValue(id: string, g: GroupId): number {
    const mine = ownedCompanies(this.owner, id).filter((c) => COMPANIES[c].group === g);
    return mine.reduce((s, c) => s + COMPANIES[c].div, 0) * this.dividendMul(g);
  }

  /** The current player rolls for whatever is pending. */
  private resolveRoll(id: string): void {
    const pd = this.pending!;
    const p = this.players[id];
    this.pending = null;
    this.step = 'post';
    switch (pd.kind) {
      case 'shareHit': {
        // One die: if it shows the number of a share I own in this bank, that share pays.
        const [d] = this.roll(id, 1, 'shareHit');
        if (this.shares[pd.bank][d - 1] === id) {
          this.waitRoll({ kind: 'shareAmount', bank: pd.bank, share: d });
          return;
        }
        this.addLog({ kind: 'noShareDiv', by: id, bank: pd.bank, dice: [d] });
        this.step = 'bank';
        return;
      }
      case 'shareAmount': {
        const dice = this.roll(id, 2, 'shareAmount');
        const amount = Math.round((dice[0] + dice[1]) * BANKS[pd.bank].shares[pd.share - 1].mult * this.foreignMul);
        p.cash += amount;
        this.addLog({ kind: 'shareDiv', by: id, bank: pd.bank, share: pd.share, dice, amount });
        this.step = 'bank';
        return;
      }
      case 'swGroup': {
        const dice = this.roll(id, 2, 'swGroup');
        const groups = [...new Set(dice.map((d) => GROUPS[d - 1]))].filter((g) => this.swValue(id, g) > 0)
          .sort((a, b) => this.swValue(id, b) - this.swValue(id, a));
        if (groups[0]) this.waitRoll({ kind: 'swAmount', group: groups[0] });
        else this.addLog({ kind: 'noSwDiv', by: id, dice });
        return;
      }
      case 'swAmount': {
        const dice = this.roll(id, 2, 'swAmount');
        const amount = Math.round((dice[0] + dice[1]) * this.swValue(id, pd.group));
        p.cash += amount;
        this.addLog({ kind: 'swDiv', by: id, group: pd.group, dice, amount });
        return;
      }
      case 'rate': {
        const [d] = this.roll(id, 1, 'rate');
        this.setRate(d);
        this.addLog({ kind: 'rate', by: id, rate: d, dice: [d] });
        return;
      }
      case 'fund': {
        const [d] = this.roll(id, 1, 'fund');
        const b = d - 1;
        let paid = false;
        for (const pid of this.order) {
          const n = this.funds[b][pid] ?? 0;
          if (!n || !this.players[pid]) continue;
          const amount = Math.round(n * BANKS[b].fund.div * this.foreignMul);
          this.players[pid].cash += amount;
          this.addLog({ kind: 'fundDay', by: pid, bank: b, amount, dice: [d] });
          paid = true;
        }
        if (!paid) this.addLog({ kind: 'fundDay', by: id, bank: b, amount: 0, dice: [d] });
        return;
      }
    }
  }

  // ---------- auction ----------

  private startAuction(company: number, seller: string, bluffers: string[] = []): void {
    const at = this.order.indexOf(seller);
    const clockwise = [...this.order.slice(at + 1), ...this.order.slice(0, at + 1)];
    const bidders = clockwise.filter((id) => !bluffers.includes(id) && this.players[id]);
    this.auction = { company, seller, bidders, at: 0, high: 0, leader: null, passes: {}, waiting: [...bidders], bluffers, deadline: 0, limit: 0 };
    this.step = 'auction';
    this.addLog({ kind: 'auction', by: seller, company });
    if (!bidders.length) this.endAuction();
    else this.armBid();
  }

  /** Starts the clock for the bidder whose turn it is. Nobody has bid yet: twice the time. */
  private armBid(): void {
    clearTimeout(this.bidTimer);
    const a = this.auction;
    if (!a || this.step !== 'auction') return;
    const ms = this.settings.bidSeconds * 1000 * (a.leader ? 1 : 2);
    a.limit = ms;
    a.deadline = this.ctx.now() + ms;
    this.bidTimer = setTimeout(() => this.bidTimeout(), ms);
  }

  /** Running out of time counts as a pass. */
  private bidTimeout(): void {
    const a = this.auction;
    if (this.step !== 'auction' || !a) return;
    this.pass(a.bidders[a.at]);
    this.ctx.update();
  }

  private advanceAuction(): void {
    const a = this.auction!;
    if (a.waiting.length === 0) {
      this.endAuction();
      return;
    }
    for (let i = 1; i <= a.bidders.length; i++) {
      const next = (a.at + i) % a.bidders.length;
      if (a.waiting.includes(a.bidders[next])) {
        a.at = next;
        break;
      }
    }
    this.armBid();
  }

  private endAuction(): void {
    clearTimeout(this.bidTimer);
    const a = this.auction!;
    if (!a.leader) {
      this.addLog({ kind: 'auctionNone', by: a.seller, company: a.company });
      this.closeAuction();
      return;
    }
    if (this.players[a.leader].cash >= a.high) this.settleAuction();
    else this.step = 'auctionPay';
  }

  private settleAuction(): void {
    const a = this.auction!;
    const winner = this.players[a.leader!];
    winner.cash -= a.high;
    if (a.leader === a.seller) {
      this.addLog({ kind: 'auctionKeep', by: a.seller, company: a.company, amount: a.high });
    } else {
      this.players[a.seller].cash += a.high;
      this.owner[a.company] = a.leader;
      this.addLog({ kind: 'auctionWin', by: a.seller, other: a.leader!, company: a.company, amount: a.high });
    }
    this.closeAuction();
  }

  private closeAuction(): void {
    clearTimeout(this.bidTimer);
    this.auction = null;
    this.step = 'post';
  }

  // ---------- turns ----------

  private start(): void {
    this.order = shuffle(this.ctx.players().map((p) => p.id), this.random);
    this.players = Object.fromEntries(this.order.map((id) => [id, newPlayer()]));
    this.owner = COMPANIES.map(() => null);
    this.built = COMPANIES.map(() => false);
    this.shares = emptyShares();
    this.funds = emptyFunds();
    this.piles = { atm: [], inspection: [], news: [] };
    for (const d of DECKS) this.piles[d] = shuffle(CARDS[d].map((c) => c.id), this.random);
    this.rate = this.die();
    this.rates = [this.rate];
    this.gameId = `${this.ctx.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this.mod = null;
    this.auction = null;
    this.log = [];
    this.notes = {};
    this.winners = [];
    this.results = null;
    this.turn = 0;
    this.round = 1;
    this.beginTurn();
  }

  private beginTurn(): void {
    clearTimeout(this.bidTimer);
    this.step = 'pre';
    this.pending = null;
    this.sales = 0;
    this.bankVisit = null;
    this.auction = null;
    this.snapshot();
  }

  private nextTurn(): void {
    this.turn++;
    if (this.turn >= this.order.length) {
      this.turn = 0;
      this.round++;
    }
    this.beginTurn();
  }

  private setRate(rate: number): void {
    this.rate = rate;
    this.rates = [...this.rates, rate].slice(-RATE_HISTORY);
  }

  private hasWon(id: string): boolean {
    const p = this.players[id];
    const money = capital(p) - this.sales;
    if (money >= this.settings.target) return true;
    return money >= this.settings.groupTarget && GROUPS.some((g) => ownsGroup(this.owner, id, g));
  }

  private finish(winner: string): void {
    this.winners = [winner];
    this.phase = 'gameOver';
    this.save = null;
    clearTimeout(this.bidTimer);
    const ids = this.order.filter((id) => this.players[id]);
    this.final = Object.fromEntries(ids.map((id) => {
      const c = capital(this.players[id]);
      return [id, { capital: c, worth: c + assetValue(this, id) }];
    }));
    const score = (id: string) => this.final[id].capital;
    this.results = ids.sort((x, y) => (x === winner ? -1 : y === winner ? 1 : score(y) - score(x)));
    this.ctx.sound('win');
  }

  /** May this player sell things right now? */
  private canManage(id: string): boolean {
    if (this.phase !== 'play') return false;
    if (this.step === 'auctionPay') return this.auction?.leader === id;
    return id === this.current && this.step !== 'auction';
  }

  /** Cars and insurance can be bought any time during my own turn, except in the middle of an auction. */
  private canShop(id: string): boolean {
    return this.phase === 'play' && id === this.current && this.step !== 'auction' && this.step !== 'auctionPay';
  }

  private sold(id: string, amount: number): void {
    this.players[id].cash += amount;
    if (id === this.current) this.sales += amount;
  }

  // ---------- save / load ----------

  /** Taken at the start of every turn, so a loaded game always continues with a roll. */
  private snapshot(): void {
    if (this.phase !== 'play') return;
    const seatOf = (id: string | null) => {
      const i = id === null ? -1 : this.order.indexOf(id);
      return i >= 0 ? i : null;
    };
    this.save = {
      v: 1,
      id: this.gameId,
      savedAt: this.ctx.now(),
      settings: { ...this.settings },
      seats: this.order.map((id) => ({ name: this.player(id)?.name ?? '?', colorIdx: this.player(id)?.colorIdx ?? 0, p: { ...this.players[id] } })),
      current: this.turn,
      round: this.round,
      rate: this.rate,
      rates: [...this.rates],
      owner: this.owner.map(seatOf),
      built: [...this.built],
      shares: this.shares.map((l) => l.map(seatOf)),
      funds: this.funds.map((f) => this.order.map((id) => f[id] ?? 0)),
      mod: this.mod ? structuredClone(this.mod) : null,
      piles: structuredClone(this.piles),
      seq: this.seq,
    };
  }

  private resume(): void {
    const { seats, save: s } = this.claim!;
    const ids = seats.map((x) => x.playerId);
    const idOf = (seat: number | null) => (seat === null ? null : (ids[seat] ?? null));
    this.gameId = s.id;
    this.settings = { ...s.settings };
    this.order = ids.filter((id): id is string => !!id);
    this.players = {};
    ids.forEach((id, i) => {
      if (id) this.players[id] = { ...s.seats[i].p };
    });
    this.owner = s.owner.map(idOf);
    this.built = s.built.map((b, i) => b && !!this.owner[i]);
    this.shares = s.shares.map((l) => l.map(idOf));
    this.funds = s.funds.map((l) => Object.fromEntries(l.flatMap((n, i) => (ids[i] && n ? [[ids[i], n]] : []))));
    this.rate = s.rate;
    this.rates = s.rates?.length ? [...s.rates] : [s.rate];
    this.round = s.round;
    this.mod = s.mod;
    this.piles = s.piles;
    for (const d of DECKS) if (!this.piles[d].length) this.piles[d] = shuffle(CARDS[d].map((c) => c.id), this.random);
    this.seq = s.seq;
    // The player whose turn it was, or the next one who came back.
    const n = seats.length;
    const seat = Array.from({ length: n }, (_, k) => (s.current + k) % n).find((i) => ids[i])!;
    this.log = [];
    this.notes = {};
    this.winners = [];
    this.results = null;
    this.claim = null;
    this.phase = 'play';
    // Anyone in the room without a seat joins as a new player.
    for (const p of this.ctx.players()) {
      if (this.players[p.id]) continue;
      this.players[p.id] = newPlayer();
      this.order.push(p.id);
    }
    this.turn = this.order.indexOf(ids[seat]!);
    this.beginTurn();
    this.ctx.sound('start');
  }

  // ---------- actions ----------

  handleAction(playerId: string, raw: GameAction): void {
    const action = raw as WsAction;
    const vip = !!this.player(playerId)?.isVip;
    const mine = playerId === this.current;
    const p = this.players[playerId];
    let changed = true;

    switch (action.type) {
      case 'SET_SETTINGS': {
        const s = action.settings;
        if (this.phase !== 'setup' || !vip || !s || typeof s !== 'object') { changed = false; break; }
        if (TARGET_OPTIONS.includes(s.target as number)) this.settings.target = s.target!;
        if (GROUP_TARGET_OPTIONS.includes(s.groupTarget as number)) this.settings.groupTarget = s.groupTarget!;
        if (BID_SECONDS_OPTIONS.includes(s.bidSeconds as number)) this.settings.bidSeconds = s.bidSeconds!;
        break;
      }
      case 'BEGIN':
        if (this.phase !== 'setup' || !vip || this.ctx.players().length < MIN_PLAYERS) { changed = false; break; }
        this.phase = 'play';
        this.start();
        this.ctx.sound('start');
        break;
      case 'LOAD': {
        // Anyone holding the save may load it: after a TV restart the VIP may be someone else.
        const save = this.phase === 'setup' ? parseSave(action.save) : null;
        if (!save) { changed = false; break; }
        this.claim = { seats: save.seats.map((x) => ({ name: x.name, colorIdx: x.colorIdx, playerId: null })), save };
        this.phase = 'claim';
        break;
      }
      case 'CLAIM_SEAT': {
        const seats = this.claim?.seats;
        const pick = seats?.[action.seat];
        if (this.phase !== 'claim' || !isInt(action.seat) || !pick || (pick.playerId && pick.playerId !== playerId)) { changed = false; break; }
        for (const s of seats!) if (s.playerId === playerId) s.playerId = null;
        pick.playerId = playerId;
        if (seats!.every((s) => s.playerId)) this.resume();
        break;
      }
      case 'RESUME':
        if (this.phase !== 'claim' || !vip || this.claim!.seats.filter((s) => s.playerId).length < MIN_PLAYERS) { changed = false; break; }
        this.resume();
        break;
      case 'CANCEL_LOAD':
        if (this.phase !== 'claim' || !vip) { changed = false; break; }
        this.claim = null;
        this.phase = 'setup';
        break;
      case 'ROLL': {
        if (!mine) { changed = false; break; }
        if (this.step === 'roll' && this.pending) {
          this.resolveRoll(playerId);
          break;
        }
        if (this.step !== 'pre') { changed = false; break; }
        const count = p.car === 'sport' ? (action.dice === 1 ? 1 : 2) : p.car === 'scrap' ? 2 : 1;
        const values = this.roll(playerId, count, 'move');
        p.pos = moveTarget(p.pos, values.reduce((a, b) => a + b, 0));
        this.land(playerId);
        break;
      }
      case 'BUY_CAR': {
        const car = CARS[action.car];
        if (!this.canShop(playerId) || !car || p.car || p.cash < car.price) { changed = false; break; }
        p.cash -= car.price;
        p.car = action.car;
        this.addLog({ kind: 'car', by: playerId, car: action.car, amount: car.price });
        break;
      }
      case 'SELL_CAR':
        if (!this.canManage(playerId) || !p.car) { changed = false; break; }
        this.addLog({ kind: 'sellCar', by: playerId, car: p.car, amount: CARS[p.car].resale });
        this.sold(playerId, CARS[p.car].resale);
        p.car = null;
        break;
      case 'INSURE':
        if (!this.canShop(playerId) || p.insured || p.cash < INSURANCE) { changed = false; break; }
        p.cash -= INSURANCE;
        p.insured = true;
        this.addLog({ kind: 'insurance', by: playerId, amount: INSURANCE });
        break;
      case 'LOAN':
        if (!this.canManage(playerId) || p.loans >= MAX_LOANS || this.mod?.mod.noLoans) { changed = false; break; }
        p.loans++;
        p.cash += LOAN_SIZE;
        this.addLog({ kind: 'loan', by: playerId, amount: LOAN_SIZE });
        break;
      case 'REPAY':
        if (!mine || this.step !== 'atm' || p.loans <= 0 || p.cash < LOAN_SIZE) { changed = false; break; }
        p.loans--;
        p.cash -= LOAN_SIZE;
        this.addLog({ kind: 'repay', by: playerId, amount: LOAN_SIZE });
        break;
      case 'DEPOSIT':
        if (!mine || this.step !== 'atm' || p.loans > 0 || p.cash < DEPOSIT_STEP || p.bank + DEPOSIT_STEP > MAX_DEPOSIT) { changed = false; break; }
        p.cash -= DEPOSIT_STEP;
        p.bank += DEPOSIT_STEP;
        this.addLog({ kind: 'deposit', by: playerId, amount: DEPOSIT_STEP });
        break;
      case 'WITHDRAW':
        if (!mine || this.step !== 'atm' || p.bank < DEPOSIT_STEP) { changed = false; break; }
        p.bank -= DEPOSIT_STEP;
        p.cash += DEPOSIT_STEP;
        this.addLog({ kind: 'withdraw', by: playerId, amount: DEPOSIT_STEP });
        break;
      case 'BUY_COMPANY': {
        const sq = p && square(p.pos);
        if (!mine || this.step !== 'buy' || sq?.kind !== 'company' || this.owner[sq.c] || p.cash < COMPANIES[sq.c].price) { changed = false; break; }
        p.cash -= COMPANIES[sq.c].price;
        this.owner[sq.c] = playerId;
        this.addLog({ kind: 'buy', by: playerId, company: sq.c, amount: COMPANIES[sq.c].price });
        this.step = 'post';
        break;
      }
      case 'BUY_SHARE': {
        const v = this.bankVisit;
        const n = action.n;
        if (!mine || this.step !== 'bank' || !v || v.share || !isInt(n) || n < 1 || n > 6 || this.shares[v.b][n - 1]) { changed = false; break; }
        const price = BANKS[v.b].shares[n - 1].price;
        if (p.cash < price) { changed = false; break; }
        p.cash -= price;
        this.shares[v.b][n - 1] = playerId;
        v.share = true;
        this.addLog({ kind: 'buyShare', by: playerId, bank: v.b, share: n, amount: price });
        break;
      }
      case 'BUY_FUND': {
        const v = this.bankVisit;
        if (!mine || this.step !== 'bank' || !v || v.fund) { changed = false; break; }
        const left = FUNDS_PER_BANK - Object.values(this.funds[v.b]).reduce((a, b) => a + b, 0);
        const price = BANKS[v.b].fund.price;
        if (left <= 0 || p.cash < price) { changed = false; break; }
        p.cash -= price;
        this.funds[v.b][playerId] = (this.funds[v.b][playerId] ?? 0) + 1;
        v.fund = true;
        this.addLog({ kind: 'buyFund', by: playerId, bank: v.b, amount: price });
        break;
      }
      case 'BUILD': {
        const c = action.company;
        if (!mine || this.step !== 'build' || !isInt(c) || this.owner[c] !== playerId || this.built[c] || p.cash < COMPANIES[c].build) { changed = false; break; }
        p.cash -= COMPANIES[c].build;
        this.built[c] = true;
        this.addLog({ kind: 'build', by: playerId, company: c, amount: COMPANIES[c].build });
        break;
      }
      case 'PICK_DECK':
        if (!mine || this.step !== 'pickDeck' || !isDeck(action.deck)) { changed = false; break; }
        this.draw(playerId, action.deck);
        break;
      case 'AUCTION_PICK': {
        const c = action.company;
        if (!mine || this.step !== 'auctionPick' || !isInt(c) || !auctionable(this.owner, playerId).includes(c)) { changed = false; break; }
        this.startAuction(c, playerId);
        break;
      }
      case 'BID': {
        const a = this.auction;
        const amount = action.amount;
        if (this.step !== 'auction' || !a || a.bidders[a.at] !== playerId || !isInt(amount) || amount < a.high + BID_STEP || amount % 1000) { changed = false; break; }
        a.high = amount;
        a.leader = playerId;
        a.waiting = a.bidders.filter((id) => id !== playerId && (a.passes[id] ?? 0) < PASSES_OUT);
        this.advanceAuction();
        break;
      }
      case 'PASS': {
        const a = this.auction;
        if (this.step !== 'auction' || !a || a.bidders[a.at] !== playerId) { changed = false; break; }
        this.pass(playerId);
        break;
      }
      case 'PAY': {
        const a = this.auction;
        if (this.step !== 'auctionPay' || !a || a.leader !== playerId || p.cash < a.high) { changed = false; break; }
        this.settleAuction();
        break;
      }
      case 'BLUFF': {
        const a = this.auction;
        if (this.step !== 'auctionPay' || !a || a.leader !== playerId) { changed = false; break; }
        this.bluff(playerId);
        break;
      }
      case 'SELL': {
        const c = action.company;
        if (!this.canManage(playerId) || !isInt(c) || this.owner[c] !== playerId || this.auction?.company === c) { changed = false; break; }
        const value = COMPANIES[c].price + (this.built[c] ? COMPANIES[c].build : 0);
        this.owner[c] = null;
        this.built[c] = false;
        this.addLog({ kind: 'sell', by: playerId, company: c, amount: value });
        this.sold(playerId, value);
        if (this.step === 'auctionPick' && !ownedCompanies(this.owner, playerId).length) this.step = 'post';
        break;
      }
      case 'SELL_BUILDING': {
        const c = action.company;
        if (!this.canManage(playerId) || !isInt(c) || this.owner[c] !== playerId || !this.built[c]) { changed = false; break; }
        this.built[c] = false;
        this.addLog({ kind: 'sellBuilding', by: playerId, company: c, amount: COMPANIES[c].build });
        this.sold(playerId, COMPANIES[c].build);
        break;
      }
      case 'SELL_SHARE': {
        const { bank: b, n } = action;
        if (!this.canManage(playerId) || !isInt(b) || !isInt(n) || !BANKS[b] || n < 1 || n > 6 || this.shares[b][n - 1] !== playerId) { changed = false; break; }
        this.shares[b][n - 1] = null;
        this.addLog({ kind: 'sellShare', by: playerId, bank: b, share: n, amount: BANKS[b].shares[n - 1].price });
        this.sold(playerId, BANKS[b].shares[n - 1].price);
        break;
      }
      case 'SELL_FUND': {
        const b = action.bank;
        if (!this.canManage(playerId) || !isInt(b) || !BANKS[b] || !(this.funds[b][playerId] > 0)) { changed = false; break; }
        this.funds[b][playerId]--;
        if (!this.funds[b][playerId]) delete this.funds[b][playerId];
        this.addLog({ kind: 'sellFund', by: playerId, bank: b, amount: BANKS[b].fund.price });
        this.sold(playerId, BANKS[b].fund.price);
        break;
      }
      case 'DONE':
        if (!mine) { changed = false; break; }
        if (this.step === 'buy' || this.step === 'build' || this.step === 'bank') this.step = 'post';
        else if (this.step === 'atm') this.draw(playerId, 'atm');
        else changed = false;
        break;
      case 'END_TURN': {
        if (!mine || this.step !== 'post') { changed = false; break; }
        if (p.cash < 0) {
          const canRaise = assetValue(this, playerId) > 0 || (p.loans < MAX_LOANS && !this.mod?.mod.noLoans);
          if (canRaise) { changed = false; break; }
          this.addLog({ kind: 'writeOff', by: playerId, amount: -p.cash });
          p.cash = 0;
        }
        if (this.hasWon(playerId)) {
          this.finish(playerId);
          break;
        }
        this.nextTurn();
        break;
      }
      case 'SKIP': {
        if (!vip || this.phase !== 'play') { changed = false; break; }
        const a = this.auction;
        if (this.step === 'auction' && a && !this.player(a.bidders[a.at])?.connected) this.pass(a.bidders[a.at]);
        else if (this.step === 'auctionPay' && a?.leader && !this.player(a.leader)?.connected) this.bluff(a.leader);
        else if (this.current && !this.player(this.current)?.connected) this.nextTurn();
        else changed = false;
        break;
      }
      case 'PLAY_AGAIN':
        if (this.phase !== 'gameOver' || !vip) { changed = false; break; }
        this.phase = 'setup';
        this.order = [];
        this.players = {};
        this.winners = [];
        this.results = null;
        this.log = [];
        this.notes = {};
        break;
      default:
        changed = false;
    }
    if (changed) this.ctx.update();
  }

  private pass(id: string): void {
    const a = this.auction!;
    a.passes[id] = (a.passes[id] ?? 0) + 1;
    a.waiting = a.waiting.filter((w) => w !== id);
    this.advanceAuction();
  }

  private bluff(id: string): void {
    const a = this.auction!;
    this.players[id].cash -= BLUFF_FINE;
    this.addLog({ kind: 'bluff', by: id, company: a.company, amount: BLUFF_FINE });
    this.startAuction(a.company, a.seller, [...a.bluffers, id]);
  }

  onPlayersChanged(): void {
    const ids = this.ctx.players().map((p) => p.id);
    if (this.phase === 'claim') {
      for (const s of this.claim!.seats) if (s.playerId && !ids.includes(s.playerId)) s.playerId = null;
      return;
    }
    if (this.phase !== 'play') return;
    const cur = this.order[this.turn];
    for (const id of Object.keys(this.players)) {
      if (ids.includes(id)) continue;
      delete this.players[id];
      delete this.notes[id];
      this.owner = this.owner.map((o, i) => {
        if (o !== id) return o;
        this.built[i] = false;
        return null;
      });
      this.shares = this.shares.map((list) => list.map((o) => (o === id ? null : o)));
      for (const f of this.funds) delete f[id];
      const a = this.auction;
      if (a && (a.seller === id || a.leader === id)) this.closeAuction();
      else if (a && a.bidders.includes(id)) {
        const turnOf = a.bidders[a.at];
        a.bidders = a.bidders.filter((b) => b !== id);
        a.waiting = a.waiting.filter((b) => b !== id);
        if (turnOf === id) {
          a.at = Math.max(0, a.at - 1);
          this.advanceAuction();
        } else a.at = Math.max(0, a.bidders.indexOf(turnOf));
      }
    }
    this.order = this.order.filter((id) => ids.includes(id));
    for (const id of ids) {
      if (this.players[id]) continue;
      this.players[id] = newPlayer();
      this.order.push(id);
    }
    const at = this.order.indexOf(cur);
    if (at >= 0) {
      this.turn = at;
      return;
    }
    if (this.turn >= this.order.length) {
      this.turn = 0;
      this.round++;
    }
    this.beginTurn();
  }
}

export function createHost(ctx: GameHostContext): GameHost {
  return new StockFeverHost(ctx);
}
