import type { Course } from './physics';

export interface Level extends Course {
  id: string;
  /** Total line length a player may draw (boost lines cost double). */
  ink: number;
  /** The stunt contract. */
  front: number;
  back: number;
}

/** A row of spikes along a line: a zigzag hazard from (x0, y) to (x1, y), pointing up. */
function spikes(x0: number, x1: number, y: number, h = 22, w = 24): number[] {
  const pts = [x0, y];
  for (let x = x0; x + w <= x1; x += w) pts.push(x + w / 2, y - h, x + w, y);
  return pts;
}

/** Closed rectangle outline (a solid block). */
const block = (x: number, y: number, w: number, h: number): number[] => [x, y, x + w, y, x + w, y + h, x, y + h, x, y];

const START = [20, 118, 140, 154, 240, 204, 300, 250];

/** Ordered from easiest to hardest; matches are dealt from this list. */
export const LEVELS: Level[] = [
  {
    id: 'first-flip',
    start: { x: 60, y: 130, dx: 100, dy: 30 },
    ground: [START, block(1360, 720, 240, 180)],
    hazards: [],
    goal: { x: 1380, y: 560, w: 220, h: 160 },
    props: [{ x: 1545, y: 720, kind: 'pins' }],
    ink: 1800,
    front: 1,
    back: 0,
  },
  {
    id: 'backflip',
    start: { x: 60, y: 130, dx: 100, dy: 30 },
    ground: [START, block(1180, 560, 300, 340)],
    hazards: [],
    goal: { x: 1240, y: 400, w: 240, h: 160 },
    bouncers: [[760, 820, 900, 820]],
    props: [{ x: 1440, y: 560, kind: 'snowman' }],
    ink: 1700,
    front: 0,
    back: 1,
  },
  {
    id: 'spike-pit',
    start: { x: 60, y: 130, dx: 100, dy: 30 },
    ground: [START, block(1380, 640, 220, 260)],
    hazards: [spikes(320, 1380, 880), [760, 900, 760, 560, 800, 520, 840, 560, 840, 900]],
    goal: { x: 1400, y: 480, w: 200, h: 160 },
    fans: [{ x: 880, y: 620, w: 120, h: 258 }],
    props: [{ x: 1550, y: 640, kind: 'pins' }],
    ink: 1800,
    front: 1,
    back: 0,
  },
  {
    id: 'double-back',
    start: { x: 40, y: 63, dx: 100, dy: 23 },
    ground: [[0, 54, 120, 82, 220, 124], block(1300, 760, 300, 140)],
    hazards: [spikes(240, 1300, 880)],
    goal: { x: 1320, y: 600, w: 280, h: 160 },
    bouncers: [[560, 780, 680, 780]],
    props: [{ x: 1520, y: 760, kind: 'pins' }],
    ink: 1900,
    front: 0,
    back: 2,
  },
  {
    id: 'stepping-stone',
    start: { x: 60, y: 130, dx: 100, dy: 30 },
    ground: [START, block(700, 620, 200, 280), block(1400, 700, 200, 200)],
    hazards: [spikes(300, 700, 880), spikes(900, 1400, 880)],
    goal: { x: 1420, y: 540, w: 180, h: 160 },
    pads: [[720, 620, 880, 620]],
    props: [{ x: 1555, y: 700, kind: 'snowman' }],
    ink: 1900,
    front: 1,
    back: 1,
  },
  {
    id: 'double-front',
    start: { x: 40, y: 63, dx: 100, dy: 23 },
    ground: [[0, 54, 120, 82, 220, 124], block(1360, 780, 240, 120)],
    hazards: [spikes(240, 1360, 880), [700, 0, 700, 300, 740, 340, 780, 300, 780, 0]],
    goal: { x: 1380, y: 620, w: 220, h: 160 },
    fans: [{ x: 820, y: 620, w: 120, h: 258 }],
    props: [{ x: 1545, y: 780, kind: 'pins' }],
    ink: 2100,
    front: 2,
    back: 0,
  },
  {
    id: 'low-ceiling',
    start: { x: 60, y: 130, dx: 100, dy: 30 },
    ground: [START, block(1380, 720, 220, 180)],
    hazards: [spikes(300, 1380, 880), [420, 200, 1200, 200, 1200, 170, 420, 170, 420, 200]],
    goal: { x: 1400, y: 560, w: 200, h: 160 },
    bouncers: [[820, 830, 940, 830]],
    props: [{ x: 1555, y: 720, kind: 'snowman' }],
    ink: 2300,
    front: 2,
    back: 1,
  },
  {
    id: 'grand-finale',
    start: { x: 40, y: 63, dx: 100, dy: 23 },
    ground: [[0, 54, 120, 82, 220, 124], block(1420, 640, 180, 260)],
    hazards: [spikes(240, 1420, 880), [640, 900, 640, 700, 680, 660, 720, 700, 720, 900], [1040, 900, 1040, 640, 1080, 600, 1120, 640, 1120, 900]],
    goal: { x: 1430, y: 480, w: 170, h: 160 },
    fans: [{ x: 760, y: 600, w: 140, h: 278 }],
    props: [{ x: 1540, y: 640, kind: 'pins' }],
    ink: 2600,
    front: 2,
    back: 2,
  },
];

export const levelById = (id: string): Level | undefined => LEVELS.find((l) => l.id === id);

/** Picks `rounds` levels spread evenly over the difficulty order. */
export function pickLevels(rounds: number): Level[] {
  if (rounds >= LEVELS.length) return LEVELS.slice(0, rounds);
  const out: Level[] = [];
  for (let i = 0; i < rounds; i++) out.push(LEVELS[Math.round((i * (LEVELS.length - 1)) / Math.max(1, rounds - 1))]);
  return out;
}
