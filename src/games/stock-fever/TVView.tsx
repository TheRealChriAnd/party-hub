import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Crown, Gavel, Landmark, Medal, ShieldCheck, Timer, TrendingUp, Trophy, Users } from 'lucide-react';
import { playerColor } from '../../core/colors';
import { useT } from '../../core/i18n';
import type { LobbyState, PlayerInfo } from '../../core/protocol';
import { playSound, type SoundName } from '../../core/sound';
import { PlayerChip, useNow } from '../../core/ui';
import type { TVGameProps } from '../types';
import { DECK_LOOK, Die, Flag, GROUP_LOOK, Office, SQUARE_ICON, ScrapCar, SportCar, Walker } from './look';
import {
  BANKS, COMPANIES, FUNDS_PER_BANK, GROUPS, MIN_PLAYERS, SQUARES, findCard, fullStreet, groupCompanies, rentFor, square,
  type LogEntry, type WsPublicState,
} from './rules';
import { STRINGS, logText, logTone, squareName, type Texts } from './strings';

type Lookup = (id: string | null | undefined) => PlayerInfo | undefined;

const DICE_MS = 1900;
const CARD_MS = 4600;
const EVENT_MS = 3300;
const NOTE_MS = 2400;
const STEP_MS = 300;

// ---------- events ----------

const BANK = '#bank';
const ALL = '#all';

/** Money moving between players and/or the bank. */
interface Flow { from: string[]; to: string[]; amount: number }

type Item =
  | { kind: 'dice'; e: LogEntry; state: WsPublicState }
  | { kind: 'card'; e: LogEntry; state: WsPublicState }
  | { kind: 'event'; entries: LogEntry[]; flow: Flow | null; state: WsPublicState };

function flowOf(e: LogEntry): Flow | null {
  const a = e.amount ?? 0;
  switch (e.kind) {
    case 'buy': case 'buyShare': case 'buyFund': case 'build': case 'car': case 'bluff': case 'auctionKeep':
      return { from: [e.by], to: [BANK], amount: a };
    case 'rent': case 'cardPay':
      return { from: [e.by], to: [e.other ?? BANK], amount: a };
    case 'auctionWin':
      return { from: [e.other ?? BANK], to: [e.by], amount: a };
    case 'shareDiv': case 'fundDiv': case 'swDiv': case 'sellCar': case 'sell': case 'sellBuilding': case 'sellShare': case 'sellFund':
      return { from: [BANK], to: [e.by], amount: a };
    case 'fundDay':
      return a ? { from: [BANK], to: [e.by], amount: a } : null;
    case 'cardCash':
      return a >= 0 ? { from: [BANK], to: [e.by], amount: a } : { from: [e.by], to: [BANK], amount: -a };
    case 'cardAll':
      return a >= 0 ? { from: [BANK], to: [ALL], amount: a } : { from: [ALL], to: [BANK], amount: -a };
    default:
      return null;
  }
}

/** Turns new log entries into things to show, one after the other. */
function toItems(entries: LogEntry[], state: WsPublicState): Item[] {
  const items: Item[] = [];
  for (const e of entries) {
    const last = items.at(-1);
    if (e.kind === 'roll') items.push({ kind: 'dice', e, state });
    else if (e.kind === 'card' || e.kind === 'insured') items.push({ kind: 'card', e, state });
    // The dice overlay or the card already tells about the new rate.
    else if (e.kind === 'rate') continue;
    else if (e.kind === 'cardPay' && last?.kind === 'event' && last.entries[0].kind === 'cardPay' && last.entries[0].other === e.other) {
      last.entries.push(e);
      last.flow?.from.push(e.by);
    } else items.push({ kind: 'event', entries: [e], flow: flowOf(e), state });
  }
  return items;
}

function soundOf(item: Item): SoundName | null {
  if (item.kind === 'dice') return 'dice';
  if (item.kind === 'card') return item.e.kind === 'card' && item.e.deck && item.e.card && findCard(item.e.deck, item.e.card)?.bad ? 'threat' : 'card';
  const e = item.entries[0];
  switch (e.kind) {
    case 'rent': case 'bluff': case 'writeOff': case 'auction': return 'threat';
    case 'build': case 'car': return 'build';
    case 'noShareDiv': case 'noSwDiv': return 'skip';
    case 'fundDay': return e.amount ? null : 'skip';
    default: return item.flow ? null : 'select';
  }
}

/**
 * Shows events one at a time. The board waits on the old state while the dice roll, then the piece walks,
 * then whatever happened there gets its own overlay (with its sound).
 */
function useStaged(state: WsPublicState) {
  const [shown, setShown] = useState(state);
  const [item, setItem] = useState<{ it: Item; ms: number } | null>(null);
  const latest = useRef(state);
  const shownRef = useRef(state);
  const seen = useRef(state.log.at(-1)?.seq ?? 0);
  const queue = useRef<Item[]>([]);
  const timer = useRef<number | null>(null);
  const busyDice = useRef(false);

  useEffect(() => {
    const show = (s: WsPublicState) => {
      shownRef.current = s;
      setShown(s);
    };
    const stop = () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
    };
    const run = () => {
      const it = queue.current.shift();
      if (!it) {
        timer.current = null;
        busyDice.current = false;
        setItem(null);
        show(latest.current);
        return;
      }
      const fast = queue.current.length > 3 ? 0.55 : 1;
      const sound = soundOf(it);
      if (sound) playSound(sound);
      if (it.kind === 'dice') {
        busyDice.current = true;
        const ms = DICE_MS * fast;
        setItem({ it, ms });
        timer.current = window.setTimeout(() => {
          busyDice.current = false;
          const from = shownRef.current.players[it.e.by]?.pos ?? 0;
          const to = it.state.players[it.e.by]?.pos ?? from;
          const steps = (to - from + SQUARES) % SQUARES;
          setItem(null);
          show(it.state);
          const walk = it.e.roll === 'move' && steps <= 12 ? steps * STEP_MS + 450 : 200;
          timer.current = window.setTimeout(run, walk);
        }, ms);
        return;
      }
      const ms = (it.kind === 'card' ? CARD_MS : it.flow ? EVENT_MS : NOTE_MS) * fast;
      show(it.state);
      setItem({ it, ms });
      timer.current = window.setTimeout(run, ms);
    };

    const reset = () => {
      stop();
      seen.current = state.log.at(-1)?.seq ?? 0;
      queue.current = [];
      busyDice.current = false;
      setItem(null);
      show(state);
    };

    latest.current = state;
    if (state.phase !== 'play') {
      reset();
      return;
    }
    const fresh = state.log.filter((e) => e.seq > seen.current);
    if (fresh.length) seen.current = fresh[fresh.length - 1].seq;
    queue.current.push(...toItems(fresh, state));
    if (timer.current === null) run();
    // Bids and steps have no log entry: show them right away unless the dice are still rolling.
    else if (!fresh.length && queue.current.length === 0 && !busyDice.current) show(state);
  }, [state]);
  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current); }, []);
  return { shown, item };
}

/** Pieces walk one square at a time (long jumps from cards are instant). */
function useWalk(targets: Record<string, number>) {
  const key = JSON.stringify(targets);
  const [pos, setPos] = useState(targets);
  useEffect(() => {
    const goal = JSON.parse(key) as Record<string, number>;
    const step = () => setPos((prev) => {
      let changed = Object.keys(prev).length !== Object.keys(goal).length;
      const next: Record<string, number> = {};
      for (const [p, to] of Object.entries(goal)) {
        const at = prev[p] ?? to;
        const dist = (to - at + SQUARES) % SQUARES;
        next[p] = dist === 0 || dist > 12 ? to : (at % SQUARES) + 1;
        if (next[p] !== at) changed = true;
      }
      return changed ? next : prev;
    });
    step();
    const id = setInterval(step, STEP_MS);
    return () => clearInterval(id);
  }, [key]);
  return pos;
}

// ---------- board geometry ----------

/**
 * Corner squares are bigger than the ring and poke into the street, so the road bends around them.
 * Everything below is in rem. The street box reaches PROTRUDE past the middle area, under the side squares' trimmed inner edge.
 */
const PROTRUDE = 2.4;
const CORNER_W = 10.6;
const CORNER_H = 6;
const COLS = `${CORNER_W}rem repeat(9, minmax(0, 1fr)) ${CORNER_W}rem`;
const ROWS = `${CORNER_H}rem repeat(9, minmax(0, 1fr)) ${CORNER_H}rem`;
const GAP = 0.25;
/** Sidewalk, road width, road outer corner radius and the corner squares' rounded inner corner. */
const WALK = 1.2;
const ROAD = 2.6;
const RADIUS = 5;
const TILE_ROUND = 1.6;
const INNER = WALK + ROAD;
const LANE = WALK + ROAD / 2;
const K = 1 - Math.SQRT1_2;
/** Where the lane's centre line crosses the diagonal at a bend, in street-box coordinates. */
const LANE_CORNER = WALK + RADIUS - (RADIUS - ROAD / 2) * Math.SQRT1_2;
/** The sidewalk between a corner square and the bend. */
const WALK_CORNER = (PROTRUDE - GAP - TILE_ROUND * K + WALK + RADIUS * K) / 2;

/** Square 40 is top-left; 1–10 run along the top, 11–20 down the right, 21–30 along the bottom, 31–39 up the left. */
function cellOf(sq: number): [row: number, col: number] {
  if (sq === 40) return [0, 0];
  if (sq <= 10) return [0, sq];
  if (sq <= 20) return [sq - 10, 10];
  if (sq <= 30) return [10, 10 - (sq - 20)];
  return [10 - (sq - 30), 0];
}

type Side = 'top' | 'right' | 'bottom' | 'left';
interface Spot { x: [pct: number, rem: number]; y: [pct: number, rem: number]; side: Side }

const mid = (k: number) => ((k + 0.5) / 9) * 100;

/** A point in the street box next to a square: d rem in from the box's outer edge (dc on corners). */
function spot(sq: number, d: number, dc: number): Spot {
  const f = mid;
  d -= PROTRUDE;
  dc -= PROTRUDE;
  if (sq === 40) return { x: [0, dc], y: [0, dc], side: 'top' };
  if (sq < 10) return { x: [f(sq - 1), 0], y: [0, d], side: 'top' };
  if (sq === 10) return { x: [100, -dc], y: [0, dc], side: 'right' };
  if (sq < 20) return { x: [100, -d], y: [f(sq - 11), 0], side: 'right' };
  if (sq === 20) return { x: [100, -dc], y: [100, -dc], side: 'bottom' };
  if (sq < 30) return { x: [f(29 - sq), 0], y: [100, -d], side: 'bottom' };
  if (sq === 30) return { x: [0, dc], y: [100, -dc], side: 'left' };
  return { x: [0, d], y: [f(39 - sq), 0], side: 'left' };
}

const at = ([pct, rem]: [number, number]) => `calc(${pct}% + ${rem.toFixed(2)}rem)`;

function cornerStyle(sq: number): CSSProperties {
  const r = `${TILE_ROUND}rem`;
  if (sq === 40) return { borderBottomRightRadius: r, zIndex: 2 };
  if (sq === 10) return { borderBottomLeftRadius: r, zIndex: 2 };
  if (sq === 20) return { borderTopLeftRadius: r, zIndex: 2 };
  if (sq === 30) return { borderTopRightRadius: r, zIndex: 2 };
  return {};
}

/** Side squares give up their inner edge to the sidewalk; corners keep the whole cell. */
function trimStyle(row: number, col: number): CSSProperties {
  const m = `${PROTRUDE}rem`;
  if ((row === 0 || row === 10) && (col === 0 || col === 10)) return {};
  if (row === 0) return { marginBottom: m };
  if (row === 10) return { marginTop: m };
  if (col === 10) return { marginLeft: m };
  return { marginRight: m };
}

function Cell({ sq, state, player, t }: { sq: number; state: WsPublicState; player: Lookup; t: Texts }) {
  const s = square(sq);
  const [row, col] = cellOf(sq);
  const corner = (row === 0 || row === 10) && (col === 0 || col === 10);
  const style: CSSProperties = { gridRow: row + 1, gridColumn: col + 1, ...cornerStyle(sq), ...trimStyle(row, col) };
  const base = 'relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl text-center';

  if (s.kind === 'company') {
    const d = COMPANIES[s.c];
    const look = GROUP_LOOK[d.group];
    const owner = player(state.owner[s.c]);
    const color = owner ? playerColor(owner.colorIdx) : null;
    const full = fullStreet(state.owner, s.c);
    return (
      <div className={base} style={style}>
        <div className="relative flex h-[24%] shrink-0 items-center justify-center" style={{ backgroundColor: look.color }}>
          <look.Icon className="h-[78%] w-auto text-ink/70" strokeWidth={2.2} />
          {full && <span className="animate-enter-scale absolute right-1 rounded bg-ink/85 px-1 text-[0.62rem] leading-tight font-black text-white">×2</span>}
        </div>
        <div
          className={`flex flex-1 flex-col items-center justify-center rounded-b-[inherit] px-0.5 leading-tight transition-colors duration-700 ${color ? 'border-[3px] border-t-0' : 'border border-t-0 border-white/[0.08]'}`}
          style={{ backgroundColor: color ? `color-mix(in srgb, ${color} 45%, #18181b)` : '#18181b', borderColor: color ?? undefined }}
        >
          <span className={`w-full truncate font-semibold ${corner ? 'text-lg' : 'text-[0.85rem]'}`}>{d.name}</span>
          {color ? (
            <span key={rentFor(state, s.c)} className="animate-bump text-[0.74rem] font-bold text-white tabular-nums">{t.money(rentFor(state, s.c))}</span>
          ) : (
            <span className="text-[0.72rem] text-white/45 tabular-nums">{t.money(d.price)}</span>
          )}
        </div>
      </div>
    );
  }

  if (s.kind === 'bank') {
    // The side columns are wide but short, so the flag sits beside the name there.
    const wide = col === 0 || col === 10;
    const dots = (
      <div className="flex gap-[2px]">
        {state.shares[s.b].map((o, i) => {
          const p = player(o);
          return <span key={i} className="size-2 rounded-full" style={{ backgroundColor: p ? playerColor(p.colorIdx) : 'rgb(255 255 255 / 0.15)' }} />;
        })}
      </div>
    );
    return (
      <div className={`${base} items-center justify-center gap-1 border border-white/[0.08] bg-[#18181b] p-0.5`} style={style}>
        {wide ? (
          <div className="flex items-center gap-2.5">
            <Flag bank={s.b} className="h-5 w-[1.875rem]" />
            <div className="flex flex-col items-start gap-1">
              <span className="truncate text-[0.8rem] leading-tight font-semibold">{BANKS[s.b].name}</span>
              {dots}
            </div>
          </div>
        ) : (
          <>
            <Flag bank={s.b} className="h-5 w-[1.875rem]" />
            <span className="w-full truncate text-[0.8rem] leading-tight font-semibold">{BANKS[s.b].name}</span>
            {dots}
          </>
        )}
      </div>
    );
  }

  const Icon = SQUARE_ICON[s.kind];
  const auction = s.kind === 'auction';
  const tint = auction ? 'text-rose-500' : s.kind === 'news' ? 'text-sky-300' : s.kind === 'atm' ? 'text-emerald-300' : s.kind === 'inspection' ? 'text-rose-300' : 'text-accent';
  // Keep corner labels clear of the rounded inner corner.
  const pad = '0.6rem';
  const cornerPad: CSSProperties = !corner ? {}
    : sq === 40 ? { paddingRight: pad, paddingBottom: pad }
    : sq === 10 ? { paddingLeft: pad, paddingBottom: pad }
    : sq === 20 ? { paddingLeft: pad, paddingTop: pad }
    : { paddingRight: pad, paddingTop: pad };
  return (
    <div className={`${base} items-center justify-center gap-1 border border-white/[0.06] bg-[#141417] p-1`} style={{ ...style, ...cornerPad }}>
      <Icon className={`${corner ? 'size-10' : 'size-6'} ${tint}`} strokeWidth={auction ? 2.2 : 1.8} />
      <span className={`leading-tight text-balance text-white/70 ${corner ? 'text-base font-semibold' : 'text-[0.66rem]'}`}>
        {s.kind === 'rate' ? `${t.squares.rate} · ${state.rate * 10} %` : t.squares[s.kind]}
      </span>
    </div>
  );
}

/** The interest rate history as chart points (a flat line until it has changed). */
function ratePoints(rates: number[]): string {
  const list = rates.length > 1 ? rates : [rates[0] ?? 1, rates[0] ?? 1];
  return list.map((r, i) => `${((i / (list.length - 1)) * 400).toFixed(1)},${(182 - ((r - 1) / 5) * 150).toFixed(1)}`).join(' ');
}

/** Sidewalk, road with a dashed centre line, and the quiet middle with the interest rate chart. */
function Street({ rates }: { rates: number[] }) {
  const points = ratePoints(rates);
  return (
    <div className="absolute" style={{ inset: `-${PROTRUDE}rem` }}>
      <div
        className="absolute inset-0 rounded-[1.5rem] bg-[#45454d]"
        style={{ backgroundImage: 'repeating-linear-gradient(90deg, rgb(0 0 0 / 0.16) 0 1px, transparent 1px 1.35rem), repeating-linear-gradient(0deg, rgb(0 0 0 / 0.16) 0 1px, transparent 1px 1.35rem)' }}
      />
      <div className="absolute bg-[#202024] shadow-[inset_0_0_0_2px_rgb(255_255_255/0.1)]" style={{ inset: `${WALK}rem`, borderRadius: `${RADIUS}rem` }} />
      <div className="absolute border-2 border-dashed border-amber-300/45" style={{ inset: `${LANE - 0.0625}rem`, borderRadius: `${RADIUS - ROAD / 2}rem` }} />
      <div className="absolute overflow-hidden bg-[#121215] shadow-[0_0_0_3px_#55555e]" style={{ inset: `${INNER}rem`, borderRadius: `${RADIUS - ROAD}rem` }}>
        <svg viewBox="0 0 400 200" preserveAspectRatio="none" className="absolute inset-0 size-full opacity-[0.1]" aria-hidden>
          {Array.from({ length: 9 }, (_, i) => <line key={`h${i}`} x1="0" x2="400" y1={i * 25} y2={i * 25} stroke="#fff" strokeWidth="0.5" />)}
          {Array.from({ length: 17 }, (_, i) => <line key={`v${i}`} y1="0" y2="200" x1={i * 25} x2={i * 25} stroke="#fff" strokeWidth="0.5" />)}
          <polyline points={points} fill="none" stroke="#e9bd45" strokeWidth="3" strokeLinejoin="round" />
          <polygon points={`${points} 400,200 0,200`} fill="#e9bd45" opacity="0.35" />
        </svg>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgb(0_0_0/0.55))]" />
      </div>
    </div>
  );
}

/** Office blocks on the sidewalk next to built companies. */
function Offices({ state }: { state: WsPublicState }) {
  return (
    <>
      {COMPANIES.map((d, c) => {
        if (!state.built[c]) return null;
        const p = spot(d.sq, WALK / 2, WALK_CORNER);
        return (
          <div key={c} className="pointer-events-none absolute z-[5]" style={{ left: at(p.x), top: at(p.y) }}>
            <div className="animate-enter-scale -translate-x-1/2 -translate-y-1/2"><Office className="block h-[1.3rem] w-auto" /></div>
          </div>
        );
      })}
    </>
  );
}

function Pieces({ state, player }: { state: WsPublicState; player: Lookup }) {
  const targets = Object.fromEntries(state.order.filter((id) => state.players[id]).map((id) => [id, state.players[id].pos]));
  const pos = useWalk(targets);
  return (
    <>
      {state.order.map((id) => {
        const p = player(id);
        const sq = pos[id];
        if (!p || !sq) return null;
        const here = state.order.filter((o) => pos[o] === sq);
        const off = (here.indexOf(id) - (here.length - 1) / 2) * 2.1;
        const s = spot(sq, LANE, LANE_CORNER);
        const x: [number, number] = s.side === 'top' || s.side === 'bottom' ? [s.x[0], s.x[1] + off] : s.x;
        const y: [number, number] = s.side === 'left' || s.side === 'right' ? [s.y[0], s.y[1] + off] : s.y;
        const moving = sq !== targets[id];
        const color = playerColor(p.colorIdx);
        const car = state.players[id].car;
        const current = state.current === id;
        return (
          <div key={id} className="absolute z-10 transition-[left,top] ease-linear" style={{ left: at(x), top: at(y), transitionDuration: `${STEP_MS}ms` }}>
            <div className={`flex -translate-x-1/2 -translate-y-[62%] flex-col items-center transition-transform duration-500 ${current ? 'scale-[1.18]' : ''} ${p.connected ? '' : 'opacity-50'}`}>
              <span
                className="grid size-[1.1rem] place-items-center rounded-full border border-white text-[0.6rem] leading-none font-bold text-ink"
                style={{ backgroundColor: color, boxShadow: current ? `0 0 0.7rem ${color}` : undefined }}
              >
                {p.name.slice(0, 1).toUpperCase()}
              </span>
              <div style={{ height: car === 'sport' ? '1.45rem' : car ? '1.6rem' : '2.2rem' }}>
                <div className="h-full" style={{ transform: s.side === 'bottom' || s.side === 'left' ? 'scaleX(-1)' : undefined, filter: current ? `drop-shadow(0 0 0.35rem ${color})` : undefined }}>
                  {car === 'sport' ? <SportCar color={color} driving={moving} /> : car === 'scrap' ? <ScrapCar color={color} driving={moving} /> : <Walker color={color} walking={moving} />}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
}

// ---------- centre ----------

function RateBar({ rate, t }: { rate: number; t: Texts }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-base whitespace-nowrap text-white/55">{t.rate}</span>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5, 6].map((r) => (
          <span
            key={r}
            className={`grid h-7 w-11 place-items-center rounded-lg text-xs font-semibold tabular-nums transition-all duration-500 ${r === rate ? 'scale-110 bg-accent text-ink' : 'bg-white/[0.05] text-white/40'}`}
          >
            {r * 10}%
          </span>
        ))}
      </div>
    </div>
  );
}

function Certificate({ state, sq, player, t }: { state: WsPublicState; sq: number; player: Lookup; t: Texts }) {
  const s = square(sq);
  if (s.kind === 'company') {
    const d = COMPANIES[s.c];
    const look = GROUP_LOOK[d.group];
    const owner = player(state.owner[s.c]);
    const full = fullStreet(state.owner, s.c);
    const rows: [string, string][] = [
      [t.price, t.money(d.price)],
      [t.rent, t.money(d.rent)],
      [t.rentBuilt, t.money(d.rentBuilt)],
      [t.buildCost, t.money(d.build)],
    ];
    return (
      <div className="animate-enter-scale w-[27rem] shrink-0 overflow-hidden rounded-2xl bg-[#f4efe3] text-ink shadow-[0_1.5rem_3rem_rgb(0_0_0/0.5)]">
        <div className="flex items-center gap-3 px-5 py-2.5" style={{ backgroundColor: look.color }}>
          <look.Icon className="size-8" strokeWidth={2} />
          <div className="text-left leading-tight">
            <div className="text-3xl font-bold">{d.name}</div>
            <div className="text-sm font-semibold tracking-wider uppercase opacity-70">{t.groups[d.group]} · {groupCompanies(d.group).length}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 px-5 py-2.5 text-left text-lg">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-2 whitespace-nowrap"><span className="text-ink/55">{k}</span><span className="font-semibold tabular-nums">{v}</span></div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-ink/10 px-5 py-2 text-base">
          <span className="text-ink/60">{full ? <b className="text-rose-700">{t.fullStreet}</b> : t.dividendX(t.money(d.div))}</span>
          {owner ? <span className="font-semibold" style={{ color: playerColor(owner.colorIdx) }}>{owner.name}</span> : <span className="font-semibold text-emerald-700">{t.unowned}</span>}
        </div>
      </div>
    );
  }
  if (s.kind === 'bank') {
    const bank = BANKS[s.b];
    const sold = Object.values(state.funds[s.b]).reduce((a, b) => a + b, 0);
    return (
      <div className="animate-enter-scale w-[25rem] shrink-0 overflow-hidden rounded-2xl bg-[#f4efe3] text-ink shadow-[0_1.5rem_3rem_rgb(0_0_0/0.5)]">
        <div className="flex items-center gap-3 bg-ink px-5 py-2.5 text-white">
          <Flag bank={s.b} className="h-7 w-[2.625rem]" />
          <div className="text-3xl font-bold">{t.bank(s.b)}</div>
        </div>
        <div className="grid grid-cols-3 gap-2 px-4 py-2.5">
          {bank.shares.map((sh, i) => {
            const o = player(state.shares[s.b][i]);
            return (
              <div key={i} className="rounded-xl border px-2 py-1 text-left leading-tight" style={{ borderColor: o ? playerColor(o.colorIdx) : 'rgb(0 0 0 / 0.1)', backgroundColor: o ? `color-mix(in srgb, ${playerColor(o.colorIdx)} 25%, transparent)` : undefined }}>
                <div className="flex items-center gap-1.5 text-sm font-bold"><Die value={i + 1} className="text-base shadow-none ring-1 ring-ink/20" /> {t.money(sh.price)}</div>
                <div className="text-xs text-ink/60 tabular-nums">× {t.money(sh.mult)}</div>
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between border-t border-ink/10 px-5 py-2 text-base">
          <span><span className="text-ink/55">{t.fund}</span> <b className="tabular-nums">{t.money(bank.fund.price)}</b> → <b className="tabular-nums">{t.money(bank.fund.div)}</b></span>
          <span className="text-ink/60">{t.fundsLeft(FUNDS_PER_BANK - sold)}</span>
        </div>
      </div>
    );
  }
  return null;
}

function BidClock({ deadline, limit, tvNow }: { deadline: number; limit: number; tvNow: () => number }) {
  const now = useNow(100, tvNow);
  const left = Math.max(0, deadline - now);
  const frac = limit > 0 ? Math.min(1, left / limit) : 0;
  const low = frac < 0.34;
  return (
    <div className="flex w-full items-center gap-3">
      <Timer className={`size-7 shrink-0 ${low ? 'animate-pulse text-rose-400' : 'text-white/60'}`} />
      <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/10">
        <div className={`h-full rounded-full ${low ? 'bg-rose-500' : 'bg-accent'}`} style={{ width: `${frac * 100}%` }} />
      </div>
      <span className={`w-10 text-right text-2xl font-semibold tabular-nums ${low ? 'text-rose-300' : ''}`}>{Math.ceil(left / 1000)}</span>
    </div>
  );
}

function AuctionPanel({ state, player, t, tvNow }: { state: WsPublicState; player: Lookup; t: Texts; tvNow: () => number }) {
  const a = state.auction!;
  const leader = player(a.leader);
  const bidder = player(a.bidders[a.at]);
  return (
    <div className="flex items-center gap-8">
      <Certificate state={state} sq={COMPANIES[a.company].sq} player={player} t={t} />
      <div className="flex w-[20rem] flex-col items-start gap-2.5 text-left">
        <div className="flex items-center gap-2 text-2xl font-semibold text-rose-400"><Gavel className="size-7" /> {t.squares.auction}</div>
        <div className="text-lg text-white/55">{t.highBid}</div>
        <div key={a.high} className="animate-bump text-6xl font-semibold tabular-nums">{a.high ? t.money(a.high) : '—'}</div>
        {leader ? <PlayerChip player={leader} size="lg" /> : <span className="text-xl text-white/45">{t.noBids}</span>}
        {state.step === 'auction' && bidder && (
          <>
            <div className="text-xl text-white/70">{t.waitingBid(bidder.name)}</div>
            <BidClock key={`${a.at}-${a.deadline}`} deadline={a.deadline} limit={a.limit} tvNow={tvNow} />
          </>
        )}
      </div>
    </div>
  );
}

function Centre({ state, player, t, tvNow }: { state: WsPublicState; player: Lookup; t: Texts; tvNow: () => number }) {
  const cur = player(state.current);
  const p = state.current ? state.players[state.current] : null;
  const mod = state.mod;
  const status = state.step === 'roll' && state.pending ? t.rollFor[state.pending.kind] : t.status[state.step];
  return (
    <div className="absolute flex flex-col items-center gap-3 px-6 py-4" style={{ inset: `${INNER - PROTRUDE}rem` }}>
      <div className="flex w-full items-center justify-between">
        <div className="flex items-center gap-3 text-xl whitespace-nowrap text-white/70">
          <TrendingUp className="size-7 text-accent" strokeWidth={1.75} />
          <span className="font-semibold">{t.title}</span>
          <span className="text-white/40">· {t.round(state.round)}</span>
        </div>
        <RateBar rate={state.rate} t={t} />
      </div>
      {cur && (
        <div key={cur.id} className="animate-enter flex items-center gap-4 rounded-full border border-white/10 bg-zinc-900 py-1.5 pr-6 pl-1.5 shadow-[0_0.75rem_2rem_rgb(0_0_0/0.5)]">
          <PlayerChip player={cur} size="lg" />
          <span key={status} className={`animate-enter text-2xl ${state.step === 'roll' ? 'font-semibold text-accent' : 'text-white/75'}`}>{status}</span>
        </div>
      )}
      <div className="flex min-h-0 flex-1 items-center justify-center gap-6">
        {state.auction ? <AuctionPanel state={state} player={player} t={t} tvNow={tvNow} />
          : p && <Certificate key={p.pos} state={state} sq={p.pos} player={player} t={t} />}
        {mod && !state.auction && (
          <div key={mod.card} className="animate-enter-scale w-[16rem] shrink-0 rotate-1 rounded-2xl bg-[#f4efe3] px-4 py-3 text-left text-ink shadow-[0_1rem_2rem_rgb(0_0_0/0.4)]">
            <div className="text-xs font-bold tracking-[0.2em] text-sky-700 uppercase">{t.activeNews}</div>
            <div className="font-serif text-xl leading-tight font-bold">{t.cards[mod.card]?.title}</div>
            <div className="text-sm leading-snug text-ink/70">{t.cards[mod.card]?.body}</div>
          </div>
        )}
      </div>
    </div>
  );
}

function Board({ state, player, t, tvNow }: { state: WsPublicState; player: Lookup; t: Texts; tvNow: () => number }) {
  return (
    <div className="grid size-full" style={{ gridTemplateColumns: COLS, gridTemplateRows: ROWS, gap: `${GAP}rem` }}>
      {Array.from({ length: SQUARES }, (_, i) => <Cell key={i} sq={i + 1} state={state} player={player} t={t} />)}
      <div className="relative min-h-0 min-w-0" style={{ gridArea: '2 / 2 / 11 / 11' }}>
        <Street rates={state.rates} />
        <Centre state={state} player={player} t={t} tvNow={tvNow} />
        <Offices state={state} />
        <Pieces state={state} player={player} />
      </div>
    </div>
  );
}

// ---------- overlays ----------

const centreOf = (r: DOMRect) => [r.left + r.width / 2, r.top + r.height / 2] as const;
const flyAt = (x: number, y: number, s: number) => `translate(calc(-50% + ${x.toFixed(0)}px), calc(-50% + ${y.toFixed(0)}px)) scale(${s})`;

function Pill({ party, player, t, side }: { party: string; player: Lookup; t: Texts; side: 'from' | 'to' }) {
  const p = party === BANK || party === ALL ? undefined : player(party);
  const color = p ? playerColor(p.colorIdx) : '#e9bd45';
  const Icon = party === BANK ? Landmark : party === ALL ? Users : null;
  return (
    <div data-side={side} className="flex items-center gap-4 rounded-full border bg-zinc-900 py-3 pr-8 pl-5" style={{ borderColor: `${color}90` }}>
      {Icon ? <Icon className="size-8 text-accent" /> : <span className="size-6 rounded-full" style={{ backgroundColor: color, boxShadow: `0 0 1.25rem ${color}` }} />}
      <span className="text-4xl font-semibold tracking-tight whitespace-nowrap">{party === BANK ? t.bankName : party === ALL ? t.everyone : (p?.name ?? '?')}</span>
    </div>
  );
}

const coinCount = (amount: number) => Math.max(2, Math.min(7, Math.round(Math.log2(Math.max(1, amount / 5_000))) + 2));

/** Names on both sides with coins flying from the payer to the receiver, and a sentence of what happened. */
function EventOverlay({ entries, flow, ms, player, t }: { entries: LogEntry[]; flow: Flow | null; ms: number; player: Lookup; t: Texts }) {
  const stage = useRef<HTMLDivElement>(null);
  const name = (id: string | undefined) => player(id)?.name ?? '?';
  const lines = entries.map((e) => logText(t, e, name));
  const tone = logTone(entries[0]);
  const paths = flow ? flow.from.flatMap((_, f) => flow.to.map((__, to) => [f, to] as const)) : [];
  const per = coinCount(flow?.amount ?? 0);
  const e0 = entries[0];
  const auction = e0.kind === 'auction' || e0.kind === 'auctionNone' || e0.kind === 'auctionKeep' || e0.kind === 'auctionWin' || e0.kind === 'bluff';

  useEffect(() => {
    if (!flow) return;
    let anims: Animation[] = [];
    const timer = window.setTimeout(() => {
      const root = stage.current;
      if (!root) return;
      const froms = [...root.querySelectorAll<HTMLElement>('[data-side="from"]')].map((el) => centreOf(el.getBoundingClientRect()));
      const tos = [...root.querySelectorAll<HTMLElement>('[data-side="to"]')].map((el) => centreOf(el.getBoundingClientRect()));
      const coins = [...root.querySelectorAll<HTMLElement>('[data-coin]')];
      if (!froms.length || !tos.length) return;
      playSound('coins');
      anims = coins.map((el) => {
        const [x0, y0] = froms[Number(el.dataset.f)] ?? froms[0];
        const [x1, y1] = tos[Number(el.dataset.t)] ?? tos[0];
        const arc = -90 - Number(el.dataset.i) * 6;
        return el.animate(
          [
            { transform: flyAt(x0, y0, 0.3), opacity: 0 },
            { transform: flyAt(x0 + (x1 - x0) * 0.15, y0 + arc * 0.6, 1.1), opacity: 1, offset: 0.2 },
            { transform: flyAt((x0 + x1) / 2, (y0 + y1) / 2 + arc, 1.05), opacity: 1, offset: 0.55 },
            { transform: flyAt(x1, y1, 0.45), opacity: 0 },
          ],
          { duration: 1100, delay: Number(el.dataset.i) * 120 + Number(el.dataset.p) * 60, easing: 'cubic-bezier(0.45, 0, 0.55, 1)', fill: 'both' },
        );
      });
    }, Math.min(600, ms * 0.18));
    return () => {
      anims.forEach((a) => a.cancel());
      clearTimeout(timer);
    };
  }, [flow, ms]);

  return (
    <div ref={stage} className="el-overlay fixed inset-0 z-30 grid place-items-center bg-black/[0.88]" style={{ animationDuration: `${ms}ms` }}>
      <div className="flex max-w-[86vw] flex-col items-center gap-8">
        {flow ? (
          <>
            <div className="el-sum text-7xl font-semibold tracking-tight text-[#f6dd8b] tabular-nums" style={{ animationDelay: '0.2s' }}>{t.money(flow.amount)}</div>
            <div className="flex items-center gap-[16vw]">
              <div className="el-slide flex flex-col items-end gap-3" style={{ ['--from' as string]: '-30vw' }}>
                {flow.from.map((p, i) => <Pill key={`${p}${i}`} party={p} player={player} t={t} side="from" />)}
              </div>
              <div className="el-slide flex flex-col items-start gap-3" style={{ ['--from' as string]: '30vw', animationDelay: '60ms' }}>
                {flow.to.map((p, i) => <Pill key={`${p}${i}`} party={p} player={player} t={t} side="to" />)}
              </div>
            </div>
          </>
        ) : (
          <div className="el-slide flex items-center gap-5" style={{ ['--from' as string]: '0' }}>
            {auction && <Gavel className="size-14 text-rose-400" />}
            <Pill party={e0.by} player={player} t={t} side="from" />
          </div>
        )}
        <div className={`el-sum flex flex-col items-center gap-1 text-center text-4xl leading-snug font-medium text-balance ${tone === 'good' ? 'text-emerald-200' : tone === 'bad' ? 'text-rose-200' : 'text-white/90'}`} style={{ animationDelay: '0.35s' }}>
          {lines.map((l, i) => <div key={i}>{l}</div>)}
        </div>
      </div>
      {paths.flatMap(([f, to], p) => Array.from({ length: per }, (_, i) => (
        <div
          key={`${p}-${i}`} data-coin data-f={f} data-t={to} data-i={i} data-p={p}
          className="pointer-events-none fixed top-0 left-0 grid size-14 place-items-center rounded-full border-[3px] border-[#a87b16] bg-[radial-gradient(circle_at_35%_30%,#fff3b0,#e9bd45_55%,#b8860b)] text-2xl font-black text-[#7a5408] opacity-0 shadow-[0_0.6rem_1.5rem_rgb(0_0_0/0.5)]"
        >
          ¤
        </div>
      )))}
    </div>
  );
}

function DiceOverlay({ e, state, ms, player, t }: { e: LogEntry; state: WsPublicState; ms: number; player: Lookup; t: Texts }) {
  const by = player(e.by);
  const values = e.dice ?? [];
  const sum = values.reduce((a, b) => a + b, 0);
  const kind = e.roll ?? 'move';
  const froms = values.length === 1 ? ['0vw'] : ['-30vw', '30vw'];
  const landing = state.players[e.by]?.pos;
  let caption: string | null = null;
  if (kind === 'move') caption = landing ? `${sum} → ${squareName(t, landing)}` : String(sum);
  else if (kind === 'rate') caption = t.rateTo(sum * 10);
  else if (values.length > 1) caption = String(sum);
  return (
    <div className="el-overlay fixed inset-0 z-30 grid place-items-center bg-black/[0.88]" style={{ animationDuration: `${ms}ms` }}>
      <div className="flex flex-col items-center gap-8">
        <div className="animate-enter flex items-center gap-5">
          {by && <PlayerChip player={by} size="lg" />}
          {kind !== 'move' && <span className="text-4xl font-semibold text-accent">{t.rollFor[kind]}</span>}
        </div>
        <div className="flex gap-10 text-[10rem]">
          {values.map((v, i) => (
            <div key={i} className="el-tumble drop-shadow-[0_2rem_2rem_rgb(0_0_0/0.5)]" style={{ ['--from' as string]: froms[i], animationDelay: `${i * 80}ms` }}>
              <Die value={v} />
            </div>
          ))}
        </div>
        {caption && <div className="el-sum text-5xl font-semibold tracking-tight">{caption}</div>}
      </div>
    </div>
  );
}

function CardOverlay({ e, ms, player, t }: { e: LogEntry; ms: number; player: Lookup; t: Texts }) {
  const deck = e.deck ?? 'news';
  const look = DECK_LOOK[deck];
  const text = e.card ? t.cards[e.card] : undefined;
  const by = player(e.by);
  return (
    <div className="el-overlay fixed inset-0 z-30 grid place-items-center bg-black/[0.88]" style={{ animationDuration: `${ms}ms` }}>
      <div className="flex flex-col items-center gap-6">
        {by && <div className="animate-enter"><PlayerChip player={by} size="lg" /></div>}
        <div className="sf-paper relative flex w-[50rem] flex-col items-center gap-4 overflow-hidden rounded-[1.75rem] bg-[#f4efe3] pb-8 text-ink shadow-[0_2rem_5rem_rgb(0_0_0/0.6)]" style={{ animationDelay: '150ms' }}>
          <div className="flex w-full items-center justify-center gap-3 py-3 text-xl font-bold tracking-[0.2em] text-white uppercase" style={{ backgroundColor: look.color }}>
            <look.Icon className="size-7" /> {t.decks[deck]}
          </div>
          <div className="px-10 font-serif text-6xl leading-tight font-bold text-balance">{text?.title}</div>
          <div className="px-10 text-3xl text-ink/70 text-balance">{text?.body}</div>
          {e.kind === 'insured' && (
            <div className="sf-pop absolute top-20 right-6 flex rotate-12 items-center gap-2 rounded-xl border-4 border-emerald-600 px-4 py-1 text-3xl font-black text-emerald-600 uppercase" style={{ animationDelay: '1200ms' }}>
              <ShieldCheck className="size-8" /> {t.insured}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- screens ----------

function Setup({ state, lobby, player, t }: { state: WsPublicState; lobby: LobbyState; player: Lookup; t: Texts }) {
  const vip = lobby.players.find((p) => p.isVip);
  const enough = lobby.players.length >= MIN_PLAYERS;
  const s = state.settings;
  return (
    <div className="flex flex-1 items-center justify-center gap-16 px-12">
      <div className="grid w-[40rem] shrink-0 grid-cols-2 gap-3">
        {GROUPS.map((g, i) => {
          const look = GROUP_LOOK[g];
          return (
            <div key={g} className="animate-enter-scale flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-zinc-900/85 p-3 text-left" style={{ animationDelay: `${i * 70}ms` }}>
              <span className="grid size-12 shrink-0 place-items-center rounded-xl text-ink" style={{ backgroundColor: look.color }}><look.Icon className="size-7" /></span>
              <div className="min-w-0">
                <div className="text-xl font-semibold">{t.groups[g]}</div>
                <div className="truncate text-sm text-white/50">{groupCompanies(g).map((c) => COMPANIES[c].name).join(' · ')}</div>
              </div>
            </div>
          );
        })}
        <div className="animate-enter col-span-2 flex items-center justify-center gap-3 pt-2" style={{ animationDelay: '450ms' }}>
          {BANKS.map((_, b) => <Flag key={b} bank={b} className="h-8 w-12" />)}
        </div>
      </div>
      <div className="flex max-w-2xl flex-col gap-6 text-left">
        <div className="flex items-center gap-3 text-4xl font-semibold"><TrendingUp className="size-10 text-accent" /> {t.title}</div>
        <p className="animate-enter text-3xl leading-snug font-medium text-white/85 text-balance">{t.howTo}</p>
        <div key={JSON.stringify(s)} className="animate-enter rounded-2xl border border-accent/25 bg-accent/[0.07] px-5 py-3 text-2xl text-accent-soft">
          {t.howWin(t.money(s.target), t.money(s.groupTarget))}
        </div>
        <div className="flex flex-wrap gap-2.5">
          {lobby.players.map((p, i) => (
            <div key={p.id} className="animate-enter-scale" style={{ animationDelay: `${i * 50}ms` }}>
              <PlayerChip player={p} size="lg" />
            </div>
          ))}
        </div>
        <div className="animate-breathe text-2xl text-white/55">
          {enough ? t.vipStarts(player(vip?.id)?.name ?? 'VIP') : t.needPlayers(MIN_PLAYERS)}
        </div>
      </div>
    </div>
  );
}

function Claim({ state, player, t }: { state: WsPublicState; player: Lookup; t: Texts }) {
  const seats = state.claim ?? [];
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-10 px-12">
      <div className="flex items-center gap-3 text-4xl font-semibold"><TrendingUp className="size-10 text-accent" /> {t.title}</div>
      <div className="animate-breathe text-3xl text-white/70">{t.claimTv}</div>
      <div className="flex max-w-5xl flex-wrap justify-center gap-4">
        {seats.map((s, i) => {
          const color = playerColor(s.colorIdx);
          const who = player(s.playerId);
          return (
            <div
              key={i}
              className={`animate-enter-scale flex min-w-[15rem] flex-col items-start gap-1 rounded-2xl border-2 px-6 py-4 text-left transition-colors duration-500 ${who ? 'bg-zinc-900/90' : 'bg-zinc-900/50'}`}
              style={{ borderColor: who ? color : 'rgb(255 255 255 / 0.1)', animationDelay: `${i * 60}ms` }}
            >
              <div className="flex items-center gap-3 text-3xl font-semibold"><span className="size-5 rounded-full" style={{ backgroundColor: color }} />{s.name}</div>
              <div className={`text-xl ${who ? 'text-white/80' : 'text-white/35'}`}>{who ? `→ ${who.name}` : '…'}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function GameOver({ state, player, t }: { state: WsPublicState; player: Lookup; t: Texts }) {
  const ranked = state.results ?? [];
  const winner = player(state.winners[0]);
  const vip = ranked.map((id) => player(id)).find((p) => p?.isVip);
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6">
      <div className="cc-win grid size-28 place-items-center rounded-full border border-accent/40 bg-accent/10 text-accent shadow-[0_0_80px_-10px_var(--color-accent)]">
        <Trophy className="size-16" strokeWidth={1.5} />
      </div>
      {winner && <div className="animate-enter text-6xl font-semibold tracking-tight">{t.winnerIs(winner.name)}</div>}
      <div className="flex flex-col gap-2.5">
        {ranked.map((id, i) => {
          const p = player(id);
          if (!p) return null;
          return (
            <div key={id} className="animate-slide-in flex w-[44rem] items-center gap-4 rounded-2xl border border-white/[0.08] bg-zinc-900/85 px-5 py-2" style={{ animationDelay: `${300 + i * 90}ms` }}>
              <span className="w-8 text-2xl font-semibold text-white/40 tabular-nums">{i + 1}</span>
              {state.winners.includes(id) ? <Crown className="size-6 text-accent" /> : <Medal className="size-6 text-white/30" />}
              <PlayerChip player={p} size="lg" />
            </div>
          );
        })}
      </div>
      <div className="text-xl text-white/45">{t.vipPlayAgain(vip?.name ?? 'VIP')}</div>
    </div>
  );
}

export default function StockFeverTV({ state, lobby, tvNow }: TVGameProps<WsPublicState>) {
  const t = useT(STRINGS);
  const { shown, item } = useStaged(state);
  const player: Lookup = (id) => lobby.players.find((p) => p.id === id);
  const turnOf = useRef(shown.current);
  const curId = shown.current;
  const phase = shown.phase;
  useEffect(() => {
    if (phase === 'play' && curId && turnOf.current && curId !== turnOf.current) playSound('turn');
    turnOf.current = curId;
  }, [curId, phase]);

  if (shown.phase === 'setup') {
    return <div className="flex h-full flex-col overflow-hidden py-10 text-center"><Setup state={shown} lobby={lobby} player={player} t={t} /></div>;
  }
  if (shown.phase === 'claim') {
    return <div className="flex h-full flex-col overflow-hidden py-10 text-center"><Claim state={shown} player={player} t={t} /></div>;
  }
  if (shown.phase === 'gameOver') {
    return <div className="flex h-full flex-col overflow-hidden py-10 text-center"><GameOver state={shown} player={player} t={t} /></div>;
  }
  const it = item?.it;
  return (
    <div className="h-full overflow-hidden p-3 text-center">
      <Board state={shown} player={player} t={t} tvNow={tvNow} />
      {it?.kind === 'dice' && <DiceOverlay key={it.e.seq} e={it.e} state={it.state} ms={item!.ms} player={player} t={t} />}
      {it?.kind === 'card' && <CardOverlay key={it.e.seq} e={it.e} ms={item!.ms} player={player} t={t} />}
      {it?.kind === 'event' && <EventOverlay key={it.entries[0].seq} entries={it.entries} flow={it.flow} ms={item!.ms} player={player} t={t} />}
    </div>
  );
}
