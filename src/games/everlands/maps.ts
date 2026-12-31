import { shuffle } from '../../core/ids';
import { buildGeometry, type HexCoord } from './hex';
import { RESOURCES, type Harbor, type Resource, type Terrain, type Tile } from './rules';

// Layouts use "odd-r" offset rows: every odd row is shifted half a hex to the right
// (drawn indented here). One character per hex:
//   ~ sea   H home island   I outer island   P sea where the pirate starts
const LAYOUT_SMALL = [
  'I I I ~ I I I ~ I I ~ I',
  ' I ~ ~ ~ ~ ~ I ~ ~ I I I',
  '~ ~ H H H ~ ~ ~ I ~ ~ ~',
  ' ~ H H H H ~ ~ I I ~ I I',
  '~ H H H H H ~ I I ~ I I',
  ' ~ H H H H ~ ~ I ~ ~ I I',
  '~ ~ H H H ~ ~ P ~ ~ ~ ~',
  ' I ~ ~ ~ ~ ~ I ~ ~ I I ~',
  'I I I ~ I I I I ~ I I I',
  ' ~ I I ~ ~ I I ~ ~ I I I',
];

const LAYOUT_LARGE = [
  'I I I I ~ ~ I I ~ I I I ~ I I',
  ' I I ~ ~ ~ ~ I I ~ I I ~ ~ I I',
  '~ ~ ~ H H H ~ ~ ~ ~ ~ ~ I I ~',
  ' I ~ H H H H ~ ~ I I ~ I I ~ ~',
  'I ~ H H H H H ~ ~ I I ~ ~ ~ I',
  ' ~ H H H H H H ~ ~ I I ~ I I I',
  'I ~ H H H H H ~ ~ ~ ~ ~ I I I',
  ' I ~ H H H H ~ ~ I I ~ ~ ~ ~ ~',
  '~ ~ ~ H H H ~ ~ I I I ~ ~ I I',
  ' I I ~ ~ ~ ~ ~ ~ ~ P ~ ~ I I ~',
  '~ I I I ~ ~ I I ~ ~ ~ ~ I ~ ~',
  ' I I I ~ ~ I I I I ~ I I ~ ~ I',
  '~ ~ ~ ~ ~ ~ I I ~ ~ I I I ~ I',
];type Pool = Partial<Record<Terrain, number>>;

interface MapSpec {
  layout: string[];
  /**
   * Whole hexes that fit a 16:9 TV (all playable; layouts are padded with sea on the right/bottom).
   * The board adds one ring of sea around them that the screen edge cuts through.
   */
  cols: number;
  rows: number;
  home: Pool;
  homeNumbers: number[];
  harbors: (Resource | 'any')[];
}

const SPECS: Record<'small' | 'large', MapSpec> = {
  small: {
    layout: LAYOUT_SMALL,
    cols: 12,
    rows: 10,
    home: { forest: 4, hills: 3, pasture: 4, fields: 4, mountains: 3, desert: 1 },
    homeNumbers: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
    harbors: ['any', 'any', 'any', 'any', ...RESOURCES],
  },
  large: {
    layout: LAYOUT_LARGE,
    cols: 15,
    rows: 13,
    home: { forest: 6, hills: 5, pasture: 6, fields: 6, mountains: 5, desert: 2 },
    homeNumbers: [2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12],
    harbors: ['any', 'any', 'any', 'any', 'any', ...RESOURCES, 'wool'],
  },
};

const PRODUCING: Terrain[] = ['forest', 'hills', 'pasture', 'fields', 'mountains'];
const NUMBER_SET = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];

/** The outer-island tiles for `n` island cells: about 1 in 8 wildlands, a desert or two, the rest split evenly. */
function islandPool(n: number): Pool {
  const gold = Math.round(n / 8);
  const desert = Math.max(1, Math.round(n / 30));
  const rest = n - gold - desert;
  const pool: Pool = { gold, desert };
  PRODUCING.forEach((t, i) => (pool[t] = Math.floor(rest / PRODUCING.length) + (i < rest % PRODUCING.length ? 1 : 0)));
  return pool;
}

const numbersFor = (n: number) => Array.from({ length: n }, (_, i) => NUMBER_SET[i % NUMBER_SET.length]);
const countKind = (spec: MapSpec, kind: string) => spec.layout.join(' ').split(/\s+/).filter((k) => k === kind).length;

export interface GeneratedMap {
  tiles: Tile[];
  harbors: Harbor[];
  robber: number;
  pirate: number;
}

function parseLayout({ layout, cols, rows }: MapSpec): { coord: HexCoord; kind: string }[] {
  const cells: { coord: HexCoord; kind: string }[] = [];
  for (let row = -1; row <= rows; row++) {
    const line = (layout[row] ?? '').trim().split(/\s+/).filter(Boolean);
    for (let col = -1; col <= cols; col++) {
      const ring = row < 0 || row >= rows || col < 0 || col >= cols;
      cells.push({ coord: { q: col - (row - (row & 1)) / 2, r: row }, kind: ring ? '~' : (line[col] ?? '~') });
    }
  }
  return cells;
}

const expand = (pool: Pool): Terrain[] => Object.entries(pool).flatMap(([t, n]) => Array<Terrain>(n!).fill(t as Terrain));

/** Shuffles numbers onto producing tiles so that 6s and 8s never touch. */
function placeNumbers(tiles: Tile[], indices: number[], numbers: number[], neighbours: number[][], random: () => number): void {
  const producing = indices.filter((i) => tiles[i].terrain !== 'desert');
  const hot = (i: number) => tiles[i].number === 6 || tiles[i].number === 8;
  const clash = (i: number) => hot(i) && neighbours[i].some(hot);
  for (let attempt = 0; attempt < 200; attempt++) {
    const nums = shuffle(numbers, random).slice(0, producing.length);
    producing.forEach((ti, k) => (tiles[ti].number = nums[k]));
    // A dense map rarely shuffles clean, so swap clashing 6s/8s onto calm tiles.
    for (let guard = 0; guard < producing.length * 2; guard++) {
      const bad = producing.find(clash);
      if (bad === undefined) return;
      const calm = producing.filter((j) => !hot(j) && !neighbours[j].some((n) => n !== bad && hot(n)));
      if (!calm.length) break;
      const j = calm[Math.floor(random() * calm.length)];
      [tiles[bad].number, tiles[j].number] = [tiles[j].number, tiles[bad].number];
    }
  }
}

function labelIslands(tiles: Tile[], neighbours: number[][], homeSeed: number): void {
  let next = 1;
  const visit = (start: number, id: number) => {
    const stack = [start];
    tiles[start].island = id;
    while (stack.length) {
      for (const n of neighbours[stack.pop()!]) {
        if (tiles[n].terrain !== 'sea' && tiles[n].island === -1) {
          tiles[n].island = id;
          stack.push(n);
        }
      }
    }
  };
  visit(homeSeed, 0);
  tiles.forEach((t, i) => {
    if (t.terrain !== 'sea' && t.island === -1) visit(i, next++);
  });
}

/** Harbors spread evenly around the home island's coast (every coast in a random world), with shuffled types. */
function placeHarbors(tiles: Tile[], types: (Resource | 'any')[], random: () => number): Harbor[] {
  const geo = buildGeometry(tiles);
  const coast = geo.edges.flatMap((edge, e) => {
    const [a, b] = edge.hexes.map((h) => tiles[h]);
    if (!a || !b) return [];
    const home = a.island === 0 ? a : b.island === 0 ? b : null;
    const other = home === a ? b : a;
    return home && other.terrain === 'sea' ? [e] : [];
  });
  const mid = (e: number) => {
    const [v1, v2] = geo.edges[e].v.map((v) => geo.vertices[v]);
    return { x: (v1.x + v2.x) / 2, y: (v1.y + v2.y) / 2 };
  };
  const pts = coast.map(mid);
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const sorted = coast
    .map((e, i) => ({ e, angle: Math.atan2((pts[i].y - cy) * 0.577, pts[i].x - cx) }))
    .sort((a, b) => a.angle - b.angle)
    .map((x) => x.e);
  const offset = Math.floor(random() * sorted.length);
  const kinds = shuffle(types, random);
  const used = new Set<number>();
  const out: Harbor[] = [];
  for (const [i, type] of kinds.entries()) {
    const start = offset + Math.round((i * sorted.length) / kinds.length);
    // Step along the coast until the harbor shares no corner with another one.
    for (let k = 0; k < sorted.length; k++) {
      const edge = sorted[(start + k) % sorted.length];
      const v = geo.edges[edge].v;
      if (v.some((x) => used.has(x))) continue;
      v.forEach((x) => used.add(x));
      out.push({ edge, type });
      break;
    }
  }
  return out;
}

export interface MapOptions {
  /** Random world: the same tiles scattered as random islands, all counting as home (no island bonus). */
  scattered?: boolean;
}

export function generateMap(players: number, random: () => number = Math.random, opts: MapOptions = {}): GeneratedMap {
  const spec = SPECS[players > 4 ? 'large' : 'small'];
  if (opts.scattered) return scatteredMap(spec, random);
  const cells = parseLayout(spec);
  const homeTerrain = shuffle(expand(spec.home), random);
  const islandTerrain = shuffle(expand(islandPool(countKind(spec, 'I'))), random);
  const tiles: Tile[] = cells.map(({ coord, kind }) => ({
    ...coord,
    terrain: kind === 'H' ? homeTerrain.pop()! : kind === 'I' ? islandTerrain.pop()! : 'sea',
    number: null,
    island: -1,
  }));
  const geo = buildGeometry(tiles);
  const homeIdx = cells.flatMap((c, i) => (c.kind === 'H' ? [i] : []));
  const islandIdx = cells.flatMap((c, i) => (c.kind === 'I' ? [i] : []));
  labelIslands(tiles, geo.hexNeighbours, homeIdx[0]);
  placeNumbers(tiles, homeIdx, spec.homeNumbers, geo.hexNeighbours, random);
  placeNumbers(tiles, islandIdx, numbersFor(islandIdx.length), geo.hexNeighbours, random);
  return {
    tiles,
    harbors: placeHarbors(tiles, spec.harbors, random),
    robber: homeIdx.find((i) => tiles[i].terrain === 'desert') ?? homeIdx[0],
    pirate: cells.findIndex((c) => c.kind === 'P'),
  };
}

const MIN_ISLAND = 2;
const MAX_ISLAND = 12;

/**
 * Picks which cells of the frame become land: islands of 2–12 tiles grown from seeds that
 * prefer open water, keeping the outer ring as sea. Returns null if it got stuck.
 */
function scatterLand(neighbours: number[][], inner: number[], count: number, random: () => number): Set<number> | null {
  const land = new Set<number>();
  const isInner = new Set(inner);
  const pick = <T>(xs: T[]) => xs[Math.floor(random() * xs.length)];
  const free = (c: number) => isInner.has(c) && !land.has(c);
  while (land.size < count) {
    const left = count - land.size;
    if (left < MIN_ISLAND) {
      // One tile short: grow an island that already exists.
      const edge = [...land].flatMap((c) => neighbours[c].filter(free));
      if (!edge.length) return null;
      land.add(pick(edge));
      continue;
    }
    let size = Math.min(left, MIN_ISLAND + Math.floor(random() * (MAX_ISLAND - MIN_ISLAND + 1)));
    if (left - size === 1) size = size > MIN_ISLAND ? size - 1 : size + 1;
    const open = inner.filter((c) => free(c) && neighbours[c].every((n) => !land.has(n)));
    const seed = pick(open.length ? open : inner.filter(free));
    if (seed === undefined) return null;
    const blob = [seed];
    land.add(seed);
    while (blob.length < size) {
      const grow = blob.flatMap((c) => neighbours[c].filter(free));
      // Prefer cells that don't touch another island, so islands stay apart.
      const apart = grow.filter((c) => neighbours[c].every((n) => !land.has(n) || blob.includes(n)));
      const next = pick(apart.length ? apart : grow);
      if (next === undefined) break;
      blob.push(next);
      land.add(next);
    }
  }
  // Every island must have at least two tiles.
  const seen = new Set<number>();
  for (const start of land) {
    if (seen.has(start)) continue;
    const stack = [start];
    let size = 0;
    seen.add(start);
    while (stack.length) {
      size++;
      for (const n of neighbours[stack.pop()!]) {
        if (land.has(n) && !seen.has(n)) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
    if (size < MIN_ISLAND) return null;
  }
  return land;
}

function scatteredMap(spec: MapSpec, random: () => number): GeneratedMap {
  const cells = parseLayout(spec);
  const blank: Tile[] = cells.map(({ coord }) => ({ ...coord, terrain: 'sea', number: null, island: -1 }));
  const geo = buildGeometry(blank);
  const inner = cells.flatMap((_, i) => (geo.hexNeighbours[i].length === 6 ? [i] : []));
  const islandCount = countKind(spec, 'I');
  const terrain = shuffle([...expand(spec.home), ...expand(islandPool(islandCount))], random);
  let land: Set<number> | null = null;
  for (let attempt = 0; attempt < 200 && !land; attempt++) land = scatterLand(geo.hexNeighbours, inner, terrain.length, random);
  if (!land) throw new Error('could not scatter a random world');
  const tiles = blank.map((t, i): Tile => (land.has(i) ? { ...t, terrain: terrain.pop()!, island: 0 } : t));
  const landIdx = [...land];
  placeNumbers(tiles, landIdx, [...spec.homeNumbers, ...numbersFor(islandCount)], geo.hexNeighbours, random);
  const deserts = landIdx.filter((i) => tiles[i].terrain === 'desert');
  const openSea = inner.filter((i) => !land.has(i));
  const farSea = openSea.filter((i) => geo.hexNeighbours[i].every((n) => !land.has(n)));
  const pool = farSea.length ? farSea : openSea;
  return {
    tiles,
    harbors: placeHarbors(tiles, spec.harbors, random),
    robber: deserts[Math.floor(random() * deserts.length)] ?? landIdx[0],
    pirate: pool[Math.floor(random() * pool.length)],
  };
}
