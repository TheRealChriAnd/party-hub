// The crash ragdoll: a floppy stickman and the empty vehicle tumbling down the course after a wipeout.
// Purely cosmetic and only runs after the deterministic run has ended, so it may use Math.random.

import { GRAVITY, WORLD_H, type Sim } from './physics';

export const HEAD = 0;
export const NECK = 1;
export const HIP = 2;
export const HAND_L = 3;
export const HAND_R = 4;
export const FOOT_L = 5;
export const FOOT_R = 6;
export const HULL_A = 7;
export const HULL_B = 8;

const RADIUS = [7, 3, 4, 3, 3, 3, 3, 4, 4];
const SUBSTEPS = 4;
const BOUNCE = 0.35;
const TRAMPOLINE = 1.1;
const SLIDE = 0.86;
/** Impacts slower than this (px/s) don't splat. */
const SPLAT_SPEED = 260;
/** How long the parts tumble before they settle (seconds of ragdoll time). */
export const TUMBLE_S = 2.5;

interface Pt { x: number; y: number; px: number; py: number; vx: number; vy: number; cool: number; out: boolean }

export interface Impact {
  x: number;
  y: number;
  /** Surface normal (pointing away from the line). */
  nx: number;
  ny: number;
  speed: number;
  part: number;
  /** Sliding speed along the surface (px/s), for skid marks. */
  slide: number;
}

export class Ragdoll {
  pts: Pt[];
  private sticks: [number, number, number][] = [];
  time = 0;
  private sim: Sim;

  constructor(sim: Sim) {
    this.sim = sim;
    const v = sim.vehicle;
    const [dx, dy] = sim.dir();
    const ux = dy;
    const uy = -dx;
    const [mx, my] = sim.mid();
    const at = (along: number, up: number): [number, number] => [mx + dx * along + ux * up, my + dy * along + uy * up];
    const neckUp = v.headUp - v.headR - 2;
    const hipUp = Math.max(7, neckUp - 14);
    const place: [number, number][] = [
      at(1, v.headUp), at(0, neckUp), at(-3, hipUp), at(10, neckUp - 8), at(6, neckUp - 10), at(11, hipUp - 4), at(7, hipUp - 5),
      [sim.a.x, sim.a.y], [sim.b.x, sim.b.y],
    ];
    const [vx, vy] = sim.velocity();
    this.pts = place.map(([x, y], i) => {
      // The rider is thrown up and forwards; the vehicle carries on more slowly.
      const rider = i < HULL_A;
      const kick = rider ? 260 + Math.random() * 140 : 60;
      const jx = rider ? vx * 0.85 + ux * kick + dx * 80 + (Math.random() - 0.5) * 120 : vx * 0.6 + (Math.random() - 0.5) * 60;
      const jy = rider ? vy * 0.85 + uy * kick + dy * 80 + (Math.random() - 0.5) * 120 : vy * 0.6 - 120;
      return { x, y, px: x, py: y, vx: jx, vy: jy, cool: 0, out: false };
    });
    const link = (i: number, j: number) => this.sticks.push([i, j, Math.hypot(place[i][0] - place[j][0], place[i][1] - place[j][1])]);
    link(HEAD, NECK);
    link(NECK, HIP);
    link(HEAD, HIP);
    link(NECK, HAND_L);
    link(NECK, HAND_R);
    link(HIP, FOOT_L);
    link(HIP, FOOT_R);
    link(HULL_A, HULL_B);
  }

  get settled(): boolean {
    return this.time >= TUMBLE_S;
  }

  /** Advances `dt` seconds (already slowed down for slow motion). */
  step(dt: number, onImpact: (hit: Impact) => void): void {
    if (this.settled || dt <= 0) return;
    this.time += dt;
    const h = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      for (const p of this.pts) {
        if (p.out) continue;
        p.vy += GRAVITY * h;
        p.px = p.x;
        p.py = p.y;
        p.x += p.vx * h;
        p.y += p.vy * h;
        p.cool -= h;
        if (p.y > WORLD_H + 300) p.out = true;
      }
      for (let k = 0; k < 3; k++) {
        for (const [i, j, len] of this.sticks) {
          const a = this.pts[i];
          const b = this.pts[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          const f = ((d - len) / d) * 0.5;
          a.x += dx * f;
          a.y += dy * f;
          b.x -= dx * f;
          b.y -= dy * f;
        }
      }
      this.pts.forEach((p, i) => {
        if (p.out) return;
        // Velocity after the sticks pulled the parts together.
        p.vx = ((p.x - p.px) / h) * 0.999;
        p.vy = ((p.y - p.py) / h) * 0.999;
        const c = this.sim.probe(p.x, p.y, RADIUS[i]);
        if (!c) return;
        const vn = p.vx * c.nx + p.vy * c.ny;
        if (vn < 0) {
          const tx = p.vx - c.nx * vn;
          const ty = p.vy - c.ny * vn;
          const e = c.bounce ? TRAMPOLINE : BOUNCE;
          // Friction per contact, scaled to the substep so slow motion slides the same distance.
          const slide = Math.pow(SLIDE, h * 60);
          p.vx = tx * slide - c.nx * vn * e;
          p.vy = ty * slide - c.ny * vn * e;
          if (-vn > SPLAT_SPEED && p.cool <= 0) {
            p.cool = 0.15;
            onImpact({ x: p.x - c.nx * RADIUS[i], y: p.y - c.ny * RADIUS[i], nx: c.nx, ny: c.ny, speed: -vn, part: i, slide: Math.sqrt(tx * tx + ty * ty) });
          }
        }
        p.x += c.nx * c.depth;
        p.y += c.ny * c.depth;
      });
    }
  }
}
