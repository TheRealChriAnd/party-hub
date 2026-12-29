import { memo, useId, useMemo, type ReactNode } from 'react';
import { CORNER_OFFSETS, SQRT3_2, type Geometry } from './hex';
import { RESOURCE_COLORS, ResourceGlyph } from './icons';
import { geometryFor, isVillageCorner, type Building, type Harbor, type Route, type Terrain, type Tile } from './rules';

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
  fog: { top: '#aab6c4', light: '#d5dde6', side: '#6f7c8c' },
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
  /** Fit the view to the land (plus padding) instead of the whole map. */
  crop?: boolean;
  /** Space around the land when cropping: top, right, bottom, left (SVG units). */
  padding?: readonly [number, number, number, number];
  /** Surround the map with fog so it runs off the edges of the view. */
  fill?: boolean;
  /** Frame exactly the whole map and fill the view with it (edges may be cut off). */
  cover?: boolean;
  /** Zoom further in to the highlighted targets so they are easy to tap. */
  focus?: boolean;
  highlight?: { vertices?: number[]; edges?: number[]; hexes?: number[] };
  selected?: { kind: PickKind; id: number } | null;
  onPick?(kind: PickKind, id: number): void;
  /** Tiles with this number light up (the latest roll). */
  rolled?: { sum: number; seq: number } | null;
  /** Burst effect where something was just built. */
  fx?: { seq: number; kind: 'vertex' | 'edge'; id: number; color: string } | null;
  /** Fog clearing off freshly revealed tiles. */
  lifting?: { seq: number; hexes: number[] } | null;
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

function Cloud({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.toFixed(2)})`} fill="#f4f7fa">
      <ellipse cx="0" cy="0.5" rx="3.4" ry="0.9" fill="rgb(60 72 90 / 0.18)" />
      <ellipse cx="-1.5" cy="-0.3" rx="1.6" ry="1.1" opacity="0.85" />
      <ellipse cx="0.4" cy="-0.9" rx="1.9" ry="1.5" opacity="0.9" />
      <ellipse cx="2" cy="-0.2" rx="1.4" ry="1" opacity="0.85" />
    </g>
  );
}

const DECOR_COUNT: Partial<Record<Terrain, number>> = { forest: 9, mountains: 4, hills: 5, pasture: 4, desert: 4, gold: 5, sea: 2, fog: 3 };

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
      case 'fog': node = <Cloud key={key} x={x} y={y - 0.6} s={s} />; break;
    }
    out.push({ y, node });
  });
  return out;
}

function NumberToken({ x, y, n }: { x: number; y: number; n: number }) {
  const hot = n === 6 || n === 8;
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}>
      <ellipse cx="0.25" cy="0.9" rx="3" ry="2.7" fill="rgb(0 0 0 / 0.3)" />
      <circle cy="0.45" r="2.9" fill="#b59a6a" />
      <circle r="2.9" fill="#f6eedb" />
      <circle r="2.35" fill="none" stroke="#e3d5b5" strokeWidth="0.2" />
      <text y="1.05" textAnchor="middle" fontSize="3" fontWeight="800" fill={hot ? '#c0392b' : '#2b2b2b'} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
        {n}
      </text>
    </g>
  );
}

// ---------- pieces ----------

const OUTLINE = '#141417';
const DEEP = 'rgb(0 0 0 / 0.45)';
const LIGHT = 'rgb(255 255 255 / 0.28)';

/** Draws the same outline twice: once in the player colour, once as a shade on top. */
function Face({ d, color, shade }: { d: string; color: string; shade?: string }) {
  return (
    <>
      <path d={d} fill={color} stroke={OUTLINE} strokeWidth="0.3" strokeLinejoin="round" />
      {shade && <path d={d} fill={shade} />}
    </>
  );
}

type P = [number, number];
const EDGE = 'rgb(16 12 10 / 0.7)';
const path = (ps: P[]) => `M${ps.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' L')} Z`;
/** Receding direction of the pieces' depth (back and to the right). */
const DEPTH: P = [0.62, -0.4];

/** One flat face in the player colour, with an optional shade and the shared top-lit sheen. */
function Side({ ps, color, shade, sheen = false }: { ps: P[]; color: string; shade?: string; sheen?: boolean }) {
  const d = path(ps);
  return (
    <>
      <path d={d} fill={color} />
      {shade && <path d={d} fill={shade} />}
      {sheen && <path d={d} fill="url(#el-sheen)" />}
      <path d={d} fill="none" stroke={EDGE} strokeWidth="0.16" strokeLinejoin="round" />
    </>
  );
}

const WINDOW = '#ffe3a1';

/** A gabled house block standing on the baseline, front face from x to x + w. */
function Gabled({ x, w, d, h, roof, color, door = false, windows = 0 }: {
  x: number; w: number; d: number; h: number; roof: number; color: string; door?: boolean; windows?: number;
}) {
  const [dx, dy] = [DEPTH[0] * d, DEPTH[1] * d];
  const apex: P = [x + w / 2, -h - roof];
  const o = 0.28; // eave overhang
  const front: P[] = [[x, 0], [x + w, 0], [x + w, -h], apex, [x, -h]];
  const side: P[] = [[x + w, 0], [x + w + dx, dy], [x + w + dx, -h + dy], [x + w, -h]];
  const slope: P[] = [
    [apex[0] - dx * 0.08, apex[1] + dy * -0.08 - 0.05],
    [apex[0] + dx * 1.06, apex[1] + dy * 1.06],
    [x + w + dx * 1.06 + o, -h + dy * 1.06 + o * 0.6],
    [x + w + o - dx * 0.08, -h + o * 0.6 - dy * 0.08],
  ];
  return (
    <>
      <Side ps={side} color={color} shade="rgb(0 0 0 / 0.34)" />
      <Side ps={front} color={color} sheen />
      <Side ps={slope} color={color} shade="rgb(0 0 0 / 0.44)" />
      {/* front roof rim */}
      <path d={`M${x - o} ${-h + o * 0.6} L${apex[0]} ${apex[1] - 0.05}`} stroke={color} strokeWidth="0.42" strokeLinecap="round" />
      <path d={`M${x - o} ${-h + o * 0.6} L${apex[0]} ${apex[1] - 0.05}`} stroke="rgb(0 0 0 / 0.3)" strokeWidth="0.42" strokeLinecap="round" />
      <path d={`M${apex[0] + 0.1} ${apex[1] - 0.15} L${apex[0] + dx} ${apex[1] + dy - 0.1}`} stroke="rgb(255 255 255 / 0.5)" strokeWidth="0.18" strokeLinecap="round" />
      {door && <path d={`M${x + w / 2 - 0.36} 0 V${-0.95} a0.36 0.36 0 0 1 0.72 0 V0 Z`} fill="rgb(30 18 10 / 0.75)" />}
      {Array.from({ length: windows }, (_, i) => {
        const cx = x + ((i + 1) * w) / (windows + 1);
        return <rect key={i} x={cx - 0.27} y={-h + 0.45} width="0.54" height="0.62" rx="0.08" fill={WINDOW} stroke="rgb(30 18 10 / 0.6)" strokeWidth="0.1" />;
      })}
    </>
  );
}

/** A square tower with a pointed roof. */
function Tower({ x, w, h, roof, color, cap }: { x: number; w: number; h: number; roof: number; color: string; cap?: string }) {
  const [dx, dy] = [DEPTH[0] * w * 0.8, DEPTH[1] * w * 0.8];
  const front: P[] = [[x, 0], [x + w, 0], [x + w, -h], [x, -h]];
  const side: P[] = [[x + w, 0], [x + w + dx, dy], [x + w + dx, -h + dy], [x + w, -h]];
  const tip: P = [x + (w + dx) / 2, -h - roof + dy / 2];
  return (
    <>
      <Side ps={side} color={color} shade="rgb(0 0 0 / 0.34)" />
      <Side ps={front} color={color} sheen />
      <Side ps={[[x - 0.15, -h + 0.1], [x + w + 0.1, -h + 0.1], tip]} color={cap ?? color} shade={cap ? undefined : 'rgb(0 0 0 / 0.2)'} />
      <Side ps={[[x + w + 0.1, -h + 0.1], [x + w + dx + 0.1, -h + dy], tip]} color={cap ?? color} shade="rgb(0 0 0 / 0.45)" />
      <rect x={x + w / 2 - 0.25} y={-h + 0.6} width="0.5" height="0.75" rx="0.25" fill={WINDOW} stroke="rgb(30 18 10 / 0.6)" strokeWidth="0.1" />
    </>
  );
}

function Shadow({ rx, cx = 0.6 }: { rx: number; cx?: number }) {
  return (
    <>
      <ellipse cx={cx} cy="0.15" rx={rx + 0.6} ry={rx * 0.34 + 0.3} fill="rgb(0 0 0 / 0.16)" />
      <ellipse cx={cx} cy="0.1" rx={rx} ry={rx * 0.3} fill="rgb(0 0 0 / 0.28)" />
    </>
  );
}

function Village({ color }: { color: string }) {
  return (
    <>
      <Shadow rx={2.6} />
      <Gabled x={-1.6} w={3.2} d={2.6} h={2.1} roof={1.6} color={color} door />
    </>
  );
}

function City({ color }: { color: string }) {
  return (
    <>
      <Shadow rx={3.8} cx={0.5} />
      <Tower x={-3.3} w={1.9} h={4.6} roof={2.2} color={color} />
      <Gabled x={-1.4} w={3.6} d={2.6} h={2.3} roof={1.7} color={color} door windows={0} />
      <rect x="1.05" y="-1.7" width="0.6" height="0.7" rx="0.08" fill={WINDOW} stroke="rgb(30 18 10 / 0.6)" strokeWidth="0.1" />
    </>
  );
}

/** A city with a tall gold-domed tower rising behind it. */
function Metropolis({ color }: { color: string }) {
  const gold = '#e9bd45';
  return (
    <g transform="translate(-0.5 0)">
      <Shadow rx={4.6} cx={1} />
      <g transform="translate(1.6 -1.3)">
        <Tower x={0} w={2.1} h={6.6} roof={0} color={color} />
        <path d="M-0.15 -6.5 Q1.6 -10.2 3.6 -6.95 Z" fill={gold} stroke={EDGE} strokeWidth="0.16" />
        <path d="M0.6 -7.4 Q1.3 -8.9 2.1 -8.6" stroke="rgb(255 255 255 / 0.6)" strokeWidth="0.22" fill="none" strokeLinecap="round" />
        <path d="M1.65 -9.1 V-10.4" stroke={EDGE} strokeWidth="0.2" />
        <circle cx="1.65" cy="-10.55" r="0.32" fill={gold} stroke={EDGE} strokeWidth="0.12" />
        <path d="M0 -4.6 H2.1 L2.1 -4.6 L3.1 -5.25" stroke={gold} strokeWidth="0.32" fill="none" />
      </g>
      <City color={color} />
    </g>
  );
}

function House({ x, y, color, city, metro }: { x: number; y: number; color: string; city: boolean; metro?: boolean }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(1.25)`}>
      <g className="el-drop">{metro ? <Metropolis color={color} /> : city ? <City color={color} /> : <Village color={color} />}</g>
    </g>
  );
}

/** A wooden beam between two board corners, extruded so its side shows. */
function Road({ a, b, color }: { a: number[]; b: number[]; color: string }) {
  const p1 = shrink(a, b);
  const p2 = shrink(b, a);
  const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) || 1;
  const [nx, ny] = [(-(p2[1] - p1[1]) / len) * 0.62, ((p2[0] - p1[0]) / len) * 0.62];
  const top: P[] = [[p1[0] + nx, p1[1] + ny], [p2[0] + nx, p2[1] + ny], [p2[0] - nx, p2[1] - ny], [p1[0] - nx, p1[1] - ny]];
  const t = 0.65;
  const lower = top.map(([x, y]): P => [x, y + t]);
  // The visible side runs along whichever long edge is nearer the viewer.
  const front = ny >= 0 ? [top[0], top[1]] : [top[3], top[2]];
  const side: P[] = [front[0], front[1], [front[1][0], front[1][1] + t], [front[0][0], front[0][1] + t]];
  const ridge = ny >= 0 ? [top[3], top[2]] : [top[0], top[1]];
  return (
    <g className="el-drop">
      <path d={path(lower.map(([x, y]): P => [x + 0.25, y + 0.35]))} fill="rgb(0 0 0 / 0.3)" />
      <Side ps={lower} color={color} shade="rgb(0 0 0 / 0.45)" />
      <Side ps={side} color={color} shade="rgb(0 0 0 / 0.38)" />
      <Side ps={top} color={color} sheen />
      <path d={`M${ridge[0][0].toFixed(2)} ${ridge[0][1].toFixed(2)} L${ridge[1][0].toFixed(2)} ${ridge[1][1].toFixed(2)}`} stroke="rgb(255 255 255 / 0.45)" strokeWidth="0.2" strokeLinecap="round" />
    </g>
  );
}

function Ship({ color, pirate = false }: { color: string; pirate?: boolean }) {
  const sail = pirate ? '#2c2c33' : '#f7f2e6';
  return (
    <>
      <ellipse cx="0" cy="0.55" rx="3.2" ry="0.8" fill="rgb(0 0 0 / 0.3)" />
      <path d="M-3.4 0.6 Q0 1.4 3.4 0.6" stroke="rgb(255 255 255 / 0.45)" strokeWidth="0.25" fill="none" strokeLinecap="round" />
      <path d="M0 -1 V-6" stroke="#4a3220" strokeWidth="0.35" strokeLinecap="round" />
      <path d="M0.25 -5.6 Q2.9 -3.7 0.25 -1.5 Z" fill={sail} stroke={OUTLINE} strokeWidth="0.22" strokeLinejoin="round" />
      <path d="M-0.25 -4.9 Q-2.3 -3.3 -0.25 -1.6 Z" fill={sail} stroke={OUTLINE} strokeWidth="0.22" strokeLinejoin="round" />
      <path d="M-0.25 -4.9 Q-2.3 -3.3 -0.25 -1.6 Z" fill="rgb(0 0 0 / 0.12)" />
      {pirate ? (
        <g transform="translate(1.05 -3.5)">
          <circle r="0.55" fill="#f2efe6" />
          <circle cx="-0.2" cy="-0.05" r="0.13" fill="#2c2c33" />
          <circle cx="0.2" cy="-0.05" r="0.13" fill="#2c2c33" />
        </g>
      ) : (
        <path d="M0.25 -4 Q1.6 -3.4 1.7 -3" stroke={color} strokeWidth="0.5" fill="none" />
      )}
      <path d="M0 -6 L1.5 -5.65 L0 -5.3 Z" fill={pirate ? '#e5484d' : color} stroke={OUTLINE} strokeWidth="0.15" strokeLinejoin="round" />
      <Face d="M-3.1 -1.1 H3.1 Q2.7 0.6 1.8 0.75 H-1.9 Q-2.8 0.5 -3.1 -1.1 Z" color={pirate ? '#1f1f25' : color} />
      <path d="M-2.75 -0.2 H2.8 Q2.5 0.6 1.8 0.75 H-1.9 Q-2.5 0.55 -2.75 -0.2 Z" fill={DEEP} />
      <path d="M-2.9 -0.85 H2.9" stroke={LIGHT} strokeWidth="0.25" />
    </>
  );
}

function Boat({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(1.15)`}>
      <g className="el-drop"><Ship color={color} /></g>
    </g>
  );
}

function Bandit({ x, y }: { x: number; y: number }) {
  return (
    <g style={{ transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`, transition: 'transform 0.7s cubic-bezier(0.16, 1, 0.3, 1)' }}>
      <ellipse cx="0" cy="0.4" rx="2.4" ry="0.85" fill="rgb(0 0 0 / 0.45)" />
      <path d="M-2.1 0.5 C-2.1 -1.6 -1.6 -3.4 -1.05 -4.4 C-1.2 -6.4 1.2 -6.4 1.05 -4.4 C1.6 -3.4 2.1 -1.6 2.1 0.5 Q0 1.1 -2.1 0.5 Z" fill="#3a3346" stroke="#0e0c12" strokeWidth="0.3" strokeLinejoin="round" />
      <path d="M0.2 -5.9 C1.2 -5.5 1.1 -4.4 1.05 -4.4 C1.6 -3.4 2.1 -1.6 2.1 0.5 Q1 0.85 0.3 0.85 C0.9 -1.2 0.9 -3.6 0.2 -5.9 Z" fill="rgb(0 0 0 / 0.3)" />
      <path d="M-1.55 -0.2 C-1.5 -1.8 -1.2 -3.2 -0.8 -4" stroke="rgb(255 255 255 / 0.14)" strokeWidth="0.35" fill="none" strokeLinecap="round" />
      <ellipse cx="0" cy="-4.7" rx="0.78" ry="0.72" fill="#0c0a10" />
      <circle cx="-0.27" cy="-4.72" r="0.14" fill="#fcd34d" />
      <circle cx="0.27" cy="-4.72" r="0.14" fill="#fcd34d" />
    </g>
  );
}

function Pirate({ x, y }: { x: number; y: number }) {
  return (
    <g style={{ transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(1.2)`, transition: 'transform 0.7s cubic-bezier(0.16, 1, 0.3, 1)' }}>
      <Ship color="#1f1f25" pirate />
    </g>
  );
}

/** A wooden pier from the coast out to a round sign showing the trade rate. */
function HarborPier({ from, to, type }: { from: [number, number]; to: [number, number]; type: Harbor['type'] }) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / len, dy / len];
  const [nx, ny] = [-uy * 1.05, ux * 1.05];
  const deck = len - 2.2;
  const end: [number, number] = [from[0] + ux * deck, from[1] + uy * deck];
  const corner = (p: [number, number], s: number) => `${(p[0] + nx * s).toFixed(2)},${(p[1] + ny * s).toFixed(2)}`;
  const planks = Array.from({ length: Math.max(2, Math.floor(deck / 0.9)) }, (_, i) => {
    const t = (i + 1) * (deck / (Math.floor(deck / 0.9) + 1));
    const [px, py] = [from[0] + ux * t, from[1] + uy * t];
    return <line key={i} x1={px + nx} y1={py + ny} x2={px - nx} y2={py - ny} stroke="#6b4a2b" strokeWidth="0.14" />;
  });
  const ring = type === 'any' ? '#e8dcc0' : RESOURCE_COLORS[type];
  return (
    <g>
      <polygon points={`${corner(from, 1)} ${corner(end, 1)} ${corner(end, -1)} ${corner(from, -1)}`} transform="translate(0 0.7)" fill="rgb(0 0 0 / 0.3)" />
      <polygon points={`${corner(from, 1)} ${corner(end, 1)} ${corner(end, -1)} ${corner(from, -1)}`} fill="#a77b4c" stroke="#4a3220" strokeWidth="0.22" strokeLinejoin="round" />
      {planks}
      {[1, -1].map((s) => (
        <circle key={s} cx={end[0] + nx * s} cy={end[1] + ny * s} r="0.32" fill="#4a3220" />
      ))}
      <g transform={`translate(${to[0].toFixed(2)} ${to[1].toFixed(2)})`}>
        <ellipse cx="0.25" cy="0.95" rx="3.1" ry="2.7" fill="rgb(0 0 0 / 0.3)" />
        <circle r="3" fill="#fbf7ee" stroke={ring} strokeWidth="0.6" />
        {type === 'any' ? (
          <text y="0.95" textAnchor="middle" fontSize="2.5" fontWeight="800" fill="#2b2b2b" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>3:1</text>
        ) : (
          <>
            <g transform="translate(-1.75 -2.4) scale(0.146)"><ResourceGlyph resource={type} /></g>
            <rect x="-1.65" y="1.25" width="3.3" height="1.55" rx="0.77" fill="#26262c" />
            <text y="2.45" textAnchor="middle" fontSize="1.25" fontWeight="800" fill="#fff" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>2:1</text>
          </>
        )}
      </g>
    </g>
  );
}

/** One-off burst where something was just built. */
function BuildBurst({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`} pointerEvents="none">
      <circle r="9" fill={color} opacity="0" className="el-flash" />
      <circle r="9" fill="none" stroke={color} strokeWidth="0.9" className="el-ring" />
      <circle r="9" fill="none" stroke="#fff" strokeWidth="0.5" className="el-ring" style={{ animationDelay: '0.18s' }} />
      {Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        return (
          <line
            key={i}
            x1={Math.cos(a) * 3} y1={Math.sin(a) * 3} x2={Math.cos(a) * 5} y2={Math.sin(a) * 5}
            stroke={i % 2 ? '#fde68a' : color} strokeWidth="0.6" strokeLinecap="round" className="el-spark"
            style={{ ['--sx' as string]: `${(Math.cos(a) * 5).toFixed(2)}px`, ['--sy' as string]: `${(Math.sin(a) * 5).toFixed(2)}px` }}
          />
        );
      })}
    </g>
  );
}

// ---------- board ----------

type Pt = [number, number];

function useLayout(tiles: Tile[], iso: boolean, crop: boolean, padding: readonly [number, number, number, number], fill: boolean, cover: boolean) {
  const [pt, pr, pb, pl] = padding;
  return useMemo(() => {
    const geo = geometryFor(tiles);
    const proj = projector(iso);
    const z = (h: number) => (tiles[h].terrain === 'sea' ? proj.sea : proj.land);
    const vz = (v: number) => Math.max(...geo.vertices[v].hexes.map(z));
    const vertexPos = geo.vertices.map((vx, i) => proj.p(vx.x, vx.y, vz(i)));
    const centers = tiles.map((t, h) => proj.p(2 * t.q + t.r, 3 * t.r, z(h)));
    const poly = (q: number, r: number, zz: number): Pt[] =>
      CORNER_OFFSETS.map(([dx, dy]) => proj.p(2 * q + r + dx, 3 * r + dy, zz));
    const corners = (h: number, zz = z(h)) => poly(tiles[h].q, tiles[h].r, zz);

    // Extra sea around the map so the board runs off the screen edge instead of ending in a jagged rim.
    const filler: { q: number; r: number }[] = [];
    if (fill) {
      const taken = new Set(tiles.map((t) => `${t.q},${t.r}`));
      const rs = tiles.map((t) => t.r);
      const xs = tiles.map((t) => 2 * t.q + t.r);
      const [r0, r1, x0, x1] = [Math.min(...rs) - 7, Math.max(...rs) + 7, Math.min(...xs) - 16, Math.max(...xs) + 16];
      for (let r = r0; r <= r1; r++) {
        for (let q = Math.ceil((x0 - r) / 2); 2 * q + r <= x1; q++) {
          if (!taken.has(`${q},${r}`)) filler.push({ q, r });
        }
      }
    }

    let [bx0, by0, bx1, by1] = [Infinity, Infinity, -Infinity, -Infinity];
    tiles.forEach((t, h) => {
      if (crop && !cover && t.terrain === 'sea') return;
      for (const [x, y] of [...corners(h), ...corners(h, 0)]) {
        bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y);
      }
    });
    // Cover: cut inside the jagged rim (half a hex on the sides, the zigzag on top and bottom) so only real tiles show.
    const [t, r, b, l] = cover ? [-S * 0.5, -S * SQRT3_2, -S * 0.5, -S * SQRT3_2] : crop ? [pt, pr, pb, pl] : [1.5, 1.5, 1.5, 1.5];
    const box = { x: bx0 - l, y: by0 - t, w: bx1 - bx0 + l + r, h: by1 - by0 + t + b };
    return { geo, proj, vertexPos, centers, corners, poly, filler, box };
  }, [tiles, iso, crop, pt, pr, pb, pl, fill, cover]);
}

function seaSide(geo: Geometry, tiles: Tile[], edge: number): number | undefined {
  return geo.edges[edge].hexes.find((h) => tiles[h].terrain === 'sea');
}

const DEFAULT_PADDING = [11, 7, 7, 7] as const;
const fmtBox = (b: { x: number; y: number; w: number; h: number }) => `${b.x.toFixed(1)} ${b.y.toFixed(1)} ${b.w.toFixed(1)} ${b.h.toFixed(1)}`;

function BoardImpl({
  state, iso = false, crop = false, padding = DEFAULT_PADDING, fill = false, cover = false, focus = false,
  highlight, selected, onPick, rolled, fx, lifting, className = '',
}: BoardProps) {
  const uid = useId().replace(/:/g, '');
  const { tiles } = state;
  const { geo, proj, vertexPos, centers, corners, poly, filler, box } = useLayout(tiles, iso, crop, padding, fill, cover);

  const viewBox = useMemo(() => {
    if (!focus || !highlight) return fmtBox(box);
    const points = [
      ...(highlight.vertices ?? []).map((v) => vertexPos[v]),
      ...(highlight.edges ?? []).flatMap((e) => geo.edges[e].v.map((v) => vertexPos[v])),
      ...(highlight.hexes ?? []).flatMap((h) => corners(h)),
    ];
    if (!points.length) return fmtBox(box);
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const pad = 9;
    const min = 46;
    const w = Math.max(min, Math.max(...xs) - Math.min(...xs) + pad * 2);
    const h = Math.max(min, Math.max(...ys) - Math.min(...ys) + pad * 2);
    // Not worth zooming when the targets already cover most of the board.
    if (w * h > box.w * box.h * 0.6) return fmtBox(box);
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    const x = Math.min(Math.max(cx - w / 2, box.x), box.x + box.w - w);
    const y = Math.min(Math.max(cy - h / 2, box.y), box.y + box.h - h);
    return fmtBox({ x, y, w, h });
  }, [focus, highlight, box, vertexPos, geo, corners]);

  // Static terrain layer only depends on the tiles.
  const terrain = useMemo(() => {
    const sea: ReactNode[] = [];
    const seaDecor: ReactNode[] = [];
    const seaTile = (q: number, r: number, key: string, seed: number, edge = false) => {
      const pal = PALETTE.sea;
      const kind = edge ? 'fog' : 'sea';
      sea.push(
        <polygon key={key} points={pts(poly(q, r, proj.sea))} fill={`url(#${uid}-${kind})`} stroke={edge ? PALETTE.fog.light : pal.light} strokeOpacity="0.35" strokeWidth="0.25" strokeLinejoin="round" />,
      );
      const [cx, cy] = proj.p(2 * q + r, 3 * r, proj.sea);
      seaDecor.push(...decorations({ q, r, terrain: kind, number: null, island: 0 } as Tile, seed, cx, cy, proj.k).map((d) => d.node));
    };
    // With fog, beyond the map is the unexplored edge of the world; otherwise open sea.
    const fogged = tiles.some((t) => t.terrain === 'fog');
    filler.forEach((f, i) => seaTile(f.q, f.r, `f${i}`, 5000 + i, fogged));
    tiles.forEach((t, h) => t.terrain === 'sea' && seaTile(t.q, t.r, `t${h}`, h));

    const land: ReactNode[] = [];
    const decor: { y: number; node: ReactNode }[] = [];
    const order = tiles.map((_, h) => h).filter((h) => tiles[h].terrain !== 'sea').sort((a, b) => tiles[a].r - tiles[b].r || tiles[a].q - tiles[b].q);
    for (const h of order) {
      const t = tiles[h];
      const pal = PALETTE[t.terrain];
      const top = corners(h);
      if (iso) {
        // Land stands on the sea surface, so its sides end at sea level.
        const base = corners(h, proj.sea);
        const side = [top[1], top[2], top[3], top[4], top[5], base[5], base[4], base[3], base[2], base[1]];
        land.push(<polygon key={`s${h}-${t.terrain}`} points={pts(side)} fill={pal.side} />);
      }
      land.push(
        <polygon key={`t${h}-${t.terrain}`} data-hex={h} points={pts(top)} fill={`url(#${uid}-${t.terrain})`} stroke="rgb(0 0 0 / 0.2)" strokeWidth="0.25" strokeLinejoin="round" />,
      );
      const [cx, cy] = centers[h];
      if (t.terrain === 'fields') {
        land.push(
          <g key={`f${h}`} clipPath={`url(#${uid}-clip${h})`} stroke="#c49a30" strokeWidth="0.55" opacity="0.8">
            {Array.from({ length: 9 }, (_, i) => (
              <line key={i} x1={cx - 12 + i * 3} y1={cy - 9} x2={cx - 6 + i * 3} y2={cy + 9} />
            ))}
          </g>,
        );
      }
      if (t.terrain === 'gold') {
        land.push(
          <path
            key={`r${h}`}
            clipPath={`url(#${uid}-clip${h})`}
            d={`M${cx - 10} ${cy + 3 * proj.k} C${cx - 5} ${cy - 3 * proj.k}, ${cx - 2} ${cy + 7 * proj.k}, ${cx + 3} ${cy + 4 * proj.k} S${cx + 8} ${cy - 5 * proj.k}, ${cx + 11} ${cy - 2 * proj.k}`}
            stroke="#4fa3c9" strokeWidth="1.5" fill="none" strokeLinecap="round"
          />,
        );
      }
      decor.push(...decorations(t, h, cx, cy, proj.k));
    }
    decor.sort((a, b) => a.y - b.y);
    const clips = tiles.map((t, h) =>
      t.terrain === 'fields' || t.terrain === 'gold' ? (
        <clipPath key={h} id={`${uid}-clip${h}`}><polygon points={pts(corners(h))} /></clipPath>
      ) : null,
    );
    return { sea, seaDecor, land, decor: decor.map((d) => d.node), clips };
  }, [tiles, iso, uid, centers, corners, poly, filler, proj]);

  const color = (seat: number) => state.seats[seat]?.color ?? '#888';
  const edgeMid = (e: number): Pt => {
    const [a, b] = geo.edges[e].v;
    return [(vertexPos[a][0] + vertexPos[b][0]) / 2, (vertexPos[a][1] + vertexPos[b][1]) / 2];
  };
  const shipPos = (e: number): Pt => {
    const [mx, my] = edgeMid(e);
    const sea = seaSide(geo, tiles, e);
    if (sea === undefined) return [mx, my];
    const [cx, cy] = centers[sea];
    return [mx + (cx - mx) * 0.3, my + (cy - my) * 0.3 + 1];
  };

  // The pier starts at the harbor's single village corner and runs out to sea.
  const harbors = state.harbors.map((hb) => {
    const sea = seaSide(geo, tiles, hb.edge);
    const corner = geo.edges[hb.edge].v.find((v) => isVillageCorner(geo.vertices[v])) ?? geo.edges[hb.edge].v[0];
    const from = vertexPos[corner];
    const [cx, cy] = sea !== undefined ? centers[sea] : edgeMid(hb.edge);
    const sign: Pt = [from[0] + (cx - from[0]) * 0.72, from[1] + (cy - from[1]) * 0.72];
    return <HarborPier key={`h${hb.edge}`} from={from} to={sign} type={hb.type} />;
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
      roads.push(<Road key={`rd${e}`} a={a} b={b} color={color(r.seat)} />);
    }
  }
  const houses = Object.entries(state.buildings)
    .map(([key, b]) => ({ v: Number(key), b }))
    .sort((a, b) => vertexPos[a.v][1] - vertexPos[b.v][1])
    .map(({ v, b }) => <House key={`b${v}-${b.city}-${!!b.metro}`} x={vertexPos[v][0]} y={vertexPos[v][1]} color={color(b.seat)} city={b.city} metro={b.metro} />);

  const producing = rolled ? tiles.flatMap((t, h) => (t.number === rolled.sum && h !== state.robber ? [h] : [])) : [];
  const [rx, ry] = centers[state.robber] ?? [0, 0];
  const [px, py] = centers[state.pirate] ?? [0, 0];

  let burst: ReactNode = null;
  if (fx) {
    const at: Pt | undefined = fx.kind === 'vertex' ? vertexPos[fx.id] : fx.kind === 'edge' ? (state.routes[fx.id]?.ship ? shipPos(fx.id) : edgeMid(fx.id)) : undefined;
    if (at) burst = <BuildBurst key={fx.seq} x={at[0]} y={at[1] - 1.5} color={fx.color} />;
  }

  const pick = (kind: PickKind, id: number) => onPick?.(kind, id);
  const isSel = (kind: PickKind, id: number) => selected?.kind === kind && selected.id === id;

  return (
    <svg viewBox={viewBox} className={className} preserveAspectRatio={cover ? "xMidYMid slice" : "xMidYMid meet"} role="img">
      <defs>
        {(Object.keys(PALETTE) as Terrain[]).map((t) => (
          <linearGradient key={t} id={`${uid}-${t}`} x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" stopColor={PALETTE[t].light} />
            <stop offset="1" stopColor={PALETTE[t].top} />
          </linearGradient>
        ))}
        <linearGradient id="el-sheen" x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.3" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        {terrain.clips}
      </defs>
      {terrain.sea}
      {terrain.seaDecor}
      {harbors}
      {terrain.land}
      {terrain.decor}
      {producing.map((h) => (
        <polygon
          key={`p${rolled?.seq}-${h}`} points={pts(corners(h))}
          fill="rgb(253 230 138 / 0.25)" stroke="#fde68a" strokeWidth="0.9" strokeLinejoin="round"
          className="el-hexglow" pointerEvents="none"
        />
      ))}
      {tiles.map((t, h) => (t.number != null ? <NumberToken key={`n${h}`} x={centers[h][0]} y={centers[h][1] - (iso ? 0.6 : 0)} n={t.number} /> : null))}
      {roads}
      {boats.sort((a, b) => a.y - b.y).map((b) => b.node)}
      {houses}
      {state.robber >= 0 && <Bandit x={rx - (tiles[state.robber]?.number != null ? 4 : 0)} y={ry + 1} />}
      {state.pirate >= 0 && <Pirate x={px} y={py + 1.2} />}
      {lifting?.hexes.map((h) => {
        const t = tiles[h];
        const [cx, cy] = proj.p(2 * t.q + t.r, 3 * t.r, proj.land);
        return (
          <g key={`l${lifting.seq}-${h}`} className="el-fogout" pointerEvents="none">
            <polygon points={pts(corners(h, proj.land))} fill={`url(#${uid}-fog)`} />
            <Cloud x={cx - 2} y={cy} s={1.3} />
            <Cloud x={cx + 2.5} y={cy + 2} s={1} />
          </g>
        );
      })}
      {burst}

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

/** Where a hex's centre is on screen (for effects drawn in HTML on top of the board). */
export function hexScreenPos(root: ParentNode, hex: number): { x: number; y: number } | null {
  const el = root.querySelector(`[data-hex="${hex}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
