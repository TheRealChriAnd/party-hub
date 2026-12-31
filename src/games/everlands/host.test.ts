import { describe, expect, it, vi } from 'vitest';
import type { PlayerInfo } from '../../core/protocol';
import type { GameHostContext } from '../types';
import { buildGeometry, type HexCoord } from './hex';
import { EverlandsHost } from './host';
import { generateMap } from './maps';
import {
  TERRAIN_RESOURCE, canMoveRobberTo, geometryFor, handTotal, isVillageCorner, longestRoute, movableShips, planStarts, spotValue, tradeRates, validRoutes, validSettlements,
  type ElAction, type ElPrivateState, type Hand, type Resource,
} from './rules';

function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexagon(radius: number): HexCoord[] {
  const out: HexCoord[] = [];
  for (let q = -radius; q <= radius; q++) {
    for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) out.push({ q, r });
  }
  return out;
}

function setup(count = 3, seed = 1) {
  const players: PlayerInfo[] = Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `P${i}`, connected: true, isVip: i === 0, colorIdx: i }));
  const ctx: GameHostContext = { players: () => players, update: () => {}, sound: () => {}, now: () => 0 };
  const rng = { next: seeded(seed) };
  const host = new EverlandsHost(ctx, () => rng.next());
  // Tests start from the base rules and switch on the features they cover.
  for (const id of Object.keys(host.settings.features)) host.settings.features[id] = false;
  const pub = () => host.getPublicState();
  const priv = (seat: number) => host.getPrivateState(host.seats[seat].playerId) as ElPrivateState;
  const act = (seat: number, a: ElAction) => host.handleAction(host.seats[seat].playerId, a);
  return { host, players, pub, priv, act, rng };
}

/** Plays both placement rounds with the first valid spots. */
function placeAll(g: ReturnType<typeof setup>) {
  begin(g);
  while (g.pub().phase === 'placement') {
    const s = g.pub();
    g.act(s.current, { type: 'PLACE_SETTLEMENT', v: validSettlements(g.host.view(), s.current, true)[0] });
  }
}

function begin(g: ReturnType<typeof setup>) {
  g.host.handleAction('p0', { type: 'BEGIN' });
}

const hand = (h: Partial<Hand>): Hand => ({ timber: 0, clay: 0, wool: 0, grain: 0, ore: 0, fish: 0, ...h });

describe('hex geometry', () => {
  it('a 19-hex island has 54 corners and 72 sides', () => {
    const g = buildGeometry(hexagon(2));
    expect(g.vertices).toHaveLength(54);
    expect(g.edges).toHaveLength(72);
    expect(g.vertices.every((v) => v.neighbours.length >= 2 && v.neighbours.length <= 3)).toBe(true);
  });
});

describe('map generation', () => {
  it.each([[4, 19, 47, 8, 9], [6, 30, 73, 13, 11]])('%i players: home %i, islands %i in %i groups, %i harbors', (players, home, outer, groups, harborCount) => {
    for (let seed = 1; seed <= 20; seed++) {
      const map = generateMap(players, seeded(seed));
      const land = map.tiles.filter((t) => t.terrain !== 'sea');
      expect(land.filter((t) => t.island === 0)).toHaveLength(home);
      expect(land.filter((t) => t.island > 0)).toHaveLength(outer);
      expect(new Set(land.map((t) => t.island)).size).toBe(groups + 1);
      expect(map.tiles[map.robber].terrain).toBe('desert');
      expect(map.tiles[map.pirate].terrain).toBe('sea');

      const geo = buildGeometry(map.tiles);
      const hot = (i: number) => map.tiles[i].number === 6 || map.tiles[i].number === 8;
      expect(map.tiles.some((_, i) => hot(i) && geo.hexNeighbours[i].some(hot))).toBe(false);

      expect(map.harbors).toHaveLength(harborCount);
      const harborVertices = map.harbors.flatMap((h) => geo.edges[h.edge].v);
      expect(new Set(harborVertices).size).toBe(harborVertices.length);
    }
  });

  it.each([[4, 12, 10], [6, 15, 13]])('%i players: %i×%i whole tiles plus a sea ring cut by the screen edge, in both world types', (players, cols, rows) => {
    for (const scattered of [false, true]) {
      const { tiles } = generateMap(players, seeded(3), { scattered });
      expect(tiles).toHaveLength((cols + 2) * (rows + 2));
      const rim = buildGeometry(tiles).hexNeighbours.flatMap((n, i) => (n.length < 6 ? [i] : []));
      expect(rim.length).toBe(2 * (cols + 2) + 2 * (rows + 2) - 4);
      expect(rim.every((i) => tiles[i].terrain === 'sea')).toBe(true);
    }
  });

  it('only corners touching a whole tile can be played; the cut-off ring still borders them', () => {
    const g = setup(3, 5);
    placeAll(g);
    g.host.phase = 'main';
    const seat = g.host.current;
    const geo = geometryFor(g.host.map.tiles);
    const ring = (h: number) => geo.hexNeighbours[h].length < 6;
    const open = (v: number) => geo.vertices[v].hexes.some((h) => !ring(h));
    // A village corner on the ring's inner edge, with an edge leading out of view.
    const v = geo.vertices.findIndex((x, i) => isVillageCorner(x) && open(i) && x.hexes.some(ring) && x.neighbours.some((n) => !open(n)));
    g.host.buildings[v] = { seat, city: false };
    const ships = validRoutes(g.host.view(), seat, true);
    for (const e of geo.vertices[v].edges) {
      expect(ships.includes(e)).toBe(geo.edges[e].v.every(open) && geo.edges[e].hexes.some((h) => g.host.map.tiles[h].terrain === 'sea'));
    }
    expect(geo.vertices[v].edges.some((e) => !geo.edges[e].v.every(open))).toBe(true);
    expect(validSettlements(g.host.view(), seat, true).every(open)).toBe(true);
  });
});

describe('Everlands host', () => {
  it('lets only the VIP set the TV volume, within 0–4, during the game too', () => {
    const g = setup(3);
    begin(g);
    g.host.handleAction('p1', { type: 'SET_SOUND', music: 0 });
    g.host.handleAction('p0', { type: 'SET_SOUND', ambience: 9 });
    expect(g.pub().settings.sound).toEqual({ music: 2, ambience: 2 });
    g.host.handleAction('p0', { type: 'SET_SOUND', music: 0, ambience: 4 });
    expect(g.pub().settings.sound).toEqual({ music: 0, ambience: 4 });
  });

  it('places villages only, in snake order, and pays out for the second village', () => {
    const g = setup(3);
    begin(g);
    const order: number[] = [];
    while (g.pub().phase === 'placement') {
      const s = g.pub();
      order.push(s.current);
      const v = validSettlements(g.host.view(), s.current, true)[0];
      g.act(s.current, { type: 'PLACE_SETTLEMENT', v });
      // No starting roads: a road next to the new village is refused.
      const edge = geometryFor(g.pub().tiles).vertices[v].edges[0];
      g.act(s.current, { type: 'PLACE_ROUTE', e: edge, ship: false });
      expect(g.pub().routes[edge]).toBeUndefined();
    }
    expect(Object.keys(g.pub().routes)).toHaveLength(0);
    expect(order).toEqual([0, 1, 2, 2, 1, 0]);
    expect(g.pub().phase).toBe('roll');
    expect(g.pub().current).toBe(0);
    const cards = g.pub().seats.map((s) => s.cards);
    expect(cards.reduce((a, b) => a + b)).toBeGreaterThan(0);
    // Distance rule: no two villages next to each other.
    const geo = geometryFor(g.pub().tiles);
    for (const v of Object.keys(g.pub().buildings).map(Number)) {
      expect(geo.vertices[v].neighbours.some((n) => g.pub().buildings[n])).toBe(false);
    }
  });

  it('villages use every other corner, so each harbor has exactly one', () => {
    const g = setup(4);
    begin(g);
    const view = g.host.view();
    const geo = geometryFor(view.tiles);
    const spots = validSettlements(view, 0, true);
    expect(spots.length).toBeGreaterThan(0);
    expect(spots.every((v) => isVillageCorner(geo.vertices[v]))).toBe(true);
    // Corners next to each other are never both village corners: paths between villages have even length.
    expect(geo.edges.every((e) => e.v.filter((v) => isVillageCorner(geo.vertices[v])).length === 1)).toBe(true);
    const other = geo.edges[geo.vertices[spots[0]].edges[0]].v.find((v) => v !== spots[0])!;
    expect(validSettlements(view, 0, true)).not.toContain(other);
  });

  it('only the current player may act, and only after rolling', () => {
    const g = setup(3);
    placeAll(g);
    g.act(1, { type: 'ROLL' });
    expect(g.pub().dice).toBeNull();
    g.act(0, { type: 'END_TURN' });
    expect(g.pub().current).toBe(0);
  });

  it('shares out production, but nobody gets a resource the bank cannot cover', () => {
    const g = setup(3);
    placeAll(g);
    const h = g.host;
    const geo = geometryFor(h.map.tiles);
    const forest = h.map.tiles.findIndex((t) => t.terrain === 'forest' && t.island === 0);
    h.robber = h.map.tiles.findIndex((t) => t.terrain === 'desert');
    h.buildings = {};
    const [v1, , v3] = geo.hexCorners[forest];
    h.buildings[v1] = { seat: 0, city: true };
    h.buildings[v3] = { seat: 1, city: false };
    for (const s of h.seats) s.hand = hand({});
    h.bank.timber = 3;
    h.produce(h.map.tiles[forest].number!);
    expect(h.seats[0].hand.timber).toBe(2);
    expect(h.seats[1].hand.timber).toBe(1);

    h.bank.timber = 2;
    h.produce(h.map.tiles[forest].number!);
    expect(h.seats[0].hand.timber).toBe(2);
    expect(g.pub().log.at(-1)).toMatchObject({ k: 'shortage', resource: 'timber' });

    // The bandit keeps the forest's cards, and the log says from whom so the TV can show it.
    h.bank.timber = 10;
    h.robber = forest;
    h.produce(h.map.tiles[forest].number!);
    expect(h.seats[0].hand.timber).toBe(2);
    expect(g.pub().log.at(-1)).toMatchObject({ k: 'blocked', hex: forest, lost: { 0: { timber: 2 }, 1: { timber: 1 } } });
  });

  it('a wildland pick is logged with the tile it came from', () => {
    const g = setup(3);
    placeAll(g);
    const h = g.host;
    const geo = geometryFor(h.map.tiles);
    const gold = h.map.tiles.findIndex((t, x) => t.terrain === 'gold' && x !== h.robber);
    h.buildings = { [geo.hexCorners[gold][0]]: { seat: 1, city: false } };
    h.produce(h.map.tiles[gold].number!);
    expect(g.pub().phase).toBe('gold');
    expect(g.pub().pending).toEqual({ 1: 1 });
    g.act(1, { type: 'PICK_GOLD', hand: { ore: 1 } });
    expect(g.pub().log.at(-1)).toMatchObject({ k: 'gold', seat: 1, got: { ore: 1 }, hexes: [gold] });
    expect(g.pub().phase).toBe('main');
  });

  it('the pirate on the sea tile of a harbor closes it', () => {
    const g = setup(3);
    placeAll(g);
    const h = g.host;
    const geo = geometryFor(h.map.tiles);
    const harbor = h.map.harbors.find((x) => x.type !== 'any')!;
    h.buildings = { [geo.edges[harbor.edge].v[0]]: { seat: 0, city: false } };
    expect(tradeRates(h.view(), 0)[harbor.type as Resource]).toBe(2);
    h.pirate = geo.edges[harbor.edge].hexes.find((x) => h.map.tiles[x].terrain === 'sea')!;
    expect(tradeRates(h.view(), 0)[harbor.type as Resource]).toBe(4);
  });

  it('a 7 makes big hands discard half, then the bandit moves and steals', () => {
    const g = setup(3, 3);
    placeAll(g);
    const h = g.host;
    h.seats[1].hand = hand({ timber: 5, ore: 4 });
    h.seats[0].hand = hand({});
    const rolls = [0.5, 0.4]; // 4 + 3 = 7
    g.rng.next = () => rolls.shift() ?? 0;
    g.act(0, { type: 'ROLL' });
    expect(g.pub().phase).toBe('discard');
    expect(g.pub().pending).toEqual({ 1: 4 });
    g.act(1, { type: 'DISCARD', hand: { timber: 3 } });
    expect(g.pub().phase).toBe('discard');
    g.act(1, { type: 'DISCARD', hand: { timber: 2, ore: 2 } });
    expect(handTotal(h.seats[1].hand)).toBe(5);
    expect(g.pub().phase).toBe('robber');

    const target = Object.entries(h.buildings).find(([, b]) => b.seat === 1)![0];
    const hex = geometryFor(h.map.tiles).vertices[Number(target)].hexes.find((x) => h.map.tiles[x].terrain !== 'sea' && x !== h.robber)!;
    g.act(0, { type: 'MOVE_ROBBER', hex });
    expect(h.robber).toBe(hex);
    expect(['steal', 'main']).toContain(g.pub().phase);
    if (g.pub().phase === 'steal') g.act(0, { type: 'STEAL', seat: 1 });
    expect(handTotal(h.seats[0].hand)).toBe(1);
    expect(g.pub().phase).toBe('main');
  });

  it('the pirate steals from a village on its coast', () => {
    const g = setup(3, 3);
    begin(g);
    const h = g.host;
    const geo = geometryFor(h.map.tiles);
    const v = validSettlements(h.view(), 1, true).find((x) => geo.vertices[x].hexes.some((t) => canMoveRobberTo(h.view(), t) && h.map.tiles[t].terrain === 'sea'))!;
    const sea = geo.vertices[v].hexes.find((t) => canMoveRobberTo(h.view(), t) && h.map.tiles[t].terrain === 'sea')!;
    h.buildings[v] = { seat: 1, city: false };
    h.seats[1].hand = hand({ ore: 1 });
    h.seats[0].hand = hand({});
    h.phase = 'robber';
    h.current = 0;
    g.act(0, { type: 'MOVE_ROBBER', hex: sea });
    expect(h.pirate).toBe(sea);
    expect(h.seats[0].hand).toEqual(hand({ ore: 1 }));
  });

  it('longest route needs 5 pieces and is cut by an opponent village', () => {
    const g = setup(3);
    begin(g);
    const h = g.host;
    h.phase = 'main';
    const geo = geometryFor(h.map.tiles);
    // Walk a straight-ish path of 6 land edges from a home-island vertex.
    const start = validSettlements(h.view(), 0, true)[0];
    h.buildings[start] = { seat: 0, city: false };
    const path: number[] = [];
    let at = start;
    const seen = new Set([start]);
    while (path.length < 6) {
      const e = geo.vertices[at].edges.find((x) => !path.includes(x) && geo.edges[x].hexes.some((t) => h.map.tiles[t].terrain !== 'sea') && !seen.has(geo.edges[x].v.find((v) => v !== at)!))!;
      path.push(e);
      at = geo.edges[e].v.find((v) => v !== at)!;
      seen.add(at);
    }
    path.forEach((e) => (h.routes[e] = { seat: 0, ship: false, builtTurn: 0 }));
    expect(longestRoute(h.view(), 0)).toBe(6);
    const middle = geo.edges[path[2]].v.find((v) => geo.edges[path[3]].v.includes(v))!;
    h.buildings[middle] = { seat: 1, city: false };
    expect(longestRoute(h.view(), 0)).toBe(3);
  });

  it('ships and roads join anywhere and ships move only from an open end', () => {

    const g = setup(3);
    begin(g);
    const h = g.host;
    const geo = geometryFor(h.map.tiles);
    const coastal = geo.vertices.findIndex((v, i) =>
      v.hexes.length === 3 && v.hexes.some((t) => h.map.tiles[t].island === 0) && v.hexes.some((t) => h.map.tiles[t].terrain === 'sea') && validSettlements(h.view(), 0, true).includes(i));
    h.buildings[coastal] = { seat: 0, city: false };
    const ships = validRoutes(h.view(), 0, true);
    expect(ships.length).toBeGreaterThan(0);
    // A ship along the coast, so a road can go on from its far end.
    const ship = ships.find((e) => {
      const far = geo.edges[e].v.find((v) => v !== coastal)!;
      return geo.vertices[far].edges.some((x) => x !== e && geo.edges[x].hexes.some((t) => h.map.tiles[t].terrain !== 'sea'));
    })!;
    h.routes[ship] = { seat: 0, ship: true, builtTurn: 1 };
    h.turn = 1;
    expect(movableShips(h.view(), 0, 1)).toEqual([]); // built this turn
    h.turn = 2;
    expect(movableShips(h.view(), 0, 2)).toEqual([ship]);
    // A road continues from the far end of the ship, which then no longer has an open end.
    const far = geo.edges[ship].v.find((v) => v !== coastal)!;
    const road = geo.vertices[far].edges.find((e) => e !== ship && validRoutes(h.view(), 0, false).includes(e));
    expect(road).toBeDefined();
    h.routes[road!] = { seat: 0, ship: false, builtTurn: 1 };
    expect(movableShips(h.view(), 0, 2)).toEqual([]);
  });

  it('player trades swap cards when another player accepts', () => {
    const g = setup(3);
    placeAll(g);
    const h = g.host;
    h.phase = 'main';
    h.seats[0].hand = hand({ ore: 2 });
    h.seats[1].hand = hand({ wool: 1 });
    h.seats[2].hand = hand({});
    g.act(0, { type: 'OFFER_TRADE', give: { ore: 2 }, get: { wool: 1 } });
    const id = g.pub().trade!.id;
    g.act(2, { type: 'ACCEPT_TRADE', id }); // has no wool
    expect(g.pub().trade).not.toBeNull();
    g.act(1, { type: 'ACCEPT_TRADE', id });
    expect(g.pub().trade).toBeNull();
    expect(h.seats[0].hand).toEqual(hand({ wool: 1 }));
    expect(h.seats[1].hand).toEqual(hand({ ore: 2 }));
  });

  it('wins only on your own turn, counting hidden victory cards', () => {
    const g = setup(3);
    placeAll(g);
    const h = g.host;
    h.phase = 'main';
    h.settings.targetVp = 4;
    h.seats[1].dev.push({ card: 'vp', turn: 0 }, { card: 'vp', turn: 0 });
    g.act(0, { type: 'END_TURN' });
    expect(g.pub().current).toBe(1);
    expect(g.pub().phase).toBe('gameOver');
    expect(g.pub().winner).toBe(1);
    expect(g.pub().seats[1].vp).toBe(4);
  });

  it('a player leaving skips their turns', () => {
    const g = setup(3);
    placeAll(g);
    g.act(0, { type: 'ROLL' });
    const leaving = g.host.seats[1].playerId;
    g.players.splice(g.players.findIndex((p) => p.id === leaving), 1);
    g.host.onPlayersChanged();
    while (g.pub().phase !== 'main') {
      const s = g.pub();
      if (s.phase === 'discard') for (const seat of Object.keys(s.pending)) g.act(Number(seat), { type: 'DISCARD', hand: g.priv(Number(seat)).hand });
      else if (s.phase === 'robber') g.act(0, { type: 'MOVE_ROBBER', hex: s.tiles.findIndex((t, i) => t.terrain !== 'sea' && i !== s.robber) });
      else if (s.phase === 'steal') g.act(0, { type: 'STEAL', seat: s.victims[0] });
      else if (s.phase === 'gold') for (const seat of Object.keys(s.pending)) g.act(Number(seat), { type: 'PICK_GOLD', hand: { ore: s.pending[Number(seat)] } });
    }
    g.act(0, { type: 'END_TURN' });
    expect(g.pub().current).toBe(2);
  });
});

describe('feature: autoPlace', () => {
  it('drafts two villages per seat, then starts the first turn', () => {
    vi.useFakeTimers();
    try {
      const g = setup(4, 7);
      g.host.handleAction('p0', { type: 'SET_FEATURE', id: 'autoPlace', on: true });
      begin(g);
      const s = g.pub();
      expect(s.placement?.auto).toBe(true);
      const v = validSettlements(g.host.view(), s.current, true)[0];
      g.act(s.current, { type: 'PLACE_SETTLEMENT', v });
      expect(Object.keys(g.pub().buildings)).toHaveLength(0);

      vi.runAllTimers();
      const done = g.pub();
      expect(done.phase).toBe('roll');
      expect(done.placement).toBeNull();
      for (let seat = 0; seat < 4; seat++) {
        expect(Object.values(done.buildings).filter((b) => b.seat === seat)).toHaveLength(2);
        expect(handTotal(g.priv(seat).hand)).toBeGreaterThan(0);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([[4, false], [4, true], [6, true]])('%i players (random world %s): each pair is close, apart from others, and evenly valued', (players, scattered) => {
    for (let seed = 1; seed <= 8; seed++) {
      const map = generateMap(players, seeded(seed), { scattered });
      const view = { tiles: map.tiles, harbors: map.harbors, robber: map.robber, pirate: map.pirate, buildings: {}, routes: {} };
      const plan = planStarts(view, players, seeded(seed))!;
      expect(plan).toHaveLength(players);
      const geo = geometryFor(map.tiles);
      const hexesOf = (v: number) => geo.vertices[v].hexes;
      const values = plan.map(([a, b]) => spotValue(view, a) + spotValue(view, b));
      for (const [a, b] of plan) {
        expect(validSettlements(view, 0, true)).toEqual(expect.arrayContaining([a, b]));
        expect(geo.vertices[a].neighbours).not.toContain(b);
        let ring = new Set([a]);
        for (let step = 0; step < 4; step++) ring = new Set([...ring, ...[...ring].flatMap((v) => geo.vertices[v].neighbours)]);
        expect(ring.has(b)).toBe(true);
      }
      const all = plan.flat();
      // The fixed map's home island is too small for four separate starts; the random world has room.
      if (scattered) {
        plan.forEach(([a, b], i) => {
          const others = plan.filter((_, j) => j !== i).flat();
          for (const c of [a, b]) expect(others.some((o) => hexesOf(o).some((h) => hexesOf(c).includes(h)))).toBe(false);
        });
      }
      expect(new Set(all).size).toBe(all.length);
      expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(6);
    }
  });
});

describe('feature: fog', () => {
  it('hides the map, drafts a fair start on land, and pays for discoveries', () => {
    vi.useFakeTimers();
    const g = setup(3, 11);
    g.host.handleAction('p0', { type: 'SET_FEATURE', id: 'fog', on: true });
    const rim = (h: number) => buildGeometry(g.pub().tiles).hexNeighbours[h].length < 6;
    expect(g.pub().tiles.every((t, h) => (rim(h) ? t.terrain === 'sea' : t.terrain === 'fog' && t.number === null))).toBe(true);
    expect(g.pub().robber).toBe(-1);
    begin(g);
    expect(g.pub().placement?.auto).toBe(true);
    vi.runAllTimers();
    vi.useRealTimers();

    const s = g.pub();
    expect(s.phase).toBe('roll');
    const geo = geometryFor(s.tiles);
    for (const v of Object.keys(s.buildings).map(Number)) {
      const hexes = geo.vertices[v].hexes.map((h) => s.tiles[h]);
      expect(hexes.every((t) => t.terrain !== 'fog')).toBe(true);
      expect(hexes.some((t) => t.terrain !== 'sea')).toBe(true);
    }
    expect(s.tiles.some((t) => t.terrain === 'fog')).toBe(true);
    expect(Object.keys(s.buildings)).toHaveLength(6);
    const placementFinds = s.log.filter((e) => e.k === 'discover');
    expect(placementFinds.every((e) => e.k === 'discover' && handTotal(e.got) === 0)).toBe(true);

    // Build a road toward the fog: the new tiles are revealed and resource tiles pay out.
    g.act(s.current, { type: 'ROLL' });
    for (let guard = 0; g.pub().phase !== 'main' && guard < 20; guard++) {
      const p = g.pub();
      if (p.phase === 'robber') g.act(p.current, { type: 'MOVE_ROBBER', hex: p.tiles.findIndex((_, h) => canMoveRobberTo(g.host.view(), h)) });
      else if (p.phase === 'steal') g.act(p.current, { type: 'STEAL', seat: p.victims[0] });
      else if (p.phase === 'gold') for (const [seat, n] of Object.entries(p.pending)) g.act(Number(seat), { type: 'PICK_GOLD', hand: { grain: n } });
      else if (p.phase === 'discard') for (const [seat, n] of Object.entries(p.pending)) g.act(Number(seat), { type: 'DISCARD', hand: firstCards(g.priv(Number(seat)).hand, n) });
      else break;
    }
    const seat = g.pub().current;
    const view = g.host.view();
    const e = validRoutes(view, seat, false).find((x) => geo.edges[x].v.some((v) => geo.vertices[v].hexes.some((h) => view.tiles[h].terrain === 'fog')));
    expect(e).toBeDefined();
    g.host.seats[seat].hand = hand({ timber: 1, clay: 1 });
    g.act(seat, { type: 'PLACE_ROUTE', e: e!, ship: false });
    const found = g.pub().log.at(-1);
    expect(found?.k).toBe('discover');
    if (found?.k !== 'discover') return;
    expect(found.hexes.every((h) => g.pub().tiles[h].terrain !== 'fog')).toBe(true);
    expect(handTotal(g.priv(seat).hand)).toBe(handTotal(found.got));
  });

  it('a newly found resource tile pays a card only half of the time', () => {
    vi.useFakeTimers();
    const g = setup(3, 11);
    g.host.handleAction('p0', { type: 'SET_FEATURE', id: 'fog', on: true });
    begin(g);
    vi.runAllTimers();
    vi.useRealTimers();
    const hidden = g.host.map.tiles.map((_, h) => h).filter((h) => g.pub().tiles[h].terrain === 'fog' && TERRAIN_RESOURCE[g.host.map.tiles[h].terrain]);
    const reveal = (h: number) => (g.host as unknown as { reveal: (s: number, hexes: number[], reward: boolean) => void }).reveal(0, [h], true);
    g.host.seats[0].hand = hand({});
    g.rng.next = () => 0.6;
    reveal(hidden[0]);
    expect(handTotal(g.host.seats[0].hand)).toBe(0);
    g.rng.next = () => 0.4;
    reveal(hidden[1]);
    expect(handTotal(g.host.seats[0].hand)).toBe(1);
  });
});

describe("feature: bandit's friend", () => {
  it('the friend receives what the bandit blocks, until the bandit is moved', () => {
    const g = setup(3, 2);
    g.host.settings.features.banditFriend = true;
    placeAll(g);
    const geo = geometryFor(g.host.map.tiles);
    // Park the bandit on a numbered resource tile next to someone's village.
    const hex = g.host.map.tiles.findIndex((t, h) => t.number !== null && TERRAIN_RESOURCE[t.terrain] && geo.hexCorners[h].some((v) => g.host.buildings[v]));
    const card = TERRAIN_RESOURCE[g.host.map.tiles[hex].terrain]!;
    const blocked = geo.hexCorners[hex].filter((v) => g.host.buildings[v]).length;
    g.host.robber = hex;
    const friend = g.host.current;
    g.host.phase = 'main';
    g.host.seats[friend].dev = [{ card: 'friend', turn: g.host.turn - 1 }];
    g.host.seats[friend].hand = hand({});
    g.act(friend, { type: 'PLAY_DEV', card: 'friend' });
    expect(g.pub().friend).toBe(friend);

    const before = g.host.seats[friend].hand[card];
    g.host.produce(g.host.map.tiles[hex].number!);
    expect(g.host.seats[friend].hand[card]).toBe(before + blocked);
    expect(g.pub().log.find((e) => e.k === 'blocked')).toMatchObject({ hex, friend });

    const target = (sea: boolean) => g.host.map.tiles.findIndex((t, h) => h !== hex && (t.terrain === 'sea') === sea && canMoveRobberTo(g.host.view(), h));
    g.host.phase = 'robber';
    g.act(friend, { type: 'MOVE_ROBBER', hex: target(true) });
    expect(g.pub().friend).toBe(friend); // moving the pirate doesn't count
    g.host.phase = 'robber';
    g.act(friend, { type: 'MOVE_ROBBER', hex: target(false) });
    expect(g.pub().friend).toBeNull();
  });
});

function firstCards(h: Hand, n: number): Partial<Hand> {
  const out: Partial<Hand> = {};
  for (const r of ['timber', 'clay', 'wool', 'grain', 'ore'] as const) {
    const take = Math.min(h[r], n);
    if (take) out[r] = take;
    n -= take;
  }
  return out;
}

/** A fresh 3-player game with one village of seat 0 on a coast corner touching `seaCount` sea tiles. */
function coast(fish: boolean, seaCount: number) {
  const g = setup(3);
  if (fish) g.host.handleAction('p0', { type: 'SET_FEATURE', id: 'fish', on: true });
  placeAll(g);
  const h = g.host;
  const geo = geometryFor(h.map.tiles);
  const sea = (x: number) => h.map.tiles[x].terrain === 'sea';
  const v = geo.vertices.findIndex((c) => c.hexes.filter(sea).length === seaCount && c.hexes.length === 3);
  h.buildings = { [v]: { seat: 0, city: false } };
  h.seats.forEach((s) => (s.hand = hand({})));
  h.pirate = h.map.tiles.findIndex((_, x) => sea(x) && !geo.vertices[v].hexes.includes(x));
  return { g, h, v, seaHexes: geo.vertices[v].hexes.filter(sea) };
}

describe('feature: fish', () => {
  it('sea tiles next to a village give fish on 2, 3, 11 and 12 only', () => {
    const { h } = coast(true, 2);
    h.produce(6);
    expect(h.seats[0].hand.fish).toBe(0);
    h.produce(12);
    expect(h.seats[0].hand.fish).toBe(2);
    h.produce(3);
    expect(h.seats[0].hand.fish).toBe(4);
  });

  it('a city doubles the catch and the pirate blocks its tile', () => {
    const { g, h, v, seaHexes } = coast(true, 2);
    h.buildings[v].city = true;
    h.pirate = seaHexes[0];
    h.produce(2);
    expect(h.seats[0].hand.fish).toBe(2);
    expect(g.pub().log.at(-1)).toMatchObject({ k: 'blocked', hex: seaHexes[0], lost: { 0: { fish: 2 } } });
  });

  it('gives no fish when the feature is off', () => {
    const { h } = coast(false, 2);
    h.produce(12);
    expect(h.seats[0].hand.fish).toBe(0);
    expect(h.bank.fish).toBe(0);
  });

  it('trades fish 4:1 with the bank, but the bank never sells fish', () => {
    const { g, h } = coast(true, 1);
    h.phase = 'main';
    h.current = 0;
    h.seats[0].hand = hand({ fish: 7, ore: 4 });
    g.act(0, { type: 'BANK_TRADE', give: 'fish', get: 'clay' });
    expect(h.seats[0].hand).toEqual(hand({ fish: 3, ore: 4, clay: 1 }));
    g.act(0, { type: 'BANK_TRADE', give: 'fish', get: 'clay' });
    expect(h.seats[0].hand).toEqual(hand({ fish: 3, ore: 4, clay: 1 }));
    g.act(0, { type: 'BANK_TRADE', give: 'ore', get: 'fish' as never });
    expect(h.seats[0].hand).toEqual(hand({ fish: 3, ore: 4, clay: 1 }));
  });
});

const landCount = (tiles: { terrain: string }[]) => tiles.filter((t) => t.terrain !== 'sea').length;

describe('feature: metropolis', () => {
  /** Seat 0 owns only a city on a corner touching a numbered resource tile; it is seat 0's main phase. */
  function cityGame(on: boolean) {
    const g = setup(3);
    if (on) g.host.handleAction('p0', { type: 'SET_FEATURE', id: 'metropolis', on: true });
    placeAll(g);
    const h = g.host;
    const geo = geometryFor(h.map.tiles);
    const hex = h.map.tiles.findIndex((t, x) => t.number && t.terrain !== 'gold' && x !== h.robber);
    const v = geo.vertices.findIndex((c) => c.hexes.includes(hex));
    h.buildings = { [v]: { seat: 0, city: true } };
    h.seats.forEach((s) => (s.hand = hand({})));
    h.phase = 'main';
    h.current = 0;
    return { g, h, v, hex };
  }
  const cost = hand({ timber: 1, clay: 1, wool: 1, grain: 3, ore: 3 });

  it('upgrades a city for its cost, worth 3 VP and 3 cards per roll', () => {
    const { g, h, v, hex } = cityGame(true);
    h.seats[0].hand = { ...cost };
    g.act(0, { type: 'BUILD_METROPOLIS', v });
    expect(h.buildings[v]).toEqual({ seat: 0, city: true, metro: true });
    expect(h.seats[0].hand).toEqual(hand({}));
    expect(h.seats[0].left.metropolises).toBe(2);
    expect(h.publicVp(0)).toBe(3);
    h.produce(h.map.tiles[hex].number!);
    expect(handTotal(h.seats[0].hand)).toBeGreaterThanOrEqual(3);
  });

  it('is refused when the feature is off, unaffordable, or out of pieces', () => {
    const off = cityGame(false);
    off.h.seats[0].hand = { ...cost };
    off.g.act(0, { type: 'BUILD_METROPOLIS', v: off.v });
    expect(off.h.buildings[off.v].metro).toBeUndefined();

    const { g, h, v } = cityGame(true);
    h.seats[0].hand = hand({ timber: 1, clay: 1, grain: 3, ore: 3 });
    g.act(0, { type: 'BUILD_METROPOLIS', v });
    expect(h.buildings[v].metro).toBeUndefined();
    h.seats[0].hand = { ...cost };
    h.seats[0].left.metropolises = 0;
    g.act(0, { type: 'BUILD_METROPOLIS', v });
    expect(h.buildings[v].metro).toBeUndefined();
  });
});

describe('feature: randomWorld', () => {
  it.each([3, 6])('%i players: the same tiles scattered as islands of 2+ tiles, all home', (players) => {
    const fixed = generateMap(players, seeded(1));
    for (let seed = 1; seed <= 20; seed++) {
      const map = generateMap(players, seeded(seed), { scattered: true });
      const land = map.tiles.filter((t) => t.terrain !== 'sea');
      expect(land).toHaveLength(landCount(fixed.tiles));
      expect(land.every((t) => t.island === 0)).toBe(true);
      expect(map.tiles[map.robber].terrain).toBe('desert');
      expect(map.tiles[map.pirate].terrain).toBe('sea');

      const geo = buildGeometry(map.tiles);
      expect(map.tiles.every((t, i) => t.terrain === 'sea' || geo.hexNeighbours[i].length === 6)).toBe(true);
      const isLand = (i: number) => map.tiles[i].terrain !== 'sea';
      expect(map.tiles.every((_, i) => !isLand(i) || geo.hexNeighbours[i].some(isLand))).toBe(true);
      const hot = (i: number) => map.tiles[i].number === 6 || map.tiles[i].number === 8;
      expect(map.tiles.some((_, i) => hot(i) && geo.hexNeighbours[i].some(hot))).toBe(false);
      expect(map.harbors).toHaveLength(fixed.harbors.length);
      const harborVertices = map.harbors.flatMap((h) => geo.edges[h.edge].v);
      expect(new Set(harborVertices).size).toBe(harborVertices.length);
    }
  });

  it('switching it on deals a new scattered map, with no island bonus', () => {
    const g = setup(3);
    g.host.handleAction('p0', { type: 'SET_FEATURE', id: 'randomWorld', on: true });
    expect(g.pub().tiles.every((t) => t.terrain === 'sea' || t.island === 0)).toBe(true);
    placeAll(g);
    expect(g.pub().phase).toBe('roll');
    expect(g.pub().seats.every((s) => s.islands.length === 0)).toBe(true);
  });
});

/** Plays to turn 2 with some cards in hand, then returns the VIP's save. */
function played() {
  const g = setup(3, 4);
  placeAll(g);
  g.host.seats[g.host.current].hand.ore = 3;
  g.host.phase = 'main';
  g.act(g.host.current, { type: 'END_TURN' });
  const vipSeat = g.host.seats.findIndex((s) => s.playerId === 'p0');
  const save = g.priv(vipSeat).save!;
  return { g, save: JSON.parse(JSON.stringify(save)) };
}

describe('save and load', () => {
  it('sends the save to the VIP only, at the start of each turn', () => {
    const { g, save } = played();
    expect(save.turn).toBe(2);
    expect(g.host.seats.filter((s) => s.playerId !== 'p0').every((s) => g.host.getPrivateState(s.playerId) && !('save' in g.host.getPrivateState(s.playerId)!))).toBe(true);
    expect(JSON.stringify(save)).not.toContain('"playerId"');
  });

  it('a loaded game continues where it was once everyone has claimed a seat', () => {
    const { g, save } = played();
    const before = g.pub();
    const h = setup(3, 9);
    h.host.handleAction('p0', { type: 'LOAD', save });
    expect(h.pub().phase).toBe('claim');
    expect(h.pub().tiles).toEqual(before.tiles);
    before.seats.forEach((_, i) => h.host.handleAction(`p${(i + 1) % 3}`, { type: 'CLAIM_SEAT', seat: i }));
    const after = h.pub();
    expect(after.phase).toBe('roll');
    expect(after.current).toBe(before.current);
    expect(after.turn).toBe(2);
    expect(after.buildings).toEqual(before.buildings);
    expect(after.seats.map((s) => s.cards)).toEqual(before.seats.map((s) => s.cards));
    expect(h.host.seats[0].playerId).toBe('p1');
    expect(h.host.seats[0].hand).toEqual(g.host.seats[0].hand);
  });

  it('the TV volume is part of the saved settings; older saves keep the current one', () => {
    const { save } = played();
    expect(save.settings.sound).toEqual({ music: 2, ambience: 2 });
    const h = setup(3, 9);
    h.host.handleAction('p0', { type: 'LOAD', save: { ...save, settings: { ...save.settings, sound: { music: 0, ambience: 3 } } } });
    expect(h.pub().settings.sound).toEqual({ music: 0, ambience: 3 });
    const old = setup(3, 9);
    old.host.handleAction('p0', { type: 'SET_SOUND', music: 4 });
    old.host.handleAction('p0', { type: 'LOAD', save: { ...save, settings: { targetVp: save.settings.targetVp, features: save.settings.features } } });
    expect(old.pub().phase).toBe('claim');
    expect(old.pub().settings.sound).toEqual({ music: 4, ambience: 2 });
  });

  it('a seat can only be claimed once, and the VIP can go on without missing players', () => {
    const { save } = played();
    const h = setup(3, 9);
    h.host.handleAction('p0', { type: 'LOAD', save });
    h.host.handleAction('p1', { type: 'CLAIM_SEAT', seat: 0 });
    h.host.handleAction('p2', { type: 'CLAIM_SEAT', seat: 0 });
    expect(h.host.seats[0].playerId).toBe('p1');
    h.host.handleAction('p0', { type: 'RESUME' });
    expect(h.pub().phase).toBe('claim');
    h.host.handleAction('p2', { type: 'CLAIM_SEAT', seat: 2 });
    h.host.handleAction('p0', { type: 'RESUME' });
    expect(h.pub().phase).toBe('roll');
    expect(h.pub().seats[1].gone).toBe(true);
    expect(h.pub().seats[h.pub().current].gone).toBe(false);
  });

  it('rejects broken saves and forgets the save when the game is won', () => {
    const { g, save } = played();
    const h = setup(3, 9);
    h.host.handleAction('p0', { type: 'LOAD', save: { ...save, seats: 'nope' } });
    h.host.handleAction('p0', { type: 'LOAD', save: { ...save, robber: 9999 } });
    expect(h.pub().phase).toBe('setup');
    g.host.settings.targetVp = 2; // everyone already has two villages
    g.host.phase = 'main';
    g.act(g.host.current, { type: 'END_TURN' });
    expect(g.pub().phase).toBe('gameOver');
    expect(g.priv(g.host.seats.findIndex((s) => s.playerId === 'p0')).save).toBeNull();
  });
});

/** A road the current player can build next to a resource tile, and that tile. */
function roadSpot(scouting: boolean) {
  const g = setup(3, 5);
  g.host.settings.features.scouting = scouting;
  placeAll(g);
  const seat = g.host.current;
  g.host.phase = 'main';
  g.host.seats[seat].hand = hand({ timber: 1, clay: 1 });
  const geo = geometryFor(g.host.map.tiles);
  const producing = (h: number) => !!TERRAIN_RESOURCE[g.host.map.tiles[h].terrain] && h !== g.host.robber;
  const e = validRoutes(g.host.view(), seat, false).find((x) => geo.edges[x].hexes.filter(producing).length === 1)!;
  const hex = geo.edges[e].hexes.find(producing)!;
  return { g, seat, e, hex, card: TERRAIN_RESOURCE[g.host.map.tiles[hex].terrain]! };
}

describe('feature: scouting', () => {
  it('a lucky road finds a card from the tile beside it', () => {
    const { g, seat, e, hex, card } = roadSpot(true);
    const bank = g.host.bank[card];
    g.rng.next = () => 0;
    g.act(seat, { type: 'PLACE_ROUTE', e, ship: false });
    expect(handTotal(g.priv(seat).hand)).toBe(1);
    expect(g.priv(seat).hand[card]).toBe(1);
    expect(g.host.bank[card]).toBe(bank - 1 + (card === 'timber' || card === 'clay' ? 1 : 0));
    expect(g.pub().log.at(-1)).toMatchObject({ k: 'find', seat, hex, card });
  });

  it('finds nothing on an unlucky roll, when blocked by the bandit, or with the rule off', () => {
    let s = roadSpot(true);
    s.g.rng.next = () => 0.99;
    s.g.act(s.seat, { type: 'PLACE_ROUTE', e: s.e, ship: false });
    expect(handTotal(s.g.priv(s.seat).hand)).toBe(0);

    s = roadSpot(true);
    s.g.host.robber = s.hex;
    s.g.rng.next = () => 0;
    s.g.act(s.seat, { type: 'PLACE_ROUTE', e: s.e, ship: false });
    expect(handTotal(s.g.priv(s.seat).hand)).toBe(0);

    s = roadSpot(false);
    s.g.rng.next = () => 0;
    s.g.act(s.seat, { type: 'PLACE_ROUTE', e: s.e, ship: false });
    expect(handTotal(s.g.priv(s.seat).hand)).toBe(0);
    expect(s.g.pub().log.some((x) => x.k === 'find')).toBe(false);
  });
});