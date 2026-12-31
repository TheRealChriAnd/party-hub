/**
 * A board game about Swedish companies, foreign banks, cars and interest rates.
 * 40 squares, clockwise. Everyone starts on square 40 and always stops there.
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const START_CASH = 600_000;
export const LOAN_SIZE = 50_000;
export const MAX_LOANS = 3;
export const DEPOSIT_STEP = 100_000;
export const MAX_DEPOSIT = 1_000_000;
export const INSURANCE = 150_000;
export const BLUFF_FINE = 50_000;
export const NEWS_SQ = 40;
export const SQUARES = 40;

export type CarKind = 'scrap' | 'sport';
export const CARS: Record<CarKind, { price: number; resale: number }> = {
  scrap: { price: 50_000, resale: 10_000 },
  sport: { price: 300_000, resale: 50_000 },
};

/** Index + 1 is the die face that names the group on the dividend squares. */
export const GROUPS = ['service', 'property', 'forest', 'pharma', 'electronics', 'finance'] as const;
export type GroupId = (typeof GROUPS)[number];

export interface CompanyDef {
  sq: number;
  group: GroupId;
  name: string;
  price: number;
  rent: number;
  rentBuilt: number;
  build: number;
  /** Dividend = sum of two dice × this. */
  div: number;
}

const co = (sq: number, group: GroupId, name: string, price: number, rent: number, rentBuilt: number, build: number, div: number): CompanyDef =>
  ({ sq, group, name, price, rent, rentBuilt, build, div });

export const COMPANIES: CompanyDef[] = [
  co(2, 'service', 'Service', 5_000, 0, 10_000, 10_000, 10_000),
  co(3, 'service', 'Kontoret', 10_000, 0, 20_000, 20_000, 10_000),
  co(4, 'service', 'Firman', 15_000, 5_000, 25_000, 15_000, 10_000),
  co(6, 'property', 'Kvarteret', 25_000, 5_000, 25_000, 15_000, 10_000),
  co(7, 'property', 'Magasinet', 30_000, 5_000, 30_000, 20_000, 10_000),
  co(8, 'property', 'Kompaniet', 40_000, 10_000, 30_000, 25_000, 10_000),
  co(12, 'forest', 'Timret', 60_000, 10_000, 35_000, 30_000, 20_000),
  co(13, 'forest', 'Barken', 60_000, 15_000, 35_000, 25_000, 20_000),
  co(14, 'forest', 'Stammen', 80_000, 20_000, 50_000, 35_000, 20_000),
  co(16, 'pharma', 'Pillret', 70_000, 25_000, 70_000, 40_000, 20_000),
  co(17, 'pharma', 'Droppen', 70_000, 30_000, 60_000, 40_000, 20_000),
  co(18, 'pharma', 'Snuva', 70_000, 30_000, 70_000, 35_000, 20_000),
  co(19, 'pharma', 'Pharma', 90_000, 35_000, 80_000, 45_000, 20_000),
  co(22, 'electronics', 'Luren', 90_000, 35_000, 85_000, 50_000, 30_000),
  co(23, 'electronics', 'Nätet', 90_000, 35_000, 85_000, 45_000, 30_000),
  co(24, 'electronics', 'Burken', 90_000, 35_000, 90_000, 50_000, 30_000),
  co(27, 'finance', 'Banko', 100_000, 40_000, 95_000, 55_000, 30_000),
  co(28, 'finance', 'Invest', 100_000, 40_000, 95_000, 55_000, 30_000),
  co(29, 'finance', 'Saldo', 110_000, 45_000, 100_000, 65_000, 30_000),
  co(30, 'finance', 'Riska', 250_000, 75_000, 100_000, 100_000, 30_000),
];

export type FlagCode = 'it' | 'uk' | 'mc' | 'fr' | 'de' | 'us';

export interface BankDef {
  sq: number;
  name: string;
  flag: FlagCode;
  fund: { price: number; div: number };
  /** Shares 1–6: price and dividend multiplier. */
  shares: { price: number; mult: number }[];
}

const sh = (...v: number[]) => [0, 2, 4, 6, 8, 10].map((i) => ({ price: v[i], mult: v[i + 1] }));

export const BANKS: BankDef[] = [
  { sq: 5, name: 'Italia', flag: 'it', fund: { price: 10_000, div: 65_000 },
    shares: sh(5_000, 10_000, 10_000, 10_000, 15_000, 20_000, 20_000, 20_000, 30_000, 30_000, 50_000, 50_000) },
  { sq: 10, name: 'London', flag: 'uk', fund: { price: 20_000, div: 75_000 },
    shares: sh(10_000, 10_000, 15_000, 10_000, 20_000, 20_000, 25_000, 20_000, 35_000, 30_000, 60_000, 50_000) },
  { sq: 15, name: 'Monaco', flag: 'mc', fund: { price: 30_000, div: 90_000 },
    shares: sh(15_000, 20_000, 20_000, 20_000, 30_000, 40_000, 35_000, 40_000, 45_000, 60_000, 80_000, 100_000) },
  { sq: 20, name: 'France', flag: 'fr', fund: { price: 40_000, div: 100_000 },
    shares: sh(20_000, 20_000, 25_000, 25_000, 35_000, 45_000, 40_000, 50_000, 55_000, 65_000, 100_000, 100_000) },
  { sq: 25, name: 'Bundes', flag: 'de', fund: { price: 50_000, div: 110_000 },
    shares: sh(30_000, 30_000, 35_000, 30_000, 40_000, 60_000, 50_000, 60_000, 80_000, 90_000, 150_000, 150_000) },
  { sq: 35, name: 'New York', flag: 'us', fund: { price: 60_000, div: 125_000 },
    shares: sh(60_000, 40_000, 70_000, 40_000, 80_000, 80_000, 90_000, 80_000, 150_000, 150_000, 250_000, 200_000) },
];
export const FUNDS_PER_BANK = 6;

export type Square =
  | { kind: 'news' }
  | { kind: 'atm' }
  | { kind: 'company'; c: number }
  | { kind: 'bank'; b: number }
  | { kind: 'build' }
  | { kind: 'inspection' }
  | { kind: 'dividend' }
  | { kind: 'auction' }
  | { kind: 'anyCard' }
  | { kind: 'rate' }
  | { kind: 'fund' };

/** BOARD[sq - 1] is square sq. */
export const BOARD: Square[] = Array.from({ length: SQUARES }, (_, i): Square => {
  const sq = i + 1;
  const c = COMPANIES.findIndex((x) => x.sq === sq);
  if (c >= 0) return { kind: 'company', c };
  const b = BANKS.findIndex((x) => x.sq === sq);
  if (b >= 0) return { kind: 'bank', b };
  if ([1, 21, 26, 36].includes(sq)) return { kind: 'atm' };
  if (sq === 9) return { kind: 'build' };
  if (sq === 11 || sq === 31) return { kind: 'inspection' };
  if (sq === 32 || sq === 39) return { kind: 'dividend' };
  if (sq === 33) return { kind: 'auction' };
  if (sq === 34) return { kind: 'anyCard' };
  if (sq === 37) return { kind: 'rate' };
  if (sq === 38) return { kind: 'fund' };
  return { kind: 'news' };
});
export const square = (sq: number) => BOARD[sq - 1];

/** Where a piece ends up: it always stops on square 40. */
export function moveTarget(pos: number, steps: number): number {
  const from = pos % SQUARES;
  return Math.min(SQUARES, from + steps);
}

export const ratePct = (rate: number) => rate * 10;
export const interest = (amount: number, rate: number) => Math.round((amount * ratePct(rate)) / 100);

// ---------- cards ----------

export type Deck = 'atm' | 'inspection' | 'news';
export const DECKS: Deck[] = ['atm', 'inspection', 'news'];

/** A news card that stays until the next news card is drawn. */
export interface Mod {
  /** Multiplies rent (for one group or all). */
  rent?: number;
  group?: GroupId;
  /** Multiplies the Swedish dividend (for one group or all). */
  dividend?: number;
  /** Multiplies the dividends from the foreign banks. */
  foreign?: number;
  /** No new loans. */
  noLoans?: boolean;
}

export type Effect =
  | { k: 'cash'; n: number }
  | { k: 'perBuilding'; n: number }
  | { k: 'perCompany'; n: number }
  | { k: 'perFund'; n: number }
  | { k: 'fromEach'; n: number }
  | { k: 'everyone'; n: number }
  | { k: 'depositPct'; pct: number }
  | { k: 'goto'; sq: number }
  | { k: 'rateRoll' }
  | { k: 'rateStep'; n: number }
  | { k: 'freeBuild' }
  | { k: 'loseBuilding' }
  | { k: 'cancelLoan' }
  | { k: 'mod'; mod: Mod };

export interface CardDef {
  id: string;
  /** Insurance protects against it. */
  bad?: boolean;
  fx: Effect[];
}

export const CARDS: Record<Deck, CardDef[]> = {
  atm: [
    { id: 'atmError', fx: [{ k: 'cash', n: 50_000 }] },
    { id: 'atmBonus', fx: [{ k: 'depositPct', pct: 10 }] },
    { id: 'atmGift', fx: [{ k: 'cash', n: 20_000 }] },
    { id: 'atmCancel', fx: [{ k: 'cancelLoan' }] },
    { id: 'atmFee', bad: true, fx: [{ k: 'cash', n: -10_000 }] },
    { id: 'atmSkim', bad: true, fx: [{ k: 'cash', n: -60_000 }] },
    { id: 'atmSwallow', bad: true, fx: [{ k: 'cash', n: -25_000 }] },
    { id: 'atmBuild', fx: [{ k: 'goto', sq: 9 }] },
    { id: 'atmLottery', fx: [{ k: 'cash', n: 100_000 }] },
    { id: 'atmAdvice', fx: [{ k: 'fromEach', n: 10_000 }] },
    { id: 'atmCard', bad: true, fx: [{ k: 'cash', n: -5_000 }] },
    { id: 'atmRefund', fx: [{ k: 'cash', n: 30_000 }] },
  ],
  inspection: [
    { id: 'inAudit', bad: true, fx: [{ k: 'cash', n: -100_000 }] },
    { id: 'inPropertyTax', bad: true, fx: [{ k: 'perBuilding', n: -20_000 }] },
    { id: 'inLicense', bad: true, fx: [{ k: 'perCompany', n: -10_000 }] },
    { id: 'inInsider', bad: true, fx: [{ k: 'cash', n: -150_000 }] },
    { id: 'inFreeze', bad: true, fx: [{ k: 'depositPct', pct: -20 }] },
    { id: 'inFire', bad: true, fx: [{ k: 'loseBuilding' }] },
    { id: 'inFundTax', bad: true, fx: [{ k: 'perFund', n: -15_000 }] },
    { id: 'inClean', fx: [{ k: 'cash', n: 25_000 }] },
    { id: 'inTaxBack', fx: [{ k: 'cash', n: 40_000 }] },
    { id: 'inConsult', fx: [{ k: 'fromEach', n: 20_000 }] },
    { id: 'inRate', fx: [{ k: 'rateRoll' }] },
    { id: 'inNews', fx: [{ k: 'goto', sq: 40 }] },
  ],
  news: [
    { id: 'nwHousing', fx: [{ k: 'mod', mod: { rent: 2, group: 'property' } }] },
    { id: 'nwTechCrash', fx: [{ k: 'mod', mod: { rent: 0.5, group: 'electronics' } }] },
    { id: 'nwPharma', fx: [{ k: 'mod', mod: { dividend: 2, group: 'pharma' } }] },
    { id: 'nwGlobal', fx: [{ k: 'mod', mod: { foreign: 0.5 } }] },
    { id: 'nwBoom', fx: [{ k: 'mod', mod: { foreign: 2 } }] },
    { id: 'nwCredit', fx: [{ k: 'mod', mod: { noLoans: true } }] },
    { id: 'nwRentFreeze', fx: [{ k: 'mod', mod: { rent: 0.5 } }] },
    { id: 'nwRaise', fx: [{ k: 'rateStep', n: 1 }] },
    { id: 'nwCut', fx: [{ k: 'rateStep', n: -1 }] },
    { id: 'nwRate', fx: [{ k: 'rateRoll' }] },
    { id: 'nwHoliday', fx: [{ k: 'everyone', n: 20_000 }] },
    { id: 'nwStrike', bad: true, fx: [{ k: 'perCompany', n: -5_000 }] },
    { id: 'nwGrant', fx: [{ k: 'freeBuild' }] },
    { id: 'nwStorm', bad: true, fx: [{ k: 'loseBuilding' }] },
    { id: 'nwBonus', fx: [{ k: 'cash', n: 75_000 }] },
    { id: 'nwForest', fx: [{ k: 'mod', mod: { rent: 2, group: 'forest' } }] },
  ],
};
export const findCard = (deck: Deck, id: string) => CARDS[deck].find((c) => c.id === id);

// ---------- state ----------

/** What everyone can see about a player. */
export interface PlayerState {
  pos: number;
  car: CarKind | null;
}

/** Only the player (and the TV host) knows these. */
export interface Wallet {
  cash: number;
  /** Money in the bankbook. */
  bank: number;
  loans: number;
  insured: boolean;
}

export type HostPlayer = PlayerState & Wallet;

export interface Settings {
  /** Cash + bankbook − loans needed to win. */
  target: number;
  /** A complete group plus this much also wins. */
  groupTarget: number;
  /** Time for each bid in an auction. */
  bidSeconds: number;
}
export const TARGET_OPTIONS = [2_000_000, 3_000_000, 4_000_000];
export const GROUP_TARGET_OPTIONS = [1_000_000, 1_500_000, 2_000_000];
export const BID_SECONDS_OPTIONS = [3, 5, 8, 10, 15];
/** How many interest rates the TV chart remembers. */
export const RATE_HISTORY = 40;
export const DEFAULT_SETTINGS: Settings = { target: 4_000_000, groupTarget: 1_500_000, bidSeconds: 5 };

/**
 * pre: before rolling. roll: the player has to roll the dice for something (see pending).
 * buy: an unowned company. bank: buy a share and a fund. build: square 9. atm: bankbook.
 * pickDeck: square 34. auctionPick / auction / auctionPay: square 33. post: done, may sell and end the turn.
 */
export type Step = 'pre' | 'roll' | 'buy' | 'bank' | 'build' | 'atm' | 'pickDeck' | 'auctionPick' | 'auction' | 'auctionPay' | 'post';

/** What a roll is for. */
export type RollKind = 'move' | 'shareHit' | 'shareAmount' | 'swGroup' | 'swAmount' | 'rate' | 'fund';

/** A roll the current player still has to make. */
export type Pending =
  | { kind: 'shareHit'; bank: number }
  | { kind: 'shareAmount'; bank: number; share: number }
  | { kind: 'swGroup' }
  | { kind: 'swAmount'; group: GroupId }
  | { kind: 'rate' }
  | { kind: 'fund' };

export const rollCount = (p: Pending): number => (p.kind === 'shareHit' || p.kind === 'rate' || p.kind === 'fund' ? 1 : 2);

export interface Auction {
  company: number;
  seller: string;
  /** Bidders in clockwise order from the seller's left; the seller is last. */
  bidders: string[];
  /** Index into bidders of whose turn it is to bid. */
  at: number;
  high: number;
  leader: string | null;
  passes: Record<string, number>;
  /** Bidders who still have to answer the last bid. The auction ends when nobody is left. */
  waiting: string[];
  /** Players who admitted they were bluffing. */
  bluffers: string[];
  /** When the bidder's time runs out (TV clock) and how long they had, in ms. Running out counts as a pass. */
  deadline: number;
  limit: number;
}

export type LogKind =
  | 'roll' | 'buy' | 'rent' | 'shareDiv' | 'noShareDiv' | 'fundDiv' | 'buyShare' | 'buyFund' | 'build' | 'deposit' | 'withdraw'
  | 'loan' | 'repay' | 'insurance' | 'car' | 'sellCar' | 'sell' | 'sellBuilding' | 'sellShare' | 'sellFund' | 'swDiv' | 'noSwDiv'
  | 'rate' | 'fundDay' | 'interestIn' | 'interestOut' | 'card' | 'insured' | 'auction' | 'auctionWin' | 'auctionKeep' | 'auctionNone'
  | 'bluff' | 'writeOff' | 'cardCash' | 'cardPay' | 'cardAll' | 'cardSavings';

/** Log kinds only the player involved gets to see. */
export const PRIVATE_KINDS: ReadonlySet<LogKind> = new Set<LogKind>([
  'deposit', 'withdraw', 'loan', 'repay', 'insurance', 'interestIn', 'interestOut', 'cardSavings',
]);

export interface LogEntry {
  seq: number;
  kind: LogKind;
  by: string;
  /** Other player (rent owner, auction winner…). */
  other?: string;
  amount?: number;
  company?: number;
  bank?: number;
  share?: number;
  group?: GroupId;
  deck?: Deck;
  card?: string;
  car?: CarKind;
  rate?: number;
  dice?: number[];
  /** For rolls: what the dice were for. */
  roll?: RollKind;
}

export interface ClaimSeat {
  name: string;
  colorIdx: number;
  playerId: string | null;
}

export interface WsPublicState {
  phase: 'setup' | 'claim' | 'play' | 'gameOver';
  settings: Settings;
  order: string[];
  current: string | null;
  step: Step;
  pending: Pending | null;
  round: number;
  /** 1–6 (10–60 %). */
  rate: number;
  /** Interest rate history, oldest first. */
  rates: number[];
  players: Record<string, PlayerState>;
  /** Owner of each company (COMPANIES index). */
  owner: (string | null)[];
  built: boolean[];
  /** shares[bank][n - 1] = owner of share n. */
  shares: (string | null)[][];
  /** funds[bank][player] = how many. */
  funds: Record<string, number>[];
  /** For the bank step: what has been bought this visit. */
  bankVisit: { b: number; share: boolean; fund: boolean } | null;
  mod: { card: string; mod: Mod } | null;
  auction: Auction | null;
  /** Public events, oldest first. */
  log: LogEntry[];
  winners: string[];
  /** Final placing when the game is over (winner first). Amounts stay private. */
  results: string[] | null;
  /** Seats of a loaded game, while players pick theirs. */
  claim: ClaimSeat[] | null;
  seq: number;
}

export interface WsPrivateState extends Wallet {
  /** Money from selling assets this turn (doesn't count towards winning). */
  sales: number;
  /** My own private events (loans, savings, interest…). */
  notes: LogEntry[];
  /** VIP only: the latest save. Null when there is nothing to keep. */
  save?: SfSave | null;
  /** My own final money, once the game is over. */
  result?: { capital: number; worth: number };
}

/** A game saved at the start of a turn. Players are stored by seat (index in the turn order). */
export interface SfSave {
  v: 1;
  id: string;
  savedAt: number;
  settings: Settings;
  seats: { name: string; colorIdx: number; p: HostPlayer }[];
  current: number;
  round: number;
  rate: number;
  /** Older saves don't have it. */
  rates?: number[];
  owner: (number | null)[];
  built: boolean[];
  shares: (number | null)[][];
  /** funds[bank][seat] */
  funds: number[][];
  mod: { card: string; mod: Mod } | null;
  piles: Record<Deck, string[]>;
  seq: number;
}

export type WsAction =
  | { type: 'SET_SETTINGS'; settings: Partial<Settings> }
  | { type: 'BEGIN' }
  | { type: 'ROLL'; dice?: number }
  | { type: 'BUY_CAR'; car: CarKind }
  | { type: 'SELL_CAR' }
  | { type: 'INSURE' }
  | { type: 'LOAN' }
  | { type: 'REPAY' }
  | { type: 'DEPOSIT' }
  | { type: 'WITHDRAW' }
  | { type: 'BUY_COMPANY' }
  | { type: 'BUY_SHARE'; n: number }
  | { type: 'BUY_FUND' }
  | { type: 'BUILD'; company: number }
  | { type: 'PICK_DECK'; deck: Deck }
  | { type: 'AUCTION_PICK'; company: number }
  | { type: 'BID'; amount: number }
  | { type: 'PASS' }
  | { type: 'PAY' }
  | { type: 'BLUFF' }
  | { type: 'SELL'; company: number }
  | { type: 'SELL_BUILDING'; company: number }
  | { type: 'SELL_SHARE'; bank: number; n: number }
  | { type: 'SELL_FUND'; bank: number }
  /** Leave the current step (decline to buy, done building…). */
  | { type: 'DONE' }
  | { type: 'END_TURN' }
  | { type: 'SKIP' }
  | { type: 'PLAY_AGAIN' }
  | { type: 'LOAD'; save: unknown }
  | { type: 'CLAIM_SEAT'; seat: number }
  | { type: 'RESUME' }
  | { type: 'CANCEL_LOAD' };

// ---------- helpers ----------

export const groupOf = (c: number) => COMPANIES[c].group;
export const groupCompanies = (g: GroupId) => COMPANIES.map((_, i) => i).filter((i) => COMPANIES[i].group === g);

export function ownsGroup(owner: (string | null)[], id: string, g: GroupId): boolean {
  return groupCompanies(g).every((i) => owner[i] === id);
}

export function ownedCompanies(owner: (string | null)[], id: string): number[] {
  return owner.flatMap((o, i) => (o === id ? [i] : []));
}

export function rentFor(s: Pick<WsPublicState, 'owner' | 'built' | 'mod'>, c: number): number {
  const o = s.owner[c];
  if (!o) return 0;
  const d = COMPANIES[c];
  let rent = s.built[c] ? d.rentBuilt : d.rent;
  if (ownsGroup(s.owner, o, d.group)) rent *= 2;
  const m = s.mod?.mod;
  if (m?.rent && (!m.group || m.group === d.group)) rent *= m.rent;
  return Math.round(rent);
}

/** What a player's assets would sell for (companies, buildings, shares, funds, car). */
export function assetValue(s: Pick<WsPublicState, 'owner' | 'built' | 'shares' | 'funds' | 'players'>, id: string): number {
  let sum = 0;
  s.owner.forEach((o, i) => {
    if (o === id) sum += COMPANIES[i].price + (s.built[i] ? COMPANIES[i].build : 0);
  });
  s.shares.forEach((list, b) => list.forEach((o, n) => { if (o === id) sum += BANKS[b].shares[n].price; }));
  s.funds.forEach((f, b) => { sum += (f[id] ?? 0) * BANKS[b].fund.price; });
  const car = s.players[id]?.car;
  if (car) sum += CARS[car].resale;
  return sum;
}

/** Cash + bankbook − loans: what counts towards winning. */
export const capital = (p: Wallet) => p.cash + p.bank - p.loans * LOAN_SIZE;

/** Does the owner of this company own its whole group (double rent)? */
export function fullStreet(owner: (string | null)[], c: number): boolean {
  const o = owner[c];
  return !!o && ownsGroup(owner, o, COMPANIES[c].group);
}

/** Companies a player may put up for auction: not ones in a complete group, unless that is all they own. */
export function auctionable(owner: (string | null)[], id: string): number[] {
  const mine = ownedCompanies(owner, id);
  const loose = mine.filter((c) => !ownsGroup(owner, id, groupOf(c)));
  return loose.length ? loose : mine;
}

export const BID_STEP = 5_000;
export const PASSES_OUT = 2;

export const isInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);
export const isDeck = (d: unknown): d is Deck => typeof d === 'string' && (DECKS as string[]).includes(d);
