// A persistent paint layer for crash sites. One off-screen canvas, blitted with a single drawImage per frame,
// so hundreds of splats cost nothing extra. The TV keeps it for a whole round, so later riders pass earlier wipeouts.

const X0 = -200;
const Y0 = -200;
const W = 2000;
const H = 1300;
/** Resolution of the layer relative to the world (keeps memory low on a Chromecast). */
const RES = 0.75;

const JUICE = ['#e11d48', '#f43f5e', '#be123c'];

export class Splatter {
  private canvas: HTMLCanvasElement | null = null;
  private g: CanvasRenderingContext2D | null = null;
  /** Whether anything has been painted (skips the blit while empty). */
  used = false;

  constructor() {
    if (typeof document === 'undefined') return;
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.round(W * RES);
    this.canvas.height = Math.round(H * RES);
    this.g = this.canvas.getContext('2d');
    this.g?.setTransform(RES, 0, 0, RES, -X0 * RES, -Y0 * RES);
  }

  clear(): void {
    if (!this.g) return;
    this.g.save();
    this.g.setTransform(1, 0, 0, 1, 0, 0);
    this.g.clearRect(0, 0, this.canvas!.width, this.canvas!.height);
    this.g.restore();
    this.used = false;
  }

  /** Draws the layer (call with the world transform applied). */
  draw(g: CanvasRenderingContext2D): void {
    if (this.used && this.canvas) g.drawImage(this.canvas, X0, Y0, W, H);
  }

  /** A cartoon juice splash where something hit a surface with normal (nx, ny). */
  splat(x: number, y: number, nx: number, ny: number, power: number): void {
    const g = this.g;
    if (!g) return;
    this.used = true;
    const k = Math.min(1.6, Math.max(0.5, power / 600));
    const tx = -ny;
    const ty = nx;
    g.fillStyle = JUICE[0];
    // The blob: a few overlapping circles hugging the surface.
    for (let i = 0; i < 5; i++) {
      const s = (Math.random() - 0.5) * 18 * k;
      const r = (4 + Math.random() * 6) * k;
      g.beginPath();
      g.arc(x + tx * s + nx * r * 0.3, y + ty * s + ny * r * 0.3, r, 0, Math.PI * 2);
      g.fill();
    }
    // Droplets flung along the surface and away from it.
    const drops = Math.round(7 + 6 * k);
    for (let i = 0; i < drops; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const along = side * (12 + Math.random() * 38) * k;
      const off = Math.random() * 22 * k;
      g.fillStyle = JUICE[i % JUICE.length];
      g.beginPath();
      g.arc(x + tx * along + nx * off, y + ty * along + ny * off, 1.2 + Math.random() * 3 * k, 0, Math.PI * 2);
      g.fill();
    }
    // Streaks.
    g.strokeStyle = JUICE[1];
    g.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const len = (14 + Math.random() * 20) * k;
      const lift = (Math.random() * 0.6) * len;
      g.lineWidth = 2 + Math.random() * 2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + tx * side * len + nx * lift, y + ty * side * len + ny * lift);
      g.stroke();
    }
    // Shine.
    g.fillStyle = 'rgba(255,228,230,0.7)';
    g.beginPath();
    g.arc(x + nx * 3 - tx * 3, y + ny * 3 - ty * 3, 1.8 * k, 0, Math.PI * 2);
    g.fill();
  }

  /** A skid mark along the surface. */
  skid(x: number, y: number, nx: number, ny: number, len: number): void {
    const g = this.g;
    if (!g) return;
    this.used = true;
    g.strokeStyle = 'rgba(190,18,60,0.55)';
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x + ny * len * 0.5, y - nx * len * 0.5);
    g.lineTo(x - ny * len * 0.5, y + nx * len * 0.5);
    g.stroke();
  }

  /** A little tombstone with "RIP" and a name tag in the player's colour, standing on the surface. */
  tag(x: number, y: number, nx: number, ny: number, name: string, color: string): void {
    const g = this.g;
    if (!g) return;
    this.used = true;
    g.save();
    g.translate(x, y);
    // Stand upright-ish on the surface, but never upside down.
    const ang = Math.atan2(nx, -ny);
    g.rotate(Math.max(-0.6, Math.min(0.6, ang)));
    g.fillStyle = '#cbd5e1';
    g.strokeStyle = '#475569';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-11, 0);
    g.lineTo(-11, -20);
    g.arc(0, -20, 11, Math.PI, 0);
    g.lineTo(11, 0);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#334155';
    g.font = '800 8px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('RIP', 0, -14);
    const label = name.length > 12 ? `${name.slice(0, 11)}…` : name;
    g.font = '700 11px system-ui, sans-serif';
    const w = g.measureText(label).width + 10;
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(-w / 2, -47, w, 15, 7);
    g.fill();
    g.fillStyle = '#0f172a';
    g.fillText(label, 0, -36);
    g.restore();
  }
}
