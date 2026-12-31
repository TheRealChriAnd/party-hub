import type { Body } from 'planck';
import { playSound, type SoundName } from '../../core/sound';
import { crusherLift, BACK_PARTS, FRONT_PARTS, VIEW_W, type FxColor, type PartData, type PartName, type RaceWorld, type Rider, type Rig } from './world';
import { groundAt, type Course } from './courses';
import { VEHICLES, type Hat, type Seat, type Shape, type VehicleDef, type VehicleId } from './vehicles';

type Ctx = CanvasRenderingContext2D;

const SKIN = '#f2c6a0';
const PANTS = '#334155';
const STEEL = '#a1a1aa';
const DARK = '#18181b';

const FX_COLORS: Record<FxColor, string[]> = {
  red: ['#b91c1c', '#dc2626', '#991b1b', '#ef4444'],
  green: ['#84cc16', '#a3e635', '#65a30d'],
  blue: ['#38bdf8', '#7dd3fc', '#0ea5e9'],
  white: ['#f4f4f5', '#e4e4e7', '#ffffff'],
  fire: ['#f97316', '#facc15', '#ef4444', '#fb923c'],
  melon: ['#f43f5e', '#e11d48', '#fb7185'],
  smoke: ['#52525b', '#71717a', '#3f3f46'],
};
/** Which particles leave a stain where they land. */
const STAINS: Record<FxColor, number> = { red: 0.85, green: 0.6, blue: 0.35, white: 0.5, fire: 0, melon: 0.8, smoke: 0 };

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  color: string;
  stain: number;
  /** Smoke floats up. */
  g: number;
  gib: boolean;
  rot: number;
  landed: boolean;
}

interface Flash {
  x: number;
  y: number;
  r: number;
  at: number;
  ring: boolean;
}

const MAX_PARTICLES = 1400;
const CHUNK = 12;
const CHUNK_PX = 26;

/** Persistent stains, kept in chunk canvases along the course so thousands of splats cost one blit each. */
class Decals {
  private chunks = new Map<number, { c: HTMLCanvasElement; ctx: Ctx; top: number; bottom: number }>();
  private course: Course;

  constructor(course: Course) {
    this.course = course;
  }

  private chunk(i: number) {
    let ch = this.chunks.get(i);
    if (ch) return ch;
    let lo = Infinity;
    let hi = -Infinity;
    for (let x = i * CHUNK; x <= (i + 1) * CHUNK; x += 0.25) {
      const g = groundAt(this.course, x);
      if (!Number.isFinite(g) || g < -30) continue;
      lo = Math.min(lo, g);
      hi = Math.max(hi, g);
    }
    if (!Number.isFinite(lo)) {
      lo = 0;
      hi = 0;
    }
    const top = hi + 7;
    const bottom = lo - 1.5;
    const c = document.createElement('canvas');
    c.width = CHUNK * CHUNK_PX;
    c.height = Math.ceil((top - bottom) * CHUNK_PX);
    const ctx = c.getContext('2d')!;
    ch = { c, ctx, top, bottom };
    this.chunks.set(i, ch);
    return ch;
  }

  stamp(x: number, y: number, r: number, color: string, alpha: number, slope: number): void {
    const ch = this.chunk(Math.floor(x / CHUNK));
    if (y > ch.top || y < ch.bottom) return;
    const px = (x - Math.floor(x / CHUNK) * CHUNK) * CHUNK_PX;
    const py = (ch.top - y) * CHUNK_PX;
    const ctx = ch.ctx;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-Math.atan(slope));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    const R = r * CHUNK_PX;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 1.6, R * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    // A few droplets and a drip down the slope.
    const n = 2 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      ctx.beginPath();
      ctx.arc((Math.random() - 0.5) * R * 5, -Math.random() * R * 1.2, R * (0.15 + Math.random() * 0.3), 0, Math.PI * 2);
      ctx.fill();
    }
    if (Math.random() < 0.3) ctx.fillRect(-R * 0.15, 0, R * 0.3, R * (1 + Math.random() * 2.5));
    ctx.restore();
  }

  draw(ctx: Ctx, x0: number, x1: number, s: number, ox: number, oy: number): void {
    for (let i = Math.floor(x0 / CHUNK); i <= Math.floor(x1 / CHUNK); i++) {
      const ch = this.chunks.get(i);
      if (!ch) continue;
      ctx.drawImage(ch.c, i * CHUNK * s + ox, -ch.top * s + oy, CHUNK * s, (ch.top - ch.bottom) * s);
    }
  }
}

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

function bodyAlive(b: Body | undefined): b is Body {
  return !!b && !!b.getFixtureList();
}

// ---------- shapes in local coordinates (y up) ----------

function drawShape(ctx: Ctx, s: Shape, color: string): void {
  ctx.fillStyle = s.c === 'player' ? color : s.c;
  if (s.t === 'box') {
    ctx.save();
    ctx.translate(s.x, s.y);
    if (s.a) ctx.rotate(s.a);
    ctx.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
    ctx.restore();
  } else if (s.t === 'circle') {
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    s.p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  }
}

function drawWheel(ctx: Ctx, r: number, spokes: boolean): void {
  ctx.fillStyle = DARK;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = STEEL;
  ctx.beginPath();
  ctx.arc(0, 0, r * (spokes ? 0.86 : 0.5), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = DARK;
  ctx.lineWidth = Math.max(0.02, r * 0.08);
  ctx.beginPath();
  const n = spokes ? 8 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * r * (spokes ? 0.86 : 0.5), Math.sin(a) * r * (spokes ? 0.86 : 0.5));
  }
  ctx.stroke();
  ctx.fillStyle = DARK;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2);
  ctx.fill();
}

/** A limb along local x, centred on the origin. */
function capsule(ctx: Ctx, len: number, w: number, color: string): void {
  ctx.fillStyle = color;
  const r = w / 2;
  ctx.beginPath();
  ctx.moveTo(-len / 2, -r);
  ctx.lineTo(len / 2, -r);
  ctx.arc(len / 2, 0, r, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(-len / 2, r);
  ctx.arc(-len / 2, 0, r, Math.PI / 2, (3 * Math.PI) / 2);
  ctx.fill();
}

/** Head in its own frame: local +x points up the neck, -y is forward. */
function drawHead(ctx: Ctx, r: number, hat: Hat, dead: boolean, acid: boolean): void {
  ctx.fillStyle = acid ? '#d9f99d' : SKIN;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = DARK;
  ctx.fillStyle = DARK;
  ctx.lineWidth = r * 0.16;
  const ex = r * 0.25;
  const ey = -r * 0.5;
  if (dead || acid) {
    const d = r * 0.16;
    ctx.beginPath();
    ctx.moveTo(ex - d, ey - d);
    ctx.lineTo(ex + d, ey + d);
    ctx.moveTo(ex - d, ey + d);
    ctx.lineTo(ex + d, ey - d);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(ex, ey, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }
  // Mouth: a scream when dead.
  ctx.beginPath();
  if (dead) ctx.arc(-r * 0.35, -r * 0.55, r * 0.18, 0, Math.PI * 2);
  else {
    ctx.moveTo(-r * 0.35, -r * 0.3);
    ctx.lineTo(-r * 0.3, -r * 0.8);
  }
  if (dead) ctx.fill();
  else ctx.stroke();
  switch (hat) {
    case 'helmet':
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(r * 0.15, 0, r * 1.08, -Math.PI / 2 - 0.3, Math.PI / 2 + 0.3);
      ctx.fill();
      ctx.fillStyle = DARK;
      ctx.fillRect(r * 0.1, -r * 1.2, r * 0.18, r * 0.6);
      break;
    case 'bun':
      ctx.fillStyle = '#d4d4d8';
      ctx.beginPath();
      ctx.arc(r * 0.35, r * 0.15, r * 0.9, -Math.PI / 2, Math.PI / 2 + 0.6);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(r * 1.05, r * 0.55, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'clown':
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, -r * 1.02, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      for (const [y, c] of [[r * 0.9, '#22c55e'], [-r * 0.1, '#3b82f6'], [r * 0.4, '#f97316']] as const) {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(r * 0.6, y, r * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'cap':
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.arc(r * 0.25, 0, r * 0.98, -Math.PI / 2, Math.PI / 2);
      ctx.fill();
      ctx.fillRect(r * 0.2, -r * 1.7, r * 0.22, r * 1.0);
      break;
    case 'crown':
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(r * 0.8, -r * 0.8);
      ctx.lineTo(r * 1.7, -r * 0.9);
      ctx.lineTo(r * 1.25, -r * 0.3);
      ctx.lineTo(r * 1.8, 0);
      ctx.lineTo(r * 1.25, r * 0.3);
      ctx.lineTo(r * 1.7, r * 0.9);
      ctx.lineTo(r * 0.8, r * 0.8);
      ctx.closePath();
      ctx.fill();
      break;
    case 'none':
      ctx.fillStyle = '#44403c';
      ctx.beginPath();
      ctx.arc(r * 0.3, r * 0.1, r * 0.85, -Math.PI / 2 + 0.3, Math.PI / 2 + 0.4);
      ctx.fill();
      break;
  }
}

function partColor(part: PartName, shirt: string): string {
  if (part === 'torso' || part === 'uarmL' || part === 'uarmR') return shirt;
  if (part === 'larmL' || part === 'larmR') return SKIN;
  return PANTS;
}

function drawParts(ctx: Ctx, rider: Rider, list: PartName[], shirt: string, hat: Hat): void {
  for (const name of list) {
    const b = rider.parts[name];
    if (!bodyAlive(b)) continue;
    const d = b.getUserData() as PartData;
    const p = b.getPosition();
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(b.getAngle());
    if (name === 'head') drawHead(ctx, d.len, rider.kid ? 'cap' : hat, !rider.alive, !!d.acid);
    else {
      capsule(ctx, d.len + d.w * 0.3, d.w, d.acid ? '#d9f99d' : partColor(name, shirt));
      // Bloody stumps once a rider is dead.
      if (!rider.alive && name !== 'torso') {
        ctx.fillStyle = '#991b1b';
        ctx.beginPath();
        ctx.arc(-d.len / 2, 0, d.w * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

function drawRig(ctx: Ctx, rig: Rig, color: string, t: number): void {
  const def = rig.def;
  const ch = rig.chassis;
  const alive = bodyAlive(ch);
  const riders = rig.kid ? [rig.rider, rig.kid] : [rig.rider];
  for (const r of riders) drawParts(ctx, r, BACK_PARTS, r.kid ? '#f472b6' : color, def.hat);
  if (alive) {
    const p = ch.getPosition();
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(ch.getAngle());
    for (const s of def.back) drawShape(ctx, s, color);
    for (const s of def.body) drawShape(ctx, s, color);
    if (def.blade) {
      const [bx, by, br] = def.blade;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(-t * 30);
      ctx.fillStyle = '#d4d4d8';
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * br, Math.sin(a) * br);
        ctx.lineTo(Math.cos(a + 0.5) * br * 0.7, Math.sin(a + 0.5) * br * 0.7);
      }
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  for (const w of rig.wheels) {
    if (!bodyAlive(w)) continue;
    const wd = (w.getUserData() as { wheel: VehicleDef['wheels'][number] }).wheel;
    const p = w.getPosition();
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(w.getAngle());
    drawWheel(ctx, wd.r, !!wd.spokes);
    ctx.restore();
  }
  for (const r of riders) drawParts(ctx, r, FRONT_PARTS, r.kid ? '#f472b6' : color, def.hat);
  if (alive && def.front.length) {
    const p = ch.getPosition();
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(ch.getAngle());
    for (const s of def.front) drawShape(ctx, s, color);
    ctx.restore();
  }
}

// ---------- the TV renderer ----------

export class RaceRenderer {
  private course: Course;
  private decals: Decals;
  private particles: Particle[] = [];
  private flashes: Flash[] = [];
  private terrain: Path2D;
  private edges: Path2D;
  private shake = 0;
  private lastSound: Partial<Record<SoundName, number>> = {};
  private time = 0;
  sounds = true;

  constructor(course: Course) {
    this.course = course;
    this.decals = new Decals(course);
    this.terrain = new Path2D();
    this.edges = new Path2D();
    for (const chain of course.chains) {
      chain.forEach(([x, y], i) => (i ? this.terrain.lineTo(x, y) : this.terrain.moveTo(x, y)));
      const last = chain[chain.length - 1];
      this.terrain.lineTo(last[0], -80);
      this.terrain.lineTo(chain[0][0], -80);
      this.terrain.closePath();
      for (let i = 1; i < chain.length; i++) {
        const [x1, y1] = chain[i - 1];
        const [x2, y2] = chain[i];
        if (Math.abs(y2 - y1) > Math.abs(x2 - x1) * 20 && Math.abs(y2 - y1) > 10) continue;
        this.edges.moveTo(x1, y1);
        this.edges.lineTo(x2, y2);
      }
    }
  }

  private play(s: SoundName): void {
    if (!this.sounds) return;
    const last = this.lastSound[s] ?? 0;
    if (this.time - last < 0.09) return;
    this.lastSound[s] = this.time;
    playSound(s);
  }

  private takeFx(w: RaceWorld): void {
    const fx = w.fx.splice(0);
    for (const f of fx) {
      switch (f.t) {
        case 'sound':
          this.play(f.s);
          break;
        case 'blood': {
          const colors = FX_COLORS[f.c];
          for (let i = 0; i < f.n; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = Math.random() * f.spread;
            this.add({
              x: f.x, y: f.y, vx: f.vx + Math.cos(a) * sp, vy: f.vy + Math.sin(a) * sp,
              life: f.c === 'smoke' ? 1.6 : f.c === 'fire' ? 0.6 + Math.random() * 0.4 : 4,
              size: f.c === 'smoke' ? 0.25 + Math.random() * 0.35 : 0.05 + Math.random() * 0.09,
              color: pick(colors), stain: STAINS[f.c], g: f.c === 'smoke' ? -2 : f.c === 'fire' ? -1 : 10, gib: false, rot: 0, landed: false,
            });
          }
          break;
        }
        case 'gib':
          for (let i = 0; i < f.n; i++) {
            this.add({
              x: f.x, y: f.y, vx: f.vx + (Math.random() - 0.5) * 9, vy: f.vy + Math.random() * 7, life: 7, size: 0.06 + Math.random() * 0.1,
              color: Math.random() < 0.4 ? '#7f1d1d' : f.c, stain: 0.8, g: 10, gib: true, rot: Math.random() * 6, landed: false,
            });
          }
          break;
        case 'boom':
          this.flashes.push({ x: f.x, y: f.y, r: f.r, at: this.time, ring: false });
          this.shake = Math.max(this.shake, 0.5);
          break;
        case 'ring':
          this.flashes.push({ x: f.x, y: f.y, r: f.r, at: this.time, ring: true });
          break;
      }
    }
  }

  private add(p: Particle): void {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push(p);
  }

  private stepParticles(dt: number): void {
    const course = this.course;
    const keep: Particle[] = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      if (p.landed) {
        keep.push(p);
        continue;
      }
      p.vy -= p.g * dt;
      p.vx *= p.g < 0 ? 0.97 : 0.995;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vx * dt * 3;
      const g = groundAt(course, p.x);
      if (p.y <= g) {
        if (p.stain > 0) {
          const slope = (groundAt(course, p.x + 0.2) - groundAt(course, p.x - 0.2)) / 0.4;
          this.decals.stamp(p.x, g + 0.02, p.size * (p.gib ? 1.4 : 1.1), p.color === '#7f1d1d' ? '#991b1b' : p.color, p.stain, Number.isFinite(slope) ? slope : 0);
        }
        if (!p.gib) continue;
        p.y = g;
        if (Math.abs(p.vy) < 2.5) {
          p.landed = true;
          p.stain = 0;
        } else {
          p.vy = -p.vy * 0.35;
          p.vx *= 0.6;
          p.stain *= 0.5;
        }
      }
      keep.push(p);
    }
    this.particles = keep;
  }

  /**
   * Draws the world. `names` maps player ids to display names.
   * `dt` is the wall time since the last frame (s), for particles.
   */
  draw(ctx: Ctx, W: number, H: number, w: RaceWorld, names: Record<string, string>, dt: number): void {
    this.time += dt;
    this.takeFx(w);
    this.stepParticles(Math.min(dt, 0.05));
    const s = W / VIEW_W;
    let sx = 0;
    let sy = 0;
    if (this.shake > 0) {
      sx = (Math.random() - 0.5) * this.shake * s;
      sy = (Math.random() - 0.5) * this.shake * s;
      this.shake = Math.max(0, this.shake - dt * 1.4);
    }
    const ox = -w.cam.x * s + sx;
    const oy = H / 2 + w.cam.cy * s + sy;
    const x0 = w.cam.x - 2;
    const x1 = w.cam.x + VIEW_W + 2;
    const theme = this.course.theme;

    // Sky and parallax hills.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, theme.sky[0]);
    sky.addColorStop(1, theme.sky[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    for (const [k, alpha, amp, base] of [[0.15, 0.35, 0.16, 0.5], [0.35, 0.6, 0.1, 0.62]] as const) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = theme.hills;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W + 40; x += 40) {
        const wx = (x / s + w.cam.x * k) * 0.25;
        ctx.lineTo(x, H * base - (Math.sin(wx) * 0.6 + Math.sin(wx * 2.3 + 1) * 0.4) * H * amp);
      }
      ctx.lineTo(W, H);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // World space: metres, y up.
    ctx.setTransform(s, 0, 0, -s, ox, oy);
    this.drawBack(ctx, w);
    ctx.fillStyle = theme.ground;
    ctx.fill(this.terrain);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgb(0 0 0 / 0.18)';
    ctx.lineWidth = 1.4;
    ctx.save();
    ctx.translate(0, -0.9);
    ctx.stroke(this.edges);
    ctx.restore();
    ctx.strokeStyle = theme.edge;
    ctx.lineWidth = 0.4;
    ctx.stroke(this.edges);
    this.drawFinish(ctx);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.decals.draw(ctx, x0, x1, s, ox, oy);
    ctx.setTransform(s, 0, 0, -s, ox, oy);

    this.drawHazards(ctx, w);
    for (const r of w.racers) {
      for (const c of r.corpses) drawRig(ctx, c, r.color, w.t);
    }
    for (const r of w.racers) {
      if (!r.rig) continue;
      const ghost = r.rig.ghost;
      if (ghost) ctx.globalAlpha = Math.sin(this.time * 18) > 0 ? 0.75 : 0.3;
      drawRig(ctx, r.rig, r.color, w.t);
      ctx.globalAlpha = 1;
    }
    this.drawShots(ctx, w);
    this.drawParticles(ctx);
    this.drawFlashes(ctx);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.drawTags(ctx, W, H, w, names, s, ox, oy);
  }

  private drawFinish(ctx: Ctx): void {
    const x = this.course.finishX;
    const g = groundAt(this.course, x);
    const q = 0.5;
    ctx.fillStyle = '#e4e4e7';
    ctx.fillRect(x - 0.1, g, 0.2, 7);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 6; col++) {
        ctx.fillStyle = (row + col) % 2 ? '#fafafa' : DARK;
        ctx.fillRect(x + 0.1 + col * q, g + 7 - (row + 1) * q, q, q);
      }
    }
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#fafafa' : DARK;
      ctx.fillRect(x - 0.3, g - 0.05 - i * 0.3, 0.6, 0.3);
    }
  }

  /** Things behind the terrain line: chains, rails and the wrecking-ball pivots. */
  private drawBack(ctx: Ctx, w: RaceWorld): void {
    ctx.strokeStyle = 'rgb(0 0 0 / 0.35)';
    ctx.lineWidth = 0.18;
    ctx.lineCap = 'round';
    for (const { h } of w.saws) {
      if (!h.period) continue;
      ctx.beginPath();
      ctx.moveTo(h.x, h.y);
      ctx.lineTo(h.x + (h.dx ?? 0), h.y + (h.dy ?? 0));
      ctx.stroke();
    }
    for (const { h, body } of w.crushers) {
      const p = body.getPosition();
      ctx.fillStyle = '#3f3f46';
      ctx.fillRect(p.x - 0.12, p.y, 0.24, 30);
      void h;
    }
  }

  private drawHazards(ctx: Ctx, w: RaceWorld): void {
    const t = w.t;
    // Acid pools.
    for (const a of w.acids) {
      ctx.fillStyle = 'rgb(132 204 22 / 0.78)';
      ctx.fillRect(a.x, a.y, a.w, a.h);
      ctx.fillStyle = 'rgb(217 249 157 / 0.8)';
      for (let i = 0; i < 5; i++) {
        const bx = a.x + ((i * 0.37 + 0.1) % 1) * a.w;
        const by = a.y + ((t * 0.6 + i * 0.23) % 1) * a.h;
        ctx.beginPath();
        ctx.arc(bx, by, 0.08 + (i % 3) * 0.04, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Spikes.
    for (const sp of w.spikes) {
      for (let x = sp.x; x + 0.5 <= sp.x + sp.w + 0.01; x += 0.5) {
        ctx.fillStyle = '#d4d4d8';
        ctx.beginPath();
        ctx.moveTo(x, sp.y);
        ctx.lineTo(x + 0.5, sp.y);
        ctx.lineTo(x + 0.25, sp.y + 0.75);
        ctx.fill();
        ctx.fillStyle = '#991b1b';
        ctx.beginPath();
        ctx.moveTo(x + 0.17, sp.y + 0.5);
        ctx.lineTo(x + 0.33, sp.y + 0.5);
        ctx.lineTo(x + 0.25, sp.y + 0.75);
        ctx.fill();
      }
    }
    // Boost pads.
    for (const b of w.boosts) {
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(b.x, b.y, b.w, 0.1);
      for (let x = b.x + ((t * 4) % 1); x < b.x + b.w - 0.4; x += 1) {
        ctx.fillStyle = '#7dd3fc';
        ctx.beginPath();
        ctx.moveTo(x, b.y + 0.1);
        ctx.lineTo(x + 0.4, b.y + 0.4);
        ctx.lineTo(x, b.y + 0.7);
        ctx.lineTo(x + 0.2, b.y + 0.4);
        ctx.fill();
      }
    }
    // Trampolines.
    for (const tr of w.tramps) {
      const h = tr.h;
      ctx.fillStyle = DARK;
      ctx.fillRect(h.x + 0.1, h.y, 0.12, 0.24);
      ctx.fillRect(h.x + h.w - 0.22, h.y, 0.12, 0.24);
      ctx.fillStyle = '#ec4899';
      ctx.fillRect(h.x, h.y + 0.14, h.w, 0.12);
    }
    // Mines.
    for (const m of w.mines) {
      if (!m.live) continue;
      ctx.fillStyle = '#3f3f46';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 0.32, 0, Math.PI);
      ctx.fill();
      const on = t >= m.armedAt && Math.sin(t * 10 + m.x) > 0;
      ctx.fillStyle = on ? '#ef4444' : '#7f1d1d';
      ctx.beginPath();
      ctx.arc(m.x, m.y + 0.3, 0.08, 0, Math.PI * 2);
      ctx.fill();
      if (m.owner) {
        const owner = w.racer(m.owner);
        ctx.strokeStyle = owner?.color ?? '#fff';
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        ctx.arc(m.x, m.y, 0.42, 0, Math.PI);
        ctx.stroke();
      }
    }
    // Barrels.
    for (const b of w.barrels) {
      if (!b.alive || !bodyAlive(b.body)) continue;
      const p = b.body.getPosition();
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(b.body.getAngle());
      ctx.fillStyle = b.fuse && Math.sin(t * 60) > 0 ? '#fef08a' : '#dc2626';
      ctx.fillRect(-0.3, -0.42, 0.6, 0.84);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-0.3, -0.08, 0.6, 0.16);
      ctx.fillStyle = DARK;
      ctx.fillRect(-0.3, 0.3, 0.6, 0.05);
      ctx.fillRect(-0.3, -0.35, 0.6, 0.05);
      ctx.restore();
    }
    // Saws.
    for (const { h, body } of w.saws) {
      const p = body.getPosition();
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(body.getAngle());
      ctx.fillStyle = '#d4d4d8';
      ctx.beginPath();
      const n = 14;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        ctx.lineTo(Math.cos(a) * h.r * 1.12, Math.sin(a) * h.r * 1.12);
        ctx.lineTo(Math.cos(a + Math.PI / n) * h.r * 0.88, Math.sin(a + Math.PI / n) * h.r * 0.88);
      }
      ctx.fill();
      ctx.fillStyle = '#a1a1aa';
      ctx.beginPath();
      ctx.arc(0, 0, h.r * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#991b1b';
      ctx.beginPath();
      ctx.arc(0, 0, h.r * 0.9, 0.3, 1.4);
      ctx.lineTo(0, 0);
      ctx.fill();
      ctx.fillStyle = DARK;
      ctx.beginPath();
      ctx.arc(0, 0, h.r * 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Crushers.
    for (const { h, body } of w.crushers) {
      const p = body.getPosition();
      ctx.fillStyle = '#52525b';
      ctx.fillRect(p.x - h.w / 2, p.y - h.h / 2, h.w, h.h);
      const stripe = 0.35;
      ctx.save();
      ctx.beginPath();
      ctx.rect(p.x - h.w / 2, p.y - h.h / 2, h.w, stripe);
      ctx.clip();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(p.x - h.w / 2, p.y - h.h / 2, h.w, stripe);
      ctx.fillStyle = DARK;
      for (let x = -h.w / 2 - 1; x < h.w / 2 + 1; x += 0.5) {
        ctx.beginPath();
        ctx.moveTo(p.x + x, p.y - h.h / 2);
        ctx.lineTo(p.x + x + 0.25, p.y - h.h / 2);
        ctx.lineTo(p.x + x + 0.25 + stripe, p.y - h.h / 2 + stripe);
        ctx.lineTo(p.x + x + stripe, p.y - h.h / 2 + stripe);
        ctx.fill();
      }
      ctx.restore();
      // Gore builds up on the slab after it comes down.
      if (crusherLift(((t / h.period + h.phase) % 1)) < 0.05) {
        ctx.fillStyle = 'rgb(153 27 27 / 0.5)';
        ctx.fillRect(p.x - h.w / 2, p.y - h.h / 2, h.w, 0.08);
      }
    }
    // Wrecking balls.
    for (const { h, body } of w.balls) {
      const p = body.getPosition();
      ctx.strokeStyle = '#3f3f46';
      ctx.lineWidth = 0.1;
      ctx.beginPath();
      ctx.moveTo(h.x, h.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.fillStyle = '#27272a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, h.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgb(255 255 255 / 0.12)';
      ctx.beginPath();
      ctx.arc(p.x - h.r * 0.3, p.y + h.r * 0.3, h.r * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = DARK;
      ctx.fillRect(h.x - 0.3, h.y - 0.15, 0.6, 0.3);
    }
    // Cannons.
    for (const c of w.cannons) {
      const h = c.h;
      ctx.fillStyle = '#44403c';
      ctx.fillRect(h.x - 0.6, h.y - 1.1, 1.2, 1.0);
      ctx.fillStyle = DARK;
      ctx.fillRect(h.x - 1.3, h.y - 0.3, 1.6, 0.6);
      ctx.beginPath();
      ctx.arc(h.x + 0.3, h.y, 0.45, 0, Math.PI * 2);
      ctx.fill();
      if (t - c.flash < 0.12) {
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(h.x - 1.6, h.y, 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawShots(ctx: Ctx, w: RaceWorld): void {
    for (const sh of w.shots) {
      if (!sh.alive || !bodyAlive(sh.body)) continue;
      const p = sh.body.getPosition();
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(sh.body.getAngle());
      ctx.fillStyle = sh.melon ? '#16a34a' : DARK;
      ctx.beginPath();
      ctx.arc(0, 0, sh.r, 0, Math.PI * 2);
      ctx.fill();
      if (sh.melon) {
        ctx.strokeStyle = '#14532d';
        ctx.lineWidth = 0.05;
        for (const k of [-0.5, 0, 0.5]) {
          ctx.beginPath();
          ctx.ellipse(k * sh.r * 0.8, 0, sh.r * 0.15, sh.r * 0.95, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  private drawParticles(ctx: Ctx): void {
    for (const p of this.particles) {
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.fillStyle = p.color;
      if (p.gib) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size, -p.size * 0.7, p.size * 2, p.size * 1.4);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawFlashes(ctx: Ctx): void {
    this.flashes = this.flashes.filter((f) => this.time - f.at < 0.6);
    for (const f of this.flashes) {
      const k = (this.time - f.at) / 0.6;
      if (f.ring) {
        ctx.strokeStyle = `rgb(250 204 21 / ${1 - k})`;
        ctx.lineWidth = 0.25;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * k, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgb(254 240 138 / ${(1 - k) * 0.9})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * (0.4 + k * 0.6), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgb(249 115 22 / ${(1 - k) * 0.8})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * (0.25 + k * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /** Name tags over riders and arrows for anyone off the top of the screen. */
  private drawTags(ctx: Ctx, W: number, H: number, w: RaceWorld, names: Record<string, string>, s: number, ox: number, oy: number): void {
    ctx.font = `600 ${Math.round(s * 0.55)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const r of w.racers) {
      const rig = r.rig;
      if (!rig || !r.active) continue;
      const anchor = rig.rider.parts.torso ?? rig.chassis;
      if (!bodyAlive(anchor)) continue;
      const p = anchor.getPosition();
      const x = p.x * s + ox;
      const y = -p.y * s + oy;
      const name = names[r.id] ?? '?';
      if (y < -s * 0.5) {
        // Off the top: an arrow at the edge.
        const ax = Math.min(W - 30, Math.max(30, x));
        ctx.fillStyle = r.color;
        ctx.beginPath();
        ctx.moveTo(ax, 8);
        ctx.lineTo(ax - 16, 34);
        ctx.lineTo(ax + 16, 34);
        ctx.fill();
        ctx.fillText(name, ax, 52);
        continue;
      }
      if (y > H + s || x < -s * 2) continue;
      const ty = y - s * 1.6;
      const tw = ctx.measureText(name).width + s * 0.5;
      ctx.globalAlpha = r.status === 'ride' || r.status === 'done' ? 0.92 : 0.5;
      ctx.fillStyle = r.color;
      ctx.beginPath();
      ctx.roundRect(x - tw / 2, ty - s * 0.38, tw, s * 0.76, s * 0.38);
      ctx.fill();
      ctx.fillStyle = '#09090b';
      ctx.fillText(name, x, ty + 1);
      ctx.globalAlpha = 1;
    }
  }
}

// ---------- phone preview ----------

function ikLocal(ax: number, ay: number, tx: number, ty: number, l1: number, l2: number, bend: 1 | -1) {
  const d0 = Math.hypot(tx - ax, ty - ay);
  const d = Math.min(Math.max(d0, Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.005);
  const base = Math.atan2(ty - ay, tx - ax);
  const cos = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const ang = base + bend * Math.acos(Math.min(1, Math.max(-1, cos)));
  return { mx: ax + Math.cos(ang) * l1, my: ay + Math.sin(ang) * l1, ex: ax + Math.cos(base) * d, ey: ay + Math.sin(base) * d };
}

function seg(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, w: number, color: string) {
  ctx.save();
  ctx.translate((x1 + x2) / 2, (y1 + y2) / 2);
  ctx.rotate(Math.atan2(y2 - y1, x2 - x1));
  capsule(ctx, Math.hypot(x2 - x1, y2 - y1) + w * 0.3, w, color);
  ctx.restore();
}

function drawSeated(ctx: Ctx, seat: Seat, s: number, shirt: string, hat: Hat, layer: 'back' | 'front') {
  const [hx, hy] = seat.hip;
  const ux = Math.sin(seat.tilt);
  const uy = Math.cos(seat.tilt);
  const sx = hx + ux * 0.5 * s;
  const sy = hy + uy * 0.5 * s;
  for (const side of layer === 'back' ? ['L'] : ['R']) {
    const off = side === 'L' ? -0.03 : 0.03;
    const leg = ikLocal(hx, hy, seat.foot[0] + off * s, seat.foot[1], 0.42 * s, 0.42 * s, 1);
    seg(ctx, hx, hy, leg.mx, leg.my, 0.13 * s, PANTS);
    seg(ctx, leg.mx, leg.my, leg.ex, leg.ey, 0.11 * s, PANTS);
  }
  if (layer === 'front') {
    seg(ctx, hx, hy, hx + ux * 0.55 * s, hy + uy * 0.55 * s, 0.26 * s, shirt);
    ctx.save();
    ctx.translate(hx + ux * 0.69 * s, hy + uy * 0.69 * s);
    ctx.rotate(Math.atan2(uy, ux));
    drawHead(ctx, 0.13 * s, hat, false, false);
    ctx.restore();
  }
  for (const side of layer === 'back' ? ['L'] : ['R']) {
    const tx = seat.grip ? seat.grip[0] : sx + (side === 'L' ? 0.25 : 0.42) * s;
    const ty = seat.grip ? seat.grip[1] : sy + (side === 'L' ? 0.2 : 0.05) * s;
    const arm = ikLocal(sx, sy, tx, ty, 0.3 * s, 0.3 * s, -1);
    seg(ctx, sx, sy, arm.mx, arm.my, 0.085 * s, shirt);
    seg(ctx, arm.mx, arm.my, arm.ex, arm.ey, 0.075 * s, SKIN);
  }
}

/** Draws a vehicle with its rider, centred in a w × h canvas. */
export function drawVehiclePreview(ctx: Ctx, W: number, H: number, id: VehicleId, color: string, spin = 0): void {
  const def = VEHICLES[id];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const s = Math.min(W / 2.6, H / 2.4);
  ctx.setTransform(s, 0, 0, -s, W / 2, H * 0.58);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const sh of def.back) drawShape(ctx, sh, color);
  drawSeated(ctx, def.rider, 1, color, def.hat, 'back');
  if (def.kid) drawSeated(ctx, def.kid, 0.6, '#f472b6', 'cap', 'back');
  for (const sh of def.body) drawShape(ctx, sh, color);
  for (const wd of def.wheels) {
    ctx.save();
    ctx.translate(wd.x, wd.y);
    ctx.rotate(-spin / wd.r);
    drawWheel(ctx, wd.r, !!wd.spokes);
    ctx.restore();
  }
  drawSeated(ctx, def.rider, 1, color, def.hat, 'front');
  if (def.kid) drawSeated(ctx, def.kid, 0.6, '#f472b6', 'cap', 'front');
  for (const sh of def.front) drawShape(ctx, sh, color);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

