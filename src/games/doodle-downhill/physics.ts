// Deterministic sled physics, shared by the phone (test runs) and the TV (showcase and scoring).
// The simulation only uses + − × ÷ and Math.sqrt, which JavaScript defines exactly, never sin/cos/atan2.
// So every phone, laptop and Chromecast computes the same run, bit for bit.

import { vehicleOf, type Vehicle, type VehicleId } from './vehicles';

export const WORLD_W = 1600;
export const WORLD_H = 900;
export const FPS = 60;
const SUBSTEPS = 8;
const DT = 1 / (FPS * SUBSTEPS);

/** Distance between the rear and the front ski point. */
export const SLED_LEN = 30;
/** Ski points are small circles, so the sled glides over the joints between line segments. */
export const SKI_R = 4;
/** A ski this close to a line (beyond its radius) still counts as touching it. */
const TOUCH = 2;
export const HEAD_UP = 27;
export const HEAD_R = 7;
export const GRAVITY = 1000;
/** Share of the sliding speed lost per second on a line. */
const FRICTION = 0.12;
const DRAG = 0.02;
/** Push per second along boost lines, in the direction the sled is going. */
const BOOST = 1400;
/** Trampolines send a ski back 1.6× as fast as it came in, and always at least this fast. */
const BOUNCE_E = 1.6;
const BOUNCE_MIN = 560;
const BOUNCE_MAX = 1000;
/** One-off push from a boost pad (px/s). */
const PAD_KICK = 420;
/** Updraft fans push up with 1.3× gravity, so the net pull is upwards. */
export const FAN_LIFT = 1.3;
/** Nothing may move faster than this per substep (well under the ski radius). */
const SPEED_CAP = 1800;
/** Landing more than 65° off the slope is a wipeout. */
const LAND_COS = 0.4226;
const TWO_PI = 6.283185307179586;
/** A rotation counts as a flip at 315°, so near-perfect flips aren't lost to rounding. */
const FLIP_AT = (315 / 180) * Math.PI;
/** A hop shorter than this isn't a jump (the sled bounces a little over joints). */
const MIN_AIR_FRAMES = 6;
const STALL_SPEED = 14;
const STALL_FRAMES = 90;
/** A sled that hasn't got 20 px closer to the goal in 6 s (rocking in a valley) is stuck too. */
const PROGRESS = 20;
const PROGRESS_FRAMES = FPS * 6;
export const MAX_FRAMES = FPS * 25;
const START_SPEED = 40;
/** How far ahead along a line the sled looks for its bend when it takes off. */
const SPIN_LOOK = 40;
const MAX_SPIN = 14;
/** The sled leaves a crest where it starts to bend, so it only picks up part of the bend's turn rate. */
const LIP_GAIN = 0.5;
/** Contacts hitting a line at less than about 27° (sin² = 0.2) keep their speed. */
const GLANCE = 0.2;
/** Segments further apart than this along one line count as different parts of it. */
const SAME_LINE = 3;

export type Status = 'running' | 'goal' | 'crash' | 'fell' | 'stalled' | 'timeout';

export interface Rect { x: number; y: number; w: number; h: number }

/** Decorations the sled can plough through. Only drawn, never part of the physics. */
export interface Prop { x: number; y: number; kind: 'pins' | 'snowman' }

/** The fixed parts of a level. Polylines are flat [x0, y0, x1, y1, …] arrays in the 1600 × 900 world. */
export interface Course {
  /** Where the rear ski starts (on the line) and the direction the sled faces. */
  start: { x: number; y: number; dx: number; dy: number };
  ground: number[][];
  hazards: number[][];
  goal: Rect;
  /** Trampolines: solid lines that throw the sled back up. */
  bouncers?: number[][];
  /** Boost pads: a one-off kick forward. */
  pads?: number[][];
  /** Updraft fans: zones with an upward wind. */
  fans?: Rect[];
  props?: Prop[];
}

export interface Stroke {
  pts: number[];
  boost?: boolean;
}

export type SimEvent =
  | { type: 'takeoff' }
  /** A full rotation in the air. It only counts once the sled lands cleanly. */
  | { type: 'flip'; back: boolean }
  | { type: 'land'; front: number; back: number }
  | { type: 'crash'; lost: number }
  | { type: 'bounce' }
  | { type: 'pad' }
  | { type: 'goal' };

export interface RunResult {
  status: Status;
  frames: number;
  front: number;
  back: number;
}

const GROUND = 0;
const BOOSTER = 1;
const HAZARD = 2;
const BOUNCER = 3;
const PAD = 4;

/** What the ragdoll hits: the push out of a line and whether it was a trampoline. */
export interface Contact { nx: number; ny: number; depth: number; bounce: boolean }

interface Seg {
  x1: number; y1: number; dx: number; dy: number; len2: number; kind: number;
  /** Unit tangent. */
  tx: number; ty: number; len: number;
  /** Which polyline the segment belongs to, and where in it. */
  line: number; idx: number;
  /** Drawn lines are one-sided: solid from the top (left of the drawing direction), passable from behind. */
  one: boolean; nx: number; ny: number;
}

const CELL = 64;
const GX0 = -192;
const GY0 = -320;
const GW = Math.ceil((WORLD_W + 384) / CELL);
const GH = Math.ceil((WORLD_H + 512) / CELL);
const REACH = 12;

/** Uniform grid so each point only tests the lines near it. */
class Grid {
  cells: number[][] = Array.from({ length: GW * GH }, () => []);

  add(i: number, x1: number, y1: number, x2: number, y2: number): void {
    const c0 = Math.max(0, Math.floor((Math.min(x1, x2) - REACH - GX0) / CELL));
    const c1 = Math.min(GW - 1, Math.floor((Math.max(x1, x2) + REACH - GX0) / CELL));
    const r0 = Math.max(0, Math.floor((Math.min(y1, y2) - REACH - GY0) / CELL));
    const r1 = Math.min(GH - 1, Math.floor((Math.max(y1, y2) + REACH - GY0) / CELL));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.cells[r * GW + c].push(i);
  }

  at(x: number, y: number): number[] | null {
    const c = Math.floor((x - GX0) / CELL);
    const r = Math.floor((y - GY0) / CELL);
    return c < 0 || r < 0 || c >= GW || r >= GH ? null : this.cells[r * GW + c];
  }
}

/** atan2 from + − × ÷ only (max error about 0.0001 rad), so flip counting is identical everywhere. */
export function atan2(y: number, x: number): number {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (ax === 0 && ay === 0) return 0;
  const a = Math.min(ax, ay) / Math.max(ax, ay);
  const s = a * a;
  let r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * a + a;
  if (ay > ax) r = 1.5707963267948966 - r;
  if (x < 0) r = 3.141592653589793 - r;
  return y < 0 ? -r : r;
}

export function polyLength(pts: readonly number[]): number {
  let len = 0;
  for (let i = 2; i + 1 < pts.length; i += 2) {
    const dx = pts[i] - pts[i - 2];
    const dy = pts[i + 1] - pts[i - 1];
    len += Math.sqrt(dx * dx + dy * dy);
  }
  return len;
}

/** Ink a set of strokes uses. Boost lines cost double. */
export function inkOf(strokes: readonly Stroke[]): number {
  let ink = 0;
  for (const s of strokes) ink += polyLength(s.pts) * (s.boost ? 2 : 1);
  return ink;
}

interface Point {
  x: number; y: number; px: number; py: number; vx: number; vy: number;
  touch: boolean; nx: number; ny: number; boost: Seg | null;
  bounce: boolean; pad: Seg | null;
  /** The segment it touched last. */
  seg: number;
  /** How far collisions pushed it this substep. */
  cx: number; cy: number;
  /** The segment it rode at the start of this substep, or -1. */
  ride: number;
}

/** The points of a polyline in reverse order. */
function reversed(p: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = p.length - 2; i >= 0; i -= 2) out.push(p[i], p[i + 1]);
  return out;
}

const point = (x: number, y: number, vx: number, vy: number): Point =>
  ({ x, y, px: x, py: y, vx, vy, touch: false, nx: 0, ny: 0, boost: null, bounce: false, pad: null, seg: -1, cx: 0, cy: 0, ride: -1 });

export class Sim {
  readonly a: Point;
  readonly b: Point;
  frame = 0;
  status: Status = 'running';
  /** Landed flips. */
  front = 0;
  back = 0;
  /** Flips done in the current jump, not landed yet. */
  pendingFront = 0;
  pendingBack = 0;
  /** Events of the last frame. */
  events: SimEvent[] = [];
  /** Whether a ski touched a line in the last frame. */
  grounded = true;
  boosting = false;
  private rot = 0;
  /** Turn per frame over the last grounded frames, so the sled keeps the spin of the curve it leaves. */
  private spin = [0, 0, 0];
  private air = 0;
  private best = Infinity;
  private sinceBest = 0;
  private still = 0;
  private crashed = false;
  private segs: Seg[] = [];
  private lines: number[][] = [];
  /** The segment the sled touched last before taking off. */
  private lastSeg = -1;
  private grid = new Grid();
  /** Set while a ski is on a boost pad, so each pad kicks once. */
  private onPad = false;
  private bounced = false;

  private course: Course;
  readonly vehicle: Vehicle;

  constructor(course: Course, strokes: readonly Stroke[], vehicle?: VehicleId) {
    this.course = course;
    this.vehicle = vehicleOf(vehicle);
    for (const line of course.ground) this.addLine(line, GROUND);
    for (const line of course.hazards) this.addLine(line, HAZARD);
    for (const line of course.bouncers ?? []) this.addLine(line, BOUNCER);
    for (const line of course.pads ?? []) this.addLine(line, PAD);
    for (const s of strokes) {
      // Lines ride on their left side, so a stroke drawn right to left is turned around (its top stays up).
      const p = s.pts;
      const flip = p.length >= 4 && p[p.length - 2] < p[0];
      this.addLine(flip ? reversed(p) : p, s.boost ? BOOSTER : GROUND, true);
    }
    const { x, y } = course.start;
    const len = Math.sqrt(course.start.dx * course.start.dx + course.start.dy * course.start.dy) || 1;
    const dx = course.start.dx / len;
    const dy = course.start.dy / len;
    // Rest the skis on the line: lift them by their radius along the sled's up direction.
    const ax = x + dy * (SKI_R + 0.5);
    const ay = y - dx * (SKI_R + 0.5);
    this.a = point(ax, ay, dx * START_SPEED, dy * START_SPEED);
    this.b = point(ax + dx * SLED_LEN, ay + dy * SLED_LEN, dx * START_SPEED, dy * START_SPEED);
  }

  private addLine(pts: readonly number[], kind: number, one = false): void {
    const line = this.lines.length;
    const list: number[] = [];
    this.lines.push(list);
    for (let i = 2; i + 1 < pts.length; i += 2) {
      const x1 = pts[i - 2];
      const y1 = pts[i - 1];
      const dx = pts[i] - x1;
      const dy = pts[i + 1] - y1;
      const len2 = dx * dx + dy * dy;
      if (len2 < 1e-6) continue;
      const len = Math.sqrt(len2);
      this.grid.add(this.segs.length, x1, y1, pts[i], pts[i + 1]);
      list.push(this.segs.length);
      this.segs.push({ x1, y1, dx, dy, len2, kind, tx: dx / len, ty: dy / len, len, line, idx: list.length - 1, one, nx: dy / len, ny: -dx / len });
    }
  }

  /** Sled direction (rear → front), unit length. */
  dir(): [number, number] {
    const dx = this.b.x - this.a.x;
    const dy = this.b.y - this.a.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    return [dx / d, dy / d];
  }

  /** The rider's up direction (perpendicular to the sled). */
  up(): [number, number] {
    const [dx, dy] = this.dir();
    return [dy, -dx];
  }

  mid(): [number, number] {
    return [(this.a.x + this.b.x) / 2, (this.a.y + this.b.y) / 2];
  }

  velocity(): [number, number] {
    return [(this.a.vx + this.b.vx) / 2, (this.a.vy + this.b.vy) / 2];
  }

  speed(): number {
    const [vx, vy] = this.velocity();
    return Math.sqrt(vx * vx + vy * vy);
  }

  /**
   * Whether a part of the rider at (x, y) hits a line or hazard. Drawn lines only count when the sled
   * (at mx, my) is on their top side too, so the rider can pass under or through them from behind.
   */
  private touches(x: number, y: number, r: number, mx: number, my: number): boolean {
    const cell = this.grid.at(x, y);
    if (!cell) return false;
    for (const i of cell) {
      const s = this.segs[i];
      let t = ((x - s.x1) * s.dx + (y - s.y1) * s.dy) / s.len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - (s.x1 + s.dx * t);
      const ey = y - (s.y1 + s.dy * t);
      if (ex * ex + ey * ey < r * r && (!s.one || (ex * s.nx + ey * s.ny >= 0 && (mx - s.x1) * s.nx + (my - s.y1) * s.ny >= 0))) return true;
    }
    return false;
  }

  private collide(p: Point): void {
    const cell = this.grid.at(p.x, p.y);
    if (!cell) return;
    const reach = SKI_R + TOUCH;
    const ride = p.ride >= 0 ? this.segs[p.ride] : null;
    for (const i of cell) {
      const s = this.segs[i];
      // Riding a line, a ski ignores other parts of that same line where it crosses itself (the end of a loop).
      if (ride && s.line === ride.line && (s.idx - ride.idx > SAME_LINE || ride.idx - s.idx > SAME_LINE)) continue;
      let t = ((p.x - s.x1) * s.dx + (p.y - s.y1) * s.dy) / s.len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      let ex = p.x - (s.x1 + s.dx * t);
      let ey = p.y - (s.y1 + s.dy * t);
      const d2 = ex * ex + ey * ey;
      if (d2 >= reach * reach) continue;
      if (s.one) {
        // Coming from behind a drawn line: pass through (that's how loops close over their own entry).
        if ((p.px - s.x1) * s.nx + (p.py - s.y1) * s.ny < 0) continue;
        const sd = ex * s.nx + ey * s.ny;
        if (sd < 0) {
          if (t <= 0 || t >= 1) continue;
          // Crossed it this substep: put it back on top.
          p.x += s.nx * (SKI_R - sd);
          p.y += s.ny * (SKI_R - sd);
          p.cx += s.nx * (SKI_R - sd);
          p.cy += s.ny * (SKI_R - sd);
          p.touch = true;
          p.seg = i;
          p.nx += s.nx;
          p.ny += s.ny;
          this.mark(p, s);
          continue;
        }
      }
      if (s.kind === HAZARD) {
        if (d2 < SKI_R * SKI_R) this.crashed = true;
        continue;
      }
      let d = Math.sqrt(d2);
      if (d < 1e-9) {
        // Exactly on the line: push back to the side the point came from.
        const side = s.dx * (p.py - s.y1) - s.dy * (p.px - s.x1) >= 0 ? 1 : -1;
        const len = Math.sqrt(s.len2);
        ex = (-s.dy / len) * side;
        ey = (s.dx / len) * side;
        d = 0;
      } else {
        ex /= d;
        ey /= d;
      }
      if (d < SKI_R) {
        p.x += ex * (SKI_R - d);
        p.y += ey * (SKI_R - d);
        p.cx += ex * (SKI_R - d);
        p.cy += ey * (SKI_R - d);
      }
      p.touch = true;
      p.seg = i;
      p.nx += ex;
      p.ny += ey;
      this.mark(p, s);
    }
  }

  private mark(p: Point, s: Seg): void {
    if (s.kind === BOOSTER) p.boost = s;
    else if (s.kind === BOUNCER) p.bounce = true;
    else if (s.kind === PAD) p.pad = s;
  }

  /** The deepest overlap of a circle with any line (both sides solid). Used by the crash ragdoll; never by the run. */
  probe(x: number, y: number, r: number): Contact | null {
    const cell = this.grid.at(x, y);
    if (!cell) return null;
    let best: Contact | null = null;
    for (const i of cell) {
      const s = this.segs[i];
      let t = ((x - s.x1) * s.dx + (y - s.y1) * s.dy) / s.len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - (s.x1 + s.dx * t);
      const ey = y - (s.y1 + s.dy * t);
      const d2 = ex * ex + ey * ey;
      if (d2 >= r * r || d2 < 1e-12) continue;
      const d = Math.sqrt(d2);
      if (!best || r - d > best.depth) best = { nx: ex / d, ny: ey / d, depth: r - d, bounce: s.kind === BOUNCER };
    }
    return best;
  }

  private substep(): void {
    const { a, b } = this;
    const v = this.vehicle;
    const fans = this.course.fans;
    const [fx, fy] = this.dir();
    for (const p of [a, b]) {
      if (p.boost) {
        const s = p.vx * p.boost.tx + p.vy * p.boost.ty >= 0 ? BOOST * DT : -BOOST * DT;
        p.vx += p.boost.tx * s;
        p.vy += p.boost.ty * s;
      }
      if (v.thrust && p.touch) {
        p.vx += fx * v.thrust * DT;
        p.vy += fy * v.thrust * DT;
      }
      p.vy += GRAVITY * v.gravity * DT;
      if (fans) {
        for (const f of fans) {
          if (p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y && p.y <= f.y + f.h) p.vy -= GRAVITY * v.gravity * FAN_LIFT * DT;
        }
      }
      p.px = p.x;
      p.py = p.y;
      p.cx = 0;
      p.cy = 0;
      p.ride = p.touch ? p.seg : -1;
      p.x += p.vx * DT;
      p.y += p.vy * DT;
    }
    for (let iter = 0; iter < 2; iter++) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const k = ((d - SLED_LEN) / d) * 0.5;
      a.x += dx * k;
      a.y += dy * k;
      b.x -= dx * k;
      b.y -= dy * k;
      // Only the last pass decides what the skis touch.
      for (const p of [a, b]) {
        p.touch = false;
        p.nx = 0;
        p.ny = 0;
        p.boost = null;
        p.bounce = false;
        p.pad = null;
      }
      this.collide(a);
      this.collide(b);
    }
    /** A trampoline hit: its normal and the speed the sled leaves at. */
    let spring: [number, number, number] | null = null;
    for (const p of [a, b]) {
      // Pushing a ski out of a line must not fling it off again, so that push is no velocity.
      let vx = (p.x - p.px - p.cx) / DT;
      let vy = (p.y - p.py - p.cy) / DT;
      if (p.touch) {
        const n = Math.sqrt(p.nx * p.nx + p.ny * p.ny);
        if (n > 1e-9) {
          const nx = p.nx / n;
          const ny = p.ny / n;
          const vn = vx * nx + vy * ny;
          if (vn < 0 && p.bounce) {
            const out = Math.min(BOUNCE_MAX, Math.max(-vn * BOUNCE_E, BOUNCE_MIN));
            vx += nx * (out - vn);
            vy += ny * (out - vn);
            this.bounced = true;
            if (!spring || out > spring[2]) spring = [nx, ny, out];
          } else if (vn < 0) {
            const v2 = vx * vx + vy * vy;
            vx -= nx * vn;
            vy -= ny * vn;
            // Gliding into a gentle bend (the corners of a drawn curve) keeps the speed; only real impacts lose it.
            if (vn * vn < GLANCE * v2) {
              const t2 = vx * vx + vy * vy;
              if (t2 > 1e-9) {
                const k = Math.sqrt(v2 / t2);
                vx *= k;
                vy *= k;
              }
            }
          }
        }
        vx *= 1 - FRICTION * v.friction * DT;
        vy *= 1 - FRICTION * v.friction * DT;
      }
      vx *= 1 - DRAG * DT;
      vy *= 1 - DRAG * DT;
      const sp = Math.sqrt(vx * vx + vy * vy);
      if (sp > v.maxSpeed) {
        vx *= v.maxSpeed / sp;
        vy *= v.maxSpeed / sp;
      }
      p.vx = vx;
      p.vy = vy;
    }
    if (spring) {
      // The whole sled bounces, not just the ski that hit (the stick would otherwise soak most of it up).
      const [nx, ny, out] = spring;
      for (const p of [a, b]) {
        const vn = p.vx * nx + p.vy * ny;
        if (vn < out) {
          p.vx += nx * (out - vn);
          p.vy += ny * (out - vn);
        }
      }
    }
    const pad = a.pad ?? b.pad;
    if (pad && !this.onPad) {
      // Kick along the pad, the way the sled is going.
      const [vx, vy] = this.velocity();
      const k = vx * pad.tx + vy * pad.ty >= 0 ? PAD_KICK : -PAD_KICK;
      for (const p of [a, b]) {
        p.vx += pad.tx * k;
        p.vy += pad.ty * k;
        const sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
        if (sp > SPEED_CAP) {
          p.vx *= SPEED_CAP / sp;
          p.vy *= SPEED_CAP / sp;
        }
      }
      this.events.push({ type: 'pad' });
    }
    this.onPad = !!pad;
    // The rider's body and head must not hit anything.
    const [ux, uy] = this.up();
    const [mx, my] = this.mid();
    if (this.touches(mx + ux * v.headUp, my + uy * v.headUp, v.headR, mx, my) || this.touches(mx + ux * v.torsoUp, my + uy * v.torsoUp, v.torsoR, mx, my)) {
      this.crashed = true;
    }
  }

  /**
   * A rod sliding off a curve loses most of its spin to the last bit of track under the rear ski.
   * Real riders keep it (they lean into the jump), so the sled leaves with the turn rate of the curve.
   */
  private keepSpin(spin: number): void {
    const k = spin * this.vehicle.spin;
    const w = k < -MAX_SPIN ? -MAX_SPIN : k > MAX_SPIN ? MAX_SPIN : k;
    const [vx, vy] = this.velocity();
    const [mx, my] = this.mid();
    for (const p of [this.a, this.b]) {
      p.vx = vx - w * (p.y - my);
      p.vy = vy + w * (p.x - mx);
    }
  }

  /**
   * Spin (rad/s, clockwise positive) at takeoff, from the shape of the line the sled leaves: it keeps
   * turning as fast as the curve under it did (a kicker gives backflips), plus part of the bend just
   * ahead (going over a sharp crest tips it forward: front flips). Null if it wasn't on a line.
   */
  private lipSpin(): number | null {
    const s = this.segs[this.lastSeg];
    if (!s || s.kind === HAZARD) return null;
    const [vx, vy] = this.velocity();
    const fwd = vx * s.tx + vy * s.ty >= 0 ? 1 : -1;
    const v = this.speed();
    return (this.bend(s, fwd, false) + this.bend(s, fwd, true) * LIP_GAIN) * v;
  }

  /** Turn of the travel direction per unit length, over SPIN_LOOK of line behind or ahead of segment s. */
  private bend(s: Seg, fwd: number, ahead: boolean): number {
    const step = ahead ? fwd : -fwd;
    const list = this.lines[s.line];
    let len = 0;
    let end = s;
    for (let j = s.idx + step; j >= 0 && j < list.length && len < SPIN_LOOK; j += step) {
      end = this.segs[list[j]];
      len += end.len;
    }
    if (len < SPIN_LOOK / 4) return 0;
    const turn = atan2(s.tx * end.ty - s.ty * end.tx, s.tx * end.tx + s.ty * end.ty);
    // Behind, the travel goes from end to s, so the turn is reversed.
    return (ahead ? turn : -turn) / len;
  }

  private crash(): void {
    const lost = this.pendingFront + this.pendingBack;
    this.pendingFront = this.pendingBack = 0;
    this.status = 'crash';
    this.events.push({ type: 'crash', lost });
  }

  private landFlips(): void {
    if (this.pendingFront + this.pendingBack === 0) return;
    this.front += this.pendingFront;
    this.back += this.pendingBack;
    this.events.push({ type: 'land', front: this.pendingFront, back: this.pendingBack });
    this.pendingFront = this.pendingBack = 0;
  }

  /** Advances one frame (1/60 s). */
  step(): void {
    if (this.status !== 'running') return;
    this.events = [];
    this.bounced = false;
    const [ux0, uy0] = this.dir();
    let touched = false;
    let nx = 0;
    let ny = 0;
    let boosting = false;
    let both = 0;
    for (let i = 0; i < SUBSTEPS && !this.crashed; i++) {
      this.substep();
      if (this.a.touch && this.b.touch) both++;
      if (this.a.touch) this.lastSeg = this.a.seg;
      if (this.b.touch) this.lastSeg = this.b.seg;
      for (const p of [this.a, this.b]) {
        if (!p.touch) continue;
        touched = true;
        nx += p.nx;
        ny += p.ny;
        if (p.boost) boosting = true;
      }
    }
    this.frame++;
    if (this.bounced) this.events.push({ type: 'bounce' });
    this.grounded = touched;
    this.boosting = boosting;
    if (this.crashed) return this.crash();

    const [ux, uy] = this.dir();
    const turn = atan2(ux0 * uy - uy0 * ux, ux0 * ux + uy0 * uy);
    if (!touched) {
      if (this.air === 0) {
        this.rot = 0;
        this.keepSpin(this.lipSpin() ?? ((this.spin[0] + this.spin[1] + this.spin[2]) / 3) * FPS);
        this.events.push({ type: 'takeoff' });
      }
      this.air++;
      // The rider faces the front ski, so clockwise (nose down) is always a front flip, whichever way it travels.
      this.rot += turn;
      while (this.rot >= FLIP_AT) {
        this.pendingFront++;
        this.rot -= TWO_PI;
        this.events.push({ type: 'flip', back: false });
      }
      while (this.rot <= -FLIP_AT) {
        this.pendingBack++;
        this.rot += TWO_PI;
        this.events.push({ type: 'flip', back: true });
      }
    } else {
      if (this.air >= MIN_AIR_FRAMES || this.pendingFront + this.pendingBack > 0) {
        const n = Math.sqrt(nx * nx + ny * ny) || 1;
        const [upx, upy] = this.up();
        if ((upx * nx + upy * ny) / n < LAND_COS) return this.crash();
        this.landFlips();
      }
      this.air = 0;
      this.rot = 0;
      // Only frames with both skis on the line tell how much the track turns.
      if (both === SUBSTEPS) {
        this.spin.shift();
        this.spin.push(turn);
      }
    }

    const [mx, my] = this.mid();
    const g = this.course.goal;
    if (mx >= g.x && mx <= g.x + g.w && my >= g.y && my <= g.y + g.h && (touched || -this.up()[1] >= LAND_COS)) {
      this.landFlips();
      this.status = 'goal';
      this.events.push({ type: 'goal' });
      return;
    }
    if (my > WORLD_H + 60 || mx < -80 || mx > WORLD_W + 80) {
      this.pendingFront = this.pendingBack = 0;
      this.status = 'fell';
      return;
    }
    this.still = touched && this.speed() < STALL_SPEED ? this.still + 1 : 0;
    const gx = g.x + g.w / 2 - mx;
    const gy = g.y + g.h / 2 - my;
    const dist = Math.sqrt(gx * gx + gy * gy);
    if (dist < this.best - PROGRESS) {
      this.best = dist;
      this.sinceBest = 0;
    } else this.sinceBest++;
    if (this.still >= STALL_FRAMES || this.sinceBest >= PROGRESS_FRAMES) this.status = 'stalled';
    else if (this.frame >= MAX_FRAMES) this.status = 'timeout';
  }

  result(): RunResult {
    return { status: this.status, frames: this.frame, front: this.front, back: this.back };
  }
}

/** Runs a whole track without drawing anything (the TV scores every run this way). */
export function simulate(course: Course, strokes: readonly Stroke[], vehicle?: VehicleId): RunResult {
  const sim = new Sim(course, strokes, vehicle);
  while (sim.status === 'running') sim.step();
  return sim.result();
}
