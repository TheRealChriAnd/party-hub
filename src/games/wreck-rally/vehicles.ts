/**
 * Vehicle blueprints in metres, local to the chassis (y up, facing right).
 * `body` shapes collide (convex, max 8 corners); `back`/`front` shapes are only drawn,
 * behind or in front of the rider. The colour 'player' is replaced by the player's colour.
 */
export type Shape =
  | { t: 'box'; w: number; h: number; x: number; y: number; a?: number; c: string }
  | { t: 'poly'; p: [number, number][]; c: string }
  | { t: 'circle'; r: number; x: number; y: number; c: string };

export interface Wheel {
  x: number;
  y: number;
  r: number;
  drive: boolean;
  spokes?: boolean;
}

export type Special = 'rocket' | 'jump' | 'melon' | 'mine' | 'yeet' | 'hop' | 'extinguisher' | 'flush' | 'honk';
export type Hat = 'none' | 'helmet' | 'bun' | 'clown' | 'cap' | 'crown';

export interface Seat {
  /** Hip joint. */
  hip: [number, number];
  /** Torso lean from upright, clockwise (forward) positive. */
  tilt: number;
  grip: [number, number] | null;
  foot: [number, number];
}

export interface VehicleDef {
  id: VehicleId;
  density: number;
  body: Shape[];
  back: Shape[];
  front: Shape[];
  wheels: Wheel[];
  /** Wheel motor speed (rad/s) and torque per driven wheel. */
  /** Top speed on flat ground in m/s. */
  speed: number;
  torque: number;
  rider: Seat;
  hat: Hat;
  /** A small passenger (the bike's kid). */
  kid?: Seat;
  /** Keeps one-wheelers upright (they balance like a segway). */
  balance?: boolean;
  /** A spinning blade at the front that cuts other riders (x, y, r). */
  blade?: [number, number, number];
  special: Special;
  /** Seconds between specials. */
  cooldown: number;
}

export const VEHICLE_IDS = ['wheelchair', 'segway', 'cart', 'scooter', 'bike', 'mower', 'chair', 'toilet', 'unicycle'] as const;
export type VehicleId = (typeof VEHICLE_IDS)[number];

export function isVehicle(v: unknown): v is VehicleId {
  return typeof v === 'string' && (VEHICLE_IDS as readonly string[]).includes(v);
}

/** A thin box from (x1, y1) to (x2, y2). */
function bar(x1: number, y1: number, x2: number, y2: number, w: number, c: string): Shape {
  return { t: 'box', w: Math.hypot(x2 - x1, y2 - y1), h: w, x: (x1 + x2) / 2, y: (y1 + y2) / 2, a: Math.atan2(y2 - y1, x2 - x1), c };
}

const STEEL = '#a1a1aa';
const DARK = '#27272a';

export const VEHICLES: Record<VehicleId, VehicleDef> = {
  wheelchair: {
    id: 'wheelchair',
    density: 30,
    body: [
      { t: 'box', w: 0.5, h: 0.08, x: 0, y: 0, c: '#52525b' },
      { t: 'box', w: 0.07, h: 0.55, x: -0.24, y: 0.3, c: DARK },
      { t: 'poly', p: [[-0.2, -0.04], [0.3, -0.04], [0.42, -0.3], [0.32, -0.3]], c: 'player' },
      { t: 'box', w: 0.16, h: 0.04, x: 0.42, y: -0.32, c: DARK },
    ],
    back: [
      { t: 'box', w: 0.18, h: 0.5, x: -0.38, y: 0.3, c: '#d4d4d8' },
      { t: 'poly', p: [[-0.47, 0.55], [-0.29, 0.55], [-0.38, 0.72]], c: '#dc2626' },
      { t: 'poly', p: [[-0.47, 0.05], [-0.56, -0.06], [-0.47, 0.15]], c: '#dc2626' },
      { t: 'box', w: 0.12, h: 0.06, x: -0.38, y: 0.03, c: DARK },
    ],
    front: [],
    wheels: [
      { x: -0.05, y: -0.2, r: 0.34, drive: true, spokes: true },
      { x: 0.38, y: -0.44, r: 0.1, drive: false },
    ],
    speed: 12.5,
    torque: 70,
    rider: { hip: [-0.08, 0.14], tilt: 0.15, grip: [0.1, 0.1], foot: [0.42, -0.28] },
    hat: 'none',
    special: 'rocket',
    cooldown: 6,
  },
  segway: {
    id: 'segway',
    density: 30,
    body: [
      { t: 'box', w: 0.5, h: 0.07, x: 0, y: -0.36, c: DARK },
      bar(0.06, -0.36, 0.26, 0.56, 0.06, STEEL),
      { t: 'box', w: 0.1, h: 0.06, x: 0.27, y: 0.57, c: 'player' },
    ],
    back: [],
    front: [],
    wheels: [{ x: 0, y: -0.5, r: 0.26, drive: true }],
    speed: 10.5,
    torque: 60,
    rider: { hip: [-0.02, 0.48], tilt: 0.08, grip: [0.26, 0.55], foot: [0.02, -0.32] },
    hat: 'cap',
    balance: true,
    special: 'jump',
    cooldown: 2,
  },
  cart: {
    id: 'cart',
    density: 22,
    body: [
      { t: 'box', w: 1.0, h: 0.05, x: 0, y: -0.25, c: STEEL },
      { t: 'box', w: 0.05, h: 0.55, x: -0.48, y: 0, c: STEEL },
      { t: 'poly', p: [[0.45, -0.27], [0.52, -0.27], [0.62, 0.3], [0.55, 0.3]], c: STEEL },
      bar(-0.5, 0.25, -0.78, 0.36, 0.06, 'player'),
    ],
    back: [
      { t: 'poly', p: [[-0.1, 0.25], [0.1, 0.25], [0.32, 0.5], [0.16, 0.55]], c: '#facc15' },
      { t: 'box', w: 0.14, h: 0.22, x: -0.32, y: 0.12, c: '#f4f4f5' },
    ],
    front: [
      bar(-0.48, 0.27, 0.6, 0.29, 0.02, STEEL),
      bar(-0.48, 0.1, 0.57, 0.1, 0.015, STEEL),
      bar(-0.48, -0.08, 0.53, -0.08, 0.015, STEEL),
      bar(-0.2, -0.25, -0.2, 0.28, 0.015, STEEL),
      bar(0.1, -0.25, 0.1, 0.28, 0.015, STEEL),
      bar(0.35, -0.25, 0.35, 0.28, 0.015, STEEL),
    ],
    wheels: [
      { x: -0.4, y: -0.42, r: 0.11, drive: true },
      { x: 0.42, y: -0.42, r: 0.11, drive: true },
    ],
    speed: 12,
    torque: 30,
    rider: { hip: [-0.2, -0.15], tilt: -0.1, grip: [0.25, 0.2], foot: [0.4, -0.18] },
    hat: 'crown',
    special: 'melon',
    cooldown: 2.5,
  },
  scooter: {
    id: 'scooter',
    density: 40,
    body: [
      { t: 'box', w: 1.2, h: 0.12, x: 0, y: -0.22, c: 'player' },
      { t: 'box', w: 0.4, h: 0.1, x: -0.2, y: 0.05, c: '#1f2937' },
      { t: 'box', w: 0.06, h: 0.2, x: -0.2, y: -0.08, c: DARK },
      { t: 'box', w: 0.08, h: 0.35, x: -0.42, y: 0.22, c: '#1f2937' },
      bar(0.55, -0.2, 0.35, 0.45, 0.07, STEEL),
    ],
    back: [],
    front: [
      { t: 'box', w: 0.3, h: 0.22, x: 0.58, y: 0.36, c: '#a16207' },
      bar(0.43, 0.47, 0.73, 0.47, 0.03, '#713f12'),
      { t: 'circle', r: 0.06, x: 0.62, y: 0.12, c: '#fde047' },
    ],
    wheels: [
      { x: -0.42, y: -0.36, r: 0.17, drive: true },
      { x: 0.5, y: -0.36, r: 0.17, drive: true },
    ],
    speed: 13,
    torque: 90,
    rider: { hip: [-0.2, 0.16], tilt: 0.05, grip: [0.35, 0.45], foot: [0.3, -0.12] },
    hat: 'bun',
    special: 'mine',
    cooldown: 5,
  },
  bike: {
    id: 'bike',
    density: 30,
    body: [
      bar(-0.15, 0.32, 0.4, 0.35, 0.05, 'player'),
      bar(0.4, 0.33, 0, -0.25, 0.05, 'player'),
      bar(-0.15, 0.32, 0, -0.25, 0.05, 'player'),
      bar(0, -0.25, -0.55, -0.35, 0.04, 'player'),
      bar(0.4, 0.35, 0.55, -0.35, 0.04, STEEL),
      { t: 'box', w: 0.32, h: 0.06, x: -0.55, y: 0.12, c: '#0ea5e9' },
      bar(-0.55, 0.1, -0.55, -0.35, 0.03, STEEL),
    ],
    back: [],
    front: [bar(0.36, 0.47, 0.42, 0.36, 0.04, DARK), { t: 'box', w: 0.2, h: 0.05, x: -0.18, y: 0.36, c: DARK }],
    wheels: [
      { x: -0.55, y: -0.35, r: 0.34, drive: true, spokes: true },
      { x: 0.55, y: -0.35, r: 0.34, drive: false, spokes: true },
    ],
    speed: 13.5,
    torque: 70,
    rider: { hip: [-0.18, 0.4], tilt: 0.45, grip: [0.38, 0.45], foot: [0.02, -0.25] },
    hat: 'helmet',
    kid: { hip: [-0.58, 0.22], tilt: 0.1, grip: [-0.32, 0.36], foot: [-0.42, -0.05] },
    special: 'yeet',
    cooldown: 3,
  },
  mower: {
    id: 'mower',
    density: 35,
    body: [
      { t: 'poly', p: [[0.05, -0.25], [0.75, -0.25], [0.75, 0], [0.15, 0.12], [0.05, 0.12]], c: '#16a34a' },
      { t: 'box', w: 1.3, h: 0.18, x: 0.1, y: -0.3, c: '#15803d' },
      { t: 'box', w: 0.35, h: 0.1, x: -0.3, y: 0.02, c: '#18181b' },
      { t: 'box', w: 0.08, h: 0.3, x: -0.48, y: 0.15, c: '#18181b' },
      bar(0.05, 0.05, 0.2, 0.42, 0.05, DARK),
    ],
    back: [{ t: 'box', w: 0.2, h: 0.08, x: 0.4, y: 0.06, c: 'player' }],
    front: [bar(0.08, 0.48, 0.32, 0.4, 0.05, DARK)],
    wheels: [
      { x: -0.4, y: -0.3, r: 0.3, drive: true },
      { x: 0.62, y: -0.42, r: 0.18, drive: false },
    ],
    blade: [0.95, -0.3, 0.28],
    speed: 10,
    torque: 110,
    rider: { hip: [-0.3, 0.12], tilt: 0.1, grip: [0.12, 0.42], foot: [0.25, -0.12] },
    hat: 'cap',
    special: 'hop',
    cooldown: 3,
  },
  chair: {
    id: 'chair',
    density: 30,
    body: [
      { t: 'box', w: 0.48, h: 0.1, x: 0, y: 0, c: '#1e293b' },
      { t: 'box', w: 0.1, h: 0.55, x: -0.26, y: 0.3, a: 0.1, c: 'player' },
      { t: 'box', w: 0.06, h: 0.35, x: 0, y: -0.22, c: '#71717a' },
      { t: 'box', w: 0.7, h: 0.05, x: 0, y: -0.4, c: '#3f3f46' },
    ],
    back: [],
    front: [
      bar(0.3, 0.06, -0.02, 0.3, 0.14, '#dc2626'),
      bar(-0.02, 0.3, -0.12, 0.38, 0.04, DARK),
      bar(-0.12, 0.38, -0.3, 0.42, 0.03, DARK),
    ],
    wheels: [
      { x: -0.3, y: -0.5, r: 0.09, drive: true },
      { x: 0.3, y: -0.5, r: 0.09, drive: true },
    ],
    speed: 11,
    torque: 25,
    rider: { hip: [-0.05, 0.1], tilt: -0.05, grip: [0.2, 0.15], foot: [0.4, -0.38] },
    hat: 'none',
    special: 'extinguisher',
    cooldown: 5,
  },
  toilet: {
    id: 'toilet',
    density: 32,
    body: [
      { t: 'poly', p: [[-0.05, -0.35], [0.35, -0.35], [0.45, 0], [-0.15, 0]], c: '#f4f4f5' },
      { t: 'box', w: 0.62, h: 0.06, x: 0.12, y: 0.03, c: '#d4d4d8' },
      { t: 'box', w: 0.22, h: 0.5, x: -0.32, y: 0.2, c: '#f4f4f5' },
      { t: 'box', w: 1.0, h: 0.06, x: 0.05, y: -0.38, c: 'player' },
    ],
    back: [
      { t: 'box', w: 0.26, h: 0.05, x: -0.32, y: 0.47, c: '#d4d4d8' },
      { t: 'box', w: 0.08, h: 0.03, x: -0.3, y: 0.36, c: STEEL },
    ],
    front: [],
    wheels: [
      { x: -0.33, y: -0.5, r: 0.12, drive: true },
      { x: 0.43, y: -0.5, r: 0.12, drive: true },
    ],
    speed: 11.5,
    torque: 40,
    rider: { hip: [0.05, 0.12], tilt: 0.25, grip: [0.35, 0.1], foot: [0.45, -0.3] },
    hat: 'none',
    special: 'flush',
    cooldown: 5,
  },
  unicycle: {
    id: 'unicycle',
    density: 25,
    body: [
      { t: 'box', w: 0.3, h: 0.08, x: 0, y: 0, c: '#dc2626' },
      { t: 'box', w: 0.06, h: 0.72, x: 0, y: -0.38, c: '#d4d4d8' },
    ],
    back: [],
    front: [],
    wheels: [{ x: 0, y: -0.75, r: 0.38, drive: true, spokes: true }],
    speed: 9.5,
    torque: 60,
    rider: { hip: [0, 0.1], tilt: 0, grip: null, foot: [0.08, -0.72] },
    hat: 'clown',
    balance: true,
    special: 'honk',
    cooldown: 3,
  },
};

/** Height of the chassis origin above the ground when standing on its wheels. */
export function rideHeight(def: VehicleDef): number {
  return -Math.min(...def.wheels.map((w) => w.y - w.r)) + 0.04;
}
