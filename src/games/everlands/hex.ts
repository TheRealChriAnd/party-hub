// Hex board geometry for pointy-top hexes in axial coordinates (q, r).
// Corners live on an integer lattice so they can be shared exactly between neighbouring hexes:
//   lattice X = 2q + r (+ corner offset), lattice Y = 3r (+ corner offset)
//   pixel x = X * size * √3/2, pixel y = Y * size / 2
// Corner order: 0 top, 1 upper-right, 2 lower-right, 3 bottom, 4 lower-left, 5 upper-left.
// Side i runs from corner i to corner i+1 and faces neighbour NEIGHBOURS[i].

export interface HexCoord {
  q: number;
  r: number;
}

export const CORNER_OFFSETS: readonly (readonly [number, number])[] = [
  [0, -2], [1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1],
];

export const NEIGHBOURS: readonly (readonly [number, number])[] = [
  [1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1],
];

export const SQRT3_2 = Math.sqrt(3) / 2;

export interface Vertex {
  /** Lattice position. */
  x: number;
  y: number;
  hexes: number[];
  edges: number[];
  neighbours: number[];
}

export interface Edge {
  v: [number, number];
  hexes: number[];
}

export interface Geometry {
  vertices: Vertex[];
  edges: Edge[];
  /** Per hex: its 6 corner vertex ids and 6 side edge ids. */
  hexCorners: number[][];
  hexEdges: number[][];
  /** Per hex: indices of neighbouring hexes that exist on the board. */
  hexNeighbours: number[][];
}

export const hexKey = (q: number, r: number) => `${q},${r}`;

export function hexCenter(h: HexCoord): { x: number; y: number } {
  return { x: 2 * h.q + h.r, y: 3 * h.r };
}

/** Deterministic: the same hex list always yields the same vertex/edge ids (TV and phones agree). */
export function buildGeometry(hexes: readonly HexCoord[]): Geometry {
  const vertexIds = new Map<string, number>();
  const edgeIds = new Map<string, number>();
  const vertices: Vertex[] = [];
  const edges: Edge[] = [];
  const hexIndex = new Map(hexes.map((h, i) => [hexKey(h.q, h.r), i]));

  const hexCorners = hexes.map((h, hi) =>
    CORNER_OFFSETS.map(([dx, dy]) => {
      const c = hexCenter(h);
      const key = `${c.x + dx},${c.y + dy}`;
      let id = vertexIds.get(key);
      if (id === undefined) {
        id = vertices.length;
        vertexIds.set(key, id);
        vertices.push({ x: c.x + dx, y: c.y + dy, hexes: [], edges: [], neighbours: [] });
      }
      vertices[id].hexes.push(hi);
      return id;
    }),
  );

  const hexEdges = hexCorners.map((corners, hi) =>
    corners.map((a, i) => {
      const b = corners[(i + 1) % 6];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      let id = edgeIds.get(key);
      if (id === undefined) {
        id = edges.length;
        edgeIds.set(key, id);
        edges.push({ v: [a, b], hexes: [] });
        vertices[a].edges.push(id);
        vertices[b].edges.push(id);
        vertices[a].neighbours.push(b);
        vertices[b].neighbours.push(a);
      }
      edges[id].hexes.push(hi);
      return id;
    }),
  );

  const hexNeighbours = hexes.map((h) =>
    NEIGHBOURS.flatMap(([dq, dr]) => {
      const n = hexIndex.get(hexKey(h.q + dq, h.r + dr));
      return n === undefined ? [] : [n];
    }),
  );

  return { vertices, edges, hexCorners, hexEdges, hexNeighbours };
}
