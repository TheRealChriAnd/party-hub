import { describe, expect, it } from 'vitest';
import { inkOf, simulate, Sim, type Course, type Stroke } from './physics';
import { eraseCircle, eraseStrokes, finishStroke } from './geometry';
import { LEVELS, pickLevels } from './levels';
import { scoreRun } from './rules';
import { VEHICLE_IDS, type VehicleId } from './vehicles';
import solutions from './solutions.json';

const SOLS = solutions as Record<string, number[][]>;
const strokesOf = (id: string): Stroke[] => SOLS[id].map((pts) => ({ pts }));

describe('Doodle Downhill physics', () => {
  it.each(LEVELS.map((l) => [l.id, l] as const))('level %s can be beaten with its contract', (id, level) => {
    const strokes = strokesOf(id);
    expect(inkOf(strokes)).toBeLessThanOrEqual(level.ink);
    const r = simulate(level, strokes);
    expect(r.status).toBe('goal');
    expect(r.front).toBeGreaterThanOrEqual(level.front);
    expect(r.back).toBeGreaterThanOrEqual(level.back);
    expect(scoreRun(level, r, inkOf(strokes)).contract).toBe(100);
  });

  it('is deterministic frame by frame', () => {
    const level = LEVELS[7];
    const a = new Sim(level, strokesOf(level.id));
    const b = new Sim(level, strokesOf(level.id));
    while (a.status === 'running') {
      a.step();
      b.step();
      expect([b.a.x, b.a.y, b.b.x, b.b.y]).toEqual([a.a.x, a.a.y, a.b.x, a.b.y]);
    }
    expect(b.result()).toEqual(a.result());
  });

  it('rides a drawn loop without counting it as a flip', () => {
    // A drop into a loop of radius 80 that spirals out 16 px lower and 70 px further right, then a flat run-out.
    const r = 80;
    let x = 300;
    let y = 250;
    let a = Math.atan2(46, 60);
    const pts = [x, y];
    const fwd = (len: number) => {
      x += Math.cos(a) * len;
      y += Math.sin(a) * len;
      pts.push(x, y);
    };
    const arc = (rad: number, to: number) => {
      const d = to > a ? 1 : -1;
      while (d * (to - a) > 1e-9) {
        a = d > 0 ? Math.min(to, a + 4 / rad) : Math.max(to, a - 4 / rad);
        fwd(4);
      }
    };
    arc(150, (50 * Math.PI) / 180);
    fwd(250);
    arc(150, 0);
    fwd(60);
    const cx = x;
    const cy = y - r;
    for (let i = 1; i <= 72; i++) {
      const th = (i / 72) * 2 * Math.PI;
      const rr = r + (16 * i) / 72;
      pts.push(cx + rr * Math.sin(th) + (70 * i) / 72, cy + rr * Math.cos(th));
    }
    x = pts[pts.length - 2];
    y = pts[pts.length - 1];
    a = 0;
    fwd(300);
    const course: Course = { ...LEVELS[0], ground: [LEVELS[0].ground[0]], goal: { x: x - 120, y: y - 120, w: 120, h: 120 } };
    const res = simulate(course, [{ pts: finishStroke(pts) }]);
    expect(res.status).toBe('goal');
    expect(res.front + res.back).toBe(0);
  });
  describe('props and vehicles', () => {
    // Just the start ramp: the sled flies off its end and drops towards the floor.
    const ramp: Course = { ...LEVELS[0], ground: [LEVELS[0].ground[0]], props: [] };
    const run = (course: Course, frames: number, vehicle?: VehicleId) => {
      const sim = new Sim(course, [], vehicle);
      const events: string[] = [];
      for (let i = 0; i < frames && sim.status === 'running'; i++) {
        sim.step();
        events.push(...sim.events.map((e) => e.type));
      }
      return { sim, events };
    };

    it('throws the sled back up from a trampoline', () => {
      const sim = new Sim({ ...ramp, bouncers: [[0, 800, 1600, 800]] }, []);
      while (sim.status === 'running' && !sim.events.some((e) => e.type === 'bounce')) sim.step();
      expect(sim.status).toBe('running');
      // The skis may land one after the other; soon the whole sled is flying back up.
      let up = 0;
      for (let i = 0; i < 10; i++) {
        sim.step();
        up = Math.min(up, sim.velocity()[1]);
      }
      expect(up).toBeLessThan(-450);
    });

    it('lifts the sled in an updraft', () => {
      const plain = run(ramp, 90).sim;
      const fan = run({ ...ramp, fans: [{ x: 0, y: 0, w: 1600, h: 900 }] }, 90).sim;
      expect(fan.mid()[1]).toBeLessThan(plain.mid()[1] - 100);
    });

    it('kicks the sled forward once per boost pad', () => {
      const plain = run(ramp, 20).sim;
      const pad = run({ ...ramp, pads: [LEVELS[0].ground[0]] }, 20);
      expect(pad.events.filter((e) => e === 'pad')).toHaveLength(1);
      expect(pad.sim.speed()).toBeGreaterThan(plain.speed() + 200);
    });

    it('rides differently but deterministically with each vehicle', () => {
      const level = LEVELS[0];
      const results = VEHICLE_IDS.map((v) => simulate(level, strokesOf(level.id), v));
      VEHICLE_IDS.forEach((v, i) => expect(simulate(level, strokesOf(level.id), v)).toEqual(results[i]));
      expect(new Set(results.map((r) => r.frames)).size).toBeGreaterThan(1);
    });
  });

  it('crashes or falls without a track', () => {
    expect(simulate(LEVELS[0], []).status).not.toBe('goal');
  });

  it('spreads levels over the difficulty order', () => {
    expect(pickLevels(3).map((l) => l.id)).toEqual(['first-flip', 'stepping-stone', 'grand-finale']);
    expect(pickLevels(8)).toHaveLength(8);
  });
});

describe('Doodle Downhill eraser', () => {
  it('cuts a gap out of the middle of a line, keeping both ends', () => {
    expect(eraseCircle([0, 0, 100, 0], 50, 0, 10)).toEqual([[0, 0, 40, 0], [60, 0, 100, 0]]);
  });

  it('trims an end, drops tiny leftovers and leaves untouched lines alone', () => {
    expect(eraseCircle([0, 0, 100, 0], 0, 0, 30)).toEqual([[30, 0, 100, 0]]);
    expect(eraseCircle([0, 0, 100, 0], 97, 0, 5)).toEqual([[0, 0, 92, 0]]);
    expect(eraseCircle([0, 0, 100, 0], 50, 40, 10)).toBeNull();
    const strokes: Stroke[] = [{ pts: [0, 0, 100, 0], boost: true }];
    expect(eraseStrokes(strokes, 50, 40, 10)).toBe(strokes);
    expect(eraseStrokes(strokes, 50, 0, 10)).toEqual([{ pts: [0, 0, 40, 0], boost: true }, { pts: [60, 0, 100, 0], boost: true }]);
  });
});