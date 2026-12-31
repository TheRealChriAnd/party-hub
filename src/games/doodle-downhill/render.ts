import { HEAD_R, WORLD_H, WORLD_W, type Contact, type Course, type Prop, type Rect, type Sim, type Stroke } from './physics';
import { FOOT_L, FOOT_R, HAND_L, HAND_R, HEAD, HIP, HULL_A, HULL_B, NECK, type Ragdoll } from './ragdoll';
import type { VehicleId } from './vehicles';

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
  for (const f of course.fans ?? []) fan(g, f);
  for (const line of course.pads ?? []) drawPad(g, line);
  for (const line of course.bouncers ?? []) trampoline(g, line);
  drawStrokes(g, strokes, color);
}

function trampoline(g: CanvasRenderingContext2D, pts: readonly number[]) {
  const [x1, y1] = [pts[0], pts[1]];
  const [x2, y2] = [pts[pts.length - 2], pts[pts.length - 1]];
  g.strokeStyle = '#475569';
  g.lineWidth = 4;
  g.beginPath();
  for (const [x, y] of [[x1 + 8, y1], [x2 - 8, y2]]) {
    g.moveTo(x, y);
    g.lineTo(x, y + 24);
  }
  g.stroke();
  // Springs.
  g.strokeStyle = '#94a3b8';
  g.lineWidth = 1.5;
  g.beginPath();
  for (let x = x1 + 18; x < x2 - 12; x += 14) {
    const y = y1 + ((x - x1) / (x2 - x1)) * (y2 - y1);
    for (let k = 0; k < 4; k++) {
      g.moveTo(x - 3, y + 3 + k * 4);
      g.lineTo(x + 3, y + 5 + k * 4);
    }
  }
  g.stroke();
  g.lineCap = 'round';
  g.strokeStyle = '#ec4899';
  g.lineWidth = 7;
  path(g, pts);
  g.stroke();
  g.strokeStyle = '#fbcfe8';
  g.lineWidth = 2;
  path(g, pts);
  g.stroke();
}

function drawPad(g: CanvasRenderingContext2D, pts: readonly number[]) {
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(34,211,238,0.35)';
  g.lineWidth = 14;
  path(g, pts);
  g.stroke();
  g.strokeStyle = '#22d3ee';
  g.lineWidth = 5;
  path(g, pts);
  g.stroke();
  g.strokeStyle = '#ecfeff';
  g.lineWidth = 2.5;
  g.save();
  g.translate(0, -12);
  chevrons(g, ridden(pts));
  g.restore();
}

function fan(g: CanvasRenderingContext2D, f: Rect) {
  const glow = g.createLinearGradient(0, f.y, 0, f.y + f.h);
  glow.addColorStop(0, 'rgba(125,211,252,0)');
  glow.addColorStop(1, 'rgba(125,211,252,0.2)');
  g.fillStyle = glow;
  g.fillRect(f.x, f.y, f.w, f.h);
  // Housing at the bottom.
  g.fillStyle = '#334155';
  g.fillRect(f.x - 4, f.y + f.h - 18, f.w + 8, 18);
  g.strokeStyle = '#7dd3fc';
  g.lineWidth = 2;
  g.strokeRect(f.x - 4, f.y + f.h - 18, f.w + 8, 18);
  g.fillStyle = '#0f172a';
  g.fillRect(f.x + 4, f.y + f.h - 14, f.w - 8, 4);
}

type XY = [number, number];

/** Where the rider's body parts sit in the vehicle's frame, as [along, up] from the middle of the skis. */
interface Pose {
  hip: XY;
  shoulder: XY;
  hand: XY;
  head: XY;
  /** Legs (foot, knee), if they show. */
  legs?: [XY, XY];
  /** A second hand waving (the porta-potty passenger). */
  hand2?: XY;
  grandma?: boolean;
}

const POSES: Record<VehicleId, Pose> = {
  classic: { legs: [[10, 3], [6, 9]], hip: [-4, 6], shoulder: [0, 17], hand: [12, 10], head: [1, 27] },
  cart: { legs: [[13, 15], [9, 21]], hip: [-3, 13], shoulder: [-1, 25], hand: [15, 24], head: [0, 34] },
  bathtub: { hip: [0, 8], shoulder: [0, 17], hand: [13, 16], head: [1, 24] },
  wheelchair: { legs: [[13, 4], [8, 14]], hip: [-3, 13], shoulder: [-5, 23], hand: [4, 15], head: [-4, 30], grandma: true },
  portapotty: { hip: [0, 28], shoulder: [0, 38], hand: [-10, 49], hand2: [10, 49], head: [0, 46] },
};

const SKIN = '#fde68a';
const INK = '#1e293b';
const L = (p: XY): XY => [p[0], -p[1]];

function polyline(g: CanvasRenderingContext2D, pts: XY[], color: string, width: number) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(...L(pts[0]));
  for (let i = 1; i < pts.length; i++) g.lineTo(...L(pts[i]));
  g.stroke();
}

function wheel(g: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number, rim = '#9ca3af') {
  g.fillStyle = '#111827';
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = rim;
  g.lineWidth = r > 6 ? 2.5 : 1.5;
  g.stroke();
  g.lineWidth = 1;
  for (let i = 0; i < (r > 6 ? 4 : 2); i++) {
    const a = turn + (i * Math.PI) / (r > 6 ? 4 : 2);
    g.beginPath();
    g.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    g.stroke();
  }
}

/** Vehicle parts behind the rider. */
function vehicleBack(g: CanvasRenderingContext2D, id: VehicleId, time: number, rider: boolean) {
  switch (id) {
    case 'classic':
    case 'portapotty': {
      // A board with a curled nose.
      g.strokeStyle = id === 'classic' ? '#f59e0b' : '#64748b';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(-15, 2);
      g.lineTo(15, 2);
      g.quadraticCurveTo(21, 2, 20, -2);
      g.stroke();
      break;
    }
    case 'cart':
      polyline(g, [[-17, 24], [-24, 31]], '#94a3b8', 2.5);
      polyline(g, [[-23, 30.5], [-25, 32.5]], '#ef4444', 4);
      break;
    case 'bathtub':
      g.strokeStyle = '#d4a017';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(-20, 3);
      g.lineTo(19, 3);
      g.quadraticCurveTo(25, 3, 24, -2);
      g.stroke();
      polyline(g, [[-13, 3], [-14, -2]], '#d4a017', 2.5);
      polyline(g, [[13, 3], [14, -2]], '#d4a017', 2.5);
      break;
    case 'wheelchair': {
      // Backrest and push handle, then the strapped-on rocket.
      polyline(g, [[-11, 12], [-13, 30], [-17, 30]], '#475569', 3);
      polyline(g, [[-11, 12], [6, 12]], '#475569', 3);
      g.fillStyle = '#dc2626';
      g.fillRect(-27, -24, 14, 8);
      g.fillStyle = '#f8fafc';
      g.fillRect(-21, -24, 2.5, 8);
      g.fillStyle = '#7f1d1d';
      g.beginPath();
      g.moveTo(-27, -24);
      g.lineTo(-31, -27);
      g.lineTo(-27, -21);
      g.moveTo(-27, -16);
      g.lineTo(-31, -13);
      g.lineTo(-27, -19);
      g.fill();
      if (rider) {
        const flick = 9 + Math.sin(time * 60) * 3 + Math.sin(time * 23) * 2;
        g.fillStyle = '#fb923c';
        g.beginPath();
        g.moveTo(-27, -23);
        g.lineTo(-27 - flick, -20);
        g.lineTo(-27, -17);
        g.fill();
        g.fillStyle = '#fde047';
        g.beginPath();
        g.moveTo(-27, -21.5);
        g.lineTo(-27 - flick * 0.55, -20);
        g.lineTo(-27, -18.5);
        g.fill();
      }
      break;
    }
  }
}

/** Vehicle parts in front of the rider. */
function vehicleFront(g: CanvasRenderingContext2D, id: VehicleId, time: number) {
  switch (id) {
    case 'cart': {
      const wob = Math.sin(time * 35) * 1.6;
      polyline(g, [[-12, 6], [-12, 1]], '#94a3b8', 2);
      polyline(g, [[11, 6], [11 + wob, 1]], '#94a3b8', 2);
      g.fillStyle = 'rgba(203,213,225,0.16)';
      g.beginPath();
      g.moveTo(-17, -6);
      g.lineTo(15, -6);
      g.lineTo(18, -25);
      g.lineTo(-17, -25);
      g.closePath();
      g.fill();
      g.strokeStyle = '#cbd5e1';
      g.lineWidth = 2;
      g.stroke();
      g.lineWidth = 1;
      g.beginPath();
      for (let x = -11; x <= 13; x += 6) {
        g.moveTo(x, -6);
        g.lineTo(x + (x > 9 ? 2 : 0), -25);
      }
      g.moveTo(-17, -15.5);
      g.lineTo(16.5, -15.5);
      g.stroke();
      wheel(g, -12, 0, 4, time * 20);
      wheel(g, 11 + wob, 0, 4, time * 23);
      break;
    }
    case 'bathtub': {
      g.fillStyle = '#f8fafc';
      g.strokeStyle = '#94a3b8';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(-21, -15);
      g.lineTo(21, -15);
      g.quadraticCurveTo(20, -2, 10, -2);
      g.lineTo(-10, -2);
      g.quadraticCurveTo(-20, -2, -21, -15);
      g.fill();
      g.stroke();
      polyline(g, [[-22, 15], [22, 15]], '#e2e8f0', 3);
      polyline(g, [[-21, 15], [-21, 21], [-17, 21]], '#cbd5e1', 2);
      g.fillStyle = '#ffffff';
      for (const [x, y, r] of [[-14, -16.5, 3], [-8, -17.5, 3.5], [7, -17, 3], [12, -16.5, 2.5]]) {
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
      duck(g, 17, -19, 0.7);
      break;
    }
    case 'wheelchair':
      polyline(g, [[6, 12], [13, 1]], '#475569', 2);
      polyline(g, [[6, 12], [11, 4], [16, 4]], '#475569', 2);
      wheel(g, 13, 1, 3, time * 30);
      wheel(g, -4, -6, 10, time * 9, '#e5e7eb');
      break;
    case 'portapotty': {
      g.fillStyle = '#0284c7';
      g.strokeStyle = '#075985';
      g.lineWidth = 1.5;
      g.fillRect(-13, -42, 26, 40);
      g.strokeRect(-13, -42, 26, 40);
      g.fillStyle = '#0369a1';
      g.fillRect(-8, -37, 16, 33);
      g.fillStyle = '#0ea5e9';
      g.fillRect(-15, -45, 30, 4);
      g.fillStyle = '#082f49';
      g.beginPath();
      g.ellipse(0, -45, 7, 2, 0, 0, Math.PI * 2);
      g.fill();
      // Crescent moon on the door.
      g.fillStyle = '#fde047';
      g.beginPath();
      g.arc(0, -30, 4, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#0369a1';
      g.beginPath();
      g.arc(2, -31, 3.6, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#e0f2fe';
      g.fillRect(5, -20, 2, 4);
      break;
    }
  }
}

function riderBody(g: CanvasRenderingContext2D, p: Pose, color: string, time: number) {
  if (p.legs) polyline(g, [p.legs[0], p.legs[1], p.hip], INK, 5);
  polyline(g, [p.hip, p.shoulder], color, 7);
  polyline(g, [p.shoulder, p.hand], color, 4);
  if (p.hand2) polyline(g, [p.shoulder, p.hand2], color, 4);
  // Scarf flapping behind the neck.
  const wave = Math.sin(time * 18) * 3;
  const [hx, hu] = p.head;
  g.strokeStyle = color;
  g.lineWidth = 3.5;
  g.beginPath();
  g.moveTo(hx - 1, -(hu - HEAD_R));
  g.quadraticCurveTo(hx - 10, -(hu - HEAD_R + wave), hx - 18, -(hu - HEAD_R - 2 - wave));
  g.stroke();
}

/** A head at (x, y) whose top points at angle `up`: beanie, or a grey bun for grandma. */
function head(g: CanvasRenderingContext2D, x: number, y: number, up: number, color: string, grandma = false) {
  g.fillStyle = SKIN;
  g.beginPath();
  g.arc(x, y, HEAD_R, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = grandma ? '#e5e7eb' : color;
  g.beginPath();
  g.arc(x, y, HEAD_R + 0.5, up - (grandma ? 1.3 : 1.75), up + (grandma ? 1.9 : 1.75));
  g.fill();
  if (grandma) {
    const bx = x + Math.cos(up + 1.9) * (HEAD_R + 2);
    const by = y + Math.sin(up + 1.9) * (HEAD_R + 2);
    g.beginPath();
    g.arc(bx, by, 3.5, 0, Math.PI * 2);
    g.fill();
  }
}

/** A vehicle (and optionally its rider) whose skis are at (ax, ay) and (bx, by). */
export function drawVehicle(g: CanvasRenderingContext2D, id: VehicleId, ax: number, ay: number, bx: number, by: number, color: string, time: number, rider = true) {
  const pose = POSES[id];
  g.save();
  g.translate((ax + bx) / 2, (ay + by) / 2);
  g.rotate(Math.atan2(by - ay, bx - ax));
  g.lineCap = 'round';
  g.lineJoin = 'round';
  vehicleBack(g, id, time, rider);
  if (rider) riderBody(g, pose, color, time);
  vehicleFront(g, id, time);
  if (rider) {
    // Hands on top of the vehicle.
    for (const h of [pose.hand, pose.hand2]) {
      if (!h) continue;
      g.fillStyle = SKIN;
      g.beginPath();
      g.arc(h[0], -h[1], 2.2, 0, Math.PI * 2);
      g.fill();
    }
    head(g, pose.head[0], -pose.head[1], -Math.PI / 2, color, pose.grandma);
  }
  g.restore();
}

/** The vehicle and its rider, drawn from the two ski points. */
export function drawRider(g: CanvasRenderingContext2D, sim: Sim, color: string, time: number) {
  drawVehicle(g, sim.vehicle.id, sim.a.x, sim.a.y, sim.b.x, sim.b.y, color, time);
}

/** The ragdoll after a crash: the empty vehicle and the tumbling stickman. */
export function drawRagdoll(g: CanvasRenderingContext2D, rd: Ragdoll, id: VehicleId, color: string, time: number) {
  const p = rd.pts;
  drawVehicle(g, id, p[HULL_A].x, p[HULL_A].y, p[HULL_B].x, p[HULL_B].y, color, time, false);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const seg = (i: number, j: number, c: string, w: number) => {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(p[i].x, p[i].y);
    g.lineTo(p[j].x, p[j].y);
    g.stroke();
  };
  seg(HIP, FOOT_L, INK, 5);
  seg(HIP, FOOT_R, INK, 5);
  seg(NECK, HIP, color, 7);
  seg(NECK, HAND_L, color, 4);
  seg(NECK, HAND_R, color, 4);
  head(g, p[HEAD].x, p[HEAD].y, Math.atan2(p[HEAD].y - p[NECK].y, p[HEAD].x - p[NECK].x), color, POSES[id].grandma);
}

/** Wind streaks rising in the updraft fans (live layer). */
export function drawFanWind(g: CanvasRenderingContext2D, fans: readonly Rect[] | undefined, time: number) {
  if (!fans) return;
  g.strokeStyle = 'rgba(186,230,253,0.45)';
  g.lineWidth = 2;
  g.lineCap = 'round';
  for (const f of fans) {
    const n = Math.max(3, Math.round(f.w / 24));
    const span = f.h - 24;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 2; k++) {
        const y = f.y + span - ((time * 280 + i * 71 + k * span * 0.5) % span);
        const x = f.x + ((i + 0.5) * f.w) / n + Math.sin(time * 6 + i + k) * 4;
        g.globalAlpha = Math.min(1, (y - f.y) / 60);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x, y - 16);
        g.stroke();
      }
    }
    // Spinning blades.
    const cx = f.x + f.w / 2;
    const cy = f.y + f.h - 12;
    g.globalAlpha = 1;
    g.strokeStyle = '#e2e8f0';
    g.lineWidth = 3;
    const w = Math.cos(time * 25) * (f.w / 2 - 14);
    g.beginPath();
    g.moveTo(cx - w, cy);
    g.lineTo(cx + w, cy);
    g.stroke();
    g.strokeStyle = 'rgba(186,230,253,0.45)';
    g.lineWidth = 2;
  }
  g.globalAlpha = 1;
}

// ---------- props and pieces ----------

function duck(g: CanvasRenderingContext2D, x: number, y: number, s = 1) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.fillStyle = '#facc15';
  g.beginPath();
  g.ellipse(0, 0, 7, 5, 0, 0, Math.PI * 2);
  g.arc(5, -5, 3.6, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#f97316';
  g.beginPath();
  g.moveTo(8, -5.5);
  g.lineTo(11.5, -4.5);
  g.lineTo(8, -3.5);
  g.fill();
  g.fillStyle = '#111827';
  g.fillRect(5.5, -6.5, 1.3, 1.3);
  g.restore();
}

function pin(g: CanvasRenderingContext2D) {
  g.fillStyle = '#f8fafc';
  g.beginPath();
  g.ellipse(0, 3, 4, 7, 0, 0, Math.PI * 2);
  g.fill();
  g.fillRect(-1.6, -6, 3.2, 6);
  g.beginPath();
  g.arc(0, -7, 2.8, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ef4444';
  g.fillRect(-2.3, -4.5, 4.6, 1.5);
  g.fillRect(-2.3, -2.2, 4.6, 1.2);
}

type PieceKind = 'pin' | 'ball' | 'hat' | 'carrot' | 'banana' | 'milk' | 'apple' | 'duck';

function piece(g: CanvasRenderingContext2D, kind: PieceKind, size: number) {
  switch (kind) {
    case 'pin':
      pin(g);
      break;
    case 'ball':
      g.fillStyle = '#f8fafc';
      g.strokeStyle = '#cbd5e1';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(0, 0, size, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      break;
    case 'hat':
      g.fillStyle = '#111827';
      g.fillRect(-6, -9, 12, 9);
      g.fillRect(-9, 0, 18, 2.5);
      g.fillStyle = '#dc2626';
      g.fillRect(-6, -3, 12, 2);
      break;
    case 'carrot':
      g.fillStyle = '#f97316';
      g.beginPath();
      g.moveTo(-1, -2.5);
      g.lineTo(11, 0);
      g.lineTo(-1, 2.5);
      g.fill();
      break;
    case 'banana':
      g.strokeStyle = '#facc15';
      g.lineWidth = 4;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(0, 5, 9, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
      break;
    case 'milk':
      g.fillStyle = '#f8fafc';
      g.fillRect(-4.5, -6, 9, 13);
      g.fillStyle = '#3b82f6';
      g.fillRect(-4.5, -6, 9, 4);
      g.beginPath();
      g.moveTo(-4.5, -6);
      g.lineTo(0, -10);
      g.lineTo(4.5, -6);
      g.fill();
      break;
    case 'apple':
      g.fillStyle = '#ef4444';
      g.beginPath();
      g.arc(0, 0, 4.5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#22c55e';
      g.beginPath();
      g.ellipse(2, -5, 2.5, 1.2, -0.5, 0, Math.PI * 2);
      g.fill();
      break;
    case 'duck':
      duck(g, 0, 0);
      break;
  }
}

function snowman(g: CanvasRenderingContext2D, x: number, y: number) {
  g.strokeStyle = '#92400e';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x - 8, y - 33);
  g.lineTo(x - 21, y - 43);
  g.moveTo(x + 8, y - 33);
  g.lineTo(x + 21, y - 43);
  g.stroke();
  for (const [cy, r] of [[y - 12, 12], [y - 31, 9], [y - 45, 7]]) {
    g.save();
    g.translate(x, cy);
    piece(g, 'ball', r);
    g.restore();
  }
  g.fillStyle = '#111827';
  g.fillRect(x - 3, y - 48, 1.8, 1.8);
  g.fillRect(x + 1.5, y - 48, 1.8, 1.8);
  g.save();
  g.translate(x + 2, y - 45);
  piece(g, 'carrot', 0);
  g.restore();
  g.save();
  g.translate(x, y - 52);
  piece(g, 'hat', 0);
  g.restore();
}

const PIN_ROW = [-14, -7, 0, 7, 14];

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
  kind: PieceKind;
  size: number;
  life: number;
  max: number;
}

const GROCERIES: PieceKind[] = ['banana', 'milk', 'apple', 'banana', 'apple', 'milk', 'banana'];
const FESTIVE = ['#f472b6', '#fbbf24', '#34d399', '#38bdf8', '#ffffff'];

/** Cosmetic effects: trails, popups, props and flying debris. Never affects the physics. */
export class Effects {
  particles: Particle[] = [];
  popups: Popup[] = [];
  pieces: Piece[] = [];
  props: (Prop & { hit: boolean })[] = [];
  shake = 0;
  vehicle: VehicleId = 'classic';
  /** Lets debris bounce off the course. */
  probe: ((x: number, y: number, r: number) => Contact | null) | null = null;
  private frame = 0;
  private seed = 1;

  private rand() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  reset(props: readonly Prop[] = []) {
    this.particles = [];
    this.popups = [];
    this.pieces = [];
    this.props = props.map((p) => ({ ...p, hit: false }));
    this.shake = 0;
    this.frame = 0;
  }

  get busy() {
    return this.particles.length > 0 || this.popups.length > 0 || this.pieces.length > 0 || this.shake > 0;
  }

  private spark(x: number, y: number, vx: number, vy: number, color: string, size: number, max: number) {
    this.particles.push({ x, y, vx, vy, life: 0, max, color, size });
  }

  private throwPiece(kind: PieceKind, x: number, y: number, vx: number, vy: number, size = 6, max = 5) {
    this.pieces.push({ x, y, vx, vy, rot: this.rand() * 6.28, spin: (this.rand() - 0.5) * 22, kind, size, life: 0, max });
  }

  /** Spray, sparks, leaks and ducks behind the vehicle. Returns 'duck' when a rubber duck is launched. */
  trail(sim: Sim): 'duck' | null {
    this.frame++;
    if (this.particles.length > 220) return null;
    const [dx, dy] = sim.dir();
    const ux = dy;
    const uy = -dx;
    const [mx, my] = sim.mid();
    const [vx, vy] = sim.velocity();
    const speed = sim.speed();
    const at = (along: number, up: number): XY => [mx + dx * along + ux * up, my + dy * along + uy * up];
    let out: 'duck' | null = null;
    if (this.vehicle === 'wheelchair') {
      const [nx, ny] = at(-30, 20);
      for (let i = 0; i < 2; i++) {
        this.spark(nx, ny, vx * 0.3 - dx * 260 + (this.rand() - 0.5) * 90, vy * 0.3 - dy * 260 + (this.rand() - 0.5) * 90,
          ['#fb923c', '#fbbf24', '#f97316'][i + (this.frame % 2)], 2.5 + this.rand() * 2, 0.25 + this.rand() * 0.25);
      }
    } else if (this.vehicle === 'portapotty' && uy > 0.25) {
      // Upside down: blue water leaks out of the roof hatch.
      const [tx, ty] = at(0, 44);
      for (let i = 0; i < 2; i++) {
        this.spark(tx, ty, vx * 0.3 + (this.rand() - 0.5) * 80, vy * 0.3 + this.rand() * 60, i ? '#38bdf8' : '#0ea5e9', 3 + this.rand() * 2, 0.6 + this.rand() * 0.4);
      }
    } else if (this.vehicle === 'bathtub' && sim.grounded && speed > 120 && this.frame % 45 === 0 && this.pieces.length < 14) {
      const [tx, ty] = at(-20, 14);
      this.throwPiece('duck', tx, ty, -vx * 0.15 + ux * 220 - dx * 60, -vy * 0.15 + uy * 220 - dy * 60, 6, 2.6);
      out = 'duck';
    }
    if (!sim.grounded || speed < 120) return out;
    const n = sim.boosting ? 3 : speed > 500 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const color = sim.boosting ? (this.rand() > 0.5 ? '#fbbf24' : '#fb923c') : this.vehicle === 'cart' ? (this.rand() > 0.75 ? '#fde047' : '#cbd5e1') : '#e0f2fe';
      this.spark(sim.a.x, sim.a.y, -vx * 0.15 + (this.rand() - 0.5) * 80, -vy * 0.15 - this.rand() * 90, color, sim.boosting ? 2.5 : 2 + this.rand() * 2, 0.35 + this.rand() * 0.35);
    }
    return out;
  }

  /** Bowling pins and snowmen the sled ploughs through scatter. Returns true if any was hit this frame. */
  hitProps(sim: Sim): boolean {
    const [mx, my] = sim.mid();
    const [vx, vy] = sim.velocity();
    let hit = false;
    for (const p of this.props) {
      if (p.hit || Math.abs(mx - p.x) > 36 || my < p.y - 80 || my > p.y + 20) continue;
      p.hit = hit = true;
      const fling = (kind: PieceKind, x: number, y: number, size = 6) =>
        this.throwPiece(kind, x, y, vx * 0.6 + (this.rand() - 0.5) * 320, Math.min(vy, 0) * 0.4 - 220 - this.rand() * 320, size, 5);
      if (p.kind === 'pins') for (const o of PIN_ROW) fling('pin', p.x + o, p.y - 10);
      else {
        fling('ball', p.x, p.y - 12, 12);
        fling('ball', p.x, p.y - 31, 9);
        fling('ball', p.x, p.y - 45, 7);
        fling('hat', p.x, p.y - 52);
        fling('carrot', p.x + 4, p.y - 45);
      }
      this.burst(p.x, p.y - 25, FESTIVE, 40, 420);
    }
    return hit;
  }

  popup(x: number, y: number, text: string, color: string) {
    this.popups.push({ x, y, text, color, life: 0 });
  }

  burst(x: number, y: number, colors: string[], n = 40, power = 420) {
    for (let i = 0; i < n; i++) {
      const ang = this.rand() * Math.PI * 2;
      const sp = power * (0.3 + this.rand() * 0.7);
      this.spark(x, y, Math.cos(ang) * sp, Math.sin(ang) * sp - 150, colors[i % colors.length], 3 + this.rand() * 3, 0.8 + this.rand() * 0.8);
    }
  }

  crash(sim: Sim) {
    const [mx, my] = sim.mid();
    const [vx, vy] = sim.velocity();
    this.burst(mx, my, ['#e0f2fe', '#ffffff', '#94a3b8'], 36, 380);
    this.shake = 1;
    const toss = (kind: PieceKind, size = 6) =>
      this.throwPiece(kind, mx, my - 14, vx * 0.5 + (this.rand() - 0.5) * 380, vy * 0.4 - 260 - this.rand() * 260, size, 5);
    switch (this.vehicle) {
      case 'cart':
        for (const kind of GROCERIES) toss(kind);
        break;
      case 'bathtub':
        for (let i = 0; i < 5; i++) toss('duck');
        this.burst(mx, my - 10, ['#ffffff', '#e0f2fe', '#bae6fd'], 30, 300);
        break;
      case 'portapotty':
        this.burst(mx, my - 20, ['#38bdf8', '#0ea5e9', '#7dd3fc'], 50, 420);
        break;
      case 'wheelchair':
        this.burst(mx, my - 10, ['#fb923c', '#fbbf24', '#f97316'], 40, 460);
        break;
    }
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
      p.life += dt;
      p.vy += 1000 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
      const c = this.probe?.(p.x, p.y, p.size);
      if (c) {
        const vn = p.vx * c.nx + p.vy * c.ny;
        if (vn < 0) {
          const e = c.bounce ? 1.1 : 0.45;
          p.vx = (p.vx - c.nx * vn) * 0.8 - c.nx * vn * e;
          p.vy = (p.vy - c.ny * vn) * 0.8 - c.ny * vn * e;
          p.spin *= 0.7;
        }
        p.x += c.nx * c.depth;
        p.y += c.ny * c.depth;
      }
    }
    this.pieces = this.pieces.filter((p) => p.life < p.max && p.y < WORLD_H + 300);
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }

  draw(g: CanvasRenderingContext2D) {
    for (const p of this.props) {
      if (p.hit) continue;
      if (p.kind === 'snowman') snowman(g, p.x, p.y);
      else {
        for (const o of PIN_ROW) {
          g.save();
          g.translate(p.x + o, p.y - 10);
          pin(g);
          g.restore();
        }
      }
    }
    for (const p of this.pieces) {
      g.globalAlpha = Math.min(1, (p.max - p.life) / 0.5);
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      piece(g, p.kind, p.size);
      g.restore();
    }
    for (const p of this.particles) {
      g.globalAlpha = Math.max(0, 1 - p.life / p.max);
      g.fillStyle = p.color;
      g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    g.globalAlpha = 1;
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
