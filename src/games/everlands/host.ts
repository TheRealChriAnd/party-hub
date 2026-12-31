import type { GameAction } from '../../core/protocol';
import { randomId, shuffle } from '../../core/ids';
import type { GameHost, GameHostContext } from '../types';
import { defaultFeatures, FEATURES } from './features';
import { generateMap, type GeneratedMap } from './maps';
import { parseSave } from './save';
import {
  CARDS, COSTS, DEFAULT_SOUND, FISH_ROLLS, MAX_PLAYERS, MIN_PLAYERS, PIECE_LIMITS, RESOURCES, SEAT_COLORS, TARGET_VP_OPTIONS, TERRAIN_RESOURCE,
  autoSettlement, planStarts, buildingVp, buildingYield, canBuildCity, canBuildMetropolis, canMoveRobberTo, canPlaceRoute, canPlaceSettlement, cleanHand, emptyHand, geometryFor, handTotal, hasCards,
  isCard, isResource, islandsAt, longestRoute, movableShips, tradeRates, validRoutes, victimsAt,
  type BoardView, type Building, type DevCard, type ElAction, type ElPrivateState, type ElPublicState, type Hand,
  type Card, type ElSave, type LogEntry, type Phase, type Piece, type Resource, type Route, type SeatPublic, type Settings, type Tile, type TradeOffer,
} from './rules';

/** Pace of the automatic starting draft, so the TV can show each piece landing. */
const AUTO_FIRST_MS = 1500;
const AUTO_STEP_MS = 650;
/** Feature "scouting": chance that a new road/ship finds a card. */
export const SCOUT_CHANCE = 0.25;
/** Feature "fog": chance that each newly found resource tile gives a card. */
export const DISCOVER_CHANCE = 0.5;

interface Seat {
  playerId: string;
  name: string;
  color: string;
  hand: Hand;
  dev: { card: DevCard; turn: number }[];
  knights: number;
  left: SeatPublic['left'];
  islands: number[];
  routeLength: number;
  gone: boolean;
}

const LOG_LIMIT = 40;

function devDeck(large: boolean, friends: boolean): DevCard[] {
  const counts: Record<DevCard, number> = large
    ? { knight: 20, vp: 5, roads: 3, plenty: 3, monopoly: 3, friend: friends ? 3 : 0 }
    : { knight: 14, vp: 5, roads: 2, plenty: 2, monopoly: 2, friend: friends ? 2 : 0 };
  return Object.entries(counts).flatMap(([card, n]) => Array<DevCard>(n).fill(card as DevCard));
}

type LogInput = LogEntry extends infer E ? (E extends LogEntry ? Omit<E, 'seq'> : never) : never;

const isSoundLevel = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 4;

export class EverlandsHost implements GameHost {
  phase: Phase = 'setup';
  settings: Settings = { targetVp: 15, features: defaultFeatures(), sound: { ...DEFAULT_SOUND } };
  map: GeneratedMap;
  buildings: Record<number, Building> = {};
  routes: Record<number, Route> = {};
  robber = -1;
  pirate = -1;
  seats: Seat[] = [];
  current = 0;
  turn = 0;
  dice: ElPublicState['dice'] = null;
  placement: ElPublicState['placement'] = null;
  pending: Record<number, number> = {};
  /** Wildland tiles each seat's pending gold pick came from. */
  private goldFrom: Record<number, number[]> = {};
  victims: number[] = [];
  freeRoutes = 0;
  devPlayed = false;
  shipMoved = false;
  trade: TradeOffer | null = null;
  longest: number | null = null;
  army: number | null = null;
  friend: number | null = null;
  bank: Hand = emptyHand();
  deck: DevCard[] = [];
  winner: number | null = null;
  private log: LogEntry[] = [];
  private seq = 0;
  private tradeSeq = 0;
  private placementOrder: number[] = [];
  /** Feature autoPlace: each seat's two planned starting corners. */
  private startPlan: [number, number][] | null = null;
  private placementStep = 0;
  private afterRobber: 'roll' | 'main' = 'main';
  private autoTimer: ReturnType<typeof setTimeout> | undefined;
  /** Feature "fog": tiles players have uncovered. */
  private revealed = new Set<number>();
  private masked: { key: string; tiles: Tile[] } | null = null;
  private gameId = '';
  /** Latest save for the VIP's phone: undefined = nothing to send, null = tell it to forget. */
  private save: ElSave | null | undefined;

  constructor(
    private ctx: GameHostContext,
    private random: () => number = Math.random,
  ) {
    this.map = this.newMap();
    this.resetMap(this.map);
  }

  dispose(): void {
    clearTimeout(this.autoTimer);
  }

  private newMap(count = this.ctx.players().length): GeneratedMap {
    return generateMap(Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, count)), this.random, { scattered: !!this.settings.features.randomWorld });
  }

  private get large(): boolean {
    return this.map.tiles.length > 120;
  }

  // ---------- state ----------

  private get fog(): boolean {
    return !!this.settings.features.fog;
  }

  /** The map as players may see it: with fog, unrevealed tiles are blank and there is no home island. */
  private tiles(): Tile[] {
    if (!this.fog) return this.map.tiles;
    const key = `${this.revealed.size}`;
    if (this.masked?.key !== key) {
      const tiles = this.map.tiles.map((t, h): Tile => {
        if (!this.revealed.has(h)) return { q: t.q, r: t.r, terrain: 'fog', number: null, island: 0 };
        return { ...t, island: t.terrain === 'sea' ? -1 : 0 };
      });
      this.masked = { key, tiles };
    }
    return this.masked.tiles;
  }

  private harbors() {
    if (!this.fog) return this.map.harbors;
    const geo = geometryFor(this.map.tiles);
    return this.map.harbors.filter((hb) => geo.edges[hb.edge].hexes.every((h) => this.revealed.has(h)));
  }

  private shown(hex: number): number {
    return !this.fog || this.revealed.has(hex) ? hex : -1;
  }

  view(): BoardView {
    return { tiles: this.tiles(), harbors: this.harbors(), robber: this.shown(this.robber), pirate: this.shown(this.pirate), buildings: this.buildings, routes: this.routes };
  }

  getPublicState(): ElPublicState {
    const over = this.phase === 'gameOver';
    return {
      phase: this.phase,
      settings: { targetVp: this.settings.targetVp, features: { ...this.settings.features }, sound: { ...DEFAULT_SOUND, ...this.settings.sound } },
      tiles: this.tiles(),
      harbors: this.harbors(),
      robber: this.shown(this.robber),
      pirate: this.shown(this.pirate),
      buildings: this.buildings,
      routes: this.routes,
      seats: this.seats.map((s, i) => ({
        playerId: s.playerId,
        name: s.name,
        color: s.color,
        cards: handTotal(s.hand),
        devCards: s.dev.length,
        knights: s.knights,
        vp: over ? this.totalVp(i) : this.publicVp(i),
        left: { ...s.left },
        islands: [...s.islands],
        routeLength: s.routeLength,
        gone: s.gone,
      })),
      current: this.current,
      turn: this.turn,
      dice: this.dice,
      placement: this.placement,
      pending: { ...this.pending },
      victims: [...this.victims],
      freeRoutes: this.freeRoutes,
      devPlayed: this.devPlayed,
      shipMoved: this.shipMoved,
      trade: this.trade,
      longest: this.longest,
      army: this.army,
      friend: this.friend,
      bank: { ...this.bank },
      devLeft: this.deck.length,
      log: this.log,
      winner: this.winner,
    };
  }

  getPrivateState(playerId: string): ElPrivateState | null {
    const seat = this.seatOf(playerId);
    if (seat < 0) return null;
    const s = this.seats[seat];
    const priv: ElPrivateState = { seat, hand: { ...s.hand }, dev: s.dev.map((d) => ({ ...d })) };
    if (this.save !== undefined && this.isVip(playerId)) priv.save = this.save;
    return priv;
  }

  private seatOf(playerId: string): number {
    return this.seats.findIndex((s) => s.playerId === playerId && !s.gone);
  }

  private isVip(playerId: string): boolean {
    return !!this.ctx.players().find((p) => p.id === playerId)?.isVip;
  }

  private addLog(entry: LogInput): void {
    this.log = [...this.log, { ...entry, seq: ++this.seq } as LogEntry].slice(-LOG_LIMIT);
  }

  publicVp(i: number): number {
    const s = this.seats[i];
    let vp = s.islands.length * 2;
    for (const b of Object.values(this.buildings)) if (b.seat === i) vp += buildingVp(b);
    if (this.longest === i) vp += 2;
    if (this.army === i) vp += 2;
    return vp;
  }

  totalVp(i: number): number {
    return this.publicVp(i) + this.seats[i].dev.filter((d) => d.card === 'vp').length;
  }

  // ---------- players ----------

  onPlayersChanged(): void {
    const ids = new Set(this.ctx.players().map((p) => p.id));
    if (this.phase === 'claim') {
      for (const s of this.seats) if (s.playerId && !ids.has(s.playerId)) s.playerId = '';
      return;
    }
    if (this.phase === 'setup') {
      const large = this.ctx.players().length > 4;
      if (large !== this.large) this.resetMap(this.newMap());
      return;
    }
    let changed = false;
    this.seats.forEach((s, i) => {
      if (s.gone || ids.has(s.playerId)) return;
      s.gone = true;
      changed = true;
      if (this.trade?.seat === i) this.trade = null;
      if (this.pending[i] !== undefined) this.resolvePendingFor(i);
    });
    if (!changed || this.phase === 'gameOver') return;
    if (this.seats.every((s) => s.gone)) {
      this.phase = 'setup';
      this.seats = [];
      this.resetMap(this.newMap());
      return;
    }
    if (this.seats[this.current].gone) {
      if (this.phase === 'placement') this.advancePlacement();
      else if (!['discard', 'gold'].includes(this.phase)) this.nextTurn();
    }
    this.afterPending();
  }

  /** A player who left can't answer: drop random cards / skip their gold picks. */
  private resolvePendingFor(i: number): void {
    if (this.phase === 'discard') {
      for (let n = this.pending[i]; n > 0; n--) {
        const r = this.randomCard(this.seats[i].hand);
        if (!r) break;
        this.seats[i].hand[r]--;
        this.bank[r]++;
      }
    }
    delete this.pending[i];
  }

  private afterPending(): void {
    if (Object.keys(this.pending).length > 0) return;
    if (this.phase === 'discard') this.phase = 'robber';
    else if (this.phase === 'gold') this.phase = 'main';
    if (this.seats[this.current]?.gone && (this.phase === 'robber' || this.phase === 'main')) this.nextTurn();
  }

  private resetMap(map: GeneratedMap): void {
    this.map = map;
    this.robber = map.robber;
    this.pirate = map.pirate;
    // The board's outer ring is open sea and never fogged.
    const geo = geometryFor(map.tiles);
    this.revealed = new Set(map.tiles.flatMap((_, h) => (geo.hexNeighbours[h].length < 6 ? [h] : [])));
    this.masked = null;
    this.buildings = {};
    this.routes = {};
  }

  // ---------- actions ----------

  handleAction(playerId: string, raw: GameAction): void {
    const a = raw as ElAction;
    const seat = this.seatOf(playerId);
    const mine = seat >= 0 && seat === this.current;
    const vip = this.isVip(playerId);
    let ok = false;

    switch (a.type) {
      case 'SET_TARGET':
        if (this.phase === 'setup' && vip && TARGET_VP_OPTIONS.includes(a.targetVp)) {
          this.settings.targetVp = a.targetVp;
          ok = true;
        }
        break;
      case 'SET_FEATURE':
        if (this.phase === 'setup' && vip && FEATURES.some((f) => f.id === a.id) && typeof a.on === 'boolean') {
          this.settings.features[a.id] = a.on;
          if (a.id === 'randomWorld') this.resetMap(this.newMap());
          ok = true;
        }
        break;
      case 'SET_SOUND': {
        if (!vip) break;
        const sound = { ...DEFAULT_SOUND, ...this.settings.sound };
        if (isSoundLevel(a.music)) sound.music = a.music;
        if (isSoundLevel(a.ambience)) sound.ambience = a.ambience;
        this.settings.sound = sound;
        ok = isSoundLevel(a.music) || isSoundLevel(a.ambience);
        break;
      }
      case 'NEW_MAP':
        if (this.phase === 'setup' && vip) {
          this.resetMap(this.newMap());
          ok = true;
        }
        break;
      case 'BEGIN':
        if (this.phase === 'setup' && vip) ok = this.begin();
        break;
      case 'PLAY_AGAIN':
        if (this.phase === 'gameOver' && vip) {
          this.phase = 'setup';
          this.seats = [];
          this.log = [];
          this.save = undefined;
          this.resetMap(this.newMap());
          ok = true;
        }
        break;
      case 'LOAD': {
        // Anyone holding the save may load it: after a TV restart the VIP may be someone else.
        const save = this.phase === 'setup' ? parseSave(a.save) : null;
        if (save) ok = this.restore(save);
        break;
      }
      case 'CLAIM_SEAT': {
        const pick = this.seats[a.seat];
        if (this.phase !== 'claim' || !Number.isInteger(a.seat) || !pick || pick.gone || pick.playerId) break;
        for (const s of this.seats) if (s.playerId === playerId) s.playerId = '';
        pick.playerId = playerId;
        pick.name = this.ctx.players().find((p) => p.id === playerId)?.name ?? pick.name;
        if (this.seats.every((s) => s.gone || s.playerId)) this.resume();
        ok = true;
        break;
      }
      case 'RESUME':
        if (this.phase === 'claim' && vip && this.seats.filter((s) => s.playerId).length >= 2) {
          for (const s of this.seats) if (!s.playerId) s.gone = true;
          this.resume();
          ok = true;
        }
        break;
      case 'CANCEL_LOAD':
        if (this.phase === 'claim' && vip) {
          this.phase = 'setup';
          this.seats = [];
          this.log = [];
          this.save = undefined;
          this.resetMap(this.newMap());
          ok = true;
        }
        break;
      case 'PLACE_SETTLEMENT':
        if (mine && !this.placement?.auto && Number.isInteger(a.v)) ok = this.placeSettlement(seat, a.v);
        break;
      case 'PLACE_ROUTE':
        if (mine && Number.isInteger(a.e) && typeof a.ship === 'boolean') ok = this.placeRoute(seat, a.e, a.ship);
        break;
      case 'BUILD_CITY':
        if (mine && this.phase === 'main' && Number.isInteger(a.v) && canBuildCity(this.view(), seat, a.v) && this.seats[seat].left.cities > 0 && this.pay(seat, 'city')) {
          this.buildings[a.v] = { seat, city: true };
          this.seats[seat].left.cities--;
          this.seats[seat].left.settlements++;
          this.addLog({ k: 'build', seat, piece: 'city', at: a.v });
          this.ctx.sound('build');
          ok = true;
        }
        break;
      case 'BUILD_METROPOLIS': {
        const s = this.seats[seat];
        if (!this.settings.features.metropolis || !mine || this.phase !== 'main' || !Number.isInteger(a.v)) break;
        if (!canBuildMetropolis(this.view(), seat, a.v) || s.left.metropolises <= 0 || !this.pay(seat, 'metropolis')) break;
        this.buildings[a.v] = { seat, city: true, metro: true };
        s.left.metropolises--;
        s.left.cities++;
        this.addLog({ k: 'build', seat, piece: 'metropolis', at: a.v });
        this.ctx.sound('build');
        ok = true;
        break;
      }
      case 'ROLL':
        if (mine && this.phase === 'roll') ok = this.roll(seat);
        break;
      case 'DISCARD':
        if (this.phase === 'discard' && seat >= 0 && this.pending[seat]) ok = this.discard(seat, cleanHand(a.hand));
        break;
      case 'MOVE_ROBBER':
        if (mine && this.phase === 'robber' && Number.isInteger(a.hex) && canMoveRobberTo(this.view(), a.hex)) ok = this.moveRobber(seat, a.hex);
        break;
      case 'STEAL':
        if (mine && this.phase === 'steal' && this.victims.includes(a.seat)) {
          this.steal(seat, a.seat);
          this.phase = this.afterRobber;
          ok = true;
        }
        break;
      case 'PICK_GOLD':
        if (this.phase === 'gold' && seat >= 0 && this.pending[seat]) ok = this.pickGold(seat, cleanHand(a.hand));
        break;
      case 'BUY_DEV':
        if (mine && this.phase === 'main' && this.deck.length > 0 && this.pay(seat, 'dev')) {
          this.seats[seat].dev.push({ card: this.deck.pop()!, turn: this.turn });
          this.addLog({ k: 'build', seat, piece: 'dev', at: -1 });
          this.ctx.sound('card');
          ok = true;
        }
        break;
      case 'PLAY_DEV':
        if (mine) ok = this.playDev(seat, a.card, a.resources);
        break;
      case 'MOVE_SHIP':
        if (mine && this.phase === 'main' && !this.shipMoved && Number.isInteger(a.from) && Number.isInteger(a.to)) ok = this.moveShip(seat, a.from, a.to);
        break;
      case 'BANK_TRADE':
        if (mine && this.phase === 'main') ok = this.bankTrade(seat, a.give, a.get);
        break;
      case 'OFFER_TRADE': {
        const give = cleanHand(a.give);
        const get = cleanHand(a.get);
        if (!mine || this.phase !== 'main' || !give || !get || handTotal(give) === 0 || handTotal(get) === 0) break;
        if (CARDS.some((r) => give[r] > 0 && get[r] > 0) || !hasCards(this.seats[seat].hand, give)) break;
        if (!this.settings.features.fish && (give.fish || get.fish)) break;
        this.trade = { id: ++this.tradeSeq, seat, give, get, declined: [] };
        ok = true;
        break;
      }
      case 'CANCEL_TRADE':
        if (this.trade && this.trade.seat === seat) {
          this.trade = null;
          ok = true;
        }
        break;
      case 'ACCEPT_TRADE':
        ok = this.acceptTrade(seat, a.id);
        break;
      case 'DECLINE_TRADE':
        if (this.trade && this.trade.id === a.id && seat >= 0 && seat !== this.trade.seat && !this.trade.declined.includes(seat)) {
          this.trade = { ...this.trade, declined: [...this.trade.declined, seat] };
          ok = true;
        }
        break;
      case 'END_TURN':
        if (mine && this.phase === 'main') {
          this.nextTurn();
          ok = true;
        }
        break;
    }
    if (!ok) return;
    this.checkWin();
    this.ctx.update();
  }

  private begin(): boolean {
    const players = this.ctx.players().filter((p) => p.connected);
    if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) return false;
    if ((players.length > 4) !== this.large) this.resetMap(this.newMap(players.length));
    this.resetMap(this.map);
    this.gameId = randomId();
    this.save = undefined;
    this.seats = shuffle(players, this.random).map((p, i) => ({
      playerId: p.id,
      name: p.name,
      color: SEAT_COLORS[i],
      hand: emptyHand(),
      dev: [],
      knights: 0,
      left: { ...PIECE_LIMITS },
      islands: [],
      routeLength: 0,
      gone: false,
    }));
    const bankSize = this.large ? 24 : 19;
    this.bank = { timber: bankSize, clay: bankSize, wool: bankSize, grain: bankSize, ore: bankSize, fish: this.settings.features.fish ? bankSize : 0 };
    this.deck = shuffle(devDeck(this.large, !!this.settings.features.banditFriend), this.random);
    this.longest = null;
    this.army = null;
    this.friend = null;
    this.winner = null;
    this.trade = null;
    this.dice = null;
    this.pending = {};
    this.log = [];
    this.turn = 0;
    const n = this.seats.length;
    this.placementOrder = [...Array(n).keys(), ...[...Array(n).keys()].reverse()];
    this.placementStep = 0;
    this.current = this.placementOrder[0];
    this.placement = { round: 1, auto: this.settings.features.autoPlace || this.fog || undefined };
    this.phase = 'placement';
    this.ctx.sound('start');
    this.startPlan = this.placement.auto ? planStarts(this.draftView(), n, this.random) : null;
    if (this.placement.auto) this.scheduleAuto(AUTO_FIRST_MS);
    return true;
  }

  private pay(seat: number, piece: Piece): boolean {
    const cost = COSTS[piece];
    const hand = this.seats[seat].hand;
    if (!hasCards(hand, cost)) return false;
    for (const r of RESOURCES) {
      hand[r] -= cost[r] ?? 0;
      this.bank[r] += cost[r] ?? 0;
    }
    return true;
  }

  private placeSettlement(seat: number, v: number): boolean {
    const s = this.seats[seat];
    if (s.left.settlements <= 0) return false;
    if (this.phase === 'placement') {
      if (!canPlaceSettlement(this.view(), seat, v, true)) return false;
      this.revealAround(seat, [v], false);
      this.buildings[v] = { seat, city: false };
      s.left.settlements--;
      if (this.placement?.round === 2) {
        for (const h of geometryFor(this.map.tiles).vertices[v].hexes) {
          const r = TERRAIN_RESOURCE[this.map.tiles[h].terrain];
          if (r && this.bank[r] > 0) {
            s.hand[r]++;
            this.bank[r]--;
          }
        }
      }
    } else {
      if (this.phase !== 'main' || !canPlaceSettlement(this.view(), seat, v, false) || !this.pay(seat, 'settlement')) return false;
      this.buildings[v] = { seat, city: false };
      s.left.settlements--;
      this.revealAround(seat, [v]);
      for (const island of islandsAt(this.view(), v)) {
        if (s.islands.includes(island)) continue;
        s.islands.push(island);
        this.addLog({ k: 'island', seat });
      }
      this.updateLongest(); // a village can cut someone else's route
    }
    this.addLog({ k: 'build', seat, piece: 'settlement', at: v });
    this.ctx.sound('build');
    if (this.phase === 'placement') this.advancePlacement();
    return true;
  }

  private placeRoute(seat: number, e: number, ship: boolean): boolean {
    const piece: Piece = ship ? 'ship' : 'road';
    if (this.phase === 'roadBuilding') {
      if (this.freeRoutes <= 0 || !canPlaceRoute(this.view(), seat, e, ship)) return false;
    } else if (this.phase !== 'main' || !canPlaceRoute(this.view(), seat, e, ship) || !this.pay(seat, piece)) {
      return false;
    }
    this.routes[e] = { seat, ship, builtTurn: this.turn };
    this.addLog({ k: 'build', seat, piece, at: e });
    this.ctx.sound('build');
    this.revealAround(seat, geometryFor(this.map.tiles).edges[e].v);
    this.updateLongest();
    if (this.settings.features.scouting) this.scout(seat, e);
    if (this.phase === 'roadBuilding') {
      this.freeRoutes--;
      if (this.freeRoutes === 0 || !this.anyFreeRoute(seat)) {
        this.freeRoutes = 0;
        this.phase = 'main';
      }
    }
    return true;
  }

  /** Feature "scouting": sometimes a new road/ship turns up a card from a tile beside it. */
  private scout(seat: number, e: number): void {
    if (this.random() >= SCOUT_CHANCE) return;
    const fish = !!this.settings.features.fish;
    const sources = geometryFor(this.map.tiles).edges[e].hexes.filter((h) => {
      const { terrain } = this.map.tiles[h];
      if (h === this.robber || h === this.pirate) return false;
      return terrain === 'gold' || !!TERRAIN_RESOURCE[terrain] || (fish && terrain === 'sea');
    });
    if (!sources.length) return;
    const hex = sources[Math.floor(this.random() * sources.length)];
    const { terrain } = this.map.tiles[hex];
    let card: Card | undefined = terrain === 'sea' ? 'fish' : TERRAIN_RESOURCE[terrain];
    if (terrain === 'gold') {
      const left = RESOURCES.filter((r) => this.bank[r] > 0);
      card = left[Math.floor(this.random() * left.length)];
    }
    if (!card || this.bank[card] <= 0) return;
    this.bank[card]--;
    this.seats[seat].hand[card]++;
    this.addLog({ k: 'find', seat, hex, card });
  }

  private anyFreeRoute(seat: number): boolean {
    return validRoutes(this.view(), seat, false).length > 0 || validRoutes(this.view(), seat, true).length > 0;
  }

  private advancePlacement(): void {
    for (;;) {
      this.placementStep++;
      if (this.placementStep >= this.placementOrder.length) {
        this.placement = null;
        this.current = this.placementOrder[0];
        this.turn = 1;
        this.phase = 'roll';
        if (this.seats[this.current].gone) this.nextTurn();
        else this.snapshot();
        return;
      }
      this.current = this.placementOrder[this.placementStep];
      this.placement = { round: this.placementStep < this.seats.length ? 1 : 2, auto: this.placement?.auto };
      if (!this.seats[this.current].gone) return;
    }
  }

  private scheduleAuto(ms: number): void {
    clearTimeout(this.autoTimer);
    this.autoTimer = setTimeout(() => this.autoStep(), ms);
  }

  /**
   * The draft looks at the real map, even under fog, so every start is fair and touches land.
   * Under fog any land counts as the home island, as it does for players.
   */
  private draftView(): BoardView {
    if (!this.fog) return this.view();
    const tiles = this.map.tiles.map((t): Tile => ({ ...t, island: t.terrain === 'sea' ? -1 : 0 }));
    return { tiles, harbors: this.map.harbors, robber: this.robber, pirate: this.pirate, buildings: this.buildings, routes: this.routes };
  }

  /** One village of the automatic starting draft; reschedules itself until placement is over. */
  private autoStep(): void {
    if (this.phase !== 'placement' || !this.placement?.auto) return;
    const view = this.draftView();
    const planned = this.startPlan?.[this.current]?.[this.placement.round - 1];
    const v = planned !== undefined && canPlaceSettlement(view, this.current, planned, true) ? planned : autoSettlement(view, this.current, this.random);
    if (v === undefined) this.advancePlacement();
    else this.placeSettlement(this.current, v);
    this.ctx.update();
    if (this.phase === 'placement') this.scheduleAuto(AUTO_STEP_MS);
  }

  private roll(seat: number): boolean {
    const a = 1 + Math.floor(this.random() * 6);
    const b = 1 + Math.floor(this.random() * 6);
    this.dice = { values: [a, b], seq: (this.dice?.seq ?? 0) + 1 };
    this.addLog({ k: 'roll', seat, dice: [a, b] });
    this.ctx.sound('dice');
    if (a + b === 7) {
      this.pending = {};
      this.seats.forEach((s, i) => {
        const n = handTotal(s.hand);
        if (n > 7 && !s.gone) this.pending[i] = Math.floor(n / 2);
      });
      this.afterRobber = 'main';
      this.phase = Object.keys(this.pending).length ? 'discard' : 'robber';
    } else {
      this.produce(a + b);
    }
    return true;
  }

  produce(sum: number): void {
    const geo = geometryFor(this.map.tiles);
    const demand = new Map<Card, Map<number, number>>();
    const gold: Record<number, number> = {};
    this.goldFrom = {};
    this.map.tiles.forEach((tile, h) => {
      if (tile.number !== sum || h === this.robber) return;
      for (const v of geo.hexCorners[h]) {
        const b = this.buildings[v];
        if (!b || this.seats[b.seat].gone) continue;
        const amount = buildingYield(b);
        if (tile.terrain === 'gold') {
          gold[b.seat] = (gold[b.seat] ?? 0) + amount;
          this.goldFrom[b.seat] = [...(this.goldFrom[b.seat] ?? []), h];
        }
        const r = TERRAIN_RESOURCE[tile.terrain];
        if (!r) continue;
        const bySeat = demand.get(r) ?? new Map<number, number>();
        bySeat.set(b.seat, (bySeat.get(b.seat) ?? 0) + amount);
        demand.set(r, bySeat);
      }
    });
    if (this.settings.features.fish && FISH_ROLLS.includes(sum)) {
      const fish = new Map<number, number>();
      this.map.tiles.forEach((tile, h) => {
        if (tile.terrain !== 'sea' || h === this.pirate) return;
        for (const v of geo.hexCorners[h]) {
          const b = this.buildings[v];
          if (b && !this.seats[b.seat].gone) fish.set(b.seat, (fish.get(b.seat) ?? 0) + buildingYield(b));
        }
      });
      if (fish.size) demand.set('fish', fish);
    }
    const gains: Record<number, Partial<Hand>> = {};
    for (const [r, bySeat] of demand) {
      const total = [...bySeat.values()].reduce((x, y) => x + y, 0);
      // Not enough in the bank: nobody gets any, unless only one player would receive it.
      if (total > this.bank[r] && bySeat.size > 1) {
        this.addLog({ k: 'shortage', resource: r });
        continue;
      }
      for (const [seat, n] of bySeat) {
        const got = Math.min(n, this.bank[r]);
        this.bank[r] -= got;
        this.seats[seat].hand[r] += got;
        gains[seat] = { ...gains[seat], [r]: got };
      }
    }
    if (Object.keys(gains).length) this.addLog({ k: 'produce', gains });
    this.logBlocked(sum);
    const bankLeft = handTotal(this.bank) - this.bank.fish;
    this.pending = {};
    for (const [seat, n] of Object.entries(gold)) if (bankLeft > 0) this.pending[Number(seat)] = n;
    this.phase = Object.keys(this.pending).length ? 'gold' : 'main';
  }

  /** What the bandit (and, on a fishing roll, the pirate) kept from each seat, for the TV to show. */
  private logBlocked(sum: number): void {
    const geo = geometryFor(this.map.tiles);
    const fishing = this.settings.features.fish && FISH_ROLLS.includes(sum);
    const blocked: [number, Card | undefined][] = [[this.robber, this.map.tiles[this.robber]?.number === sum ? TERRAIN_RESOURCE[this.map.tiles[this.robber].terrain] : undefined]];
    if (fishing && this.pirate >= 0) blocked.push([this.pirate, 'fish']);
    for (const [hex, card] of blocked) {
      if (!card) continue;
      const lost: Record<number, Partial<Hand>> = {};
      for (const v of geo.hexCorners[hex]) {
        const b = this.buildings[v];
        if (!b || this.seats[b.seat].gone) continue;
        lost[b.seat] = { [card]: (lost[b.seat]?.[card] ?? 0) + buildingYield(b) };
      }
      if (!Object.keys(lost).length) continue;
      const friend = hex === this.robber && this.friend !== null && !this.seats[this.friend].gone ? this.friend : undefined;
      if (friend !== undefined) {
        const n = Math.min(Object.values(lost).reduce((t, h) => t + (h[card] ?? 0), 0), this.bank[card]);
        if (n <= 0) continue;
        this.bank[card] -= n;
        this.seats[friend].hand[card] += n;
      }
      this.addLog({ k: 'blocked', hex, lost, friend });
    }
  }

  private discard(seat: number, hand: Hand | null): boolean {
    const s = this.seats[seat];
    if (!hand || handTotal(hand) !== this.pending[seat] || !hasCards(s.hand, hand)) return false;
    for (const r of CARDS) {
      s.hand[r] -= hand[r];
      this.bank[r] += hand[r];
    }
    this.addLog({ k: 'discard', seat, count: handTotal(hand) });
    delete this.pending[seat];
    this.afterPending();
    return true;
  }

  private pickGold(seat: number, hand: Hand | null): boolean {
    const want = Math.min(this.pending[seat], handTotal(this.bank) - this.bank.fish);
    if (!hand || hand.fish || handTotal(hand) !== want || !hasCards(this.bank, hand)) return false;
    for (const r of RESOURCES) {
      this.seats[seat].hand[r] += hand[r];
      this.bank[r] -= hand[r];
    }
    this.addLog({ k: 'gold', seat, got: hand, hexes: [...new Set(this.goldFrom[seat] ?? [])] });
    delete this.pending[seat];
    this.afterPending();
    return true;
  }

  private moveRobber(seat: number, hex: number): boolean {
    const pirate = this.map.tiles[hex].terrain === 'sea';
    if (pirate) this.pirate = hex;
    else {
      this.robber = hex;
      this.friend = null;
    }
    this.addLog({ k: 'robber', seat, pirate, hex });
    this.ctx.sound('threat');
    const victims = victimsAt(this.view(), hex, seat).filter((v) => handTotal(this.seats[v].hand) > 0 && !this.seats[v].gone);
    if (victims.length === 1) this.steal(seat, victims[0]);
    if (victims.length > 1) {
      this.victims = victims;
      this.phase = 'steal';
    } else {
      this.phase = this.afterRobber;
    }
    return true;
  }

  private randomCard(hand: Hand): Card | null {
    const total = handTotal(hand);
    if (total === 0) return null;
    let pick = Math.floor(this.random() * total);
    for (const r of CARDS) {
      if (pick < hand[r]) return r;
      pick -= hand[r];
    }
    return null;
  }

  private steal(thief: number, from: number): void {
    const r = this.randomCard(this.seats[from].hand);
    this.victims = [];
    if (!r) return;
    this.seats[from].hand[r]--;
    this.seats[thief].hand[r]++;
    this.addLog({ k: 'steal', seat: thief, from });
    this.ctx.sound('laugh');
  }

  private playDev(seat: number, card: unknown, resources: unknown): boolean {
    const s = this.seats[seat];
    if (this.devPlayed || !['knight', 'roads', 'plenty', 'monopoly', 'friend'].includes(card as string)) return false;
    if (!(this.phase === 'main' || (this.phase === 'roll' && (card === 'knight' || card === 'friend')))) return false;
    const idx = s.dev.findIndex((d) => d.card === card && d.turn < this.turn);
    if (idx < 0) return false;
    const picks = Array.isArray(resources) ? resources : [];
    if (card === 'plenty') {
      if (picks.length !== 2 || !picks.every(isResource)) return false;
      const need = emptyHand();
      for (const r of picks) need[r]++;
      if (!hasCards(this.bank, need)) return false;
      for (const r of picks) {
        this.bank[r]--;
        s.hand[r]++;
      }
    }
    if (card === 'monopoly' && (picks.length !== 1 || !isResource(picks[0]))) return false;
    if (card === 'roads' && !this.anyFreeRoute(seat)) return false;

    s.dev.splice(idx, 1);
    this.devPlayed = true;
    this.addLog({ k: 'dev', seat, card: card as Exclude<DevCard, 'vp'> });
    if (card === 'knight') {
      s.knights++;
      if (s.knights >= 3 && (this.army === null || s.knights > this.seats[this.army].knights) && this.army !== seat) {
        this.army = seat;
        this.addLog({ k: 'army', seat });
      }
      this.afterRobber = this.phase as 'roll' | 'main';
      this.phase = 'robber';
    } else if (card === 'friend') {
      this.friend = seat;
    } else if (card === 'roads') {
      this.freeRoutes = 2;
      this.phase = 'roadBuilding';
    } else if (card === 'monopoly') {
      const r = picks[0] as Resource;
      let count = 0;
      this.seats.forEach((o, i) => {
        if (i === seat) return;
        count += o.hand[r];
        o.hand[r] = 0;
      });
      s.hand[r] += count;
      this.addLog({ k: 'monopoly', seat, resource: r, count });
    }
    this.ctx.sound('select');
    return true;
  }

  private moveShip(seat: number, from: number, to: number): boolean {
    const view = this.view();
    if (!movableShips(view, seat, this.turn).includes(from) || !canPlaceRoute(view, seat, to, true, { ignore: from })) return false;
    this.routes[to] = this.routes[from];
    delete this.routes[from];
    this.shipMoved = true;
    this.updateLongest();
    this.addLog({ k: 'moveShip', seat, at: to });
    this.ctx.sound('build');
    this.revealAround(seat, geometryFor(this.map.tiles).edges[to].v);
    return true;
  }

  /** Fog: uncover every tile touching these corners. */
  private revealAround(seat: number, vertices: readonly number[], reward = true): void {
    if (!this.fog) return;
    const geo = geometryFor(this.map.tiles);
    this.reveal(seat, vertices.flatMap((v) => geo.vertices[v].hexes), reward);
  }

  /** Lifts the fog from hexes; each newly found resource tile pays 1 card (if the bank has it). */
  private reveal(seat: number, hexes: readonly number[], reward: boolean): void {
    const fresh = [...new Set(hexes)].filter((h) => !this.revealed.has(h));
    if (!fresh.length) return;
    const got: Partial<Hand> = {};
    for (const h of fresh) {
      this.revealed.add(h);
      const r = TERRAIN_RESOURCE[this.map.tiles[h].terrain];
      if (reward && r && this.bank[r] > 0 && this.random() < DISCOVER_CHANCE) {
        this.bank[r]--;
        this.seats[seat].hand[r]++;
        got[r] = (got[r] ?? 0) + 1;
      }
    }
    this.addLog({ k: 'discover', seat, hexes: fresh, got });
  }

  private bankTrade(seat: number, give: unknown, get: unknown): boolean {
    if (!isCard(give) || !isResource(get) || give === get) return false;
    const rate = tradeRates(this.view(), seat)[give];
    const hand = this.seats[seat].hand;
    if (hand[give] < rate || this.bank[get] <= 0) return false;
    hand[give] -= rate;
    this.bank[give] += rate;
    hand[get]++;
    this.bank[get]--;
    this.addLog({ k: 'trade', seat, with: 'bank', give: { [give]: rate }, get: { [get]: 1 } });
    return true;
  }

  private acceptTrade(seat: number, id: unknown): boolean {
    const t = this.trade;
    if (!t || t.id !== id || seat < 0 || seat === t.seat || this.phase !== 'main') return false;
    const a = this.seats[t.seat].hand;
    const b = this.seats[seat].hand;
    if (!hasCards(a, t.give) || !hasCards(b, t.get)) return false;
    for (const r of CARDS) {
      a[r] += t.get[r] - t.give[r];
      b[r] += t.give[r] - t.get[r];
    }
    this.addLog({ k: 'trade', seat: t.seat, with: seat, give: t.give, get: t.get });
    this.trade = null;
    return true;
  }

  private updateLongest(): void {
    const view = this.view();
    const lengths = this.seats.map((_, i) => longestRoute(view, i));
    lengths.forEach((l, i) => (this.seats[i].routeLength = l));
    const max = Math.max(...lengths);
    const holder = this.longest;
    let next: number | null;
    if (holder !== null && lengths[holder] === max && max >= 5) next = holder;
    else {
      const leaders = lengths.flatMap((l, i) => (l === max ? [i] : []));
      next = max >= 5 && leaders.length === 1 ? leaders[0] : null;
    }
    if (next !== holder) {
      this.longest = next;
      this.addLog({ k: 'longest', seat: next });
    }
  }

  private nextTurn(): void {
    this.trade = null;
    this.devPlayed = false;
    this.shipMoved = false;
    this.freeRoutes = 0;
    this.victims = [];
    this.pending = {};
    for (let i = 1; i <= this.seats.length; i++) {
      const next = (this.current + i) % this.seats.length;
      if (!this.seats[next].gone) {
        this.current = next;
        break;
      }
    }
    this.turn++;
    this.phase = 'roll';
    this.snapshot();
  }

  // ---------- save / load ----------

  /** Taken at the start of every turn, so a loaded game always continues with a roll. */
  private snapshot(): void {
    this.save = {
      v: 1,
      id: this.gameId,
      savedAt: this.ctx.now(),
      settings: structuredClone(this.settings),
      map: { tiles: this.map.tiles, harbors: this.map.harbors },
      revealed: [...this.revealed],
      robber: this.robber,
      pirate: this.pirate,
      buildings: structuredClone(this.buildings),
      routes: structuredClone(this.routes),
      seats: this.seats.map((seat) => {
        const s: Partial<Seat> = structuredClone(seat);
        delete s.playerId;
        return s as ElSave['seats'][number];
      }),
      current: this.current,
      turn: this.turn,
      longest: this.longest,
      army: this.army,
      friend: this.friend,
      bank: { ...this.bank },
      deck: [...this.deck],
      log: this.log,
      seq: this.seq,
    };
  }

  /** Puts a saved game on the board; players then claim their old seats. */
  private restore(s: ElSave): boolean {
    clearTimeout(this.autoTimer);
    this.gameId = s.id;
    // The volume comes back with the game; saves from before it existed keep the current one.
    const sound = s.settings.sound && isSoundLevel(s.settings.sound.music) && isSoundLevel(s.settings.sound.ambience) ? s.settings.sound : this.settings.sound;
    this.settings = { ...s.settings, sound: { ...DEFAULT_SOUND, ...sound } };
    this.map = { tiles: s.map.tiles, harbors: s.map.harbors, robber: s.robber, pirate: s.pirate };
    this.robber = s.robber;
    this.pirate = s.pirate;
    this.revealed = new Set(s.revealed);
    this.masked = null;
    this.buildings = s.buildings;
    this.routes = s.routes;
    this.seats = s.seats.map((seat) => ({ ...seat, playerId: '' }));
    this.current = s.current;
    this.turn = s.turn;
    this.longest = s.longest;
    this.army = s.army;
    this.friend = s.friend ?? null;
    this.bank = s.bank;
    this.deck = s.deck;
    this.log = s.log;
    this.seq = s.seq;
    this.dice = null;
    this.placement = null;
    this.pending = {};
    this.victims = [];
    this.freeRoutes = 0;
    this.devPlayed = false;
    this.shipMoved = false;
    this.trade = null;
    this.winner = null;
    this.save = s;
    this.phase = 'claim';
    return true;
  }

  private resume(): void {
    this.phase = 'roll';
    if (this.seats[this.current].gone) this.nextTurn();
    this.ctx.sound('start');
  }

  /** You can only win on your own turn. */
  private checkWin(): void {
    if (['setup', 'placement', 'claim', 'gameOver'].includes(this.phase)) return;
    if (this.totalVp(this.current) < this.settings.targetVp) return;
    this.winner = this.current;
    this.phase = 'gameOver';
    this.save = null;
    this.trade = null;
    this.addLog({ k: 'win', seat: this.current });
    this.ctx.sound('win');
  }

}

export function createHost(ctx: GameHostContext): GameHost {
  return new EverlandsHost(ctx);
}
