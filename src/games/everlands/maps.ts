import { shuffle } from '../../core/ids';
import { buildGeometry, type HexCoord } from './hex';
import { RESOURCES, type Harbor, type Resource, type Terrain, type Tile } from './rules';

// Layouts use "odd-r" offset rows: every odd row is shifted half a hex to the right
// (drawn indented here). One character per hex:
//   ~ sea   H home island   I outer island   P sea where the pirate starts
const LAYOUT_SMALL = [
  '~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~',
  ' ~ ~ ~ ~ ~ ~ I I ~ ~ ~',
  '~ ~ H H H ~ ~ I ~ ~ ~',
  ' ~ H H H H ~ ~ ~ ~ I ~',
  '~ H H H H H ~ ~ I I ~',
  ' ~ H H H H ~ ~ ~ I ~ ~',
  '~ ~ H H H ~ ~ P ~ ~ ~',
  ' ~ ~ ~ ~ ~ ~ ~ ~ I ~ ~',
  '~ ~ I I I ~ ~ I I ~ ~',
  ' ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~',
];

const LAYOUT_LARGE = [
  '~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~',
  ' ~ ~ ~ ~ ~ ~ ~ ~ I I ~ ~ ~ ~',
  '~ ~ ~ H H H ~ ~ ~ I ~ ~ I ~',
  ' ~ ~ H H H H ~ ~ ~ ~ ~ I I ~',
  '~ ~ H H H H H ~ ~ ~ ~ ~ I ~',
  ' ~ H H H H H H ~ ~ I ~ ~ ~ ~',
  '~ ~ H H H H H ~ ~ I I ~ ~ ~',
  ' ~ ~ H H H H ~ ~ ~ I ~ ~ I ~',
  '~ ~ ~ H H H ~ ~ ~ ~ ~ ~ I ~',
  ' ~ ~ ~ ~ ~ ~ ~ ~ ~ P ~ ~ I ~',
  '~ ~ I I I ~ ~ I I ~ ~ ~ ~ ~',
  ' ~ ~ I I ~ ~ ~ I ~ ~ ~ ~ ~ ~',
  '~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~',
];

type Pool = Partial<Record<Terrain, number>>;

interface MapSpec {
  layout: string[];
  home: Pool;
  homeNumbers: number[];
  islands: Pool;
  islandNumbers: number[];
  harbors: (Resource | 'any')[];
}

const SPECS: Record<'small' | 'large', MapSpec> = {
  small: {
    layout: LAYOUT_SMALL,
    home: { forest: 4, hills: 3, pasture: 4, fields: 4, mountains: 3, desert: 1 },
    homeNumbers: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
    islands: { gold: 2, forest: 2, hills: 2, pasture: 2, fields: 2, mountains: 2, desert: 1 },
    islandNumbers: [3, 4, 5, 6, 8, 9, 10, 11, 4, 5, 9, 10],
    harbors: ['any', 'any', 'any', 'any', ...RESOURCES],
  },
  large: {
    layout: LAYOUT_LARGE,
    home: { forest: 6, hills: 5, pasture: 6, fields: 6, mountains: 5, desert: 2 },
    homeNumbers: [2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12],
    islands: { gold: 3, forest: 4, hills: 3, pasture: 4, fields: 3, mountains: 3, desert: 2 },
    islandNumbers: [2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 3, 4, 5, 6, 8, 9, 10, 11, 4, 10],
    harbors: ['any', 'any', 'any', 'any', 'any', ...RESOURCES, 'wool'],
  },
};

export interface GeneratedMap {
  tiles: Tile[];
  harbors: Harbor[];
  robber: number;
  pirate: number;
}

function parseLayout(layout: string[]): { coord: HexCoord; kind: string }[] {
  return layout.flatMap((line, row) =>
    line.trim().split(/\s+/).map((kind, col) => ({
      coord: { q: col - (row - (row & 1)) / 2, r: row },
      kind,
    })),
  );
}

const expand = (pool: Pool): Terrain[] => Object.entries(pool).flatMap(([t, n]) => Array<Terrain>(n!).fill(t as Terrain));

/** Shuffles numbers onto producing tiles so that 6s and 8s never touch. */
function placeNumbers(tiles: Tile[], indices: number[], numbers: number[], neighbours: number[][], random: () => number): void {
  const producing = indices.filter((i) => tiles[i].terrain !== 'desert');
  for (let attempt = 0; attempt < 500; attempt++) {
    const nums = shuffle(numbers, random).slice(0, producing.length);
    producing.forEach((ti, k) => (tiles[ti].number = nums[k]));
    const hot = (i: number) => tiles[i].number === 6 || tiles[i].number === 8;
    if (!producing.some((i) => hot(i) && neighbours[i].some(hot))) return;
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

/** Harbors spread evenly around the home island's coast, with shuffled types. */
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
  return kinds.map((type, i) => ({ edge: sorted[(offset + Math.round((i * sorted.length) / kinds.length)) % sorted.length], type }));
}

export function generateMap(players: number, random: () => number = Math.random): GeneratedMap {
  const spec = SPECS[players > 4 ? 'large' : 'small'];
  const cells = parseLayout(spec.layout);
  const homeTerrain = shuffle(expand(spec.home), random);
  const islandTerrain = shuffle(expand(spec.islands), random);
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
  placeNumbers(tiles, islandIdx, spec.islandNumbers, geo.hexNeighbours, random);
  return {
    tiles,
    harbors: placeHarbors(tiles, spec.harbors, random),
    robber: homeIdx.find((i) => tiles[i].terrain === 'desert') ?? homeIdx[0],
    pirate: cells.findIndex((c) => c.kind === 'P'),
  };
}
