/** Courses in metres (y up). Built with a tiny cursor DSL: the cursor walks the ground left to right. */

export type Hazard =
  /** A spinning saw blade, optionally sliding back and forth (dx, dy) over `period` seconds. */
  | { t: 'saw'; x: number; y: number; r: number; dx?: number; dy?: number; period?: number }
  | { t: 'spikes'; x: number; y: number; w: number }
  | { t: 'mine'; x: number; y: number }
  /** A slab that slams down to y and rises `rise` metres again. */
  | { t: 'crusher'; x: number; y: number; w: number; h: number; rise: number; period: number; phase: number }
  /** A wrecking ball hanging from (x, y). */
  | { t: 'ball'; x: number; y: number; len: number; r: number; swing: number }
  /** Fires cannonballs to the left. */
  | { t: 'cannon'; x: number; y: number; period: number; speed: number }
  | { t: 'barrel'; x: number; y: number }
  | { t: 'boost'; x: number; y: number; w: number }
  | { t: 'tramp'; x: number; y: number; w: number }
  | { t: 'acid'; x: number; y: number; w: number; h: number };

export interface Theme {
  sky: [string, string];
  hills: string;
  ground: string;
  edge: string;
}

export interface Course {
  id: string;
  chains: [number, number][][];
  hazards: Hazard[];
  /** Where riders may respawn (x). */
  spawns: number[];
  startX: number;
  finishX: number;
  theme: Theme;
}

const SPAWN_GAP = 4;

class Builder {
  chains: [number, number][][] = [];
  hazards: Hazard[] = [];
  spawns: number[] = [];
  /** Ranges where respawning would drop a rider straight into a jump without a run-up. */
  noSpawn: [number, number][] = [];
  x = 0;
  y = 0;
  private chain: [number, number][] = [];

  constructor() {
    // A wall behind the start line so nobody reverses off the world.
    this.chain.push([-14, 12], [-14, 0]);
    this.x = -14;
  }

  /** Walk by (dx, dy). Gentle, hazard-free stretches become respawn points. */
  to(dx: number, dy: number, safe = true): this {
    const x0 = this.x;
    this.x += dx;
    this.y += dy;
    this.chain.push([+this.x.toFixed(3), +this.y.toFixed(3)]);
    if (safe && dx > 0 && Math.abs(dy / dx) < 0.45) {
      for (let s = Math.ceil(x0 / SPAWN_GAP) * SPAWN_GAP; s <= this.x - 1; s += SPAWN_GAP) this.spawns.push(s);
    }
    return this;
  }

  flat(len: number, safe = true): this {
    return this.to(len, 0, safe);
  }

  /** A smooth slope (eased at both ends). */
  slope(len: number, dy: number, safe = true): this {
    const n = Math.max(2, Math.round(len / 2.5));
    let prev = 0;
    for (let i = 1; i <= n; i++) {
      const v = (1 - Math.cos((Math.PI * i) / n)) / 2;
      this.to(len / n, dy * (v - prev), safe);
      prev = v;
    }
    return this;
  }

  /** Rolling hills. */
  hills(len: number, amp: number, count: number, safe = true): this {
    const n = Math.max(4, Math.round(len / 2));
    let prev = 0;
    for (let i = 1; i <= n; i++) {
      const v = (amp * (1 - Math.cos((2 * Math.PI * count * i) / n))) / 2;
      this.to(len / n, v - prev, safe);
      prev = v;
    }
    return this;
  }

  /** A launch ramp that steepens toward the lip. */
  kicker(len: number, h: number): this {
    this.noSpawn.push([this.x - 14, this.x + len]);
    const n = 6;
    let prev = 0;
    for (let i = 1; i <= n; i++) {
      const v = (i / n) ** 2;
      this.to(len / n, h * (v - prev), false);
      prev = v;
    }
    return this;
  }

  /** A pit with walls, spikes or acid at the bottom; `exit` raises or lowers the far side. */
  pit(len: number, depth: number, kind: 'spikes' | 'acid' | 'none', exit = 0): this {
    this.noSpawn.push([this.x - 4, this.x + len + 2]);
    this.to(0.3, -depth, false);
    const x = this.x;
    const y = this.y;
    this.to(len - 0.6, 0, false);
    this.to(0.3, depth + exit, false);
    if (kind === 'spikes') this.hazards.push({ t: 'spikes', x, y, w: len - 0.6 });
    if (kind === 'acid') this.hazards.push({ t: 'acid', x, y, w: len - 0.6, h: depth * 0.6 });
    return this;
  }

  /** A bottomless gap; the far side starts `dy` higher or lower. */
  gap(len: number, dy = 0): this {
    this.noSpawn.push([this.x - 4, this.x + len + 2]);
    this.chain.push([this.x + 0.05, this.y - 40]);
    this.chains.push(this.chain);
    this.x += len;
    this.y += dy;
    this.chain = [[this.x - 0.05, this.y - 40], [this.x, this.y]];
    return this;
  }

  add(h: Hazard): this {
    this.hazards.push(h);
    return this;
  }

  /** A saw blade floating `h` metres above the cursor, `dx` ahead. */
  saw(dx: number, h: number, r: number, move?: { dx?: number; dy?: number; period: number }): this {
    return this.add({ t: 'saw', x: this.x + dx, y: this.y + h, r, ...move });
  }

  mine(dx: number): this {
    return this.add({ t: 'mine', x: this.x + dx, y: this.y });
  }

  barrels(dx: number, count: number): this {
    for (let i = 0; i < count; i++) this.add({ t: 'barrel', x: this.x + dx + (i % 3) * 0.75, y: this.y + 0.45 + Math.floor(i / 3) * 0.9 });
    return this;
  }

  crusher(dx: number, w: number, period: number, phase: number): this {
    return this.add({ t: 'crusher', x: this.x + dx, y: this.y, w, h: 3, rise: 4.5, period, phase });
  }

  ball(dx: number, h: number, len: number, swing: number): this {
    return this.add({ t: 'ball', x: this.x + dx, y: this.y + h, len, r: 1, swing });
  }

  boost(w = 4): this {
    this.add({ t: 'boost', x: this.x, y: this.y, w });
    return this.flat(w);
  }

  /** A trampoline lying flat on the ground just ahead. */
  tramp(w = 3): this {
    this.add({ t: 'tramp', x: this.x + 0.5, y: this.y, w });
    return this.flat(w + 1, false);
  }

  cannon(dx: number, h: number, period: number, speed = 16): this {
    return this.add({ t: 'cannon', x: this.x + dx, y: this.y + h, period, speed });
  }

  finish(id: string, theme: Theme): Course {
    this.flat(10);
    const finishX = this.x;
    this.flat(22, false);
    this.to(0.3, 14, false);
    this.chains.push(this.chain);
    // No respawns right next to a hazard.
    const near = [...this.hazards.map((h) => [h.x - 5, h.x + ('w' in h ? h.w : 0) + 3]), ...this.noSpawn];
    const spawns = [...new Set(this.spawns)].filter((s) => s >= 0 && s < finishX && !near.some(([a, b]) => s > a && s < b)).sort((a, b) => a - b);
    return { id, chains: this.chains, hazards: this.hazards, spawns, startX: 0, finishX, theme };
  }
}

function sundayDrive(): Course {
  const b = new Builder();
  b.flat(46).hills(36, 1.4, 2);
  b.slope(22, -6).flat(4);
  b.saw(5, 1.1, 0.9, { dy: 2.6, period: 2.6 }).flat(12);
  b.mine(4).mine(9).flat(14);
  b.kicker(9, 1.8).pit(8, 4, 'spikes', -1).flat(12);
  b.slope(16, 4).flat(6).boost(5).slope(34, -12).flat(6);
  b.crusher(4, 2.6, 3.2, 0).crusher(10, 2.6, 3.2, 0.5).flat(18);
  b.hills(30, 1.2, 2).flat(4);
  b.barrels(3, 6).flat(14);
  b.kicker(7, 1.4).gap(6, -1.5).flat(10);
  b.ball(6, 5.5, 4, 1.1).flat(16);
  b.slope(20, -5).hills(24, 1, 2);
  return b.finish('sunday', { sky: ['#38bdf8', '#bae6fd'], hills: '#4d7c0f', ground: '#57534e', edge: '#65a30d' });
}

function meatGrinder(): Course {
  const b = new Builder();
  b.flat(46).slope(14, -3);
  b.saw(4, 2.5, 0.8, { dy: 1.6, period: 2.2 }).flat(14);
  b.saw(3, 1.5, 1, { dx: 4, period: 3 }).flat(14);
  b.crusher(3, 2.4, 2.6, 0).crusher(7, 2.4, 2.6, 0.33).crusher(11, 2.4, 2.6, 0.66).flat(18);
  b.kicker(8, 1.8).pit(9, 5, 'spikes', 0).flat(6);
  b.ball(5, 6, 4.5, 1.2).ball(13, 6, 4.5, -1.2).flat(22);
  b.slope(22, 6).flat(3);
  b.saw(4, 2.2, 0.9, { dx: 8, period: 3.4 }).slope(18, -7).flat(10);
  b.mine(3).mine(6).mine(9).flat(14);
  b.kicker(7, 1.6).gap(7, -2).flat(8);
  b.saw(6, 1.2, 0.9, { dy: 2.8, period: 2 }).saw(12, 1.2, 0.9, { dy: 2.8, period: 2.4 }).flat(18);
  b.crusher(5, 3, 2.2, 0.2).flat(14).hills(20, 1, 1);
  return b.finish('grinder', { sky: ['#3f3f46', '#a8a29e'], hills: '#27272a', ground: '#44403c', edge: '#78716c' });
}

function bigAir(): Course {
  const b = new Builder();
  b.flat(46).boost(5).kicker(10, 2.6).gap(10, -2).flat(12);
  b.tramp(3).flat(4).pit(8, 4, 'spikes', 2).flat(12);
  b.cannon(26, 1.2, 2.8).slope(16, -4).flat(14);
  b.slope(30, 10).flat(5).boost(4).kicker(8, 2).gap(14, -7).flat(14);
  b.mine(5).flat(8).tramp(3).flat(4).slope(10, 3, false).flat(8);
  b.ball(4, 6, 4.2, 1.3).flat(12);
  b.slope(36, -14).flat(4).boost(5).kicker(9, 2.2).pit(12, 6, 'spikes', -1).flat(14);
  b.cannon(18, 1.2, 2.2, 18).hills(28, 1.6, 2).flat(6);
  b.barrels(2, 3).flat(14);
  return b.finish('bigair', { sky: ['#f97316', '#fde68a'], hills: '#9a3412', ground: '#78350f', edge: '#d97706' });
}

function toxicValley(): Course {
  const b = new Builder();
  b.flat(46).slope(26, -8).flat(6);
  b.kicker(8, 1.8).pit(8, 4, 'acid', -0.5).flat(10);
  b.barrels(4, 6).flat(10).mine(3).mine(7).flat(12);
  b.slope(28, -10).flat(4);
  b.saw(3, 1.1, 1, { dy: 2.5, period: 2.4 }).flat(14);
  b.kicker(7, 1.4).pit(10, 4, 'acid', -1).flat(12);
  b.hills(30, 1.6, 2).flat(4).barrels(2, 3).flat(10);
  b.slope(16, 5).boost(5).slope(30, -12).flat(6);
  b.crusher(5, 2.6, 2.8, 0).flat(12).mine(4).flat(8);
  b.kicker(8, 2).pit(12, 5, 'acid', -2).flat(16);
  return b.finish('toxic', { sky: ['#1e1b4b', '#4c1d95'], hills: '#3b0764', ground: '#292524', edge: '#84cc16' });
}

export const COURSES: Course[] = [sundayDrive(), meatGrinder(), bigAir(), toxicValley()];
export const COURSE_IDS = COURSES.map((c) => c.id);

export function courseById(id: string | null | undefined): Course | undefined {
  return COURSES.find((c) => c.id === id);
}

/** The first course is the gentle intro; the rest are shuffled and repeat when there are more rounds. */
export function pickCourses(rounds: number): string[] {
  const rest = COURSE_IDS.slice(1).sort(() => Math.random() - 0.5);
  const order = [COURSE_IDS[0], ...rest];
  return Array.from({ length: rounds }, (_, i) => order[i % order.length]);
}

/** Highest ground at x (or -Infinity over a gap). */
export function groundAt(course: Course, x: number): number {
  let best = -Infinity;
  for (const chain of course.chains) {
    if (x < chain[0][0] || x > chain[chain.length - 1][0]) continue;
    let lo = 0;
    let hi = chain.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (chain[mid][0] <= x) lo = mid;
      else hi = mid;
    }
    const [x1, y1] = chain[lo];
    const [x2, y2] = chain[hi];
    const y = x2 - x1 < 1e-6 ? Math.max(y1, y2) : y1 + ((y2 - y1) * (x - x1)) / (x2 - x1);
    if (y > best) best = y;
  }
  return best;
}

/** Highest ground within `r` of x. */
export function groundNear(course: Course, x: number, r: number): number {
  let best = -Infinity;
  for (let d = -r; d <= r + 1e-6; d += r / 4) best = Math.max(best, groundAt(course, x + d));
  return best;
}
