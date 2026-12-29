import { memo, useId, useMemo, type ReactNode } from 'react';
import { SQRT3_2, type Geometry } from './hex';
import { ResourceGlyph } from './icons';
import { geometryFor, rollProbability, type Building, type Harbor, type Route, type Terrain, type Tile } from './rules';

/** Hex radius in SVG units. */
const S = 10;

interface Palette { top: string; light: string; side: string }

const PALETTE: Record<Terrain, Palette> = {
  forest: { top: '#4b7a3c', light: '#5f9049', side: '#2f4d26' },
  hills: { top: '#c47a45', light: '#d68f58', side: '#7f4626' },
  pasture: { top: '#93bf5e', light: '#a9d16f', side: '#5c7f37' },
  fields: { top: '#dcb24a', light: '#e9c766', side: '#8d6c22' },
  mountains: { top: '#8a8f99', light: '#a1a6af', side: '#53575f' },
  desert: { top: '#ddc890', light: '#ead9a6', side: '#9c8653' },
  gold: { top: '#c9a43c', light: '#ddbb52', side: '#7c6220' },
  sea: { top: '#2b6c92', light: '#347ca5', side: '#1a4560' },
};

export interface BoardState {
  tiles: Tile[];
  harbors: Harbor[];
  robber: number;
  pirate: number;
  buildings: Record<number, Building>;
  routes: Record<number, Route>;
  seats: { color: string }[];
}

export type PickKind = 'vertex' | 'edge' | 'hex';

export interface BoardProps {
  state: BoardState;
  /** Tilted 3D look for the TV; flat for phones. */
  iso?: boolean;
  /** Zoom the view to the land (phones). */
  crop?: boolean;
  /** Zoom further in to the highlighted targets so they are easy to tap. */
  focus?: boolean;
  highlight?: { vertices?: number[]; edges?: number[]; hexes?: number[] };
  selected?: { kind: PickKind; id: number } | null;
  onPick?(kind: PickKind, id: number): void;
  /** Tiles with this number glow (the latest roll). */
  rolled?: { sum: number; seq: number } | null;
  className?: string;
}

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** Projects lattice coordinates (+ height) to SVG coordinates. */
function projector(iso: boolean) {
  const k = iso ? 0.74 : 1;
  return {
    k,
    land: iso ? 3.4 : 0,
    sea: iso ? 1.1 : 0,
    p: (X: number, Y: number, z = 0): [number, number] => [X * SQRT3_2 * S, (Y * S) / 2 * k - z],
  };
}

const shrink = (p: number[], q: number[]) => [p[0] + (q[0] - p[0]) * 0.17, p[1] + (q[1] - p[1]) * 0.17];
const pts = (list: [number, number][]) => list.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');

// ---------- decorations (drawn upright, anchored at their base) ----------

function Pine({ x, y, s, dark }: { x: number; y: number; s: number; dark: boolean }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.toFixed(2)})`}>
      <ellipse cx="0" cy="0" rx="1.4" ry="0.45" fill="rgb(0 0 0 / 0.22)" />
      <rect x="-0.22" y="-1.1" width="0.44" height="1.1" fill="#5a3a1f" />
      <path d="M0 -4.6 L1.25 -2.4 L-1.25 -2.4 Z" fill={dark ? '#24461f' : '#2e5a27'} />
      <path d="M0 -3.6 L1.6 -0.9 L-1.6 -0.9 Z" fill={dark ? '#2a5124' : '#36672d'} />
      <path d="M0 -3.6 L1.6 -0.9 L0 -0.9 Z" fill="rgb(0 0 0 / 0.14)" />
    </g>
  );
}

function Peak({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.toFixed(2)})`}>
      <path d="M-3 0 L0 -4.6 L3 0 Z" fill="#6c717b" />
      <path d="M0 -4.6 L3 0 L0.7 0 Z" fill="#555a63" />
      <path d="M0 -4.6 L1.05 -3 L0.35 -3.3 L-0.25 -2.85 L-1.05 -3 Z" fill="#f2f4f7" />
    </g>
  );
}

function Mound({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.toFixed(2)})`}>
      <path d="M-2.4 0 Q0 -3.2 2.4 0 Z" fill="#a95f33" />
      <path d="M-1.6 -0.9 Q-0.6 -2.1 0.4 -2.1" stroke="#dc9a68" strokeWidth="0.35" fill="none" strokeLinecap="round" />
      <rect x="0.9" y="-0.9" width="1.4" height="0.7" rx="0.12" fill="#c96f40" stroke="#7f4626" strokeWidth="0.15" />
    </g>
  );
}

function Sheep({ x, y, s, flip }: { x: number; y: number; s: number; flip: boolean }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${(flip ? -s : s).toFixed(2)} ${s.toFixed(2)})`}>
      <ellipse cx="0" cy="0" rx="1.3" ry="0.35" fill="rgb(0 0 0 / 0.18)" />
      <path d="M-0.6 -0.1 V-0.7 M0.6 -0.1 V-0.7" stroke="#3b3b3b" strokeWidth="0.25" />
      <ellipse cx="0" cy="-1.05" rx="1.15" ry="0.75" fill="#f6f3ec" />
      <ellipse cx="1.15" cy="-1.3" rx="0.4" ry="0.45" fill="#3b3b3b" />
    </g>
  );
}

function Dune({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <path
      transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.toFixed(2)})`}
      d="M-2.6 0 Q-1.3 -1.3 0 -0.3 Q1.3 -1.5 2.6 0"
      stroke="#b89d5d" strokeWidth="0.35" fill="none" strokeLinecap="round"
    />
  );
}

function Cactus({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.toFixed(2)})`} stroke="#4c7a3a" strokeLinecap="round" fill="none">
      <path d="M0 0 V-2.6" strokeWidth="0.6" />
      <path d="M0 -1.2 H-0.7 V-1.9 M0 -1.5 H0.65 V-2.2" strokeWidth="0.4" />
    </g>
  );
}

function Nugget({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.toFixed(2)})`}>
      <path d="M-0.9 0 L-0.6 -0.8 L0.3 -1 L0.9 -0.3 L0.5 0.1 Z" fill="#ffd95a" stroke="#a37a10" strokeWidth="0.15" />
      <path d="M-0.6 -0.8 L0.3 -1 L0 -0.5 Z" fill="#fff3b8" />
    </g>
  );
}

function Wave({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <path
      transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.toFixed(2)})`}
      d="M-1.6 0 Q-0.8 -0.7 0 0 Q0.8 -0.7 1.6 0"
      stroke="rgb(255 255 255 / 0.22)" strokeWidth="0.3" fill="none" strokeLinecap="round"
    />
  );
}

const DECOR_COUNT: Partial<Record<Terrain, number>> = { forest: 9, mountains: 4, hills: 5, pasture: 4, desert: 4, gold: 5, sea: 2 };

/** Seeded scatter of decorations around (not on) the number token. */
function decorations(tile: Tile, hex: number, cx: number, cy: number, k: number): { y: number; node: ReactNode }[] {
  const n = DECOR_COUNT[tile.terrain];
  if (!n) return [];
  const rand = rng(hex * 7919 + tile.q * 131 + tile.r * 17 + 1);
  const out: { y: number; node: ReactNode }[] = [];
  const spots: [number, number][] = [];
  const inner = tile.terrain === 'sea' ? 0 : 3.9;
  for (let tries = 0; spots.length < n && tries < 200; tries++) {
    const a = rand() * Math.PI * 2;
    const r = inner + rand() * (6.9 - inner);
    const lx = Math.cos(a) * r;
    const ly = Math.sin(a) * r;
    if (spots.some(([x, y]) => Math.hypot(x - lx, y - ly) < (tile.terrain === 'forest' ? 2.1 : 3))) continue;
    spots.push([lx, ly]);
  }
  spots.forEach(([lx, ly], i) => {
    const x = cx + lx;
    const y = cy + ly * k + (tile.terrain === 'sea' ? 0 : 1.2);
    const s = 0.85 + rand() * 0.35;
    const key = `${hex}-${i}`;
    let node: ReactNode = null;
    switch (tile.terrain) {
      case 'forest': node = <Pine key={key} x={x} y={y} s={s} dark={rand() < 0.4} />; break;
      case 'mountains': node = <Peak key={key} x={x} y={y} s={s * 0.95} />; break;
      case 'hills': node = <Mound key={key} x={x} y={y} s={s} />; break;
      case 'pasture': node = <Sheep key={key} x={x} y={y} s={s} flip={rand() < 0.5} />; break;
      case 'desert': node = i === 0 ? <Cactus key={key} x={x} y={y} s={s} /> : <Dune key={key} x={x} y={y} s={s} />; break;
      case 'gold': node = <Nugget key={key} x={x} y={y} s={s} />; break;
      case 'sea': node = <Wave key={key} x={x} y={y} s={s} />; break;
    }
    out.push({ y, node });
  });
  return out;
}

function NumberToken({ x, y, n, glow }: { x: number; y: number; n: number; glow: number | null }) {
  const hot = n === 6 || n === 8;
  const pips = rollProbability(n);
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}>
      {glow !== null && <circle key={glow} r="3.4" fill="none" stroke="#fbbf24" strokeWidth="0.9" className="el-glow" />}
      <ellipse cx="0" cy="0.55" rx="3" ry="2.6" fill="rgb(0 0 0 / 0.28)" />
      <circle r="2.95" fill="#f5ecd7" stroke="#c9b48a" strokeWidth="0.3" />
      <text y="0.35" textAnchor="middle" fontSize="2.9" fontWeight="700" fill={hot ? '#c0392b' : '#2b2b2b'} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
        {n}
      </text>
      {Array.from({ length: pips }, (_, i) => (
        <circle key={i} cx={(i - (pips - 1) / 2) * 0.62} cy="1.6" r="0.22" fill={hot ? '#c0392b' : '#2b2b2b'} />
      ))}
    </g>
  );
}

// ---------- pieces ----------

const OUTLINE = '#141417';

function House({ x, y, color, city }: { x: number; y: number; color: string; city: boolean }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}>
      <g className="el-pop">
        <ellipse cx="0" cy="0.4" rx={city ? 3.2 : 2.2} ry="0.9" fill="rgb(0 0 0 / 0.35)" />
        {city ? (
          <>
            <path d="M-2.9 0.3 V-2.5 H-0.2 V-4.2 L1.15 -5.6 L2.5 -4.2 V0.3 Z" fill={color} stroke={OUTLINE} strokeWidth="0.35" strokeLinejoin="round" />
            <path d="M0.4 -2.6 H1.9 M-2.9 -2.5 L-1.55 -3.7 L-0.2 -2.5" stroke={OUTLINE} strokeWidth="0.3" fill="none" />
            <path d="M-0.2 0.3 V-4.2 L1.15 -5.6 L2.5 -4.2 V0.3 Z" fill="rgb(0 0 0 / 0.16)" />
          </>
        ) : (
          <>
            <path d="M-1.8 0.3 V-1.9 L0 -3.6 L1.8 -1.9 V0.3 Z" fill={color} stroke={OUTLINE} strokeWidth="0.35" strokeLinejoin="round" />
            <path d="M0 -3.6 L1.8 -1.9 V0.3 H0 Z" fill="rgb(0 0 0 / 0.16)" />
          </>
        )}
      </g>
    </g>
  );
}

function Boat({ x, y, color, dark = false }: { x: number; y: number; color: string; dark?: boolean }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}>
      <g className="el-pop">
        <ellipse cx="0" cy="0.3" rx="2.6" ry="0.7" fill="rgb(0 0 0 / 0.3)" />
        <path d="M-0.1 -0.7 V-4.6 L2 -1.2 Z" fill={dark ? '#e9e5da' : '#f6f2e8'} stroke={OUTLINE} strokeWidth="0.25" strokeLinejoin="round" />
        <path d="M-0.4 -0.9 V-3.6 L-1.9 -1.2 Z" fill={dark ? '#d8d3c6' : '#ebe5d6'} stroke={OUTLINE} strokeWidth="0.25" strokeLinejoin="round" />
        <path d="M-2.6 -0.8 H2.6 L1.8 0.4 H-1.8 Z" fill={dark ? '#1c1c22' : color} stroke={OUTLINE} strokeWidth="0.35" strokeLinejoin="round" />
        {dark && <circle cx="0.9" cy="-2.3" r="0.4" fill="#1c1c22" />}
      </g>
    </g>
  );
}

function Bandit({ x, y }: { x: number; y: number }) {
  return (
    <g style={{ transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`, transition: 'transform 0.7s cubic-bezier(0.16, 1, 0.3, 1)' }}>
      <ellipse cx="0" cy="0.4" rx="2" ry="0.8" fill="rgb(0 0 0 / 0.4)" />
      <path d="M-1.6 0.4 Q-1.6 -2.2 -0.7 -3 H0.7 Q1.6 -2.2 1.6 0.4 Z" fill="#2a2a31" stroke="#0c0c0e" strokeWidth="0.3" />
      <circle cx="0" cy="-3.9" r="1.15" fill="#2a2a31" stroke="#0c0c0e" strokeWidth="0.3" />
      <path d="M-0.5 -2.6 Q0.4 -1.4 0.3 0" stroke="rgb(255 255 255 / 0.12)" strokeWidth="0.35" fill="none" />
    </g>
  );
}

function Pirate({ x, y }: { x: number; y: number }) {
  return (
    <g style={{ transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(1.25)`, transition: 'transform 0.7s cubic-bezier(0.16, 1, 0.3, 1)' }}>
      <Boat x={0} y={0} color="#1c1c22" dark />
    </g>
  );
}

function HarborBadge({ x, y, type }: { x: number; y: number; type: Harbor['type'] }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}>
      <circle r="2.7" fill="#f5ecd7" stroke="#8a6a3a" strokeWidth="0.35" />
      {type === 'any' ? (
        <text y="0.75" textAnchor="middle" fontSize="2" fontWeight="700" fill="#3b2f1e" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>3:1</text>
      ) : (
        <>
          <g transform="translate(-1.75 -2.3) scale(0.145)"><ResourceGlyph resource={type} /></g>
          <text y="2" textAnchor="middle" fontSize="1.25" fontWeight="700" fill="#3b2f1e" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>2:1</text>
        </>
      )}
    </g>
  );
}

// ---------- board ----------

function useLayout(tiles: Tile[], iso: boolean, crop: boolean) {
  return useMemo(() => {
    const geo = geometryFor(tiles);
    const pr = projector(iso);
    const z = (h: number) => (tiles[h].terrain === 'sea' ? pr.sea : pr.land);
    const vz = (v: number) => Math.max(...geo.vertices[v].hexes.map(z));
    const vertexPos = geo.vertices.map((vx, i) => pr.p(vx.x, vx.y, vz(i)));
    const centers = tiles.map((t, h) => pr.p(2 * t.q + t.r, 3 * t.r, z(h)));
    const corners = (h: number, zz = z(h)) => geo.hexCorners[h].map((v) => pr.p(geo.vertices[v].x, geo.vertices[v].y, zz));

    const bounds = (hexes: number[]) => {
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const h of hexes) {
        for (const [x, y] of [...corners(h), ...corners(h, 0)]) {
          x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
        }
      }
      return { x0, y0, x1, y1 };
    };
    const all = tiles.map((_, h) => h);
    const b = bounds(crop ? all.filter((h) => tiles[h].terrain !== 'sea') : all);
    const pad = crop ? 7 : 1.5;
    const viewBox = `${(b.x0 - pad).toFixed(1)} ${(b.y0 - pad - 4).toFixed(1)} ${(b.x1 - b.x0 + pad * 2).toFixed(1)} ${(b.y1 - b.y0 + pad * 2 + 4).toFixed(1)}`;
    return { geo, pr, z, vertexPos, centers, corners, viewBox };
  }, [tiles, iso, crop]);
}

function seaSide(geo: Geometry, tiles: Tile[], edge: number): number | undefined {
  return geo.edges[edge].hexes.find((h) => tiles[h].terrain === 'sea');
}

function BoardImpl({ state, iso = false, crop = false, focus = false, highlight, selected, onPick, rolled, className = '' }: BoardProps) {
  const uid = useId().replace(/:/g, '');
  const { tiles } = state;
  const { geo, pr, vertexPos, centers, corners, viewBox: fullBox } = useLayout(tiles, iso, crop);
  const viewBox = useMemo(() => {
    if (!focus || !highlight) return fullBox;
    const points = [
      ...(highlight.vertices ?? []).map((v) => vertexPos[v]),
      ...(highlight.edges ?? []).flatMap((e) => geo.edges[e].v.map((v) => vertexPos[v])),
      ...(highlight.hexes ?? []).flatMap((h) => corners(h)),
    ];
    if (!points.length) return fullBox;
    const [fx, fy, fw, fh] = fullBox.split(' ').map(Number);
    const xs = points.map((pt) => pt[0]);
    const ys = points.map((pt) => pt[1]);
    const pad = 9;
    const min = 46;
    const w = Math.max(min, Math.max(...xs) - Math.min(...xs) + pad * 2);
    const h = Math.max(min, Math.max(...ys) - Math.min(...ys) + pad * 2);
    // Not worth zooming when the targets already cover most of the board.
    if (w * h > fw * fh * 0.6) return fullBox;
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    const x = Math.min(Math.max(cx - w / 2, fx), fx + fw - w);
    const y = Math.min(Math.max(cy - h / 2, fy), fy + fh - h);
    return `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;
  }, [focus, highlight, fullBox, vertexPos, geo, corners]);

  // Static terrain layer only depends on the tiles.
  const terrain = useMemo(() => {
    const order = tiles.map((_, h) => h).sort((a, b) => tiles[a].r - tiles[b].r || tiles[a].q - tiles[b].q);
    const surfaces: ReactNode[] = [];
    const decor: { y: number; node: ReactNode }[] = [];
    for (const h of order) {
      const t = tiles[h];
      const pal = PALETTE[t.terrain];
      const top = corners(h);
      if (iso) {
        const base = corners(h, 0);
        const side = [top[1], top[2], top[3], top[4], top[5], base[5], base[4], base[3], base[2], base[1]];
        surfaces.push(<polygon key={`s${h}`} points={pts(side)} fill={pal.side} />);
      }
      surfaces.push(
        <polygon
          key={`t${h}`}
          points={pts(top)}
          fill={`url(#${uid}-${t.terrain})`}
          stroke={t.terrain === 'sea' ? 'rgb(255 255 255 / 0.07)' : 'rgb(0 0 0 / 0.18)'}
          strokeWidth="0.25"
          strokeLinejoin="round"
        />,
      );
      if (t.terrain !== 'sea') {
        // Sandy beach where land meets water.
        geo.hexEdges[h].forEach((e, i) => {
          const other = geo.edges[e].hexes.find((o) => o !== h);
          if (other !== undefined && tiles[other].terrain !== 'sea') return;
          const [a, b] = [top[i], top[(i + 1) % 6]];
          surfaces.push(<line key={`b${h}-${i}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#e8d8a6" strokeWidth="0.7" strokeLinecap="round" opacity="0.85" />);
        });
        if (t.terrain === 'fields') {
          const [cx, cy] = centers[h];
          surfaces.push(
            <g key={`f${h}`} clipPath={`url(#${uid}-clip${h})`} stroke="#c49a30" strokeWidth="0.55" opacity="0.8">
              {Array.from({ length: 9 }, (_, i) => (
                <line key={i} x1={cx - 12 + i * 3} y1={cy - 9} x2={cx - 6 + i * 3} y2={cy + 9} />
              ))}
            </g>,
          );
        }
        if (t.terrain === 'gold') {
          const [cx, cy] = centers[h];
          surfaces.push(
            <path
              key={`r${h}`}
              clipPath={`url(#${uid}-clip${h})`}
              d={`M${cx - 10} ${cy + 3 * pr.k} C${cx - 5} ${cy - 3 * pr.k}, ${cx - 2} ${cy + 7 * pr.k}, ${cx + 3} ${cy + 4 * pr.k} S${cx + 8} ${cy - 5 * pr.k}, ${cx + 11} ${cy - 2 * pr.k}`}
              stroke="#4fa3c9" strokeWidth="1.5" fill="none" strokeLinecap="round"
            />,
          );
        }
      }
      decor.push(...decorations(t, h, centers[h][0], centers[h][1], pr.k));
    }
    decor.sort((a, b) => a.y - b.y);
    const clips = tiles.map((t, h) =>
      t.terrain === 'fields' || t.terrain === 'gold' ? (
        <clipPath key={h} id={`${uid}-clip${h}`}><polygon points={pts(corners(h))} /></clipPath>
      ) : null,
    );
    return { surfaces, decor: decor.map((d) => d.node), clips };
  }, [tiles, iso, uid, geo, centers, corners, pr.k]);

  const color = (seat: number) => state.seats[seat]?.color ?? '#888';
  const edgeMid = (e: number) => {
    const [a, b] = geo.edges[e].v;
    return [(vertexPos[a][0] + vertexPos[b][0]) / 2, (vertexPos[a][1] + vertexPos[b][1]) / 2] as [number, number];
  };
  const shipPos = (e: number): [number, number] => {
    const [mx, my] = edgeMid(e);
    const sea = seaSide(geo, tiles, e);
    if (sea === undefined) return [mx, my];
    const [cx, cy] = centers[sea];
    return [mx + (cx - mx) * 0.3, my + (cy - my) * 0.3 + 1];
  };

  const harbors = state.harbors.map((hb) => {
    const sea = seaSide(geo, tiles, hb.edge);
    const [a, b] = geo.edges[hb.edge].v.map((v) => vertexPos[v]);
    const [mx, my] = edgeMid(hb.edge);
    const [cx, cy] = sea !== undefined ? centers[sea] : [mx, my];
    const bx = mx + (cx - mx) * 0.62;
    const by = my + (cy - my) * 0.62;
    const plank = (p: [number, number]) => [p[0] + (bx - p[0]) * 0.55, p[1] + (by - p[1]) * 0.55];
    return (
      <g key={`h${hb.edge}`}>
        {[a, b].map((p, i) => {
          const [x2, y2] = plank(p);
          return <line key={i} x1={p[0]} y1={p[1]} x2={x2} y2={y2} stroke="#8a6a3a" strokeWidth="0.9" strokeLinecap="round" />;
        })}
        <HarborBadge x={bx} y={by} type={hb.type} />
      </g>
    );
  });

  const roads: ReactNode[] = [];
  const boats: { y: number; node: ReactNode }[] = [];
  for (const [key, r] of Object.entries(state.routes)) {
    const e = Number(key);
    if (r.ship) {
      const [x, y] = shipPos(e);
      boats.push({ y, node: <Boat key={`sh${e}`} x={x} y={y} color={color(r.seat)} /> });
    } else {
      const [a, b] = geo.edges[e].v.map((v) => vertexPos[v]);
      const [x1, y1] = shrink(a, b);
      const [x2, y2] = shrink(b, a);
      roads.push(
        <g key={`rd${e}`} className="el-fade">
          <line x1={x1} y1={y1 + 0.5} x2={x2} y2={y2 + 0.5} stroke="rgb(0 0 0 / 0.35)" strokeWidth="2.1" strokeLinecap="round" />
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={OUTLINE} strokeWidth="2" strokeLinecap="round" />
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color(r.seat)} strokeWidth="1.3" strokeLinecap="round" />
        </g>,
      );
    }
  }
  const houses = Object.entries(state.buildings)
    .map(([key, b]) => ({ v: Number(key), b }))
    .sort((a, b) => vertexPos[a.v][1] - vertexPos[b.v][1])
    .map(({ v, b }) => <House key={`b${v}-${b.city}`} x={vertexPos[v][0]} y={vertexPos[v][1]} color={color(b.seat)} city={b.city} />);

  const [rx, ry] = centers[state.robber] ?? [0, 0];
  const [px, py] = centers[state.pirate] ?? [0, 0];

  const pick = (kind: PickKind, id: number) => onPick?.(kind, id);
  const isSel = (kind: PickKind, id: number) => selected?.kind === kind && selected.id === id;

  return (
    <svg viewBox={viewBox} className={className} preserveAspectRatio="xMidYMid meet" role="img">
      <defs>
        {(Object.keys(PALETTE) as Terrain[]).map((t) => (
          <linearGradient key={t} id={`${uid}-${t}`} x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" stopColor={PALETTE[t].light} />
            <stop offset="1" stopColor={PALETTE[t].top} />
          </linearGradient>
        ))}
        {terrain.clips}
      </defs>
      {terrain.surfaces}
      {harbors}
      {terrain.decor}
      {tiles.map((t, h) =>
        t.number != null ? (
          <NumberToken
            key={`n${h}`}
            x={centers[h][0]}
            y={centers[h][1] - (iso ? 0.6 : 0)}
            n={t.number}
            glow={rolled && rolled.sum === t.number && h !== state.robber ? rolled.seq : null}
          />
        ) : null,
      )}
      {roads}
      {boats.sort((a, b) => a.y - b.y).map((b) => b.node)}
      {houses}
      <Bandit x={rx - (tiles[state.robber]?.number != null ? 3.6 : 0)} y={ry + 1} />
      <Pirate x={px} y={py + 1.2} />

      {highlight?.hexes?.map((h) => (
        <polygon
          key={`hh${h}`}
          points={pts(corners(h))}
          fill={isSel('hex', h) ? 'rgb(251 191 36 / 0.35)' : 'rgb(251 191 36 / 0.1)'}
          stroke="#fbbf24"
          strokeWidth={isSel('hex', h) ? 1 : 0.45}
          className={isSel('hex', h) ? '' : 'el-pulse'}
          onClick={() => pick('hex', h)}
          style={{ cursor: 'pointer' }}
        />
      ))}
      {highlight?.edges?.map((e) => {
        const [a, b] = geo.edges[e].v.map((v) => vertexPos[v]);
        const sel = isSel('edge', e);
        return (
          <g key={`he${e}`} onClick={() => pick('edge', e)} style={{ cursor: 'pointer' }}>
            <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="transparent" strokeWidth="5" />
            <line
              x1={a[0] + (b[0] - a[0]) * 0.2} y1={a[1] + (b[1] - a[1]) * 0.2} x2={b[0] + (a[0] - b[0]) * 0.2} y2={b[1] + (a[1] - b[1]) * 0.2}
              stroke="#fbbf24" strokeWidth={sel ? 2 : 1.1} strokeLinecap="round" className={sel ? '' : 'el-pulse'}
            />
          </g>
        );
      })}
      {highlight?.vertices?.map((v) => {
        const [x, y] = vertexPos[v];
        const sel = isSel('vertex', v);
        return (
          <g key={`hv${v}`} onClick={() => pick('vertex', v)} style={{ cursor: 'pointer' }}>
            <circle cx={x} cy={y} r="4.2" fill="transparent" />
            <circle cx={x} cy={y} r={sel ? 2 : 1.4} fill={sel ? '#fbbf24' : 'rgb(251 191 36 / 0.3)'} stroke="#fbbf24" strokeWidth="0.45" className={sel ? '' : 'el-pulse'} />
          </g>
        );
      })}
    </svg>
  );
}

export const Board = memo(BoardImpl);
