import type { GameAction } from '../../core/protocol';
import { shuffle } from '../../core/ids';
import type { GameHost, GameHostContext } from '../types';
import {
  BANKS, BID_STEP, BLUFF_FINE, CARDS, CARS, COMPANIES, DECKS, DEFAULT_SETTINGS, DEPOSIT_STEP, FUNDS_PER_BANK, GROUPS, GROUP_TARGET_OPTIONS,
  INSURANCE, LOAN_SIZE, MAX_DEPOSIT, MAX_LOANS, MIN_PLAYERS, PASSES_OUT, START_CASH, TARGET_OPTIONS,
  assetValue, auctionable, capital, findCard, interest, isDeck, isInt, moveTarget, ownedCompanies, ownsGroup, rentFor, square,
  type Auction, type CardDef, type Deck, type DiceRoll, type DrawnCard, type GroupId, type LogEntry, type Mod, type PlayerState,
  type Settings, type Step, type WsAction, type WsPublicState,
} from './rules';

const LOG_SIZE = 40;

const newPlayer = (): PlayerState => ({ pos: 40, cash: START_CASH, bank: 0, loans: 0, car: null, insured: false });
const emptyShares = () => BANKS.map(() => Array<string | null>(6).fill(null));
const emptyFunds = () => BANKS.map(() => ({}) as Record<string, number>);

export class StockFeverHost implements GameHost {
  phase: WsPublicState['phase'] = 'setup';
  settings: Settings = { ...DEFAULT_SETTINGS };
  order: string[] = [];
  turn = 0;
  round = 0;
  step: Step = 'pre';
  rate = 1;
  players: Record<string, PlayerState> = {};
  owner: (string | null)[] = COMPANIES.map(() => null);
  built: boolean[] = COMPANIES.map(() => false);
  shares = emptyShares();
  funds = emptyFunds();
  bankVisit: WsPublicState['bankVisit'] = null;
  sales = 0;
  mod: WsPublicState['mod'] = null;
  auction: Auction | null = null;
  dice: DiceRoll | null = null;
  card: DrawnCard | null = null;
  log: LogEntry[] = [];
  winners: string[] = [];
  private seq = 0;
  private piles: Record<Deck, string[]> = { atm: [], inspection: [], news: [] };

  constructor(
    private ctx: GameHostContext,
    private random: () => number = Math.random,
  ) {}

  dispose(): void {}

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
      round: this.round,
      rate: this.rate,
      players: Object.fromEntries(Object.entries(this.players).map(([id, p]) => [id, { ...p }])),
      owner: [...this.owner],
      built: [...this.built],
      shares: this.shares.map((s) => [...s]),
      funds: this.funds.map((f) => ({ ...f })),
      bankVisit: this.bankVisit ? { ...this.bankVisit } : null,
      sales: this.sales,
      mod: this.mod ? { card: this.mod.card, mod: { ...this.mod.mod } } : null,
      auction: this.auction ? { ...this.auction, bidders: [...this.auction.bidders], passes: { ...this.auction.passes }, waiting: [...this.auction.waiting], bluffers: [...this.auction.bluffers] } : null,
      dice: this.dice ? { ...this.dice, values: [...this.dice.values] } : null,
      card: this.card ? { ...this.card } : null,
      log: this.log.map((e) => ({ ...e })),
      winners: [...this.winners],
      seq: this.seq,
    };
  }

  /** Everything is public. */
  getPrivateState(): null {
    return null;
  }

  // ---------- helpers ----------

  private player(id: string) {
    return this.ctx.players().find((p) => p.id === id);
  }

  private die(): number {
    return (Math.floor(this.random() * 6) % 6) + 1;
  }

  private roll(by: string, count: number, kind: DiceRoll['kind']): number[] {
    const values = Array.from({ length: count }, () => this.die());
    if (kind === 'move') this.dice = { seq: ++this.seq, by, values, kind };
    return values;
  }

  private addLog(entry: Omit<LogEntry, 'seq'>): void {
    this.log.push({ seq: ++this.seq, ...entry });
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
    this.card = { seq: ++this.seq, by: id, deck, id: cardId, insured };
    this.addLog({ kind: insured ? 'insured' : 'card', by: id, deck, card: cardId });
    this.ctx.sound(card.bad && !insured ? 'threat' : 'card');
    this.step = 'post';
    if (!insured) this.apply(id, card);
  }

  private apply(id: string, card: CardDef): void {
    const p = this.players[id];
    const mine = ownedCompanies(this.owner, id);
    for (const fx of card.fx) {
      switch (fx.k) {
        case 'cash':
          p.cash += fx.n;
          break;
        case 'perBuilding':
          p.cash += fx.n * mine.filter((c) => this.built[c]).length;
          break;
        case 'perCompany':
          p.cash += fx.n * mine.length;
          break;
        case 'perFund':
          p.cash += fx.n * this.funds.reduce((sum, f) => sum + (f[id] ?? 0), 0);
          break;
        case 'fromEach':
          for (const other of this.order) {
            if (other === id || !this.players[other]) continue;
            this.players[other].cash -= fx.n;
            p.cash += fx.n;
          }
          break;
        case 'everyone':
          for (const other of this.order) if (this.players[other]) this.players[other].cash += fx.n;
          break;
        case 'depositPct': {
          const amount = Math.round((p.bank * fx.pct) / 100);
          if (amount > 0) p.cash += amount;
          else p.bank += amount;
          break;
        }
        case 'rateRoll':
          this.setRate(id);
          break;
        case 'rateStep':
          this.rate = Math.max(1, Math.min(6, this.rate + fx.n));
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

  private setRate(by: string): void {
    const [d] = this.roll(by, 1, 'rate');
    this.rate = d;
    this.addLog({ kind: 'rate', by, rate: d, dice: [d] });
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
          this.ctx.sound('coins');
        }
        break;
      }
      case 'bank':
        this.bankDividend(id, sq.b);
        this.bankVisit = { b: sq.b, share: false, fund: false };
        this.step = 'bank';
        break;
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
        this.swedishDividend(id);
        break;
      case 'auction':
        if (ownedCompanies(this.owner, id).length) this.step = 'auctionPick';
        break;
      case 'anyCard':
        this.step = 'pickDeck';
        break;
      case 'rate':
        this.setRate(id);
        break;
      case 'fund':
        this.fundDay(id);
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

  private bankDividend(id: string, b: number): void {
    const p = this.players[id];
    const bank = BANKS[b];
    const owned = this.shares[b].flatMap((o, n) => (o === id ? [n + 1] : []));
    if (owned.length) {
      const dice = this.roll(id, 2, 'shareDiv');
      const hit = Math.max(0, ...owned.filter((n) => dice.includes(n)));
      if (hit) {
        const amountDice = this.roll(id, 2, 'shareAmount');
        const amount = Math.round((amountDice[0] + amountDice[1]) * bank.shares[hit - 1].mult * this.foreignMul);
        p.cash += amount;
        this.addLog({ kind: 'shareDiv', by: id, bank: b, share: hit, dice: [...dice, ...amountDice], amount });
        this.ctx.sound('coins');
      } else {
        this.addLog({ kind: 'noShareDiv', by: id, bank: b, dice });
      }
    }
    const funds = this.funds[b][id] ?? 0;
    if (funds) {
      const amount = Math.round(funds * bank.fund.div * this.foreignMul);
      p.cash += amount;
      this.addLog({ kind: 'fundDiv', by: id, bank: b, amount });
      this.ctx.sound('coins');
    }
  }

  private swedishDividend(id: string): void {
    const p = this.players[id];
    const dice = this.roll(id, 2, 'swGroup');
    const mine = ownedCompanies(this.owner, id);
    const value = (g: GroupId) => mine.filter((c) => COMPANIES[c].group === g).reduce((s, c) => s + COMPANIES[c].div, 0) * this.dividendMul(g);
    const groups = [...new Set(dice.map((d) => GROUPS[d - 1]))].filter((g) => value(g) > 0).sort((a, b) => value(b) - value(a));
    const g = groups[0];
    if (!g) {
      this.addLog({ kind: 'noSwDiv', by: id, dice });
      return;
    }
    const amountDice = this.roll(id, 2, 'swAmount');
    const amount = Math.round((amountDice[0] + amountDice[1]) * value(g));
    p.cash += amount;
    this.addLog({ kind: 'swDiv', by: id, group: g, dice: [...dice, ...amountDice], amount });
    this.ctx.sound('coins');
  }

  private fundDay(id: string): void {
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
    if (paid) this.ctx.sound('coins');
    else this.addLog({ kind: 'fundDay', by: id, bank: b, amount: 0, dice: [d] });
  }

  // ---------- auction ----------

  private startAuction(company: number, seller: string, bluffers: string[] = []): void {
    const at = this.order.indexOf(seller);
    const clockwise = [...this.order.slice(at + 1), ...this.order.slice(0, at + 1)];
    const bidders = clockwise.filter((id) => !bluffers.includes(id) && this.players[id]);
    this.auction = { company, seller, bidders, at: 0, high: 0, leader: null, passes: {}, waiting: [...bidders], bluffers };
    this.step = 'auction';
    this.addLog({ kind: 'auction', by: seller, company });
    if (!bidders.length) this.endAuction();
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
        return;
      }
    }
  }

  private endAuction(): void {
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
    this.ctx.sound('coins');
    this.closeAuction();
  }

  private closeAuction(): void {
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
    this.mod = null;
    this.auction = null;
    this.dice = null;
    this.card = null;
    this.log = [];
    this.winners = [];
    this.turn = 0;
    this.round = 1;
    this.beginTurn();
  }

  private beginTurn(): void {
    this.step = 'pre';
    this.sales = 0;
    this.bankVisit = null;
    this.auction = null;
  }

  private nextTurn(): void {
    this.turn++;
    if (this.turn >= this.order.length) {
      this.turn = 0;
      this.round++;
    }
    this.beginTurn();
    this.ctx.sound('turn');
  }

  private hasWon(id: string): boolean {
    const p = this.players[id];
    const money = capital(p) - this.sales;
    if (money >= this.settings.target) return true;
    return money >= this.settings.groupTarget && GROUPS.some((g) => ownsGroup(this.owner, id, g));
  }

  /** May this player sell things right now? */
  private canManage(id: string): boolean {
    if (this.phase !== 'play') return false;
    if (this.step === 'auctionPay') return this.auction?.leader === id;
    return id === this.current && this.step !== 'auction';
  }

  private sold(id: string, amount: number): void {
    this.players[id].cash += amount;
    if (id === this.current) this.sales += amount;
    this.ctx.sound('coins');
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
        break;
      }
      case 'BEGIN':
        if (this.phase !== 'setup' || !vip || this.ctx.players().length < MIN_PLAYERS) { changed = false; break; }
        this.phase = 'play';
        this.start();
        this.ctx.sound('start');
        break;
      case 'ROLL': {
        if (!mine || this.step !== 'pre') { changed = false; break; }
        const count = p.car === 'sport' ? (action.dice === 1 ? 1 : 2) : p.car === 'scrap' ? 2 : 1;
        const values = this.roll(playerId, count, 'move');
        const steps = values.reduce((a, b) => a + b, 0);
        p.pos = moveTarget(p.pos, steps);
        this.card = null;
        this.addLog({ kind: 'roll', by: playerId, dice: values });
        this.ctx.sound('dice');
        this.land(playerId);
        break;
      }
      case 'BUY_CAR': {
        const car = CARS[action.car];
        if (!mine || this.step !== 'pre' || !car || p.car || p.cash < car.price) { changed = false; break; }
        p.cash -= car.price;
        p.car = action.car;
        this.addLog({ kind: 'car', by: playerId, car: action.car, amount: car.price });
        this.ctx.sound('build');
        break;
      }
      case 'SELL_CAR':
        if (!this.canManage(playerId) || !p.car) { changed = false; break; }
        this.addLog({ kind: 'sellCar', by: playerId, car: p.car, amount: CARS[p.car].resale });
        this.sold(playerId, CARS[p.car].resale);
        p.car = null;
        break;
      case 'INSURE':
        if (!mine || this.step !== 'pre' || p.insured || p.cash < INSURANCE) { changed = false; break; }
        p.cash -= INSURANCE;
        p.insured = true;
        this.addLog({ kind: 'insurance', by: playerId, amount: INSURANCE });
        this.ctx.sound('select');
        break;
      case 'LOAN':
        if (!this.canManage(playerId) || p.loans >= MAX_LOANS || this.mod?.mod.noLoans) { changed = false; break; }
        p.loans++;
        p.cash += LOAN_SIZE;
        this.addLog({ kind: 'loan', by: playerId, amount: LOAN_SIZE });
        this.ctx.sound('coins');
        break;
      case 'REPAY':
        if (!mine || this.step !== 'atm' || p.loans <= 0 || p.cash < LOAN_SIZE) { changed = false; break; }
        p.loans--;
        p.cash -= LOAN_SIZE;
        this.addLog({ kind: 'repay', by: playerId, amount: LOAN_SIZE });
        this.ctx.sound('select');
        break;
      case 'DEPOSIT':
        if (!mine || this.step !== 'atm' || p.loans > 0 || p.cash < DEPOSIT_STEP || p.bank + DEPOSIT_STEP > MAX_DEPOSIT) { changed = false; break; }
        p.cash -= DEPOSIT_STEP;
        p.bank += DEPOSIT_STEP;
        this.addLog({ kind: 'deposit', by: playerId, amount: DEPOSIT_STEP });
        this.ctx.sound('coins');
        break;
      case 'WITHDRAW':
        if (!mine || this.step !== 'atm' || p.bank < DEPOSIT_STEP) { changed = false; break; }
        p.bank -= DEPOSIT_STEP;
        p.cash += DEPOSIT_STEP;
        this.addLog({ kind: 'withdraw', by: playerId, amount: DEPOSIT_STEP });
        this.ctx.sound('coins');
        break;
      case 'BUY_COMPANY': {
        const sq = p && square(p.pos);
        if (!mine || this.step !== 'buy' || sq?.kind !== 'company' || this.owner[sq.c] || p.cash < COMPANIES[sq.c].price) { changed = false; break; }
        p.cash -= COMPANIES[sq.c].price;
        this.owner[sq.c] = playerId;
        this.addLog({ kind: 'buy', by: playerId, company: sq.c, amount: COMPANIES[sq.c].price });
        this.ctx.sound('build');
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
        this.ctx.sound('coins');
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
        this.ctx.sound('coins');
        break;
      }
      case 'BUILD': {
        const c = action.company;
        if (!mine || this.step !== 'build' || !isInt(c) || this.owner[c] !== playerId || this.built[c] || p.cash < COMPANIES[c].build) { changed = false; break; }
        p.cash -= COMPANIES[c].build;
        this.built[c] = true;
        this.addLog({ kind: 'build', by: playerId, company: c, amount: COMPANIES[c].build });
        this.ctx.sound('build');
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
        this.ctx.sound('select');
        break;
      }
      case 'BID': {
        const a = this.auction;
        const amount = action.amount;
        if (this.step !== 'auction' || !a || a.bidders[a.at] !== playerId || !isInt(amount) || amount < a.high + BID_STEP || amount % 1000) { changed = false; break; }
        a.high = amount;
        a.leader = playerId;
        a.waiting = a.bidders.filter((id) => id !== playerId && (a.passes[id] ?? 0) < PASSES_OUT);
        this.ctx.sound('select');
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
          this.winners = [playerId];
          this.phase = 'gameOver';
          this.ctx.sound('win');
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
        this.log = [];
        this.dice = null;
        this.card = null;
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
    this.ctx.sound('threat');
    this.startAuction(a.company, a.seller, [...a.bluffers, id]);
  }

  onPlayersChanged(): void {
    if (this.phase !== 'play') return;
    const ids = this.ctx.players().map((p) => p.id);
    const cur = this.order[this.turn];
    for (const id of Object.keys(this.players)) {
      if (ids.includes(id)) continue;
      delete this.players[id];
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
