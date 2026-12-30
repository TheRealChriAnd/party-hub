import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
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
  gold: { top: '#8fb35a', light: '#a5c46c', side: '#5c6b34' },
  sea: { top: '#2b6c92', light: '#347ca5', side: '#1a4560' },
  fog: { top: '#aab6c4', light: '#d5dde6', side: '#6f7c8c' },
};

export interface BoardState {
  tiles: Tile[];
  harbors: Harbor[];
  robber: number;
  pirate: number;
  /** Seat that has befriended the bandit. */
  friend?: number | null;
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
  /** Surround the map with open sea so it runs off the edges of the view. */
  fill?: boolean;
  highlight?: { vertices?: number[]; edges?: number[]; hexes?: number[] };
  selected?: { kind: PickKind; id: number } | null;
  onPick?(kind: PickKind, id: number): void;
  /** Tiles with this number light up (the latest roll). */
  rolled?: { sum: number; seq: number } | null;
  /** Burst effect where something was just built. */
  fx?: { seq: number; kind: 'vertex' | 'edge'; id: number; color: string } | null;
  /** Fog clearing off freshly revealed tiles. */
  lifting?: { seq: number; hexes: number[] } | null;
  /** Pauses the small ambient motions, e.g. while cards fly, so the effects get the frame budget. */
  calm?: boolean;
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

const place = (x: number, y: number, s: number, flip = false) =>
  `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${(flip ? -s : s).toFixed(2)} ${s.toFixed(2)})`;
const GROUND_SHADOW = 'rgb(0 0 0 / 0.22)';
/** A stable, position-based animation phase so neighbouring decorations don't move in sync. */
const phase = (x: number, y: number, period: number) => ({ animationDelay: `${(-(Math.abs(x * 7.3 + y * 3.1) % period)).toFixed(2)}s` });

function Pine({ x, y, s, dark }: { x: number; y: number; s: number; dark: boolean }) {
  const greens = dark ? ['#1d4520', '#245427', '#2b612d'] : ['#285c28', '#316d30', '#3a7d37'];
  // Bottom, middle and top tier: base y, half width, height.
  const tiers: [number, number, number][] = [[-0.7, 1.75, 2.6], [-1.95, 1.4, 2.4], [-3.15, 1, 2.15]];
  return (
    <g transform={place(x, y, s)}>
      <ellipse cx="0.35" cy="0" rx="1.6" ry="0.45" fill={GROUND_SHADOW} />
      <g className="el-sway" style={phase(x, y, 6)}>
      <rect x="-0.2" y="-1" width="0.4" height="1.05" fill="#5b3b21" />
      {tiers.map(([by, hw, ht], i) => (
        <g key={i}>
          <path d={`M0 ${by - ht} L${hw} ${by} Q0 ${by + 0.4} ${-hw} ${by} Z`} fill={greens[i]} />
          <path d={`M0 ${by - ht} L${hw} ${by} Q${hw * 0.5} ${by + 0.32} 0 ${by + 0.2} Z`} fill="rgb(0 0 0 / 0.2)" />
          <path d={`M-0.05 ${by - ht + 0.35} L${-hw * 0.72} ${by - 0.12}`} stroke="rgb(200 235 160 / 0.32)" strokeWidth="0.17" strokeLinecap="round" />
        </g>
      ))}
      </g>
    </g>
  );
}

function Oak({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={place(x, y, s)}>
      <ellipse cx="0.35" cy="0" rx="1.55" ry="0.45" fill={GROUND_SHADOW} />
      <g className="el-sway" style={phase(x, y, 6)}>
      <path d="M-0.2 0 L-0.12 -1.7 L0.12 -1.7 L0.2 0 Z" fill="#5b3b21" />
      <circle cx="-0.8" cy="-2.15" r="1.05" fill="#3b7531" />
      <circle cx="0.8" cy="-2.2" r="1.1" fill="#356b2c" />
      <circle cx="0" cy="-3.05" r="1.25" fill="#478a39" />
      <circle cx="0.75" cy="-2.05" r="0.75" fill="#2e6027" />
      <circle cx="-0.45" cy="-3.4" r="0.5" fill="#6aa64e" opacity="0.85" />
      <circle cx="-1.2" cy="-2.4" r="0.35" fill="#6aa64e" opacity="0.65" />
      </g>
    </g>
  );
}

function Peak({ x, y, s, tall }: { x: number; y: number; s: number; tall: boolean }) {
  const h = tall ? 5.3 : 4.2;
  const w = tall ? 3 : 2.7;
  const snow = h - 1.5;
  return (
    <g transform={place(x, y, s)}>
      <ellipse cx="0.5" cy="0" rx={w + 0.4} ry="0.6" fill={GROUND_SHADOW} />
      <path d={`M${-w} 0 L-0.2 ${-h} L0.5 ${-h + 0.6} L${w} 0 Z`} fill="#7f8591" />
      <path d={`M-0.2 ${-h} L0.5 ${-h + 0.6} L${w} 0 L0.7 0 L0.15 ${-h * 0.45} Z`} fill="#5b606b" />
      <path d={`M-0.2 ${-h} L0.5 ${-h + 0.6} L0.85 ${-h + 1.2} L0.45 ${-snow - 0.45} L0.1 ${-snow} L-0.4 ${-snow - 0.4} L-0.95 ${-snow} Z`} fill="#f3f5f8" />
      <path d={`M0.5 ${-h + 0.6} L0.85 ${-h + 1.2} L0.45 ${-snow - 0.45} L0.25 ${-h + 0.9} Z`} fill="#cfd6e0" />
      <path d={`M-0.75 ${-snow + 0.15} L${-w * 0.62} ${-h * 0.28}`} stroke="rgb(255 255 255 / 0.22)" strokeWidth="0.2" strokeLinecap="round" />
      <path d={`M${-w * 0.45} -0.5 L${-w * 0.25} -1.3 L${-w * 0.3} -1.9 M${w * 0.42} -0.4 L${w * 0.2} -1.1`} stroke="rgb(0 0 0 / 0.2)" strokeWidth="0.14" fill="none" />
    </g>
  );
}

function Ore({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={place(x, y, s)}>
      <ellipse cx="0.2" cy="0" rx="1.3" ry="0.35" fill={GROUND_SHADOW} />
      <path d="M-1.1 0 L-0.8 -0.9 L0.1 -1.2 L1 -0.6 L0.9 0 Z" fill="#646b77" />
      <path d="M0.1 -1.2 L1 -0.6 L0.9 0 L0.2 0 Z" fill="#4c525c" />
      <path d="M-0.45 -0.85 L-0.2 -1.65 L0.1 -0.95 Z" fill="#9fdcf0" />
      <path d="M-0.2 -1.65 L0.1 -0.95 L-0.05 -0.9 Z" fill="#5fb0cf" />
      <path d="M0.35 -0.7 L0.6 -1.25 L0.8 -0.68 Z" fill="#9fdcf0" />
    </g>
  );
}

function ClayMound({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={place(x, y, s)}>
      <ellipse cx="0.3" cy="0" rx="2.7" ry="0.5" fill={GROUND_SHADOW} />
      <path d="M-2.6 0 Q-1.5 -2.6 0.2 -2.5 Q1.8 -2.4 2.6 0 Z" fill="#b6663b" />
      <path d="M0.2 -2.5 Q1.8 -2.4 2.6 0 L1 0 Q1.25 -1.4 0.2 -2.5 Z" fill="rgb(0 0 0 / 0.16)" />
      <path d="M-2.15 -0.65 Q0 -1.15 2.25 -0.6" stroke="#dc9663" strokeWidth="0.24" fill="none" strokeLinecap="round" />
      <path d="M-1.5 -1.55 Q0.1 -1.95 1.65 -1.5" stroke="#8f4a28" strokeWidth="0.2" fill="none" strokeLinecap="round" />
      <path d="M-0.9 -2.2 Q0.1 -2.5 0.9 -2.25" stroke="#e7a77a" strokeWidth="0.18" fill="none" strokeLinecap="round" />
    </g>
  );
}

function Brick({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M1.3 0 L1.65 -0.25 V-0.8 L1.3 -0.55 Z" fill="#8f4526" />
      <rect x="0" y="-0.55" width="1.3" height="0.55" fill="#c4643a" stroke="#6e3519" strokeWidth="0.08" />
      <path d="M0 -0.55 L0.35 -0.8 H1.65 L1.3 -0.55 Z" fill="#e08a5c" stroke="#6e3519" strokeWidth="0.08" />
    </g>
  );
}

function Bricks({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={place(x, y, s)}>
      <ellipse cx="0.2" cy="0" rx="1.9" ry="0.4" fill={GROUND_SHADOW} />
      <Brick x={-1.4} y={0} />
      <Brick x={0} y={0} />
      <Brick x={-0.7} y={-0.55} />
    </g>
  );
}

function ClayPit({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={place(x, y, s)}>
      <ellipse cx="0" cy="-0.2" rx="1.9" ry="0.8" fill="#e09a68" />
      <ellipse cx="0" cy="-0.15" rx="1.5" ry="0.58" fill="#7a3a1d" />
      <ellipse cx="0.2" cy="0" rx="1.1" ry="0.36" fill="#5e2b14" />
      <path d="M1.2 -0.6 L2 -1.9" stroke="#6b4a2b" strokeWidth="0.18" strokeLinecap="round" />
      <path d="M1.85 -2.05 L2.3 -1.7 L2.05 -1.45 Z" fill="#8a8f99" />
    </g>
  );
}

function Sheep({ x, y, s, flip, delay, walk = true }: { x: number; y: number; s: number; flip: boolean; delay: number; walk?: boolean }) {
  return (
    <g transform={place(x, y, s, flip)}>
      <g className={walk ? 'el-walk' : undefined} style={walk ? { animationDelay: `${(-delay * 1.7).toFixed(2)}s` } : undefined}>
      <ellipse cx="0" cy="0" rx="1.35" ry="0.32" fill="rgb(0 0 0 / 0.2)" />
      <path d="M-0.6 -0.05 V-0.75 M-0.2 0 V-0.65 M0.3 0 V-0.65 M0.7 -0.05 V-0.75" stroke="#2f2f33" strokeWidth="0.2" strokeLinecap="round" />
      <ellipse cx="0" cy="-1.02" rx="1.18" ry="0.68" fill="#dcd5c6" />
      <circle cx="-0.62" cy="-1.12" r="0.5" fill="#f8f5ee" />
      <circle cx="-0.05" cy="-1.36" r="0.58" fill="#fbf9f4" />
      <circle cx="0.5" cy="-1.18" r="0.5" fill="#f8f5ee" />
      <circle cx="-0.25" cy="-0.88" r="0.45" fill="#f1ece2" />
      <g className="el-graze" style={{ animationDelay: `${-delay.toFixed(2)}s` }}>
        <ellipse cx="1.18" cy="-1.22" rx="0.36" ry="0.45" fill="#2f2f33" />
        <ellipse cx="0.95" cy="-1.5" rx="0.24" ry="0.1" fill="#2f2f33" transform="rotate(-25 0.95 -1.5)" />
        <circle cx="1.3" cy="-1.32" r="0.07" fill="#fff" />
      </g>
      </g>
    </g>
  );
}

function Tuft({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={place(x, y, s)} fill="none" strokeLinecap="round">
      <g className="el-sway-fast" style={phase(x, y, 3)}>
        <path d="M-0.5 0 Q-0.6 -0.6 -0.85 -0.9 M0 0 Q0 -0.8 0.1 -1.15 M0.5 0 Q0.6 -0.6 0.85 -0.85" stroke="#5f8f3a" strokeWidth="0.2" />
        <path d="M-1 0 Q-1 -0.2 -1 -0.35 M1.05 0 Q1.05 -0.1 1.05 -0.2" stroke="#5f8f3a" strokeWidth="0.12" />
        <circle cx="-1" cy="-0.35" r="0.2" fill="#fff8e6" stroke="none" />
        <circle cx="1.05" cy="-0.2" r="0.18" fill="#f5d04a" stroke="none" />
        <circle cx="0.6" cy="-1.15" r="0.16" fill="#f0a5c0" stroke="none" />
      </g>
    </g>
  );
}

function Fence({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={place(x, y, s)} strokeLinecap="round">
      <path d="M-1.4 -0.75 L1.4 -0.95 M-1.4 -0.4 L1.4 -0.6" stroke="#a07a4e" strokeWidth="0.16" />
      <path d="M-1.3 0 V-1.05 M0 -0.1 V-1.15 M1.3 -0.2 V-1.25" stroke="#7a5a3a" strokeWidth="0.24" />
    </g>
  );
}

function Sheaf({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={place(x, y, s)} strokeLinecap="round">
      <ellipse cx="0.2" cy="0" rx="1.1" ry="0.3" fill={GROUND_SHADOW} />
      <path d="M-0.9 0 L-0.3 -1.4 L0.3 -1.4 L0.9 0 Z" fill="#c99a2e" />
      <path d="M-0.5 0 L-0.15 -1.3 M0 0 V-1.35 M0.5 0 L0.15 -1.3" stroke="#a37719" strokeWidth="0.12" />
      <g className="el-sway-fast" style={phase(x, y, 3)}>
        <path d="M-0.35 -1.35 Q-0.95 -2.3 -0.6 -2.65 M0 -1.4 Q0 -2.5 0.05 -2.85 M0.35 -1.35 Q0.95 -2.3 0.6 -2.65" stroke="#ecca6c" strokeWidth="0.36" fill="none" />
      </g>
      <path d="M-0.45 -1.02 H0.45" stroke="#7d5c16" strokeWidth="0.22" />
    </g>
  );
}

function HayBale({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={place(x, y, s)}>
      <ellipse cx="0.2" cy="0" rx="1.5" ry="0.32" fill={GROUND_SHADOW} />
      <rect x="-1.1" y="-1.25" width="1.9" height="1.25" rx="0.25" fill="#d9b24e" />
      <path d="M-0.9 -0.85 H0.6 M-0.9 -0.45 H0.6" stroke="#b58f2c" strokeWidth="0.1" />
      <ellipse cx="0.8" cy="-0.62" rx="0.38" ry="0.62" fill="#efd27c" stroke="#b58f2c" strokeWidth="0.1" />
      <ellipse cx="0.8" cy="-0.62" rx="0.15" ry="0.26" fill="none" stroke="#b58f2c" strokeWidth="0.08" />
    </g>
  );
}

function Dune({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={place(x, y, s)}>
      <path d="M-2.8 0 Q-1.2 -1.5 0.4 -0.95 Q1.6 -1.45 2.8 0 Z" fill="#ead7a2" />
      <path d="M0.4 -0.95 Q1.6 -1.45 2.8 0 L1 0 Q1.2 -0.5 0.4 -0.95 Z" fill="rgb(150 115 55 / 0.25)" />
      <path d="M-2.2 -0.35 Q-1.1 -1.25 0.4 -0.95" stroke="#f7ebc8" strokeWidth="0.18" fill="none" strokeLinecap="round" />
    </g>
  );
}

function Cactus({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={place(x, y, s)} strokeLinecap="round">
      <ellipse cx="0.3" cy="0" rx="1.1" ry="0.3" fill={GROUND_SHADOW} />
      <path d="M-0.3 -1.3 H-0.85 Q-1.1 -1.3 -1.1 -1.6 V-2.15 M0.3 -1.7 H0.8 Q1.05 -1.7 1.05 -2 V-2.5" stroke="#4f8139" strokeWidth="0.48" fill="none" />
      <rect x="-0.36" y="-3" width="0.72" height="3" rx="0.36" fill="#5d9145" />
      <path d="M-0.12 -2.7 V-0.3" stroke="#8cc068" strokeWidth="0.12" />
      <path d="M0.15 -2.7 V-0.3" stroke="rgb(0 0 0 / 0.15)" strokeWidth="0.14" />
      <circle cx="0" cy="-3.05" r="0.17" fill="#f08aa6" />
    </g>
  );
}

function Rock({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={place(x, y, s)}>
      <ellipse cx="0.2" cy="0" rx="1.1" ry="0.3" fill={GROUND_SHADOW} />
      <path d="M-0.9 0 Q-1 -0.7 -0.3 -0.95 Q0.5 -1.1 0.85 -0.4 L0.8 0 Z" fill="#b19a72" />
      <path d="M0.15 -1 Q0.6 -0.9 0.85 -0.4 L0.8 0 L0.2 0 Z" fill="rgb(0 0 0 / 0.15)" />
    </g>
  );
}

function Wave({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={place(x, y, s)} fill="none" strokeLinecap="round">
      <path d="M-1.8 0 Q-0.9 -0.8 0 0 Q0.9 -0.8 1.8 0" stroke="rgb(255 255 255 / 0.5)" strokeWidth="0.34" />
      <path d="M-0.55 -0.6 Q0 -0.9 0.55 -0.6" stroke="rgb(255 255 255 / 0.28)" strokeWidth="0.22" />
    </g>
  );
}

/** A fish shadow gliding under the surface, turning at each end of its lap. */
function Fish({ x, y, s, delay }: { x: number; y: number; s: number; delay: number }) {
  return (
    <g transform={place(x, y, s)}>
      <g className="el-swim" style={{ animationDelay: `${(-delay).toFixed(2)}s` }}>
        <path d="M-1.25 0 Q-0.1 -0.62 1.15 -0.05 Q-0.1 0.55 -1.25 0 Z M-1.1 0 L-1.9 -0.55 L-1.7 0 L-1.9 0.55 Z" fill="rgb(6 36 62 / 0.5)" />
        <path d="M-0.3 -0.42 L0.15 -0.75 L0.35 -0.35 Z" fill="rgb(6 36 62 / 0.4)" />
        <circle cx="0.72" cy="-0.1" r="0.09" fill="rgb(255 255 255 / 0.5)" />
      </g>
    </g>
  );
}

function Cloud({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={place(x, y, s)}>
      <ellipse cx="0.2" cy="0.55" rx="3.3" ry="0.85" fill="rgb(60 72 90 / 0.16)" />
      <ellipse cx="0" cy="0" rx="3.1" ry="0.9" fill="#d9e1ea" />
      <ellipse cx="-1.5" cy="-0.35" rx="1.5" ry="1.05" fill="#eef2f6" />
      <ellipse cx="0.4" cy="-0.95" rx="1.85" ry="1.45" fill="#f6f8fb" />
      <ellipse cx="1.95" cy="-0.25" rx="1.35" ry="0.95" fill="#eef2f6" />
      <ellipse cx="-0.1" cy="-1.5" rx="0.9" ry="0.55" fill="#fff" opacity="0.9" />
    </g>
  );
}

const DECOR_COUNT: Partial<Record<Terrain, number>> = { forest: 10, mountains: 6, hills: 7, pasture: 6, fields: 4, desert: 5, sea: 4, fog: 3 };

/** The wildlands tile is a patchwork of every card's terrain, one wedge each. */
const WILD_PATCHES = [
  { fill: '#4f7f3e', kind: 'forest' },
  { fill: '#c47a45', kind: 'hills' },
  { fill: '#9cc463', kind: 'pasture' },
  { fill: '#dfb64d', kind: 'fields' },
  { fill: '#8f949e', kind: 'mountains' },
  { fill: '#3a86b0', kind: 'sea' },
] as const;

function wildDecor(kind: (typeof WILD_PATCHES)[number]['kind'], x: number, y: number, key: string): ReactNode {
  switch (kind) {
    case 'forest': return <g key={key}><Pine x={x - 0.9} y={y} s={0.55} dark={false} /><Pine x={x + 0.8} y={y + 0.5} s={0.5} dark /></g>;
    case 'hills': return <ClayMound key={key} x={x} y={y + 0.4} s={0.55} />;
    case 'pasture': return <Sheep key={key} x={x} y={y + 0.4} s={0.62} flip={false} delay={x} walk={false} />;
    case 'fields': return <Sheaf key={key} x={x} y={y + 0.5} s={0.62} />;
    case 'mountains': return <Peak key={key} x={x} y={y + 0.6} s={0.55} tall={false} />;
    case 'sea': return <Wave key={key} x={x} y={y} s={0.6} />;
  }
}

interface Decor { x: number; y: number; node: ReactNode; /** Moves (sways/walks); everything else is baked into the terrain image. */ anim?: boolean }

/** Seeded scatter of decorations around (not on) the number token. */
function decorations(tile: Tile, hex: number, cx: number, cy: number, k: number): Decor[] {
  const n = DECOR_COUNT[tile.terrain];
  if (!n) return [];
  const rand = rng(hex * 7919 + tile.q * 131 + tile.r * 17 + 1);
  const out: Decor[] = [];
  const spots: [number, number][] = [];
  const water = tile.terrain === 'sea';
  // Clouds stay near the middle so they don't drift over pieces at the tile's corners.
  const [inner, outer] = water ? [0, 6.9] : tile.terrain === 'fog' ? [0, 4.6] : [3.9, 6.9];
  const gap = tile.terrain === 'forest' ? 2.1 : tile.terrain === 'fog' ? 3.6 : 2.8;
  for (let tries = 0; spots.length < n && tries < 200; tries++) {
    const a = rand() * Math.PI * 2;
    const r = inner + rand() * (outer - inner);
    const lx = Math.cos(a) * r;
    const ly = Math.sin(a) * r;
    if (spots.some(([x, y]) => Math.hypot(x - lx, y - ly) < gap)) continue;
    spots.push([lx, ly]);
  }
  spots.forEach(([lx, ly], i) => {
    const x = cx + lx;
    const y = cy + ly * k + (water ? 0 : 1.2);
    const s = 0.85 + rand() * 0.35;
    const key = `${hex}-${i}`;
    let node: ReactNode = null;
    // Only some trees and plants move: it looks just as alive and costs far less to draw.
    const anim = tile.terrain === 'forest' ? i % 3 === 0 : tile.terrain === 'pasture' ? i < 3 || i === 4 : tile.terrain === 'fields' && i === 2;
    switch (tile.terrain) {
      case 'forest': node = rand() < 0.25 ? <Oak key={key} x={x} y={y} s={s} /> : <Pine key={key} x={x} y={y} s={s} dark={rand() < 0.4} />; break;
      case 'mountains': node = i === 3 ? <Ore key={key} x={x} y={y} s={s} /> : <Peak key={key} x={x} y={y} s={s * (i > 3 ? 0.75 : 0.95)} tall={i === 0} />; break;
      case 'hills': node = i === 0 ? <Bricks key={key} x={x} y={y} s={s} /> : i === 1 ? <ClayPit key={key} x={x} y={y} s={s * 0.9} /> : <ClayMound key={key} x={x} y={y} s={s * (i > 4 ? 0.78 : 1)} />; break;
      case 'pasture': node = i < 3 ? <Sheep key={key} x={x} y={y} s={s} flip={rand() < 0.5} delay={rand() * 9} /> : i === 3 ? <Fence key={key} x={x} y={y} s={s} /> : <Tuft key={key} x={x} y={y} s={s} />; break;
      case 'fields': node = i === 0 ? <HayBale key={key} x={x} y={y} s={s} /> : <Sheaf key={key} x={x} y={y} s={s} />; break;
      case 'desert': node = i === 0 ? <Cactus key={key} x={x} y={y} s={s} /> : i === 1 ? <Rock key={key} x={x} y={y} s={s} /> : <Dune key={key} x={x} y={y} s={s} />; break;
      case 'sea': node = <Wave key={key} x={x} y={y} s={s} />; break;
      case 'fog': node = <Cloud key={key} x={x} y={y - 0.6} s={s} />; break;
    }
    out.push({ x, y, node, anim });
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
      <text y="1.32" textAnchor="middle" fontSize="3.75" fontWeight="800" letterSpacing="-0.12" fill={hot ? '#c0392b' : '#2b2b2b'} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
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
const STONE = '#d6cdb9';
const STONE_SIDE = '#a2977f';
const MORTAR = 'rgb(60 45 30 / 0.28)';
const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const seg = (a: P, b: P) => `M${a[0].toFixed(2)} ${a[1].toFixed(2)} L${b[0].toFixed(2)} ${b[1].toFixed(2)}`;

/** A lit window with a cross of glazing bars. */
function Win({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx="0.08" fill={WINDOW} stroke="rgb(30 18 10 / 0.65)" strokeWidth="0.1" />
      <path d={`M${x + w / 2} ${y} V${y + h} M${x} ${y + h * 0.45} H${x + w}`} stroke="rgb(60 35 15 / 0.55)" strokeWidth="0.08" />
    </>
  );
}

/** Stone footing along the bottom of a front face (x..x+w) and its receding side. */
function Footing({ x, w, dx, dy, h = 0.45 }: { x: number; w: number; dx: number; dy: number; h?: number }) {
  return (
    <>
      <path d={path([[x + w, 0], [x + w + dx, dy], [x + w + dx, dy - h], [x + w, -h]])} fill={STONE_SIDE} stroke={EDGE} strokeWidth="0.12" strokeLinejoin="round" />
      <path d={path([[x, 0], [x + w, 0], [x + w, -h], [x, -h]])} fill={STONE} stroke={EDGE} strokeWidth="0.12" strokeLinejoin="round" />
      <path d={Array.from({ length: Math.max(1, Math.round(w / 0.9)) }, (_, i) => `M${(x + ((i + 0.5) * w) / Math.max(1, Math.round(w / 0.9))).toFixed(2)} ${-h} V0`).join(' ')} stroke={MORTAR} strokeWidth="0.08" />
    </>
  );
}

/** A gabled house block standing on the baseline, front face from x to x + w. */
function Gabled({ x, w, d, h, roof, color, door = false, windows = 0, sideWindow = false, chimney = false }: {
  x: number; w: number; d: number; h: number; roof: number; color: string; door?: boolean; windows?: number; sideWindow?: boolean; chimney?: boolean;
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
  const [r0, r1, e1, e0] = slope;
  // A point on the side wall: u runs back along the depth, v up the wall.
  const onSide = (u: number, v: number): P => [x + w + dx * u, dy * u - h * v];
  const chim = lerp(lerp(r0, e0, 0.28), lerp(r1, e1, 0.28), 0.68);
  return (
    <>
      <Side ps={side} color={color} shade="rgb(0 0 0 / 0.34)" />
      <Side ps={front} color={color} sheen />
      <Footing x={x} w={w} dx={dx} dy={dy} />
      {sideWindow && (
        <>
          <path d={path([onSide(0.3, 0.42), onSide(0.62, 0.42), onSide(0.62, 0.78), onSide(0.3, 0.78)])} fill={WINDOW} stroke="rgb(30 18 10 / 0.65)" strokeWidth="0.1" />
          <path d={path([onSide(0.3, 0.42), onSide(0.62, 0.42), onSide(0.62, 0.78), onSide(0.3, 0.78)])} fill="rgb(0 0 0 / 0.22)" />
          <path d={seg(onSide(0.46, 0.42), onSide(0.46, 0.78))} stroke="rgb(60 35 15 / 0.55)" strokeWidth="0.08" />
        </>
      )}
      <Side ps={slope} color={color} shade="rgb(0 0 0 / 0.44)" />
      {[0.34, 0.67].map((t) => (
        <path key={t} d={seg(lerp(r0, e0, t), lerp(r1, e1, t))} stroke="rgb(0 0 0 / 0.24)" strokeWidth="0.11" />
      ))}
      {chimney && (
        <g transform={`translate(${chim[0].toFixed(2)} ${chim[1].toFixed(2)})`}>
          <path d="M0.32 0.25 L0.58 0.08 V-1.25 L0.32 -1.08 Z" fill="#6f4a38" stroke={EDGE} strokeWidth="0.1" />
          <rect x="-0.32" y="-1.08" width="0.64" height="1.33" fill="#a06e54" stroke={EDGE} strokeWidth="0.1" />
          <path d="M-0.32 -1.08 L-0.06 -1.25 H0.58 L0.32 -1.08 Z" fill="#3a2a22" stroke={EDGE} strokeWidth="0.1" />
          <path d="M-0.32 -0.55 H0.32" stroke={MORTAR} strokeWidth="0.07" />
          {[0, 1.4].map((lag) => (
            <g key={lag} className="el-smoke" style={{ animationDelay: `${-(lag + Math.abs(x * 3.7) % 1.4).toFixed(2)}s` }}>
              <circle cx="0" cy="-1.6" r="0.42" fill="rgb(236 236 240 / 0.85)" />
            </g>
          ))}
        </g>
      )}
      {/* front roof rim */}
      <path d={`M${x - o} ${-h + o * 0.6} L${apex[0]} ${apex[1] - 0.05}`} stroke={color} strokeWidth="0.42" strokeLinecap="round" />
      <path d={`M${x - o} ${-h + o * 0.6} L${apex[0]} ${apex[1] - 0.05}`} stroke="rgb(0 0 0 / 0.3)" strokeWidth="0.42" strokeLinecap="round" />
      <path d={`M${apex[0] + 0.1} ${apex[1] - 0.15} L${apex[0] + dx} ${apex[1] + dy - 0.1}`} stroke="rgb(255 255 255 / 0.5)" strokeWidth="0.18" strokeLinecap="round" />
      {/* attic vent in the gable */}
      <circle cx={apex[0]} cy={-h - roof * 0.42} r={Math.min(0.28, roof * 0.17)} fill="rgb(30 18 10 / 0.6)" />
      {door && (
        <>
          <path d={`M${x + w / 2 - 0.4} -0.05 V${-1} a0.4 0.4 0 0 1 0.8 0 V-0.05 Z`} fill="#5a3a22" stroke="rgb(30 18 10 / 0.7)" strokeWidth="0.1" />
          <path d={`M${x + w / 2} -0.1 V-1.3`} stroke="rgb(0 0 0 / 0.3)" strokeWidth="0.07" />
          <circle cx={x + w / 2 + 0.22} cy="-0.62" r="0.06" fill="#e9bd45" />
          <path d={`M${x + w / 2 - 0.6} 0.05 H${x + w / 2 + 0.6}`} stroke={STONE_SIDE} strokeWidth="0.2" strokeLinecap="round" />
        </>
      )}
      {Array.from({ length: windows }, (_, i) => {
        const cx = x + ((i + 1) * w) / (windows + 1);
        return <Win key={i} x={cx - 0.3} y={-h + 0.4} w={0.6} h={0.7} />;
      })}
    </>
  );
}

/** A square tower with a pointed roof and a pennant. */
function Tower({ x, w, h, roof, color, flag }: { x: number; w: number; h: number; roof: number; color: string; flag?: string }) {
  const [dx, dy] = [DEPTH[0] * w * 0.8, DEPTH[1] * w * 0.8];
  const front: P[] = [[x, 0], [x + w, 0], [x + w, -h], [x, -h]];
  const side: P[] = [[x + w, 0], [x + w + dx, dy], [x + w + dx, -h + dy], [x + w, -h]];
  const tip: P = [x + (w + dx) / 2, -h - roof + dy / 2];
  return (
    <>
      <Side ps={side} color={color} shade="rgb(0 0 0 / 0.34)" />
      <Side ps={front} color={color} sheen />
      <Footing x={x} w={w} dx={dx} dy={dy} />
      <path d={`M${x} ${-h + 0.35} H${x + w} L${x + w + dx} ${-h + 0.35 + dy}`} stroke="rgb(0 0 0 / 0.25)" strokeWidth="0.14" fill="none" />
      <Side ps={[[x - 0.15, -h + 0.1], [x + w + 0.1, -h + 0.1], tip]} color={color} shade="rgb(0 0 0 / 0.2)" />
      <Side ps={[[x + w + 0.1, -h + 0.1], [x + w + dx + 0.1, -h + dy], tip]} color={color} shade="rgb(0 0 0 / 0.45)" />
      <path d={seg([x + 0.2, -h + 0.05], [tip[0] - 0.1, tip[1] + 0.4])} stroke="rgb(255 255 255 / 0.35)" strokeWidth="0.14" strokeLinecap="round" />
      {flag && (
        <>
          <path d={`M${tip[0]} ${tip[1]} V${tip[1] - 1.5}`} stroke="#3b2a1f" strokeWidth="0.13" />
          <path d={`M${tip[0]} ${tip[1] - 1.5} Q${tip[0] + 0.7} ${tip[1] - 1.6} ${tip[0] + 1.3} ${tip[1] - 1.2} Q${tip[0] + 0.7} ${tip[1] - 1} ${tip[0]} ${tip[1] - 0.85} Z`} fill={flag} stroke={EDGE} strokeWidth="0.08" />
        </>
      )}
      <rect x={x + w / 2 - 0.27} y={-h + 0.75} width="0.54" height="0.8" rx="0.27" fill={WINDOW} stroke="rgb(30 18 10 / 0.6)" strokeWidth="0.1" />
      {h > 4 && <rect x={x + w / 2 - 0.22} y={-h + 2.3} width="0.44" height="0.65" rx="0.22" fill={WINDOW} stroke="rgb(30 18 10 / 0.6)" strokeWidth="0.1" />}
    </>
  );
}

function Village({ color }: { color: string }) {
  return <Gabled x={-1.6} w={3.2} d={2.6} h={2.1} roof={1.6} color={color} door sideWindow chimney />;
}

function City({ color }: { color: string }) {
  return (
    <>
      <Tower x={-3.3} w={1.9} h={4.6} roof={2.2} color={color} flag="#e9bd45" />
      <Gabled x={-1.4} w={3.6} d={2.6} h={2.3} roof={1.7} color={color} door sideWindow chimney />
      <Win x={0.9} y={-1.75} w={0.6} h={0.7} />
      <Win x={-1.0} y={-1.75} w={0.6} h={0.7} />
    </>
  );
}

/** A city with a tall gold-domed tower rising behind it. */
function Metropolis({ color }: { color: string }) {
  const gold = '#e9bd45';
  return (
    <g>
      <g transform="translate(1.6 -1.3)">
        <Tower x={0} w={2.1} h={6.6} roof={0} color={color} />
        <path d="M-0.15 -6.5 Q1.6 -10.2 3.6 -6.95 Z" fill={gold} stroke={EDGE} strokeWidth="0.16" />
        <path d="M1.75 -9.3 Q3 -8.3 3.6 -6.95 L2.4 -6.75 Q2.4 -8.3 1.75 -9.3 Z" fill="rgb(0 0 0 / 0.18)" />
        <path d="M0.6 -7.4 Q1.3 -8.9 2.1 -8.6" stroke="rgb(255 255 255 / 0.6)" strokeWidth="0.22" fill="none" strokeLinecap="round" />
        <path d="M1.65 -9.1 V-10.4" stroke={EDGE} strokeWidth="0.2" />
        <circle cx="1.65" cy="-10.55" r="0.32" fill={gold} stroke={EDGE} strokeWidth="0.12" />
        <path d="M0 -4.6 H2.1 L3.1 -5.25" stroke={gold} strokeWidth="0.32" fill="none" />
        <path d="M0 -6.4 H2.1 L3.1 -7.05" stroke={gold} strokeWidth="0.22" fill="none" />
        {[0.35, 1.25].map((wx) => <rect key={wx} x={wx} y="-5.9" width="0.45" height="0.9" rx="0.22" fill={WINDOW} stroke="rgb(30 18 10 / 0.6)" strokeWidth="0.1" />)}
      </g>
      <City color={color} />
    </g>
  );
}

/** Buildings are drawn a little down and left of their corner so they sit on it instead of hiding the roads behind. */
function House({ x, y, color, city, metro }: { x: number; y: number; color: string; city: boolean; metro?: boolean }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(1.25) translate(-0.9 0.95)`}>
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
      {/* plank seams, wood grain and nails */}
      {[1 / 3, 2 / 3].map((k) => (
        <path key={k} d={seg(lerp(top[0], top[1], k), lerp(top[3], top[2], k))} stroke="rgb(0 0 0 / 0.3)" strokeWidth="0.12" />
      ))}
      {[0.3, 0.7].map((k) => (
        <path key={k} d={seg(lerp(lerp(top[0], top[3], k), lerp(top[1], top[2], k), 0.04), lerp(lerp(top[0], top[3], k), lerp(top[1], top[2], k), 0.96))} stroke="rgb(0 0 0 / 0.12)" strokeWidth="0.07" />
      ))}
      {[0.08, 0.92].map((k) => {
        const [cx, cy] = lerp(lerp(top[0], top[3], 0.5), lerp(top[1], top[2], 0.5), k);
        return <circle key={k} cx={cx} cy={cy} r="0.1" fill="rgb(30 20 10 / 0.55)" />;
      })}
      <path d={seg(ridge[0] as P, ridge[1] as P)} stroke="rgb(255 255 255 / 0.45)" strokeWidth="0.2" strokeLinecap="round" />
    </g>
  );
}

function Ship({ color, pirate = false }: { color: string; pirate?: boolean }) {
  const sail = pirate ? '#2c2c33' : '#f7f2e6';
  return (
    <>
      <ellipse cx="0" cy="0.62" rx="3.5" ry="0.85" fill="rgb(0 0 0 / 0.28)" />
      <path d="M-3.9 0.75 Q-2.7 1.35 -1.3 1.05 M3.9 0.75 Q2.7 1.35 1.3 1.05" stroke="rgb(255 255 255 / 0.55)" strokeWidth="0.22" fill="none" strokeLinecap="round" />
      <path d="M-3.4 0.6 Q0 1.4 3.4 0.6" stroke="rgb(255 255 255 / 0.4)" strokeWidth="0.25" fill="none" strokeLinecap="round" />
      <path d="M0 -0.9 V-6.4" stroke="#4a3220" strokeWidth="0.36" strokeLinecap="round" />
      <path d="M-1.75 -5.3 H1.95 M-1.5 -1.85 H1.75" stroke="#4a3220" strokeWidth="0.2" strokeLinecap="round" />
      <path d="M0.2 -6.2 L3.3 -1.3" stroke="#4a3220" strokeWidth="0.1" />
      <path d="M-1.55 -5.2 Q0.2 -4.9 1.85 -5.2 Q2.35 -3.5 1.7 -1.9 Q0.1 -2.15 -1.4 -1.9 Q-0.95 -3.5 -1.55 -5.2 Z" fill={sail} stroke={OUTLINE} strokeWidth="0.2" strokeLinejoin="round" />
      <path d="M0.4 -5.08 Q1.3 -5.05 1.85 -5.2 Q2.35 -3.5 1.7 -1.9 Q1.1 -2 0.4 -2.02 Q0.95 -3.5 0.4 -5.08 Z" fill="rgb(0 0 0 / 0.1)" />
      {pirate ? (
        <g transform="translate(0.15 -3.55)">
          <circle r="0.6" fill="#f2efe6" />
          <circle cx="-0.21" cy="-0.06" r="0.14" fill="#2c2c33" />
          <circle cx="0.21" cy="-0.06" r="0.14" fill="#2c2c33" />
          <path d="M-0.9 0.7 L0.9 1.2 M0.9 0.7 L-0.9 1.2" stroke="#f2efe6" strokeWidth="0.2" strokeLinecap="round" />
        </g>
      ) : (
        <path d="M-1.3 -4.05 Q0.2 -3.8 1.98 -4.05 L1.98 -3.3 Q0.2 -3.05 -1.22 -3.3 Z" fill={color} stroke={OUTLINE} strokeWidth="0.1" />
      )}
      <path d="M0 -6.4 L1.6 -6.05 L0 -5.7 Z" fill={pirate ? '#e5484d' : color} stroke={OUTLINE} strokeWidth="0.15" strokeLinejoin="round" />
      <Face d="M-3.2 -1.15 H3.3 Q2.9 0.6 1.85 0.78 H-1.9 Q-2.9 0.5 -3.2 -1.15 Z" color={pirate ? '#1f1f25' : color} />
      <path d="M-2.8 -0.2 H2.9 Q2.55 0.6 1.85 0.78 H-1.9 Q-2.55 0.55 -2.8 -0.2 Z" fill={DEEP} />
      <path d="M-2.95 -0.5 Q0 -0.3 3.1 -0.5" stroke="rgb(0 0 0 / 0.35)" strokeWidth="0.16" fill="none" />
      {[-1.6, 0, 1.6].map((px) => <circle key={px} cx={px} cy="-0.82" r="0.19" fill="#f3e6c4" stroke="rgb(0 0 0 / 0.55)" strokeWidth="0.07" />)}
      <path d="M-3 -0.95 H3.1" stroke={LIGHT} strokeWidth="0.22" />
      <path d="M-3.15 -1.15 H3.3" stroke="#6b4a2b" strokeWidth="0.2" strokeLinecap="round" />
    </>
  );
}

function Boat({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(1.15)`}>
      <g className="el-drop"><g className="el-bob"><Ship color={color} /></g></g>
    </g>
  );
}

function Bandit({ x, y, friend }: { x: number; y: number; friend?: string }) {
  return (
    <g style={{ transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`, transition: 'transform 0.7s cubic-bezier(0.16, 1, 0.3, 1)' }}>
      <ellipse cx="0" cy="0.4" rx="2.4" ry="0.85" fill="rgb(0 0 0 / 0.45)" />
      {friend && <ellipse data-friend="" cx="0" cy="0.4" rx="3" ry="1.15" fill="none" stroke={friend} strokeWidth="0.45" />}
      <path d="M-2.1 0.5 C-2.1 -1.6 -1.6 -3.4 -1.05 -4.4 C-1.2 -6.4 1.2 -6.4 1.05 -4.4 C1.6 -3.4 2.1 -1.6 2.1 0.5 Q0 1.1 -2.1 0.5 Z" fill="#3a3346" stroke="#0e0c12" strokeWidth="0.3" strokeLinejoin="round" />
      <path d="M0.2 -5.9 C1.2 -5.5 1.1 -4.4 1.05 -4.4 C1.6 -3.4 2.1 -1.6 2.1 0.5 Q1 0.85 0.3 0.85 C0.9 -1.2 0.9 -3.6 0.2 -5.9 Z" fill="rgb(0 0 0 / 0.3)" />
      <path d="M-1.55 -0.2 C-1.5 -1.8 -1.2 -3.2 -0.8 -4" stroke="rgb(255 255 255 / 0.14)" strokeWidth="0.35" fill="none" strokeLinecap="round" />
      <ellipse cx="0" cy="-4.7" rx="0.78" ry="0.72" fill="#0c0a10" />
      <circle cx="-0.27" cy="-4.72" r="0.14" fill="#fcd34d" />
      <circle cx="0.27" cy="-4.72" r="0.14" fill="#fcd34d" />
      {friend && (
        <g transform="translate(1.7 -5.6)">
          <circle r="0.95" fill={friend} stroke="#0e0c12" strokeWidth="0.2" />
          <path d="M0 0.5 C-0.9 -0.1 -0.6 -0.75 0 -0.3 C0.6 -0.75 0.9 -0.1 0 0.5 Z" fill="#fff" />
        </g>
      )}
    </g>
  );
}

function Pirate({ x, y }: { x: number; y: number }) {
  return (
    <g style={{ transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(1.2)`, transition: 'transform 0.7s cubic-bezier(0.16, 1, 0.3, 1)' }}>
      <g className="el-bob"><Ship color="#1f1f25" pirate /></g>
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

function useLayout(tiles: Tile[], iso: boolean, crop: boolean, padding: readonly [number, number, number, number], fill: boolean) {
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
      if (crop && t.terrain === 'sea') return;
      // Uncropped, the board's outer ring is meant to be cut by the screen edge, so frame the whole tiles inside it.
      if (!crop && geo.hexNeighbours[h].length < 6) return;
      for (const [x, y] of [...corners(h), ...corners(h, 0)]) {
        bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y);
      }
    });
    // Uncropped: the whole board plus a sliver, so the screen edge cuts through the sea beyond it.
    const [t, r, b, l] = crop ? [pt, pr, pb, pl] : [EDGE_MARGIN, EDGE_MARGIN, EDGE_MARGIN, EDGE_MARGIN];
    const box = { x: bx0 - l, y: by0 - t, w: bx1 - bx0 + l + r, h: by1 - by0 + t + b };
    return { geo, proj, vertexPos, centers, corners, poly, filler, box };
  }, [tiles, iso, crop, pt, pr, pb, pl, fill]);
}

function seaSide(geo: Geometry, tiles: Tile[], edge: number): number | undefined {
  return geo.edges[edge].hexes.find((h) => tiles[h].terrain === 'sea');
}

const DEFAULT_PADDING = [11, 7, 7, 7] as const;
const EDGE_MARGIN = 0.4 * S;
const fmtBox = (b: { x: number; y: number; w: number; h: number }) => `${b.x.toFixed(1)} ${b.y.toFixed(1)} ${b.w.toFixed(1)} ${b.h.toFixed(1)}`;

function BoardImpl({
  state, iso = false, crop = false, padding = DEFAULT_PADDING, fill = false,
  highlight, selected, onPick, rolled, fx, lifting, calm = false, className = '',
}: BoardProps) {
  const uid = useId().replace(/:/g, '');
  const { tiles } = state;
  const { geo, proj, vertexPos, centers, corners, poly, filler, box } = useLayout(tiles, iso, crop, padding, fill);

  const viewBox = fmtBox(box);

  // Static terrain layer only depends on the tiles.
  const terrain = useMemo(() => {
    // Own ids for the baked images, so the hidden source svgs never shadow the live board's gradients.
    const bid = `${uid}b`;
    const sea: ReactNode[] = [];
    const seaDecor: ReactNode[] = [];
    const fish: ReactNode[] = [];
    const seaTile = (q: number, r: number, key: string, seed: number) => {
      sea.push(
        <polygon key={key} points={pts(poly(q, r, proj.sea))} fill={`url(#${bid}-sea)`} stroke={PALETTE.sea.light} strokeOpacity="0.35" strokeWidth="0.25" strokeLinejoin="round" />,
      );
      const [cx, cy] = proj.p(2 * q + r, 3 * r, proj.sea);
      seaDecor.push(...decorations({ q, r, terrain: 'sea', number: null, island: 0 } as Tile, seed, cx, cy, proj.k).map((d) => d.node));
      const rand = rng(seed * 977 + 13);
      // Sparse on purpose: every fish is its own animation and the sea covers the whole screen.
      if (rand() < 0.15) {
        const [ox, oy] = [(rand() - 0.5) * 6, (rand() - 0.5) * 6 * proj.k];
        fish.push(<Fish key={`fi${key}`} x={cx + ox} y={cy + oy} s={0.9 + rand() * 0.4} delay={rand() * 14} />);
      }
    };
    filler.forEach((f, i) => seaTile(f.q, f.r, `f${i}`, 5000 + i));
    tiles.forEach((t, h) => t.terrain === 'sea' && seaTile(t.q, t.r, `t${h}`, h));
    // The terrain itself is an image, so effects find tiles through these invisible outlines.
    const marks = tiles.map((_, h) => <polygon key={`m${h}`} data-hex={h} points={pts(corners(h))} fill="none" pointerEvents="none" />);

    const land: ReactNode[] = [];
    const decor: Decor[] = [];
    const clouds: Decor[] = [];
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
        <polygon key={`t${h}-${t.terrain}`} points={pts(top)} fill={`url(#${bid}-${t.terrain})`} stroke="rgb(0 0 0 / 0.2)" strokeWidth="0.25" strokeLinejoin="round" />,
      );
      const [cx, cy] = centers[h];
      if (t.terrain === 'fields') {
        land.push(
          <g key={`f${h}`} clipPath={`url(#${bid}-clip${h})`} stroke="#c49a30" strokeWidth="0.55" opacity="0.8">
            {Array.from({ length: 9 }, (_, i) => (
              <line key={i} x1={cx - 12 + i * 3} y1={cy - 9} x2={cx - 6 + i * 3} y2={cy + 9} />
            ))}
          </g>,
        );
      }
      if (t.terrain === 'gold') {
        const turn = (h * 5 + t.q) % 6;
        top.forEach((a, i) => {
          const b = top[(i + 1) % 6];
          const patch = WILD_PATCHES[(i + turn) % 6];
          land.push(<polygon key={`w${h}-${i}`} points={pts([[cx, cy], a, b])} fill={patch.fill} stroke="rgb(255 255 255 / 0.22)" strokeWidth="0.25" strokeLinejoin="round" />);
          const [wx, wy] = [(cx + a[0] + b[0]) / 3, (cy + a[1] + b[1]) / 3];
          decor.push({ x: wx, y: wy, node: wildDecor(patch.kind, wx, wy, `wd${h}-${i}`) });
        });
        land.push(<polygon key={`wo${h}`} points={pts(top)} fill="none" stroke="rgb(0 0 0 / 0.2)" strokeWidth="0.25" strokeLinejoin="round" />);
      }
      (t.terrain === 'fog' ? clouds : decor).push(...decorations(t, h, cx, cy, proj.k));
    }
    decor.sort((a, b) => a.y - b.y);
    clouds.sort((a, b) => a.y - b.y);
    // Moving decor is drawn above the baked image, together with any still item standing in front of it so the overlap stays right.
    const moving = decor.filter((d) => d.anim);
    const alive = decor.filter((d) => d.anim || moving.some((m) => d.y > m.y && d.y - m.y < 6 && Math.abs(d.x - m.x) < 3.6));
    const defs = (
      <defs>
        {(Object.keys(PALETTE) as Terrain[]).map((t) => (
          <linearGradient key={t} id={`${bid}-${t}`} x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" stopColor={PALETTE[t].light} />
            <stop offset="1" stopColor={PALETTE[t].top} />
          </linearGradient>
        ))}
        {tiles.map((t, h) => (t.terrain === 'fields' ? <clipPath key={h} id={`${bid}-clip${h}`}><polygon points={pts(corners(h))} /></clipPath> : null))}
      </defs>
    );
    return {
      seaImage: <>{defs}{sea}</>,
      landImage: <>{defs}{land}{decor.filter((d) => !d.anim).map((d) => d.node)}</>,
      waves: [<>{seaDecor.filter((_, i) => i % 2 === 0)}</>, <>{seaDecor.filter((_, i) => i % 2 === 1)}</>],
      fish, marks,
      alive: alive.map((d) => d.node),
      clouds: clouds.length ? [<>{clouds.filter((_, i) => i % 2 === 0).map((d) => d.node)}</>, <>{clouds.filter((_, i) => i % 2 === 1).map((d) => d.node)}</>] : [],
    };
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
    const pier = <HarborPier key={`h${hb.edge}`} from={from} to={sign} type={hb.type} />;
    // Closed while the pirate sits on its water.
    return sea !== undefined && sea === state.pirate ? <g key={`h${hb.edge}`} opacity="0.4" style={{ filter: 'grayscale(1)' }}>{pier}</g> : pier;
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
    .map(({ v, b }) => (
      <g key={`b${v}-${b.city}-${!!b.metro}`} data-vertex={v}>
        <House x={vertexPos[v][0]} y={vertexPos[v][1]} color={color(b.seat)} city={b.city} metro={b.metro} />
      </g>
    ));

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
    <div className={`${className}${calm ? ' el-calm' : ''}${LITE ? ' el-lite' : ''}`}>
      {/* Sea-coloured backdrop: if a weak GPU drops a layer for a frame it shows sea, not black. */}
      <div className="relative size-full" style={{ background: PALETTE.sea.top }}>
    {/* Still terrain is baked into images; the sea, both wave sets, the moving decor and the fog clouds are separate layers on top. */}
    <Baked viewBox={viewBox} content={terrain.seaImage} />
    {/* Waves and clouds are images inside plain divs: the compositor moves them without repainting anything. */}
    {terrain.waves.map((content, n) => (
      <div key={n} className={`el-waves-${n ? 'b' : 'a'} pointer-events-none absolute inset-0`}>
        <Baked viewBox={viewBox} content={content} />
      </div>
    ))}
    {terrain.fish.length > 0 && (
      <svg viewBox={viewBox} className="absolute inset-0 size-full" preserveAspectRatio="xMidYMid meet" aria-hidden>
        {terrain.fish}
      </svg>
    )}
    <Baked viewBox={viewBox} content={terrain.landImage} />
    {terrain.alive.length > 0 && (
      <svg viewBox={viewBox} className="pointer-events-none absolute inset-0 size-full" preserveAspectRatio="xMidYMid meet" aria-hidden>
        {terrain.alive}
      </svg>
    )}
    <svg viewBox={viewBox} className="absolute inset-0 size-full" preserveAspectRatio="xMidYMid meet" role="img">
      <defs>
        <linearGradient id={`${uid}-fog`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor={PALETTE.fog.light} />
          <stop offset="1" stopColor={PALETTE.fog.top} />
        </linearGradient>
        <linearGradient id="el-sheen" x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.3" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {terrain.marks}
      {harbors}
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
      {state.robber >= 0 && <g data-robber=""><Bandit x={rx - (tiles[state.robber]?.number != null ? 4 : 0)} y={ry + 1} friend={state.friend != null ? state.seats[state.friend]?.color : undefined} /></g>}
      {state.pirate >= 0 && <g data-pirate=""><Pirate x={px} y={py + 1.2} /></g>}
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
          data-target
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
          <g key={`he${e}`} data-target onClick={() => pick('edge', e)} style={{ cursor: 'pointer' }}>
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
          <g key={`hv${v}`} data-target onClick={() => pick('vertex', v)} style={{ cursor: 'pointer' }}>
            <circle cx={x} cy={y} r="4.2" fill="transparent" />
            <circle cx={x} cy={y} r={sel ? 2 : 1.4} fill={sel ? '#fbbf24' : 'rgb(251 191 36 / 0.3)'} stroke="#fbbf24" strokeWidth="0.45" className={sel ? '' : 'el-pulse'} />
          </g>
        );
      })}
    </svg>
    {/* Two cloud sets drifting against each other make the fog visibly move. */}
    {terrain.clouds.map((content, n) => (
      <div key={n} className={`el-clouds-${n ? 'b' : 'a'} pointer-events-none absolute inset-0`}>
        <Baked viewBox={viewBox} content={content} />
      </div>
    ))}
      </div>
    </div>
  );
}

/**
 * Draws still SVG content once into an image: the browser then paints a single bitmap
 * instead of hundreds of shapes whenever something nearby moves.
 */
/** Chromecast: little GPU memory, so fewer full-screen animated layers. */
const LITE = typeof navigator !== 'undefined' && /CrKey/i.test(navigator.userAgent);

function Baked({ viewBox, content }: { viewBox: string; content: ReactNode }) {
  const source = useRef<SVGSVGElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const shown = useRef('');
  const markup = useRef('');
  useLayoutEffect(() => {
    const svg = source.current;
    const el = img.current;
    if (!svg || !el) return;
    const text = new XMLSerializer().serializeToString(svg);
    // Unchanged layers keep their bitmap: re-rasterising big layers is what makes weak GPUs (Chromecast) flash.
    if (text === markup.current) return;
    markup.current = text;
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    let live = true;
    const next = new Image();
    next.src = url;
    // Swap only once decoded so the board never flashes empty.
    void next.decode().catch(() => undefined).then(() => {
      if (!live) return;
      el.src = url;
      if (shown.current) URL.revokeObjectURL(shown.current);
      shown.current = url;
    });
    return () => {
      live = false;
      if (shown.current !== url) {
        URL.revokeObjectURL(url);
        markup.current = '';
      }
    };
    // Re-serialise whenever the rendered source svg changes.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [viewBox, content]);
  useEffect(() => () => {
    if (shown.current) URL.revokeObjectURL(shown.current);
  }, []);
  return (
    <>
      <div hidden>
        <svg ref={source} viewBox={viewBox} preserveAspectRatio="xMidYMid meet">
          {content}
        </svg>
      </div>
      <img ref={img} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full select-none" />
    </>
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
