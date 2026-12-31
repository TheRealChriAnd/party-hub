import { HEAD_R, HEAD_UP, SKI_R, WORLD_H, WORLD_W, type Course, type Sim, type Stroke } from './physics';

/** Maps the 1600 × 900 world onto a canvas: screen = world × scale + offset (in device pixels). */
export interface View {
  scale: number;
  x: number;
  y: number;
}

export function fitView(width: number, height: number, pad = 0): View {
  const scale = Math.min((width - pad * 2) / WORLD_W, (height - pad * 2) / WORLD_H);
  return { scale, x: (width - WORLD_W * scale) / 2, y: (height - WORLD_H * scale) / 2 };
}

export const applyView = (g: CanvasRenderingContext2D, v: View) => g.setTransform(v.scale, 0, 0, v.scale, v.x, v.y);

const STARS = Array.from({ length: 70 }, (_, i) => [(i * 7919) % WORLD_W, (i * 4241) % (WORLD_H * 0.6), 0.6 + ((i * 31) % 10) / 8]);

function background(g: CanvasRenderingContext2D) {
  const sky = g.createLinearGradient(0, 0, 0, WORLD_H);
  sky.addColorStop(0, '#0b1026');
  sky.addColorStop(0.6, '#17204a');
  sky.addColorStop(1, '#2a2f5e');
  g.fillStyle = sky;
  g.fillRect(-800, -800, WORLD_W + 1600, WORLD_H + 1600);
  g.fillStyle = 'rgba(255,255,255,0.7)';
  for (const [x, y, r] of STARS) {
    g.globalAlpha = 0.25 + (r - 0.6) * 0.5;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  // Moon.
  const moon = g.createRadialGradient(1340, 130, 10, 1340, 130, 120);
  moon.addColorStop(0, 'rgba(254,243,199,0.9)');
  moon.addColorStop(0.3, 'rgba(254,243,199,0.25)');
  moon.addColorStop(1, 'rgba(254,243,199,0)');
  g.fillStyle = moon;
  g.fillRect(1220, 10, 240, 240);
  g.fillStyle = '#fef3c7';
  g.beginPath();
  g.arc(1340, 130, 34, 0, Math.PI * 2);
  g.fill();
  // Two rows of faint mountains.
  const ridge = (base: number, amp: number, seed: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(-800, WORLD_H + 800);
    for (let x = -800; x <= WORLD_W + 800; x += 80) {
      const h = Math.abs(Math.sin(x * 0.004 + seed) * 0.7 + Math.sin(x * 0.011 + seed * 2) * 0.3);
      g.lineTo(x, base - h * amp);
    }
    g.lineTo(WORLD_W + 800, WORLD_H + 800);
    g.fill();
  };
  ridge(720, 300, 1.3, 'rgba(99,102,241,0.10)');
  ridge(860, 220, 4.1, 'rgba(15,23,42,0.45)');
}

function path(g: CanvasRenderingContext2D, pts: readonly number[]) {
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i + 1 < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
}

const closed = (p: readonly number[]) => p.length >= 6 && p[0] === p[p.length - 2] && p[1] === p[p.length - 1];

function goal(g: CanvasRenderingContext2D, c: Course) {
  const { x, y, w, h } = c.goal;
  const glow = g.createLinearGradient(0, y, 0, y + h);
  glow.addColorStop(0, 'rgba(52,211,153,0)');
  glow.addColorStop(1, 'rgba(52,211,153,0.22)');
  g.fillStyle = glow;
  g.fillRect(x, y, w, h);
  g.setLineDash([10, 10]);
  g.strokeStyle = 'rgba(52,211,153,0.5)';
  g.lineWidth = 2;
  g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  g.setLineDash([]);
  // Chequered flag at the far end.
  const px = x + w - 30;
  const py = y + h;
  g.strokeStyle = '#e5e7eb';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(px, py);
  g.lineTo(px, py - 110);
  g.stroke();
  const s = 12;
  for (let r = 0; r < 3; r++) {
    for (let k = 0; k < 4; k++) {
      g.fillStyle = (r + k) % 2 ? '#111827' : '#f9fafb';
      g.fillRect(px - 4 * s + k * s, py - 110 + r * s, s, s);
    }
  }
}

function chevrons(g: CanvasRenderingContext2D, pts: readonly number[]) {
  let carry = 12;
  for (let i = 2; i + 1 < pts.length; i += 2) {
    const x1 = pts[i - 2];
    const y1 = pts[i - 1];
    const dx = pts[i] - x1;
    const dy = pts[i + 1] - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) continue;
    const tx = dx / len;
    const ty = dy / len;
    for (let d = carry; d < len; d += 26) {
      const cx = x1 + tx * d;
      const cy = y1 + ty * d;
      g.beginPath();
      g.moveTo(cx - tx * 6 + ty * 6, cy - ty * 6 - tx * 6);
      g.lineTo(cx, cy);
      g.lineTo(cx - tx * 6 - ty * 6, cy - ty * 6 + tx * 6);
      g.stroke();
      carry = d + 26 - len;
    }
    if (carry < 0) carry = 0;
  }
}

/** Ridden direction: lines are ridden left to right, so one drawn the other way is turned around. */
export const ridden = (pts: readonly number[]) => {
  if (pts.length >= 4 && pts[pts.length - 2] < pts[0]) {
    const out: number[] = [];
    for (let i = pts.length - 2; i >= 0; i -= 2) out.push(pts[i], pts[i + 1]);
    return out;
  }
  return pts;
};

export function drawStrokes(g: CanvasRenderingContext2D, strokes: readonly Stroke[], color: string, width = 4) {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const s of strokes) {
    if (s.pts.length < 4) continue;
    path(g, s.pts);
    g.strokeStyle = s.boost ? '#fbbf24' : color;
    g.lineWidth = width;
    g.stroke();
    if (s.boost) {
      g.strokeStyle = '#78350f';
      g.lineWidth = 2;
      chevrons(g, ridden(s.pts));
    }
  }
}

/** Background, course and (optionally) a track. Drawn once per run on the TV. */
export function drawScene(g: CanvasRenderingContext2D, v: View, course: Course, strokes: readonly Stroke[] = [], color = '#e0f2fe') {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  applyView(g, v);
  background(g);
  goal(g, course);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const line of course.ground) {
    if (closed(line)) {
      path(g, line);
      const fill = g.createLinearGradient(0, Math.min(...line.filter((_, i) => i % 2)), 0, WORLD_H);
      fill.addColorStop(0, '#334155');
      fill.addColorStop(1, '#0f172a');
      g.fillStyle = fill;
      g.fill();
    }
    path(g, line);
    g.strokeStyle = '#f1f5f9';
    g.lineWidth = 5;
    g.stroke();
  }
  for (const line of course.hazards) {
    path(g, line);
    g.closePath();
    g.fillStyle = '#9f1239';
    g.fill();
    path(g, line);
    g.strokeStyle = '#fb7185';
    g.lineWidth = 3;
    g.stroke();
  }
  drawStrokes(g, strokes, color);
}

/** The sled and its rider, drawn from the two ski points. */
export function drawRider(g: CanvasRenderingContext2D, sim: Sim, color: string, time: number) {
  const { a, b } = sim;
  const [dx, dy] = sim.dir();
  const ux = dy;
  const uy = -dx;
  const [mx, my] = sim.mid();
  const at = (along: number, up: number): [number, number] => [mx + dx * along + ux * up, my + dy * along + uy * up];
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // Sled: a board with a curled nose.
  g.strokeStyle = '#f59e0b';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(a.x - ux * (SKI_R - 2), a.y - uy * (SKI_R - 2));
  g.lineTo(b.x - ux * (SKI_R - 2), b.y - uy * (SKI_R - 2));
  const [nx, ny] = at(20, 2);
  g.quadraticCurveTo(b.x + dx * 6 - ux * 2, b.y + dy * 6 - uy * 2, nx, ny);
  g.stroke();
  // Rider: legs, torso, arm to the nose rope, head.
  const hip = at(-4, 6);
  const knee = at(6, 9);
  const shoulder = at(0, HEAD_UP - HEAD_R - 3);
  const hand = at(12, 10);
  const head = at(1, HEAD_UP);
  g.strokeStyle = '#1e293b';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(...at(10, 3));
  g.lineTo(...knee);
  g.lineTo(...hip);
  g.stroke();
  g.strokeStyle = color;
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(...hip);
  g.lineTo(...shoulder);
  g.stroke();
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(...shoulder);
  g.lineTo(...hand);
  g.stroke();
  // Scarf flapping behind the neck.
  const wave = Math.sin(time * 18) * 3;
  const neck = at(-1, HEAD_UP - HEAD_R);
  g.strokeStyle = color;
  g.lineWidth = 3.5;
  g.beginPath();
  g.moveTo(...neck);
  g.quadraticCurveTo(...at(-10, HEAD_UP - HEAD_R + wave), ...at(-18, HEAD_UP - HEAD_R - 2 - wave));
  g.stroke();
  g.fillStyle = '#fde68a';
  g.beginPath();
  g.arc(head[0], head[1], HEAD_R, 0, Math.PI * 2);
  g.fill();
  // Beanie.
  g.fillStyle = color;
  g.beginPath();
  const ang = Math.atan2(uy, ux);
  g.arc(head[0], head[1], HEAD_R + 0.5, ang - 1.75, ang + 1.75);
  g.fill();
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
}

interface Popup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  kind: 'head' | 'board' | 'body';
}

/** Cosmetic effects: snow spray, boost sparks, popups and the crash tumble. Never affects the physics. */
export class Effects {
  particles: Particle[] = [];
  popups: Popup[] = [];
  pieces: Piece[] = [];
  shake = 0;
  private seed = 1;

  private rand() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  reset() {
    this.particles = [];
    this.popups = [];
    this.pieces = [];
    this.shake = 0;
  }

  /** Spray from the skis while riding, sparks while boosting. */
  trail(sim: Sim) {
    const speed = sim.speed();
    if (!sim.grounded || speed < 120 || this.particles.length > 140) return;
    const [vx, vy] = sim.velocity();
    const n = sim.boosting ? 3 : speed > 500 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      this.particles.push({
        x: sim.a.x,
        y: sim.a.y,
        vx: -vx * 0.15 + (this.rand() - 0.5) * 80,
        vy: -vy * 0.15 - this.rand() * 90,
        life: 0,
        max: 0.35 + this.rand() * 0.35,
        color: sim.boosting ? (this.rand() > 0.5 ? '#fbbf24' : '#fb923c') : '#e0f2fe',
        size: sim.boosting ? 2.5 : 2 + this.rand() * 2,
      });
    }
  }

  popup(x: number, y: number, text: string, color: string) {
    this.popups.push({ x, y, text, color, life: 0 });
  }

  burst(x: number, y: number, colors: string[], n = 40, power = 420) {
    for (let i = 0; i < n; i++) {
      const ang = this.rand() * Math.PI * 2;
      const sp = power * (0.3 + this.rand() * 0.7);
      this.particles.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 150, life: 0, max: 0.8 + this.rand() * 0.8, color: colors[i % colors.length], size: 3 + this.rand() * 3 });
    }
  }

  crash(sim: Sim) {
    const [vx, vy] = sim.velocity();
    const [mx, my] = sim.mid();
    const [ux, uy] = sim.up();
    const kinds: Piece['kind'][] = ['board', 'body', 'head'];
    this.pieces = kinds.map((kind, i) => ({
      x: mx + ux * i * 12,
      y: my + uy * i * 12,
      vx: vx * 0.5 + (this.rand() - 0.5) * 300,
      vy: vy * 0.4 - 250 - this.rand() * 200,
      rot: Math.atan2(sim.dir()[1], sim.dir()[0]),
      spin: (this.rand() - 0.5) * 18,
      kind,
    }));
    this.burst(mx, my, ['#e0f2fe', '#ffffff', '#94a3b8'], 36, 380);
    this.shake = 1;
  }

  update(dt: number) {
    for (const p of this.particles) {
      p.life += dt;
      p.vy += 600 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
    for (const p of this.popups) p.life += dt;
    this.popups = this.popups.filter((p) => p.life < 1.4);
    for (const p of this.pieces) {
      p.vy += 1000 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }

  draw(g: CanvasRenderingContext2D, color: string) {
    for (const p of this.particles) {
      g.globalAlpha = Math.max(0, 1 - p.life / p.max);
      g.fillStyle = p.color;
      g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    g.globalAlpha = 1;
    for (const p of this.pieces) {
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      if (p.kind === 'head') {
        g.fillStyle = '#fde68a';
        g.beginPath();
        g.arc(0, 0, HEAD_R, 0, Math.PI * 2);
        g.fill();
      } else if (p.kind === 'board') {
        g.fillStyle = '#f59e0b';
        g.fillRect(-16, -2, 32, 4);
      } else {
        g.fillStyle = color;
        g.fillRect(-4, -9, 8, 18);
      }
      g.restore();
    }
    g.textAlign = 'center';
    g.font = '700 34px system-ui, sans-serif';
    for (const p of this.popups) {
      const k = p.life / 1.4;
      g.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      const s = k < 0.12 ? 0.6 + (k / 0.12) * 0.5 : 1.1 - Math.min(0.1, (k - 0.12) * 0.4);
      g.save();
      g.translate(p.x, p.y - 70 * k);
      g.scale(s, s);
      g.lineWidth = 6;
      g.strokeStyle = 'rgba(2,6,23,0.85)';
      g.strokeText(p.text, 0, 0);
      g.fillStyle = p.color;
      g.fillText(p.text, 0, 0);
      g.restore();
    }
    g.globalAlpha = 1;
  }
}
