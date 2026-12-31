import {
  BANKS, BID_SECONDS_OPTIONS, CARDS, COMPANIES, DECKS, GROUPS, GROUP_TARGET_OPTIONS, MAX_LOANS, MAX_PLAYERS, MIN_PLAYERS, RATE_HISTORY, SQUARES, TARGET_OPTIONS,
  DEFAULT_SETTINGS, findCard, type SfSave,
} from './rules';

/** Where the VIP phone keeps the latest save. */
export const SAVE_KEY = 'stock-fever.save';

const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const int = (x: unknown, min = 0, max = 1e10): x is number => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;
const money = (x: unknown): x is number => int(x, -1e10, 1e10);
const modNum = (v: unknown) => v === undefined || (typeof v === 'number' && v > 0 && v <= 4);

/** Checks a save sent by a phone before the host trusts it. Returns a deep copy, or null when it can't be continued. */
export function parseSave(raw: unknown): SfSave | null {
  if (!obj(raw) || raw.v !== 1 || typeof raw.id !== 'string') return null;
  let s: SfSave;
  try {
    s = JSON.parse(JSON.stringify(raw)) as SfSave;
  } catch {
    return null;
  }
  if (!obj(s.settings) || !TARGET_OPTIONS.includes(s.settings.target) || !GROUP_TARGET_OPTIONS.includes(s.settings.groupTarget)) return null;
  if (!BID_SECONDS_OPTIONS.includes(s.settings.bidSeconds)) s.settings.bidSeconds = DEFAULT_SETTINGS.bidSeconds;
  if (!Array.isArray(s.seats) || s.seats.length < MIN_PLAYERS || s.seats.length > MAX_PLAYERS) return null;
  const n = s.seats.length;
  const seatOk = (x: unknown) => {
    if (!obj(x) || typeof x.name !== 'string' || !int(x.colorIdx, 0, 99) || !obj(x.p)) return false;
    const p = x.p;
    return int(p.pos, 1, SQUARES) && (p.car === null || p.car === 'scrap' || p.car === 'sport') && money(p.cash) && int(p.bank)
      && int(p.loans, 0, MAX_LOANS) && typeof p.insured === 'boolean';
  };
  if (!s.seats.every(seatOk)) return null;
  const seatRef = (x: unknown) => x === null || int(x, 0, n - 1);
  if (!Array.isArray(s.owner) || s.owner.length !== COMPANIES.length || !s.owner.every(seatRef)) return null;
  if (!Array.isArray(s.built) || s.built.length !== COMPANIES.length || !s.built.every((b) => typeof b === 'boolean')) return null;
  if (!Array.isArray(s.shares) || s.shares.length !== BANKS.length || !s.shares.every((l) => Array.isArray(l) && l.length === 6 && l.every(seatRef))) return null;
  if (!Array.isArray(s.funds) || s.funds.length !== BANKS.length || !s.funds.every((l) => Array.isArray(l) && l.length === n && l.every((f) => int(f, 0, 6)))) return null;
  if (!int(s.current, 0, n - 1) || !int(s.round, 1) || !int(s.rate, 1, 6) || !int(s.seq) || !int(s.savedAt)) return null;
  if (s.rates !== undefined && !(Array.isArray(s.rates) && s.rates.length <= RATE_HISTORY && s.rates.every((r) => int(r, 1, 6)))) delete s.rates;
  if (s.mod !== null && !(obj(s.mod) && typeof s.mod.card === 'string' && obj(s.mod.mod))) return null;
  if (s.mod && !findCard('news', s.mod.card)) return null;
  if (s.mod) {
    const m = s.mod.mod;
    if (!modNum(m.rent) || !modNum(m.dividend) || !modNum(m.foreign) || !(m.group === undefined || GROUPS.includes(m.group))) return null;
  }
  if (!obj(s.piles)) return null;
  for (const d of DECKS) {
    const pile = s.piles[d];
    if (!Array.isArray(pile) || pile.length > CARDS[d].length * 2 || !pile.every((id) => typeof id === 'string' && findCard(d, id))) return null;
  }
  return s;
}
