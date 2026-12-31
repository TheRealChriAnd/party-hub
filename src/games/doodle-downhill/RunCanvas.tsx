import { useEffect, useRef, useState } from 'react';
import { playSound } from '../../core/sound';
import { FPS, Sim, type RunResult, type Stroke } from './physics';
import type { Level } from './levels';
import { applyView, drawRider, drawScene, Effects, fitView, type View } from './render';

export interface Hud {
  front: number;
  back: number;
  pendingFront: number;
  pendingBack: number;
  status: RunResult['status'];
  /** Flips that were in the air when the sled crashed. */
  lost: number;
}

const START_HUD: Hud = { front: 0, back: 0, pendingFront: 0, pendingBack: 0, status: 'running', lost: 0 };

/** Keeps a canvas at its element's size (capped pixel ratio keeps old Chromecasts smooth). */
function fit(canvas: HTMLCanvasElement, maxDpr: number) {
  const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
  const w = Math.round(canvas.clientWidth * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    return true;
  }
  return false;
}

/**
 * Plays a run on two stacked canvases: a static one (sky, course, track) and a live one (sled and effects).
 * `startAt` is when frame 0 happens on `clock`; before that the sled waits at the start. `null` shows the scene only.
 */
export function RunCanvas({
  level, strokes, color, startAt, clock, sounds = true, loopAfter, onHud, labels, view, className = '',
}: {
  level: Level;
  strokes: readonly Stroke[];
  color: string;
  startAt: number | null;
  clock: () => number;
  sounds?: boolean;
  /** Restart this many ms after the run ends (attract mode). */
  loopAfter?: number;
  onHud?: (hud: Hud) => void;
  labels?: { flip: (back: boolean) => string };
  /** Custom world → canvas mapping (in CSS pixels); defaults to fitting the whole world. */
  view?: (w: number, h: number) => View;
  className?: string;
}) {
  const staticRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const props = useRef({ onHud, labels, sounds, view, color });
  useEffect(() => {
    props.current = { onHud, labels, sounds, view, color };
  });

  // Static layer: redrawn when the level, track or size changes.
  useEffect(() => {
    const canvas = staticRef.current;
    if (!canvas) return;
    const draw = () => {
      fit(canvas, 1.5);
      const g = canvas.getContext('2d');
      if (!g) return;
      const dpr = canvas.width / Math.max(1, canvas.clientWidth);
      const v = view?.(canvas.clientWidth, canvas.clientHeight) ?? fitView(canvas.clientWidth, canvas.clientHeight);
      drawScene(g, { scale: v.scale * dpr, x: v.x * dpr, y: v.y * dpr }, level, strokes, color);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [level, strokes, color, view]);

  // Live layer: the simulation follows the clock, so every screen shows the same moment.
  useEffect(() => {
    const canvas = liveRef.current;
    if (!canvas) return;
    let sim = new Sim(level, strokes);
    const fx = new Effects();
    let hud = START_HUD;
    let origin = startAt;
    let endedAt = 0;
    let last = performance.now();
    let raf = 0;
    let drawn = '';
    const report = (next: Hud) => {
      if (next.front !== hud.front || next.back !== hud.back || next.pendingFront !== hud.pendingFront || next.pendingBack !== hud.pendingBack || next.status !== hud.status || next.lost !== hud.lost) {
        hud = next;
        props.current.onHud?.(next);
      }
    };
    props.current.onHud?.(hud);

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const t = performance.now();
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      const now = clock();
      if (origin != null && loopAfter != null && sim.status !== 'running' && endedAt && now - endedAt > loopAfter) {
        sim = new Sim(level, strokes);
        fx.reset();
        origin = now + 600;
        endedAt = 0;
        report(START_HUD);
      }
      const target = origin == null ? 0 : Math.floor(((now - origin) * FPS) / 1000);
      const { sounds: audible, labels: words, color: tint } = props.current;
      let steps = 0;
      while (sim.status === 'running' && sim.frame < target && steps < 4000) {
        sim.step();
        steps++;
        // Catching up after a hiccup or joining late: skip the noise and particles.
        const live = target - sim.frame < 6;
        if (live) fx.trail(sim);
        let lost = 0;
        for (const e of sim.events) {
          const [mx, my] = sim.mid();
          if (e.type === 'flip') {
            if (live) {
              fx.popup(mx, my - 50, words?.flip(e.back) ?? '+1', e.back ? '#a78bfa' : '#38bdf8');
              if (audible) playSound('whoosh');
            }
          } else if (e.type === 'land') {
            if (live && e.front + e.back > 0) {
              fx.burst(mx, my, ['#fbbf24', '#fde68a', tint], 26, 300);
              if (audible) playSound('star');
            }
          } else if (e.type === 'crash') {
            lost = e.lost;
            if (live) {
              fx.crash(sim);
              if (audible) playSound('crash');
            }
          } else if (e.type === 'goal') {
            if (live) {
              fx.burst(mx, my - 20, ['#34d399', '#fbbf24', '#38bdf8', '#f472b6', '#ffffff'], 70, 520);
              if (audible) playSound('correct');
            }
          }
        }
        if (sim.status !== 'running') endedAt = now;
        // A crash reports how many flips were still in the air.
        report({ front: sim.front, back: sim.back, pendingFront: sim.pendingFront, pendingBack: sim.pendingBack, status: sim.status, lost: lost || hud.lost });
      }
      fx.update(dt);

      const resized = fit(canvas, 1.5);
      const g = canvas.getContext('2d');
      if (!g) return;
      const dpr = canvas.width / Math.max(1, canvas.clientWidth);
      const v = props.current.view?.(canvas.clientWidth, canvas.clientHeight) ?? fitView(canvas.clientWidth, canvas.clientHeight);
      // Nothing moves while the sled waits or after the effects settle: skip redrawing (saves battery on phones).
      const busy = (origin != null && sim.status === 'running') || fx.particles.length > 0 || fx.popups.length > 0 || fx.shake > 0 || fx.pieces.some((p) => p.y < 1200);
      const key = `${v.scale},${v.x},${v.y}`;
      if (!busy && !resized && drawn === key) return;
      drawn = key;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      const shake = fx.shake * fx.shake * 14;
      applyView(g, {
        scale: v.scale * dpr,
        x: v.x * dpr + (shake ? (Math.random() - 0.5) * shake * dpr : 0),
        y: v.y * dpr + (shake ? (Math.random() - 0.5) * shake * dpr : 0),
      });
      fx.draw(g, tint);
      if (sim.status !== 'crash' && sim.status !== 'fell') drawRider(g, sim, tint, t / 1000);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [level, strokes, startAt, clock, loopAfter]);

  return (
    <div className={`relative ${className}`}>
      <canvas ref={staticRef} className="absolute inset-0 size-full" />
      <canvas ref={liveRef} className="absolute inset-0 size-full" />
    </div>
  );
}

/** The HUD state of a run that is not playing yet. */
export function useHud() {
  return useState<Hud>(START_HUD);
}
