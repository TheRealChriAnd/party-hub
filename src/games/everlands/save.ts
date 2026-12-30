import { cleanHand, MAX_PLAYERS, MIN_PLAYERS, PIECE_LIMITS, type DevCard, type ElSave, type Terrain } from './rules';

/** Where the VIP phone keeps the latest save. */
export const SAVE_KEY = 'everlands.save';

const TERRAINS: readonly Terrain[] = ['forest', 'hills', 'pasture', 'fields', 'mountains', 'desert', 'gold', 'sea'];
const DEV_CARDS: readonly DevCard[] = ['knight', 'roads', 'plenty', 'monopoly', 'friend', 'vp'];
const HARBOR_TYPES = ['any', 'timber', 'clay', 'wool', 'grain', 'ore'];

const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const int = (x: unknown, min = 0, max = 100_000): x is number => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;
const intKeys = (x: Record<string, unknown>) => Object.keys(x).every((k) => int(Number(k)));

/**
 * Checks a save sent by a phone before the host trusts it. Returns a deep copy, or null when it
 * isn't a save this version can continue.
 */
export function parseSave(raw: unknown): ElSave | null {
  if (!obj(raw) || raw.v !== 1 || typeof raw.id !== 'string') return null;
  let s: ElSave;
  try {
    s = JSON.parse(JSON.stringify(raw)) as ElSave;
  } catch {
    return null;
  }
  const { map, seats } = s;
  if (!obj(s.settings) || !int(s.settings.targetVp, 3, 50) || !obj(s.settings.features)) return null;
  if (!obj(map) || !Array.isArray(map.tiles) || map.tiles.length < 20 || map.tiles.length > 400) return null;
  const hexes = map.tiles.length;
  const tileOk = (t: unknown) =>
    obj(t) && int(t.q, -100, 100) && int(t.r, -100, 100) && TERRAINS.includes(t.terrain as Terrain) && (t.number === null || int(t.number, 2, 12)) && int(t.island, -1, 400);
  if (!map.tiles.every(tileOk)) return null;
  if (!Array.isArray(map.harbors) || !map.harbors.every((h) => obj(h) && int(h.edge) && HARBOR_TYPES.includes(h.type as string))) return null;
  if (!Array.isArray(s.revealed) || !s.revealed.every((h) => int(h, 0, hexes - 1))) return null;
  if (!int(s.robber, 0, hexes - 1) || !int(s.pirate, 0, hexes - 1)) return null;
  if (!Array.isArray(seats) || seats.length < MIN_PLAYERS || seats.length > MAX_PLAYERS) return null;
  const n = seats.length;
  const seatOk = (x: unknown) => {
    if (!obj(x) || typeof x.name !== 'string' || typeof x.color !== 'string' || !cleanHand(x.hand) || !int(x.knights, 0, 99)) return false;
    if (!Array.isArray(x.dev) || !x.dev.every((d) => obj(d) && DEV_CARDS.includes(d.card as DevCard) && int(d.turn))) return false;
    if (!obj(x.left) || !Object.entries(PIECE_LIMITS).every(([k, max]) => int((x.left as Record<string, unknown>)[k], 0, max))) return false;
    return Array.isArray(x.islands) && x.islands.every((i) => int(i, 0, 400)) && int(x.routeLength, 0, 99) && typeof x.gone === 'boolean';
  };
  if (!seats.every(seatOk)) return null;
  if (!obj(s.buildings) || !intKeys(s.buildings) || !Object.values(s.buildings).every((b) => obj(b) && int(b.seat, 0, n - 1) && typeof b.city === 'boolean')) return null;
  if (!obj(s.routes) || !intKeys(s.routes) || !Object.values(s.routes).every((r) => obj(r) && int(r.seat, 0, n - 1) && typeof r.ship === 'boolean' && int(r.builtTurn))) return null;
  if (!int(s.current, 0, n - 1) || !int(s.turn, 1) || !int(s.seq)) return null;
  if (!(s.longest === null || int(s.longest, 0, n - 1)) || !(s.army === null || int(s.army, 0, n - 1))) return null;
  if (!cleanHand(s.bank) || !Array.isArray(s.deck) || !s.deck.every((d) => DEV_CARDS.includes(d))) return null;
  if (!Array.isArray(s.log)) return null;
  s.log = s.log.filter((e) => obj(e) && int(e.seq) && typeof e.k === 'string').slice(-40);
  // Normalise hands (cleanHand fills in missing kinds such as fish).
  s.bank = cleanHand(s.bank)!;
  for (const seat of seats) seat.hand = cleanHand(seat.hand)!;
  return s;
}
