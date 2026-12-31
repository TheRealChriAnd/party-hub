// Stroke helpers used by the phone while drawing (and by the level tests).

/** Perpendicular distance from (px, py) to the segment (ax, ay)–(bx, by). */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

/** Ramer–Douglas–Peucker: drops points that stay within `epsilon` of the simplified line. */
export function simplify(pts: readonly number[], epsilon = 3): number[] {
  const n = pts.length / 2;
  if (n <= 2) return [...pts];
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [i0, i1] = stack.pop()!;
    let best = -1;
    let at = -1;
    for (let i = i0 + 1; i < i1; i++) {
      const d = segDist(pts[i * 2], pts[i * 2 + 1], pts[i0 * 2], pts[i0 * 2 + 1], pts[i1 * 2], pts[i1 * 2 + 1]);
      if (d > best) {
        best = d;
        at = i;
      }
    }
    if (best > epsilon) {
      keep[at] = 1;
      stack.push([i0, at], [at, i1]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i * 2], pts[i * 2 + 1]);
  return out;
}

/** Whole pixels, without repeated points. Strokes are sent and simulated like this, so phone and TV agree. */
export function quantize(pts: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < pts.length; i += 2) {
    const x = Math.round(pts[i]);
    const y = Math.round(pts[i + 1]);
    if (out.length && out[out.length - 2] === x && out[out.length - 1] === y) continue;
    out.push(x, y);
  }
  return out;
}

/** Light smoothing of a raw finger stroke (keeps the end points). */
export function smooth(pts: readonly number[], passes = 2): number[] {
  let cur = [...pts];
  for (let p = 0; p < passes; p++) {
    const next = [...cur];
    for (let i = 2; i + 3 < cur.length; i += 2) {
      next[i] = (cur[i - 2] + cur[i] * 2 + cur[i + 2]) / 4;
      next[i + 1] = (cur[i - 1] + cur[i + 1] * 2 + cur[i + 3]) / 4;
    }
    cur = next;
  }
  return cur;
}

/** Catmull–Rom curve through control points, sampled about every `step` pixels (for level design and tests). */
export function curve(ctrl: readonly number[], step = 6): number[] {
  const n = ctrl.length / 2;
  const p = (i: number) => {
    const k = Math.max(0, Math.min(n - 1, i));
    return [ctrl[k * 2], ctrl[k * 2 + 1]];
  };
  const out: number[] = [ctrl[0], ctrl[1]];
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = p(i - 1);
    const [x1, y1] = p(i);
    const [x2, y2] = p(i + 1);
    const [x3, y3] = p(i + 2);
    const k = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / step));
    for (let j = 1; j <= k; j++) {
      const t = j / k;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push(
        0.5 * (2 * x1 + (-x0 + x2) * t + (2 * x0 - 5 * x1 + 4 * x2 - x3) * t2 + (-x0 + 3 * x1 - 3 * x2 + x3) * t3),
        0.5 * (2 * y1 + (-y0 + y2) * t + (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 + (-y0 + 3 * y1 - 3 * y2 + y3) * t3),
      );
    }
  }
  return out;
}

/** What a drawn stroke becomes: simplified, whole pixels. */
export const finishStroke = (pts: readonly number[]) => quantize(simplify(pts, 3));
