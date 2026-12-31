import { buildGeometry, type Geometry, type HexCoord } from './hex';

export const RESOURCES = ['timber', 'clay', 'wool', 'grain', 'ore'] as const;
export type Resource = (typeof RESOURCES)[number];
/** Every card kind a hand can hold. Fish only comes from the sea (feature fish) and can't be built with. */
export const CARDS = [...RESOURCES, 'fish'] as const;
export type Card = (typeof CARDS)[number];
export type Hand = Record<Card, number>;
/** Rolls on which sea tiles next to villages give fish (feature fish). */
export const FISH_ROLLS = [2, 3, 11, 12];
/** Fish trades with the bank at this rate for any resource. */
export const FISH_RATE = 4;

export type Terrain = 'forest' | 'hills' | 'pasture' | 'fields' | 'mountains' | 'desert' | 'gold' | 'sea' | 'fog';

export const TERRAIN_RESOURCE: Partial<Record<Terrain, Resource>> = {
  forest: 'timber', hills: 'clay', pasture: 'wool', fields: 'grain', mountains: 'ore',
};

export interface Tile extends HexCoord {
  terrain: Terrain;
  number: number | null;
  /** Connected land mass id (0 = home island), -1 for sea. With fog every land/fog tile is 0. */
  island: number;
}

export interface Harbor {
  edge: number;
  type: Resource | 'any';
}

export interface Building {
  seat: number;
  city: boolean;
  /** Third level on top of a city (feature metropolis). */
  metro?: boolean;
}

/** Cards a building collects per producing tile. */
export const buildingYield = (b: Building) => (b.metro ? 3 : b.city ? 2 : 1);
/** Victory points a building is worth. */
export const buildingVp = (b: Building) => (b.metro ? 3 : b.city ? 2 : 1);

export interface Route {
  seat: number;
  ship: boolean;
  builtTurn: number;
}

/** friend: feature "banditFriend" – the bandit hands you what it blocks until it is moved. */
export type DevCard = 'knight' | 'roads' | 'plenty' | 'monopoly' | 'friend' | 'vp';
export type Piece = 'road' | 'ship' | 'settlement' | 'city' | 'metropolis' | 'dev';

export const COSTS: Record<Piece, Partial<Hand>> = {
  road: { timber: 1, clay: 1 },
  ship: { timber: 1, wool: 1 },
  settlement: { timber: 1, clay: 1, wool: 1, grain: 1 },
  city: { grain: 2, ore: 3 },
  /** A village plus a city. */
  metropolis: { timber: 1, clay: 1, wool: 1, grain: 3, ore: 3 },
  dev: { wool: 1, grain: 1, ore: 1 },
};

/** Roads and ships are unlimited. */
export const PIECE_LIMITS = { settlements: 5, cities: 4, metropolises: 3 };

/** Piece colours per seat. Chosen to stand out against every terrain colour. */
export const SEAT_COLORS = ['#e5484d', '#3b82f6', '#f4f1ea', '#f28c28', '#22a06b', '#9b6dde'];

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;
export const TARGET_VP_OPTIONS = [10, 12, 13, 14, 15, 16, 18, 20];

export interface Settings {
  targetVp: number;
  /** Optional Everlands rules (see features.ts), keyed by feature id. */
  features: Record<string, boolean>;
  /** TV music and nature-sound volume, 0 (off) to 4. Kept in saves; older saves lack it. */
  sound?: { music: number; ambience: number };
}

export const DEFAULT_SOUND = { music: 2, ambience: 2 } as const;

export type Phase =
  | 'setup' // VIP picks options
  | 'placement' // two rounds of free villages (no roads)
  | 'roll'
  | 'discard' // a 7: everyone with more than 7 cards discards half
  | 'robber' // current player moves the bandit (land) or the pirate (sea)
  | 'steal'
  | 'gold' // players with gold fields pick resources
  | 'main'
  | 'roadBuilding'
  | 'claim' // a saved game was loaded: players pick their old seats
  | 'gameOver';

export interface SeatPublic {
  /** Empty while a loaded seat is still unclaimed. */
  playerId: string;
  /** Name when the seat was taken (shown when the player is no longer in the room). */
  name: string;
  color: string;
  cards: number;
  devCards: number;
  knights: number;
  /** Visible points (hidden victory point cards are only added at game over). */
  vp: number;
  left: { settlements: number; cities: number; metropolises: number };
  /** Outer islands this seat has settled (2 points each). */
  islands: number[];
  routeLength: number;
  /** Player left the room; their turns are skipped. */
  gone: boolean;
}

export interface TradeOffer {
  id: number;
  seat: number;
  give: Hand;
  get: Hand;
  declined: number[];
}

export type LogEntry = { seq: number } & (
  | { k: 'roll'; seat: number; dice: [number, number] }
  | { k: 'produce'; gains: Record<number, Partial<Hand>> }
  | { k: 'build'; seat: number; piece: Piece; at: number }
  | { k: 'moveShip'; seat: number; at: number }
  | { k: 'robber'; seat: number; pirate: boolean; hex: number }
  | { k: 'steal'; seat: number; from: number }
  /** Production the bandit (land) or pirate (fish) kept from each seat on this roll. */
  | { k: 'blocked'; hex: number; lost: Record<number, Partial<Hand>>; /** The bandit's friend, who received these cards. */ friend?: number }
  | { k: 'discard'; seat: number; count: number }
  | { k: 'trade'; seat: number; with: number | 'bank'; give: Partial<Hand>; get: Partial<Hand> }
  | { k: 'dev'; seat: number; card: Exclude<DevCard, 'vp'> }
  | { k: 'monopoly'; seat: number; resource: Resource; count: number }
  | { k: 'gold'; seat: number; got: Partial<Hand>; hexes?: number[] }
  | { k: 'island'; seat: number }
  /** Fog lifted from these tiles; got is the discovery reward. */
  | { k: 'discover'; seat: number; hexes: number[]; got: Partial<Hand> }
  /** Feature "scouting": a new road/ship turned up a card from this tile. */
  | { k: 'find'; seat: number; hex: number; card: Card }
  | { k: 'longest'; seat: number | null }
  | { k: 'army'; seat: number }
  | { k: 'shortage'; resource: Card }
  | { k: 'win'; seat: number }
);

export interface ElPublicState {
  phase: Phase;
  settings: Settings;
  tiles: Tile[];
  harbors: Harbor[];
  robber: number;
  pirate: number;
  buildings: Record<number, Building>;
  routes: Record<number, Route>;
  seats: SeatPublic[];
  current: number;
  turn: number;
  dice: { values: [number, number]; seq: number } | null;
  /** During placement: which village round, else null. */
  placement: { round: 1 | 2; /** Placed by the host (feature autoPlace, or fog). */ auto?: boolean } | null;
  /** Discard or gold picks still owed, per seat. */
  pending: Record<number, number>;
  victims: number[];
  freeRoutes: number;
  devPlayed: boolean;
  shipMoved: boolean;
  trade: TradeOffer | null;
  longest: number | null;
  army: number | null;
  /** Seat that befriended the bandit (until it is moved). */
  friend: number | null;

  bank: Hand;
  devLeft: number;
  log: LogEntry[];
  winner: number | null;
}

/** Everything the host needs to continue a game, without who is connected. */
export interface ElSave {
  v: 1;
  /** Random id of the game, so saves of the same game replace each other. */
  id: string;
  savedAt: number;
  settings: Settings;
  map: { tiles: Tile[]; harbors: Harbor[] };
  revealed: number[];
  robber: number;
  pirate: number;
  buildings: Record<number, Building>;
  routes: Record<number, Route>;
  seats: {
    name: string;
    color: string;
    hand: Hand;
    dev: { card: DevCard; turn: number }[];
    knights: number;
    left: SeatPublic['left'];
    islands: number[];
    routeLength: number;
    gone: boolean;
  }[];
  current: number;
  turn: number;
  longest: number | null;
  army: number | null;
  friend?: number | null;
  bank: Hand;
  deck: DevCard[];
  log: LogEntry[];
  seq: number;
}

export interface ElPrivateState {
  seat: number;
  hand: Hand;
  dev: { card: DevCard; turn: number }[];
  /** VIP only: latest save to keep on the phone; null = the game is over, forget it. */
  save?: ElSave | null;
}

export type ElAction =
  | { type: 'SET_TARGET'; targetVp: number }
  | { type: 'SET_FEATURE'; id: string; on: boolean }
  | { type: 'SET_SOUND'; music?: number; ambience?: number }
  | { type: 'NEW_MAP' }
  | { type: 'BEGIN' }
  | { type: 'PLACE_SETTLEMENT'; v: number }
  | { type: 'PLACE_ROUTE'; e: number; ship: boolean }
  | { type: 'BUILD_CITY'; v: number }
  | { type: 'BUILD_METROPOLIS'; v: number }
  | { type: 'ROLL' }
  | { type: 'DISCARD'; hand: Partial<Hand> }
  | { type: 'MOVE_ROBBER'; hex: number }
  | { type: 'STEAL'; seat: number }
  | { type: 'PICK_GOLD'; hand: Partial<Hand> }
  | { type: 'BUY_DEV' }
  | { type: 'PLAY_DEV'; card: Exclude<DevCard, 'vp'>; resources?: Resource[] }
  | { type: 'MOVE_SHIP'; from: number; to: number }
  | { type: 'BANK_TRADE'; give: Card; get: Resource }
  | { type: 'OFFER_TRADE'; give: Partial<Hand>; get: Partial<Hand> }
  | { type: 'CANCEL_TRADE' }
  | { type: 'ACCEPT_TRADE'; id: number }
  | { type: 'DECLINE_TRADE'; id: number }
  | { type: 'END_TURN' }
  | { type: 'PLAY_AGAIN' }
  | { type: 'LOAD'; save: ElSave }
  | { type: 'CLAIM_SEAT'; seat: number }
  | { type: 'RESUME' }
  | { type: 'CANCEL_LOAD' };

// ---------- hands ----------

export const emptyHand = (): Hand => ({ timber: 0, clay: 0, wool: 0, grain: 0, ore: 0, fish: 0 });

/** Card kinds in play for these settings (fish only with the fish feature). */
export function cardKinds(settings: Settings): readonly Card[] {
  return settings.features.fish ? CARDS : RESOURCES;
}

export function handTotal(h: Partial<Hand>): number {
  return CARDS.reduce((s, r) => s + (h[r] ?? 0), 0);
}

export function hasCards(hand: Hand, need: Partial<Hand>): boolean {
  return CARDS.every((r) => hand[r] >= (need[r] ?? 0));
}

/** Validates an untrusted hand from a phone: whole non-negative numbers for known resources only. */
export function cleanHand(raw: unknown): Hand | null {
  if (!raw || typeof raw !== 'object') return null;
  const out = emptyHand();
  for (const [k, v] of Object.entries(raw)) {
    if (!isCard(k) || !Number.isInteger(v) || (v as number) < 0 || (v as number) > 99) return null;
    out[k] = v as number;
  }
  return out;
}

export function isResource(x: unknown): x is Resource {
  return typeof x === 'string' && (RESOURCES as readonly string[]).includes(x);
}

export function isCard(x: unknown): x is Card {
  return typeof x === 'string' && (CARDS as readonly string[]).includes(x);
}

/** Whether this tile is where a card of this kind comes from (fish: any sea tile). */
export function tileGives(tile: Tile, card: Card): boolean {
  return card === 'fish' ? tile.terrain === 'sea' : TERRAIN_RESOURCE[tile.terrain] === card;
}

// ---------- board view ----------

/** Everything the placement rules need. ElPublicState satisfies it. */
export interface BoardView {
  tiles: Tile[];
  harbors: Harbor[];
  robber: number;
  pirate: number;
  buildings: Record<number, Building>;
  routes: Record<number, Route>;
}

let cache: { key: string; geo: Geometry } | null = null;

/** Geometry is derived from the tile list, so phones rebuild it locally instead of receiving it. */
export function geometryFor(tiles: readonly HexCoord[]): Geometry {
  const key = tiles.map((t) => `${t.q},${t.r}`).join(';');
  if (cache?.key !== key) cache = { key, geo: buildGeometry(tiles) };
  return cache.geo;
}

export const isLand = (t: Tile) => t.terrain !== 'sea' && t.terrain !== 'fog';
export const isSea = (t: Tile) => t.terrain === 'sea';

function landAt(view: BoardView, hexes: number[]): boolean {
  return hexes.some((h) => isLand(view.tiles[h]));
}

function seaAt(view: BoardView, hexes: number[]): boolean {
  return hexes.some((h) => isSea(view.tiles[h]));
}

const ownBuilding = (view: BoardView, seat: number, v: number) => view.buildings[v]?.seat === seat;
const foreignBuilding = (view: BoardView, seat: number, v: number) => !!view.buildings[v] && view.buildings[v].seat !== seat;

/** A road or ship continues from vertex v if the seat has a building there, or any of its routes not cut by an opponent. */
function continuesAt(view: BoardView, geo: Geometry, seat: number, v: number, except: number): boolean {
  if (ownBuilding(view, seat, v)) return true;
  if (foreignBuilding(view, seat, v)) return false;
  return geo.vertices[v].edges.some((e) => e !== except && view.routes[e]?.seat === seat);
}

/**
 * Villages only go on every other corner (the top corner of a hex and the two lower side corners),
 * so any two villages are an even number of roads apart and each harbor has exactly one usable corner.
 */
export const isVillageCorner = (vertex: { y: number }) => ((vertex.y % 3) + 3) % 3 === 1;

/**
 * The board's outer ring of sea is cut by the TV's screen edge: only corners that touch a whole
 * tile are in view, so only those (and the sides between them) can be played.
 */
export const isOpenCorner = (geo: Geometry, v: number) => geo.vertices[v].hexes.some((h) => geo.hexNeighbours[h].length === 6);

export function canPlaceSettlement(view: BoardView, seat: number, v: number, initial: boolean): boolean {
  const geo = geometryFor(view.tiles);
  const vertex = geo.vertices[v];
  if (vertex && (!isVillageCorner(vertex) || !isOpenCorner(geo, v))) return false;
  // Fog may hide land, so a corner touching fog counts.
  if (!vertex || view.buildings[v] || vertex.hexes.every((h) => isSea(view.tiles[h]))) return false;
  if (vertex.neighbours.some((n) => view.buildings[n])) return false;
  if (initial) return vertex.hexes.some((h) => view.tiles[h].island === 0);
  return vertex.edges.some((e) => view.routes[e]?.seat === seat);
}

export function canBuildCity(view: BoardView, seat: number, v: number): boolean {
  const b = view.buildings[v];
  return !!b && b.seat === seat && !b.city;
}

export function canBuildMetropolis(view: BoardView, seat: number, v: number): boolean {
  const b = view.buildings[v];
  return !!b && b.seat === seat && b.city && !b.metro;
}

/**
 * Roads need land on at least one side; ships need sea on at least one side and can't sail
 * past the pirate. `ignore` treats one route as absent (used when moving a ship).
 */
export function canPlaceRoute(view: BoardView, seat: number, e: number, ship: boolean, opts: { ignore?: number } = {}): boolean {
  const geo = geometryFor(view.tiles);
  const edge = geo.edges[e];
  if (!edge || (view.routes[e] && e !== opts.ignore) || !edge.v.every((v) => isOpenCorner(geo, v))) return false;
  if (ship) {
    if (edge.hexes.length < 2 || !seaAt(view, edge.hexes) || edge.hexes.includes(view.pirate)) return false;
  } else if (!landAt(view, edge.hexes)) return false;
  return edge.v.some((v) => continuesAt(view, geo, seat, v, opts.ignore ?? -1));
}

/** Ships at the open end of a line (not between two of your buildings), not built this turn, not next to the pirate. */
export function movableShips(view: BoardView, seat: number, turn: number): number[] {
  const geo = geometryFor(view.tiles);
  return Object.entries(view.routes).flatMap(([key, r]) => {
    const e = Number(key);
    if (r.seat !== seat || !r.ship || r.builtTurn === turn || geo.edges[e].hexes.includes(view.pirate)) return [];
    const open = geo.edges[e].v.some(
      (v) => !ownBuilding(view, seat, v) && !geo.vertices[v].edges.some((o) => o !== e && view.routes[o]?.seat === seat),
    );
    return open ? [e] : [];
  });
}

export function shipTargets(view: BoardView, seat: number, from: number): number[] {
  const geo = geometryFor(view.tiles);
  return geo.edges.flatMap((_, e) => (e !== from && canPlaceRoute(view, seat, e, true, { ignore: from }) ? [e] : []));
}

/** Longest continuous line of roads and ships (they join anywhere). Opponent buildings cut it. */
export function longestRoute(view: BoardView, seat: number): number {
  const geo = geometryFor(view.tiles);
  const mine = new Set(Object.entries(view.routes).filter(([, r]) => r.seat === seat).map(([e]) => Number(e)));
  let best = 0;
  const used = new Set<number>();
  const walk = (at: number, len: number) => {
    best = Math.max(best, len);
    if (foreignBuilding(view, seat, at)) return;
    for (const next of geo.vertices[at].edges) {
      if (!mine.has(next) || used.has(next)) continue;
      used.add(next);
      const [a, b] = geo.edges[next].v;
      walk(a === at ? b : a, len + 1);
      used.delete(next);
    }
  };
  for (const e of mine) {
    for (const start of geo.edges[e].v) {
      used.add(e);
      const [a, b] = geo.edges[e].v;
      walk(a === start ? b : a, 1);
      used.delete(e);
    }
  }
  return best;
}

/** Best bank rate per card: 4:1, 3:1 with any harbor, 2:1 with that resource's harbor; fish is always 4:1 (harbors don't take fish). A harbor under the pirate can't be used. */
export function tradeRates(view: BoardView, seat: number): Hand {
  const geo = geometryFor(view.tiles);
  const rates: Hand = { timber: 4, clay: 4, wool: 4, grain: 4, ore: 4, fish: FISH_RATE };
  for (const h of view.harbors) {
    // The pirate on a harbor's sea tile closes it.
    if (!geo.edges[h.edge].v.some((v) => ownBuilding(view, seat, v)) || geo.edges[h.edge].hexes.includes(view.pirate)) continue;
    for (const r of RESOURCES) {
      if (h.type === r) rates[r] = Math.min(rates[r], 2);
      else if (h.type === 'any') rates[r] = Math.min(rates[r], 3);
    }
  }
  return rates;
}

export function canMoveRobberTo(view: BoardView, hex: number): boolean {
  const t = view.tiles[hex];
  if (!t || t.terrain === 'fog' || hex === view.robber || hex === view.pirate) return false;
  if (!isLand(t)) return geometryFor(view.tiles).hexNeighbours[hex].length === 6;
  return true;
}

/** Seats that can be robbed after moving the bandit (land) or pirate (sea) to `hex`: buildings on its corners, and for the pirate also ships on its sides. */
export function victimsAt(view: BoardView, hex: number, thief: number): number[] {
  const geo = geometryFor(view.tiles);
  const seats = new Set<number>();
  for (const v of geo.hexCorners[hex]) if (view.buildings[v]) seats.add(view.buildings[v].seat);
  if (!isLand(view.tiles[hex])) {
    for (const e of geo.hexEdges[hex]) if (view.routes[e]?.ship) seats.add(view.routes[e].seat);
  }
  seats.delete(thief);
  return [...seats].sort((a, b) => a - b);
}

/** Outer islands touched by a vertex (the home island doesn't count). */
export function islandsAt(view: BoardView, v: number): number[] {
  const geo = geometryFor(view.tiles);
  return [...new Set(geo.vertices[v].hexes.map((h) => view.tiles[h].island).filter((i) => i > 0))];
}

export function validSettlements(view: BoardView, seat: number, initial: boolean): number[] {
  return geometryFor(view.tiles).vertices.flatMap((_, v) => (canPlaceSettlement(view, seat, v, initial) ? [v] : []));
}

export function validRoutes(view: BoardView, seat: number, ship: boolean): number[] {
  return geometryFor(view.tiles).edges.flatMap((_, e) => (canPlaceRoute(view, seat, e, ship) ? [e] : []));
}

export function rollProbability(n: number | null): number {
  return n == null ? 0 : 6 - Math.abs(7 - n);
}

// ---------- automatic starting placement (feature "autoPlace", and always with fog) ----------

/** How good a corner is to settle on: expected production plus a bonus for resources the seat lacks. */
export function spotValue(view: BoardView, v: number, have: ReadonlySet<Resource> = new Set()): number {
  const kinds = new Set<Resource>();
  let value = 0;
  for (const h of geometryFor(view.tiles).vertices[v].hexes) {
    const tile = view.tiles[h];
    if (h === view.robber) continue;
    const pips = rollProbability(tile.number);
    const r = TERRAIN_RESOURCE[tile.terrain];
    if (tile.terrain === 'gold') value += pips * 1.2;
    else if (r) {
      value += pips;
      if (!have.has(r)) kinds.add(r);
    }
  }
  return value + kinds.size * 1.5;
}

function pickBest<T>(items: readonly T[], score: (x: T) => number): T | undefined {
  let best: T | undefined;
  let top = -Infinity;
  for (const x of items) {
    const s = score(x);
    if (s > top) [best, top] = [x, s];
  }
  return best;
}

/** The best free starting corner for a seat, with a little randomness so drafts differ. */
export function autoSettlement(view: BoardView, seat: number, random: () => number): number | undefined {
  const geo = geometryFor(view.tiles);
  const have = new Set<Resource>();
  for (const [v, b] of Object.entries(view.buildings)) {
    if (b.seat !== seat) continue;
    for (const h of geo.vertices[Number(v)].hexes) {
      const r = TERRAIN_RESOURCE[view.tiles[h].terrain];
      if (r) have.add(r);
    }
  }
  return pickBest(validSettlements(view, seat, true), (v) => spotValue(view, v, have) + random() * 1.5);
}

/** Corners reachable from `from` within `max` road steps over land, with their distance. */
function roadDistances(view: BoardView, from: number, max: number): Map<number, number> {
  const geo = geometryFor(view.tiles);
  const dist = new Map([[from, 0]]);
  let frontier = [from];
  for (let d = 1; d <= max; d++) {
    const next: number[] = [];
    for (const v of frontier) {
      for (const e of geo.vertices[v].edges) {
        const edge = geo.edges[e];
        if (!landAt(view, edge.hexes)) continue;
        const u = edge.v[0] === v ? edge.v[1] : edge.v[0];
        if (dist.has(u)) continue;
        dist.set(u, d);
        next.push(u);
      }
    }
    frontier = next;
  }
  return dist;
}

const PAIR_MAX_STEPS = 4;

/**
 * Plans every seat's two starting villages for the automatic draft: each pair sits within a few
 * road steps over land, no two players share a tile, and the chosen pairs are as even in value as
 * possible. The weakest pair goes to seat 0, who plays first. Returns null if no plan fits.
 */
export function planStarts(view: BoardView, seats: number, random: () => number): [number, number][] | null {
  const geo = geometryFor(view.tiles);
  const valid = validSettlements(view, 0, true);
  const resourcesAt = (v: number) => new Set(geo.vertices[v].hexes.flatMap((h) => TERRAIN_RESOURCE[view.tiles[h].terrain] ?? []));
  const pairs: { v: number; u: number; value: number }[] = [];
  const validSet = new Set(valid);
  for (const v of valid) {
    const first = spotValue(view, v);
    const have = resourcesAt(v);
    for (const [u, d] of roadDistances(view, v, PAIR_MAX_STEPS)) {
      if (d < 2 || u < v || !validSet.has(u)) continue;
      pairs.push({ v, u, value: first + spotValue(view, u, have) + random() * 1.5 });
    }
  }
  pairs.sort((a, b) => b.value - a.value);

  const pick = (from: number, shareTiles: boolean) => {
    const taken: number[] = [];
    const hexes = new Set<number>();
    const chosen: typeof pairs = [];
    for (let i = from; i < pairs.length && chosen.length < seats; i++) {
      const p = pairs[i];
      const corners = [p.v, p.u];
      const near = (c: number) => taken.some((t) => t === c || geo.vertices[t].neighbours.includes(c));
      if (corners.some(near)) continue;
      if (!shareTiles && corners.some((c) => geo.vertices[c].hexes.some((h) => hexes.has(h)))) continue;
      chosen.push(p);
      taken.push(...corners);
      if (!shareTiles) corners.forEach((c) => geo.vertices[c].hexes.forEach((h) => hexes.add(h)));
    }
    return chosen.length === seats ? chosen : null;
  };

  const conflicts = (p: (typeof pairs)[number], others: typeof pairs, shareTiles: boolean) =>
    others.some((o) => [o.v, o.u].some((t) => [p.v, p.u].some((c) => t === c || geo.vertices[t].neighbours.includes(c)
      || (!shareTiles && geo.vertices[t].hexes.some((h) => geo.vertices[c].hexes.includes(h))))));
  const spreadOf = (set: typeof pairs) => Math.max(...set.map((p) => p.value)) - Math.min(...set.map((p) => p.value));
  const scoreOf = (set: typeof pairs) => set.reduce((s, p) => s + p.value, 0) / set.length - spreadOf(set) * 2;

  /** Evens out a plan: lift the weakest pair, or swap out the strongest so the weakest gets room. */
  const improve = (start: typeof pairs, shareTiles: boolean) => {
    let set = [...start];
    let best = set;
    for (let round = 0; round < 40 && spreadOf(set) > 1; round++) {
      const sorted = [...set].sort((a, b) => a.value - b.value);
      const low = sorted[0];
      const high = sorted[sorted.length - 1];
      const rest = set.filter((p) => p !== low);
      const lift = pairs.find((p) => p.value <= high.value && p.value > low.value && !conflicts(p, rest, shareTiles));
      if (lift) set = [...rest, lift];
      else {
        const keep = set.filter((p) => p !== high);
        const lower = pairs.find((p) => p.value < high.value && p.value >= low.value && p !== high && !conflicts(p, keep, shareTiles));
        if (!lower) break;
        set = [...keep, lower];
      }
      if (scoreOf(set) > scoreOf(best)) best = set;
    }
    return best;
  };

  for (const shareTiles of [false, true]) {
    let best: typeof pairs | null = null;
    // Skipping the very best pairs can give a much more even spread; weigh evenness over raw value.
    for (let from = 0; from < Math.min(pairs.length, 20); from++) {
      const chosen = pick(from, shareTiles);
      if (!chosen) break;
      const better = improve(chosen, shareTiles);
      if (!best || scoreOf(better) > scoreOf(best)) best = better;
    }
    if (best) return best.sort((a, b) => a.value - b.value).map((p) => [p.v, p.u]);
  }
  return null;
}
