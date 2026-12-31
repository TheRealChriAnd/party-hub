import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight, Check, Eraser, FastForward, Flag, Hourglass, Maximize2, Medal, Pencil, Play, RotateCcw, Send, Smartphone, Square, Trash2, Trophy, Tv, Undo2, Zap,
} from 'lucide-react';
import { playerColor } from '../../core/colors';
import { useT } from '../../core/i18n';
import { secondsLeft, useNow } from '../../core/ui';
import type { PhoneGameProps } from '../types';
import { eraseStrokes, finishStroke, smooth } from './geometry';
import { levelById, type Level } from './levels';
import { inkOf, polyLength, WORLD_H, WORLD_W, type Stroke } from './physics';
import { applyView, fitView, type View } from './render';
import {
  DRAW_OPTIONS, INTRO_MS, MAX_POINTS, MAX_STROKES, REACTIONS, ROUND_OPTIONS, scoreRun, styleOf, STYLE_POINTS,
  type DdAction, type DdPrivateState, type DdPublicState, type Settings,
} from './rules';
import { RunCanvas, type Hud } from './RunCanvas';
import { STRINGS } from './strings';
import { Contract } from './Contract';
import { isVehicle, VEHICLE_IDS, type VehicleId } from './vehicles';
import { REACTION_COLORS, REACTION_ICONS, VehicleIcon } from './VehicleIcon';

function Big({ children }: { children: ReactNode }) {
  return <div className="animate-enter flex flex-1 flex-col items-center justify-center gap-4 text-center">{children}</div>;
}

function IconBadge({ children, gold = false }: { children: ReactNode; gold?: boolean }) {
  return (
    <div className={`animate-enter-scale grid size-20 place-items-center rounded-full border ${gold ? 'border-accent/40 bg-accent/10 text-accent' : 'border-white/10 bg-white/[0.04] text-white/70'}`}>
      {children}
    </div>
  );
}

function Choice<T extends number>({ label, options, value, onPick }: { label: string; options: { value: T; label: string }[]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="eyebrow">{label}</div>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.value} onClick={() => onPick(o.value)} aria-pressed={o.value === value}
            className={`rounded-xl border px-3.5 py-2 text-sm font-medium transition-all duration-300 ${
              o.value === value ? 'border-accent/50 bg-accent/10 text-accent-soft' : 'border-white/10 bg-white/[0.03] text-white/65'
            }`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function SetupView({ state, isVip, vipName, act }: { state: DdPublicState; isVip: boolean; vipName: string; act: (a: DdAction) => void }) {
  const t = useT(STRINGS);
  const s = state.settings;
  const set = (settings: Partial<Settings>) => act({ type: 'SET_SETTINGS', settings });
  if (!isVip) {
    return (
      <Big>
        <IconBadge gold><Hourglass className="size-8" strokeWidth={1.75} /></IconBadge>
        <div className="max-w-xs text-white/60">{t.settingsLine(s.rounds, s.drawSeconds)}</div>
        <div className="animate-breathe text-white/55">{t.waitingForVip(vipName)}</div>
      </Big>
    );
  }
  return (
    <div className="animate-enter card flex flex-col gap-5 p-4">
      <div className="text-sm text-white/60">{t.howTo}</div>
      <Choice label={t.rounds} value={s.rounds} onPick={(rounds) => set({ rounds })} options={ROUND_OPTIONS.map((v) => ({ value: v, label: String(v) }))} />
      <Choice label={t.drawTime} value={s.drawSeconds} onPick={(drawSeconds) => set({ drawSeconds })} options={DRAW_OPTIONS.map((v) => ({ value: v, label: `${v} s` }))} />
      <button className="btn btn-primary mt-1 py-4 text-lg" onClick={() => act({ type: 'BEGIN' })}>
        <Play className="size-5 fill-current" /> {t.start}
      </button>
    </div>
  );
}

// ---------- drawing studio ----------

const SNAP = 12;
const SAMPLE = 4;
const MAX_ZOOM = 4;
/** Eraser radius in screen (CSS) pixels. */
const ERASER = 16;

interface Cam {
  zoom: number;
  /** World point at the centre of the canvas. */
  cx: number;
  cy: number;
}
const HOME: Cam = { zoom: 1, cx: WORLD_W / 2, cy: WORLD_H / 2 };

function camView(cam: Cam, w: number, h: number): View {
  const base = fitView(w, h);
  const scale = base.scale * cam.zoom;
  return { scale, x: w / 2 - cam.cx * scale, y: h / 2 - cam.cy * scale };
}

/** Keeps the camera over the world. */
function clampCam(cam: Cam): Cam {
  const zoom = Math.max(1, Math.min(MAX_ZOOM, cam.zoom));
  const hw = WORLD_W / 2 / zoom;
  const hh = WORLD_H / 2 / zoom;
  return { zoom, cx: Math.max(hw, Math.min(WORLD_W - hw, cam.cx)), cy: Math.max(hh, Math.min(WORLD_H - hh, cam.cy)) };
}

/** Moves a stroke end onto a nearby line end so tracks join up without bumps. */
function snapEnds(pts: number[], targets: number[][]) {
  for (const at of [0, pts.length - 2]) {
    let best = SNAP * SNAP;
    for (const [x, y] of targets) {
      const d = (pts[at] - x) ** 2 + (pts[at + 1] - y) ** 2;
      if (d < best) {
        best = d;
        pts[at] = x;
        pts[at + 1] = y;
      }
    }
  }
  return pts;
}

const toStroke = (pts: number[], boost: boolean): Stroke => (boost ? { pts, boost } : { pts });

const DRAFT = 'dd-draft:';
const draftKey = (match: number, round: number, levelId: string) => `${DRAFT}${match}:${round}:${levelId}`;

/** Drops drafts from earlier games. */
function purgeDrafts(match: number) {
  for (let i = sessionStorage.length - 1; i >= 0; i--) {
    const k = sessionStorage.key(i);
    if (k?.startsWith(DRAFT) && !k.startsWith(`${DRAFT}${match}:`)) sessionStorage.removeItem(k);
  }
}

const VEHICLE_KEY = 'dd-vehicle';

function loadVehicle(): VehicleId {
  try {
    const v = localStorage.getItem(VEHICLE_KEY);
    return isVehicle(v) ? v : 'classic';
  } catch {
    return 'classic';
  }
}

function VehiclePicker({ value, color, onPick }: { value: VehicleId; color: string; onPick: (v: VehicleId) => void }) {
  const t = useT(STRINGS);
  return (
    <div className="animate-enter-scale absolute inset-x-2 bottom-2 z-10 mx-auto flex max-w-md flex-col gap-1 rounded-2xl border border-white/10 bg-zinc-900/95 p-2 shadow-xl">
      <div className="eyebrow px-1">{t.vehicle}</div>
      <div className="grid max-h-[55vh] gap-1 overflow-y-auto">
        {VEHICLE_IDS.map((id) => (
          <button key={id} onClick={() => onPick(id)} aria-pressed={id === value}
            className={`flex items-center gap-3 rounded-xl border px-2 py-1 text-left transition-colors ${id === value ? 'border-accent/50 bg-accent/10' : 'border-transparent active:bg-white/10'}`}>
            <VehicleIcon id={id} color={color} className="size-11 shrink-0" />
            <span className="flex flex-col">
              <span className={`text-sm font-semibold ${id === value ? 'text-accent-soft' : ''}`}>{t.vehicles[id]}</span>
              <span className="text-xs text-white/55">{t.traits[id]}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function loadDraft(key: string): Stroke[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function Studio({ state, level, color, name, act, tvNow }: { state: DdPublicState; level: Level; color: string; name: string; act: (a: DdAction) => void; tvNow: () => number }) {
  const t = useT(STRINGS);
  const key = draftKey(state.match, state.round, level.id);
  const [strokes, setStrokes] = useState<Stroke[]>(() => {
    purgeDrafts(state.match);
    return loadDraft(key);
  });
  const [vehicle, setVehicle] = useState<VehicleId>(loadVehicle);
  const [picking, setPicking] = useState(false);
  const pickVehicle = (v: VehicleId) => {
    setVehicle(v);
    setPicking(false);
    try {
      localStorage.setItem(VEHICLE_KEY, v);
    } catch {
      // Private mode: the choice just isn't remembered.
    }
  };
  const [mode, setMode] = useState<'line' | 'boost' | 'erase'>('line');
  const boost = mode === 'boost';
  /** Earlier versions of the drawing, for Undo. */
  const [history, setHistory] = useState<Stroke[][]>([]);
  const [cam, setCam] = useState<Cam>(HOME);
  const [testAt, setTestAt] = useState<number | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const [inkOut, setInkOut] = useState(false);
  const [portrait, setPortrait] = useState(() => window.innerHeight > window.innerWidth);
  const pen = useRef<HTMLCanvasElement>(null);
  const live = useRef({ strokes, cam, submitted: false, vehicle });
  /** Replaces the drawing and remembers the old one for Undo. */
  const commit = (next: Stroke[], before = live.current.strokes) => {
    if (next === before) return;
    setHistory((h) => [...h.slice(-49), before]);
    live.current.strokes = next;
    setStrokes(next);
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    live.current.strokes = prev;
    setStrokes(prev);
  };
  useEffect(() => {
    live.current.strokes = strokes;
    live.current.cam = cam;
    live.current.vehicle = vehicle;
  }, [strokes, cam, vehicle]);
  const now = useNow(250, tvNow);
  const left = secondsLeft(state.drawEndsAt, now);
  const used = inkOf(strokes);
  const inkLeft = Math.max(0, level.ink - used);

  useEffect(() => {
    sessionStorage.setItem(key, JSON.stringify(strokes));
  }, [key, strokes]);

  useEffect(() => {
    const onResize = () => setPortrait(window.innerHeight > window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const submit = useCallback(() => {
    if (live.current.submitted) return;
    live.current.submitted = true;
    navigator.vibrate?.(40);
    act({ type: 'SUBMIT', strokes: live.current.strokes, vehicle: live.current.vehicle });
  }, [act]);

  // Hand in whatever is drawn just before the clock runs out.
  useEffect(() => {
    const id = setInterval(() => {
      if (tvNow() >= state.drawEndsAt - 600) submit();
    }, 200);
    return () => clearInterval(id);
  }, [state.drawEndsAt, tvNow, submit]);

  const view = useCallback((w: number, h: number) => camView(cam, w, h), [cam]);

  // Points to snap stroke ends to: open course lines and the other strokes.
  const targets = useMemo(() => {
    const out: number[][] = [];
    for (const line of [...level.ground.filter((l) => !(l[0] === l[l.length - 2] && l[1] === l[l.length - 1])), ...strokes.map((s) => s.pts)]) {
      out.push([line[0], line[1]], [line[line.length - 2], line[line.length - 1]]);
    }
    return out;
  }, [level, strokes]);

  // ---------- touch input ----------
  const gesture = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    raw: number[] | null;
    pinch: { d: number; mx: number; my: number; cam: Cam } | null;
    /** Eraser position (world) and the drawing before this erase gesture. */
    erase: { x: number; y: number; before: Stroke[] } | null;
  }>({ pointers: new Map(), raw: null, pinch: null, erase: null });

  /** Eraser radius in world pixels: a fingertip on screen, whatever the zoom. */
  const eraserRadius = () => {
    const c = pen.current;
    return c ? ERASER / camView(live.current.cam, c.clientWidth, c.clientHeight).scale : 40;
  };

  /** Erases along the finger's path from the last position, so fast swipes leave no gaps. */
  const eraseTo = (x: number, y: number) => {
    const er = gesture.current.erase;
    if (!er) return;
    const r = eraserRadius();
    const steps = Math.max(1, Math.ceil(Math.hypot(x - er.x, y - er.y) / (r / 2)));
    let next = live.current.strokes;
    for (let i = 1; i <= steps; i++) {
      const cut = eraseStrokes(next, er.x + ((x - er.x) * i) / steps, er.y + ((y - er.y) * i) / steps, r);
      if (cut.length <= MAX_STROKES) next = cut;
    }
    er.x = x;
    er.y = y;
    if (next !== live.current.strokes) {
      live.current.strokes = next;
      setStrokes(next);
    }
    drawPen();
  };

  const drawPen = () => {
    const c = pen.current;
    if (!c) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = Math.round(c.clientWidth * dpr);
    const h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    const er = gesture.current.erase;
    if (er) {
      const v = camView(live.current.cam, c.clientWidth, c.clientHeight);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.beginPath();
      g.arc(er.x * v.scale + v.x, er.y * v.scale + v.y, ERASER, 0, Math.PI * 2);
      g.fillStyle = 'rgba(251,113,133,0.15)';
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.lineWidth = 1.5;
      g.stroke();
      return;
    }
    const raw = gesture.current.raw;
    if (!raw || raw.length < 4) return;
    const v = camView(live.current.cam, c.clientWidth, c.clientHeight);
    applyView(g, { scale: v.scale * dpr, x: v.x * dpr, y: v.y * dpr });
    g.strokeStyle = boost ? '#fbbf24' : color;
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(raw[0], raw[1]);
    for (let i = 2; i < raw.length; i += 2) g.lineTo(raw[i], raw[i + 1]);
    g.stroke();
  };

  const toWorld = (e: React.PointerEvent) => {
    const r = pen.current!.getBoundingClientRect();
    const v = camView(live.current.cam, r.width, r.height);
    return [(e.clientX - r.left - v.x) / v.scale, (e.clientY - r.top - v.y) / v.scale];
  };

  const finish = () => {
    const raw = gesture.current.raw;
    gesture.current.raw = null;
    drawPen();
    if (!raw || raw.length < 4 || polyLength(raw) < 8) return;
    let pts = snapEnds(finishStroke(smooth(raw, 2)), targets);
    const room = level.ink - inkOf(live.current.strokes);
    while (pts.length > 4 && inkOf([toStroke(pts, boost)]) > room) pts = pts.slice(0, -2);
    if (pts.length < 4 || inkOf([toStroke(pts, boost)]) > room) return;
    const total = live.current.strokes.reduce((n, s) => n + s.pts.length / 2, 0) + pts.length / 2;
    if (live.current.strokes.length >= MAX_STROKES || total > MAX_POINTS) return;
    navigator.vibrate?.(8);
    commit([...live.current.strokes, toStroke(pts, boost)]);
  };

  const onDown = (e: React.PointerEvent) => {
    if (testAt != null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const g = gesture.current;
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.pointers.size === 1) {
      if (mode === 'erase') {
        const [x, y] = toWorld(e);
        g.erase = { x, y, before: live.current.strokes };
        eraseTo(x, y);
      } else {
        g.raw = toWorld(e);
      }
    } else if (g.pointers.size === 2) {
      // A second finger turns the stroke (or erase) into a pinch.
      g.raw = null;
      if (g.erase) {
        commit(live.current.strokes, g.erase.before);
        g.erase = null;
      }
      drawPen();
      const [p, q] = [...g.pointers.values()];
      g.pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2, cam: live.current.cam };
    }
  };

  const onMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g.pointers.has(e.pointerId)) return;
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.pinch && g.pointers.size >= 2) {
      const [p, q] = [...g.pointers.values()];
      const r = pen.current!.getBoundingClientRect();
      const start = g.pinch;
      const zoom = Math.max(1, Math.min(MAX_ZOOM, (start.cam.zoom * Math.hypot(p.x - q.x, p.y - q.y)) / Math.max(1, start.d)));
      const v0 = camView(start.cam, r.width, r.height);
      // Keep the world point under the first midpoint under the fingers.
      const wx = (start.mx - r.left - v0.x) / v0.scale;
      const wy = (start.my - r.top - v0.y) / v0.scale;
      const scale = fitView(r.width, r.height).scale * zoom;
      const mx = (p.x + q.x) / 2 - r.left;
      const my = (p.y + q.y) / 2 - r.top;
      setCam(clampCam({ zoom, cx: wx - (mx - r.width / 2) / scale, cy: wy - (my - r.height / 2) / scale }));
      return;
    }
    if (g.erase) {
      const [ex, ey] = toWorld(e);
      eraseTo(ex, ey);
      return;
    }
    const raw = g.raw;
    if (!raw) return;
    const [x, y] = toWorld(e);
    const lx = raw[raw.length - 2];
    const ly = raw[raw.length - 1];
    const step = Math.hypot(x - lx, y - ly);
    if (step < SAMPLE / live.current.cam.zoom) return;
    const room = level.ink - inkOf(live.current.strokes);
    if ((polyLength(raw) + step) * (boost ? 2 : 1) > room) {
      if (!inkOut) {
        setInkOut(true);
        setTimeout(() => setInkOut(false), 1500);
        navigator.vibrate?.([20, 40, 20]);
      }
      return;
    }
    raw.push(x, y);
    drawPen();
  };

  const onUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g.pointers.delete(e.pointerId)) return;
    if (g.pinch) {
      if (g.pointers.size === 0) g.pinch = null;
      return;
    }
    if (g.erase) {
      if (g.pointers.size === 0) {
        commit(live.current.strokes, g.erase.before);
        g.erase = null;
        drawPen();
      }
      return;
    }
    if (g.pointers.size === 0) finish();
  };

  useEffect(() => {
    drawPen();
  });

  const testing = testAt != null;
  const estimate = hud && hud.status !== 'running' ? scoreRun(level, { status: hud.status, frames: 0, front: hud.front, back: hud.back }, used).total : null;
  const tool = 'flex flex-col items-center justify-center gap-0.5 rounded-xl px-2.5 py-1.5 text-[0.7rem] font-medium text-white/75 transition-colors active:bg-white/10 disabled:opacity-35';

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-zinc-950 select-none" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="flex items-center gap-3 px-3 py-1.5">
        <Contract level={level} hud={testing ? (hud ?? undefined) : undefined} goal={testing ? hud?.status === 'goal' : undefined} className="text-xs" />
        <div className="ml-auto flex min-w-24 flex-1 flex-col gap-0.5 sm:max-w-56">
          <div className="flex justify-between text-[0.65rem] text-white/50">
            <span>{t.ink}</span>
            <span className="tabular-nums">{Math.round((inkLeft / level.ink) * 100)}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className={`h-full rounded-full transition-[width] duration-300 ${inkLeft / level.ink < 0.15 ? 'bg-rose-400' : 'bg-accent'}`}
              style={{ width: `${(inkLeft / level.ink) * 100}%` }} />
          </div>
        </div>
        <div className={`w-12 text-right text-xl font-semibold tabular-nums ${left <= 10 ? 'animate-breathe text-rose-300' : ''}`}>{left}</div>
      </div>
      {portrait && (
        <div className="mx-3 mb-1 flex items-center gap-2 rounded-xl border border-accent/25 bg-accent/10 px-3 py-1.5 text-xs text-accent-soft">
          <Smartphone className="size-4 rotate-90" /> {t.rotate}
        </div>
      )}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <RunCanvas level={level} strokes={strokes} color={color} startAt={testAt} clock={Date.now} onHud={setHud} view={view}
          labels={{ flip: t.plusFlip }} vehicle={vehicle} name={name} className="size-full" />
        <canvas ref={pen} className="absolute inset-0 size-full touch-none" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
        {strokes.length === 0 && !testing && (
          <div className="pointer-events-none absolute inset-x-0 top-2 mx-auto w-fit max-w-[90%] rounded-xl bg-zinc-950/80 px-3 py-1.5 text-center text-xs text-white/70">
            {t.hint}
          </div>
        )}
        {inkOut && (
          <div className="animate-enter-scale pointer-events-none absolute inset-x-0 top-10 mx-auto w-fit rounded-xl bg-rose-500/90 px-3 py-1.5 text-sm font-semibold">{t.noInk}</div>
        )}
        {testing && hud && hud.status !== 'running' && (
          <div className="animate-enter-scale pointer-events-none absolute inset-x-0 bottom-3 mx-auto flex w-fit items-center gap-3 rounded-2xl border border-white/10 bg-zinc-900/95 px-4 py-2">
            <span className={`font-semibold ${hud.status === 'goal' ? 'text-good' : 'text-rose-300'}`}>{t.status[hud.status]}</span>
            {estimate != null && <span className="text-white/70 tabular-nums">{t.estimate(estimate)}</span>}
          </div>
        )}
        {picking && !testing && <VehiclePicker value={vehicle} color={color} onPick={pickVehicle} />}
      </div>
      {/* Wraps on narrow screens so Test and Hand in never end up off-screen. */}
      <div className="flex flex-wrap items-center gap-1 px-2 py-1">
        <button className={`${tool} py-0 ${picking ? 'bg-white/10 text-white' : ''}`} onClick={() => setPicking((p) => !p)} disabled={testing}
          aria-label={`${t.vehicle}: ${t.vehicles[vehicle]}`} title={t.vehicles[vehicle]}>
          <VehicleIcon id={vehicle} color={color} className="size-9" />
        </button>
        <div className="flex rounded-xl border border-white/10 p-0.5">
          <button className={`${tool} ${mode === 'line' ? 'bg-white/10 text-white' : ''}`} onClick={() => setMode('line')} disabled={testing}>
            <Pencil className="size-4" /> {t.pen}
          </button>
          <button className={`${tool} ${boost ? 'bg-accent/20 text-accent' : ''}`} onClick={() => setMode('boost')} disabled={testing} title={t.boostHint}>
            <Zap className="size-4" /> {t.boost}
          </button>
          <button className={`${tool} ${mode === 'erase' ? 'bg-rose-400/20 text-rose-200' : ''}`} onClick={() => setMode('erase')} disabled={testing} title={t.eraseHint}>
            <Eraser className="size-4" /> {t.erase}
          </button>
        </div>
        <button className={tool} onClick={undo} disabled={testing || history.length === 0}>
          <Undo2 className="size-4" /> {t.undo}
        </button>
        <button className={tool} onClick={() => commit([])} disabled={testing || strokes.length === 0}>
          <Trash2 className="size-4" /> {t.clear}
        </button>
        {cam.zoom > 1.01 && (
          <button className={tool} onClick={() => setCam(HOME)}>
            <Maximize2 className="size-4" /> {t.fit}
          </button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <button className="btn btn-secondary px-3.5 py-2 text-sm" onClick={() => {
            setHud(null);
            setTestAt(testing ? null : Date.now() + 250);
          }}>
            {testing ? <Square className="size-4 fill-current" /> : <Play className="size-4 fill-current" />} {testing ? t.stop : t.test}
          </button>
          <button className="btn btn-primary px-4 py-2 text-sm" onClick={submit} disabled={strokes.length === 0}>
            <Send className="size-4" /> {t.submit}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function DoodleDownhillPhone({ state, privateState, lobby, me, sendAction, tvNow }: PhoneGameProps<DdPublicState, DdPrivateState>) {
  const t = useT(STRINGS);
  const act = useCallback((a: DdAction) => sendAction(a), [sendAction]);
  const player = (id: string | null | undefined) => lobby.players.find((p) => p.id === id);
  const vip = lobby.players.find((p) => p.isVip);
  const level = levelById(state.levelId ?? '');
  const score = state.scores[me.id] ?? 0;
  const now = useNow(500, tvNow);

  switch (state.phase) {
    case 'setup':
      return <SetupView state={state} isVip={me.isVip} vipName={vip?.name ?? 'VIP'} act={act} />;

    case 'drawing': {
      if (!level || !state.drawing.includes(me.id)) {
        return <Big><IconBadge><Hourglass className="size-8" strokeWidth={1.75} /></IconBadge><div className="max-w-xs text-white/60">{t.sitOut}</div></Big>;
      }
      const waiting = state.drawing.filter((id) => !state.submitted.includes(id) && player(id)?.connected).length;
      if (privateState?.submitted) {
        return (
          <Big>
            <IconBadge gold><Check className="size-9" strokeWidth={2.5} /></IconBadge>
            <div className="text-3xl font-semibold tracking-tight">{t.submitted}</div>
            <div className="animate-breathe max-w-xs text-white/55">{t.submittedHint}</div>
            <div className="text-white/45 tabular-nums">{state.submitted.length}/{state.drawing.length}</div>
            {now < state.drawEndsAt - 1500 && (
              <button className="btn btn-secondary px-4 py-2.5 text-sm" onClick={() => act({ type: 'UNSUBMIT' })}>
                <Pencil className="size-4" /> {t.edit}
              </button>
            )}
            {me.isVip && waiting > 0 && (
              <button className="btn btn-secondary px-4 py-2.5 text-sm" onClick={() => act({ type: 'HURRY' })}>
                <FastForward className="size-4" /> {t.hurry}
              </button>
            )}
          </Big>
        );
      }
      return <Studio key={`${state.match}-${state.round}-${level.id}`} state={state} level={level} color={playerColor(me.colorIdx)} name={me.name} act={act} tvNow={tvNow} />;
    }

    case 'showcase': {
      const run = state.runs[state.runIndex];
      const mineAt = state.runs.findIndex((r) => r.playerId === me.id);
      const mine = mineAt >= 0 && mineAt < state.runIndex ? state.runs[mineAt] : null;
      const canReact = !!run && run.playerId !== me.id && now >= state.runStartsAt + INTRO_MS;
      const myReaction = run?.votes[me.id];
      const MyIcon = myReaction ? REACTION_ICONS[myReaction] : null;
      return (
        <Big>
          <IconBadge gold={run?.playerId === me.id}><Tv className="size-8" strokeWidth={1.75} /></IconBadge>
          <div className="text-3xl font-semibold tracking-tight">{run?.playerId === me.id ? t.yourRun : t.watchTv}</div>
          {run && <div className="text-white/55">{player(run.playerId)?.name} · {state.runIndex + 1}/{state.runs.length}</div>}
          {mine && (
            <div className="animate-enter-scale flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2">
              <Flag className={`size-4 ${mine.result.status === 'goal' ? 'text-good' : 'text-white/40'}`} />
              {t.status[mine.result.status]} · <span className="font-semibold text-accent tabular-nums">+{mine.score.total + styleOf(mine)}</span>
            </div>
          )}
          {canReact && myReaction && MyIcon && (
            <div className="animate-enter-scale flex items-center gap-2 text-white/70">
              <MyIcon className={`size-5 ${REACTION_COLORS[myReaction]}`} /> {t.reacted}
            </div>
          )}
          {canReact && !myReaction && (
            <div className="animate-enter flex w-full max-w-sm flex-col gap-2">
              <div className="eyebrow">{t.react}</div>
              {REACTIONS.map((r) => {
                const Icon = REACTION_ICONS[r];
                return (
                  <button key={r} className="btn btn-secondary justify-start px-4 py-3.5 text-base" onClick={() => {
                    navigator.vibrate?.(15);
                    act({ type: 'REACT', reaction: r });
                  }}>
                    <Icon className={`size-6 ${REACTION_COLORS[r]}`} /> {t.reactions[r]}
                    <span className="ml-auto text-sm text-white/45 tabular-nums">+{STYLE_POINTS}</span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="text-white/45">{t.yourScore(score)}</div>
          {me.isVip && (
            <button className="btn btn-secondary mt-2 px-4 py-2.5 text-sm" onClick={() => act({ type: 'SKIP' })}>
              <FastForward className="size-4" /> {t.skip}
            </button>
          )}
        </Big>
      );
    }

    case 'roundEnd': {
      const last = state.round >= state.settings.rounds;
      return (
        <Big>
          <IconBadge gold><Flag className="size-8" strokeWidth={1.75} /></IconBadge>
          <div className="text-3xl font-semibold tracking-tight">+{state.roundScores[me.id] ?? 0}</div>
          <div className="text-white/55">{t.yourScore(score)}</div>
          {me.isVip ? (
            <button className="btn btn-primary mt-2 w-full py-4 text-lg" onClick={() => act({ type: 'NEXT_ROUND' })}>
              {last ? t.results : t.nextRound} <ArrowRight className="size-5" />
            </button>
          ) : (
            <div className="animate-breathe text-white/55">{t.waitingNext}</div>
          )}
        </Big>
      );
    }

    case 'gameOver': {
      const won = state.winners.includes(me.id);
      return (
        <Big>
          <IconBadge gold={won}>{won ? <Trophy className="size-9" strokeWidth={1.5} /> : <Medal className="size-9" strokeWidth={1.5} />}</IconBadge>
          <div className="text-3xl font-semibold tracking-tight">{won ? t.youWon : t.youLost(state.winners.map((id) => player(id)?.name ?? '').join(', '))}</div>
          <div className="text-white/55">{t.yourScore(score)}</div>
          {me.isVip ? (
            <button className="btn btn-primary mt-4 w-full py-4 text-lg" onClick={() => act({ type: 'PLAY_AGAIN' })}>
              <RotateCcw className="size-5" /> {t.playAgain}
            </button>
          ) : (
            <div className="text-white/55">{t.vipDecides(vip?.name ?? 'VIP')}</div>
          )}
        </Big>
      );
    }
  }
}
