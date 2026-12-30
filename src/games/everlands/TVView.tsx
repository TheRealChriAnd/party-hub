import { ArrowLeftRight, Route, Sparkles, Swords, TreePalm, Trophy } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '../../core/i18n';
import { audio, playSound } from '../../core/sound';
import { PlayerChip } from '../../core/ui';
import type { TVGameProps } from '../types';
import { Board, type BoardProps } from './Board';
import { FEATURES } from './features';
import { Soundscape } from './music';
import { RESOURCE_COLORS, ResourceIcon } from './icons';
import { CARDS, DEFAULT_SOUND, MAX_PLAYERS, MIN_PLAYERS, RESOURCES, TERRAIN_RESOURCE, geometryFor, handTotal, tileGives, type Card, type ElPublicState, type Hand, type LogEntry } from './rules';
import { Cards, Die, promptFor, seatNames, useLater } from './shared';
import { STRINGS } from './strings';

/** How long the dice overlay covers the board. */
const ROLL_MS = 2400;
const FLIGHT_MS = 1300;

const centre = (r: DOMRect) => [r.left + r.width / 2, r.top + r.height / 2] as const;
const flyAt = (x: number, y: number, s: number) => `translate(calc(-50% + ${x.toFixed(0)}px), calc(-50% + ${y.toFixed(0)}px)) scale(${s})`;

type Fx = NonNullable<BoardProps['fx']>;
/** A resource card, a victory point star or a face-down development card. */
type FlightLook = { kind: 'card'; resource: Card } | { kind: 'vp' } | { kind: 'dev' };
interface Flight {
  id: number;
  seat: number;
  delay: number;
  /** CSS selector of where it starts, or 'centre' of the screen. */
  from: string;
  look: FlightLook;
  /** Bandit/pirate selector: the card heads for the player, then turns back into it. */
  thief?: string;
}
/** Seats lighting up while things fly to them; `vp` payouts count stars instead of cards. */
interface Payout { seq: number; gains: Record<number, number>; landed: Record<number, number>; vp?: boolean }

const hexSel = (h: number) => `[data-hex="${h}"]`;
const cardLook = (resource: Card): FlightLook => ({ kind: 'card', resource });
const THIEF_MS = 2000;
const VP_MS = 1500;

function screenPos(sel: string): { x: number; y: number } | null {
  if (sel === 'centre') return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const el = document.querySelector(sel);
  if (!el) return null;
  const [x, y] = centre(el.getBoundingClientRect());
  return { x, y };
}

/** Delay each flight a little after the previous one, starting at `start`. */
const stagger = (list: Flight[], start = 0, gap = 120) => list.map((f, i) => ({ ...f, delay: start + i * gap }));

let flightIds = 0;

/** Which tiles each gained card came from, so it can fly from there to the player's name. */
function planFlights(state: ElPublicState, gains: Record<number, Partial<Hand>>, sum: number | null): Flight[] {
  const geo = geometryFor(state.tiles);
  const flights: Flight[] = [];
  for (const [key, hand] of Object.entries(gains)) {
    const seat = Number(key);
    for (const resource of CARDS) {
      const count = hand[resource] ?? 0;
      if (!count) continue;
      const fish = resource === 'fish';
      const sources = state.tiles.flatMap((t, h) =>
        tileGives(t, resource)
        && (sum === null || (fish ? h !== state.pirate : t.number === sum && h !== state.robber))
        && geo.hexCorners[h].some((v) => state.buildings[v]?.seat === seat)
          ? [h]
          : [],
      );
      if (!sources.length) continue;
      for (let i = 0; i < count; i++) flights.push({ id: ++flightIds, from: hexSel(sources[i % sources.length]), seat, look: cardLook(resource), delay: 0 });
    }
  }
  return stagger(flights);
}

/** Every card in `hand`, flying from one of `hexes` (round robin) to `seat`. */
function cardsFrom(hexes: number[], seat: number, hand: Partial<Hand>, extra: Partial<Flight> = {}): Flight[] {
  if (!hexes.length) return [];
  return CARDS.flatMap((resource) =>
    Array.from({ length: hand[resource] ?? 0 }, (_, i) => ({ id: ++flightIds, from: hexSel(hexes[i % hexes.length]), seat, look: cardLook(resource), delay: 0, ...extra })),
  );
}

const spin = (x: number, y: number, s: number, deg: number) => `${flyAt(x, y, s)} rotateY(${deg}deg)`;
const turn = (x: number, y: number, s: number, deg: number) => `${flyAt(x, y, s)} rotate(${deg}deg)`;

function flightFrames(look: FlightLook, dx: number, dy: number, thief: { x: number; y: number } | null): [Keyframe[], number] {
  if (thief) {
    // Off towards the owner, a nervous wobble, then whisked back into the bandit/pirate.
    return [[
      { transform: turn(0, 0, 0.3, 0), opacity: 0 },
      { transform: turn(0, -50, 1.25, 0), opacity: 1, offset: 0.14 },
      { transform: turn(dx * 0.3, dy * 0.3 - 70, 1.05, 0), opacity: 1, offset: 0.4 },
      { transform: turn(dx * 0.32, dy * 0.32 - 74, 1.05, -16), opacity: 1, offset: 0.48 },
      { transform: turn(dx * 0.31, dy * 0.31 - 70, 1.05, 14), opacity: 1, offset: 0.55 },
      { transform: turn(dx * 0.31, dy * 0.31 - 70, 1, 0), opacity: 1, offset: 0.6 },
      { transform: turn(thief.x, thief.y - 10, 0.15, 340), opacity: 0.3 },
    ], THIEF_MS];
  }
  if (look.kind === 'vp') {
    return [[
      { transform: flyAt(0, 0, 0.2), opacity: 0 },
      { transform: flyAt(0, -70, 1.6), opacity: 1, offset: 0.3 },
      { transform: flyAt(0, -80, 1.4), opacity: 1, offset: 0.42 },
      { transform: flyAt(dx * 0.5, dy * 0.5 - 90, 1.1), opacity: 1, offset: 0.72 },
      { transform: flyAt(dx, dy, 0.5), opacity: 0.8 },
    ], VP_MS];
  }
  if (look.kind === 'dev') {
    // Drawn from the deck in the middle: grows while flipping twice, then heads to the buyer.
    return [[
      { transform: spin(0, 120, 0.3, 0), opacity: 0 },
      { transform: spin(0, 0, 1.9, 360), opacity: 1, offset: 0.3 },
      { transform: spin(0, -10, 1.9, 360), opacity: 1, offset: 0.55 },
      { transform: spin(dx * 0.5, dy * 0.5 - 60, 1.2, 540), opacity: 1, offset: 0.8 },
      { transform: spin(dx, dy, 0.4, 720), opacity: 0.8 },
    ], 2300];
  }
  return [[
    { transform: flyAt(0, 0, 0.3), opacity: 0 },
    { transform: flyAt(0, -50, 1.3), opacity: 1, offset: 0.22 },
    { transform: flyAt(dx * 0.45, dy * 0.45 - 70, 1.05), opacity: 1, offset: 0.6 },
    { transform: flyAt(dx, dy, 0.45), opacity: 0.7 },
  ], FLIGHT_MS];
}

function FlyingCard({ flight, onLand }: { flight: Flight; onLand(f: Flight): void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const from = screenPos(flight.from);
    const chip = document.querySelector(`[data-seat-chip="${flight.seat}"]`)?.getBoundingClientRect();
    const thief = flight.thief ? screenPos(flight.thief) : null;
    if (!el || !from || (flight.thief ? !thief : !chip)) {
      onLand(flight);
      return;
    }
    // A stolen card without the names on screen just heads upwards before turning back.
    const [cx, cy] = chip ? centre(chip) : [from.x, from.y - 320];
    el.style.left = `${from.x}px`;
    el.style.top = `${from.y}px`;
    const [frames, duration] = flightFrames(flight.look, cx - from.x, cy - from.y, thief && { x: thief.x - from.x, y: thief.y - from.y });
    const anim = el.animate(frames, { duration, delay: flight.delay, easing: 'cubic-bezier(0.45, 0, 0.55, 1)', fill: 'both' });
    anim.onfinish = () => onLand(flight);
    return () => anim.cancel();
  }, [flight, onLand]);
  const { look } = flight;
  if (look.kind === 'vp') {
    return (
      <div ref={ref} className="pointer-events-none fixed z-30 grid size-16 place-items-center rounded-full border-2 border-amber-100 bg-gradient-to-b from-amber-200 to-amber-500 opacity-0 shadow-[0_0_2.5rem_rgb(251_191_36/0.8)]">
        <Trophy className="size-8 text-amber-900" strokeWidth={2.2} />
      </div>
    );
  }
  if (look.kind === 'dev') {
    return (
      <div ref={ref} className="pointer-events-none fixed z-30 grid h-28 w-20 place-items-center rounded-2xl border-2 border-violet-200/70 bg-gradient-to-br from-violet-600 to-indigo-950 opacity-0 shadow-[0_1rem_2.5rem_rgb(0_0_0/0.55)] [transform-style:preserve-3d]">
        <div className="absolute inset-1.5 rounded-xl border border-violet-200/30" />
        <Sparkles className="size-9 text-violet-100" strokeWidth={1.6} />
      </div>
    );
  }
  return (
    <div
      ref={ref}
      className="pointer-events-none fixed z-30 grid size-20 place-items-center rounded-3xl border-2 bg-[#fbf7ee] opacity-0 shadow-[0_1rem_2.5rem_rgb(0_0_0/0.5)]"
      style={{ borderColor: RESOURCE_COLORS[look.resource] }}
    >
      <ResourceIcon resource={look.resource} className="size-14" />
    </div>
  );
}

function DiceOverlay({ values }: { values: [number, number] }) {
  const t = useT(STRINGS);
  const sum = values[0] + values[1];
  return (
    <div className="el-overlay fixed inset-0 z-20 grid place-items-center bg-black/50 backdrop-blur-md">
      <div className="flex flex-col items-center gap-8">
        <div className="flex gap-10">
          <div className="el-tumble drop-shadow-[0_2rem_2rem_rgb(0_0_0/0.5)]" style={{ ['--from' as string]: '-40vw' }}>
            <Die value={values[0]} className="size-44" />
          </div>
          <div className="el-tumble drop-shadow-[0_2rem_2rem_rgb(0_0_0/0.5)]" style={{ ['--from' as string]: '40vw', animationDelay: '90ms' }}>
            <Die value={values[1]} className="size-44" red />
          </div>
        </div>
        <div className={`el-sum text-9xl font-semibold tabular-nums tracking-tight ${sum === 7 ? 'text-bad' : 'text-white'}`}>{sum}</div>
        {sum === 7 && <div className="el-sum text-4xl font-medium text-rose-200">{t.banditStrikes}</div>}
      </div>
    </div>
  );
}

const ACHIEVE_MS = 3400;
/** Pause after the move that earned it, so the build animation is seen first. */
const ACHIEVE_DELAY_MS = 900;
type AchieveKind = 'longest' | 'army' | 'island';
interface Achievement { seq: number; seat: number; kind: AchieveKind }
const ACHIEVE_ICONS = { longest: Route, army: Swords, island: TreePalm };

/** A medal for the longest route, largest army or a new island, with the player's name. */
function AchievementOverlay({ show, name, color }: { show: Achievement; name: string; color: string }) {
  const t = useT(STRINGS);
  const Icon = ACHIEVE_ICONS[show.kind];
  const title = show.kind === 'longest' ? t.longestRoute : show.kind === 'army' ? t.largestArmy : t.newIsland;
  useEffect(() => playSound('fanfare'), []);
  return (
    <div className="el-overlay fixed inset-0 z-20 grid place-items-center bg-black/50 backdrop-blur-md" style={{ animationDuration: `${ACHIEVE_MS}ms` }}>
      <div className="flex flex-col items-center gap-9">
        <div className="el-medal relative grid size-56 place-items-center">
          <div
            className="el-rays absolute -inset-24 rounded-full opacity-60"
            style={{ background: 'repeating-conic-gradient(from 0deg, rgb(233 189 69 / 0.28) 0deg 7deg, transparent 7deg 22deg)', maskImage: 'radial-gradient(circle, black 30%, transparent 70%)' }}
          />
          <div
            className="relative grid size-full place-items-center rounded-full border-4 border-[#f6dd8b] bg-[radial-gradient(circle_at_35%_30%,#fbe7a1,#e9bd45_55%,#a87b1c)]"
            style={{ boxShadow: '0 0 4rem rgb(233 189 69 / 0.55), inset 0 -0.6rem 1.2rem rgb(0 0 0 / 0.25)' }}
          >
            <Icon className="size-28 text-[#5a3d06]" strokeWidth={1.75} />
          </div>
        </div>
        <div className="el-sum text-7xl font-semibold tracking-tight text-[#f6dd8b]" style={{ animationDelay: '0.45s' }}>{title}</div>
        <div className="el-slide flex items-center gap-4 rounded-full border bg-black/55 py-4 pr-9 pl-6 backdrop-blur-xl" style={{ borderColor: `${color}90`, animationDelay: '0.7s', ['--from' as string]: '0' }}>
          <span className="size-6 rounded-full" style={{ backgroundColor: color, boxShadow: `0 0 1.25rem ${color}` }} />
          <span className="text-5xl font-semibold tracking-tight">{name}</span>
          <span className="ml-2 inline-flex items-center gap-2 text-4xl font-semibold text-accent"><Trophy className="size-8" />+2</span>
        </div>
      </div>
    </div>
  );
}

const TRADE_MS = 3600;
interface TradeShow { seq: number; seat: number; with: number | 'bank'; give: Partial<Hand>; get: Partial<Hand> }

const tradeCard = (r: Card, i: number, dir: 'give' | 'get') => (
  <div
    key={`${dir}${i}`} data-fly={dir} data-i={i}
    className="pointer-events-none fixed top-0 left-0 grid size-20 place-items-center rounded-3xl border-2 bg-[#fbf7ee] opacity-0 shadow-[0_1rem_2.5rem_rgb(0_0_0/0.5)]"
    style={{ borderColor: RESOURCE_COLORS[r] }}
  >
    <ResourceIcon resource={r} className="size-14" />
  </div>
);

const expand = (hand: Partial<Hand>) => CARDS.flatMap((r) => Array.from({ length: hand[r] ?? 0 }, () => r));

function NamePill({ name, color, ref }: { name: string; color?: string; ref: React.Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className="flex items-center gap-4 rounded-full border bg-black/55 py-4 pr-9 pl-6 backdrop-blur-xl" style={{ borderColor: color ? `${color}90` : 'rgb(255 255 255 / 0.2)' }}>
      <span className="size-6 rounded-full" style={{ backgroundColor: color ?? '#e9bd45', boxShadow: `0 0 1.25rem ${color ?? '#e9bd45'}` }} />
      <span className="text-5xl font-semibold tracking-tight">{name}</span>
    </div>
  );
}

/** Both names side by side; the traded cards fly across between them. */
function TradeOverlay({ trade, names, colors }: { trade: TradeShow; names: string[]; colors: string[] }) {
  const t = useT(STRINGS);
  const left = useRef<HTMLDivElement>(null);
  const right = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const give = expand(trade.give);
  const get = expand(trade.get);
  useEffect(() => {
    let anims: Animation[] = [];
    // Measure once the names have slid into place.
    const timer = window.setTimeout(() => {
      const a = left.current?.getBoundingClientRect();
      const b = right.current?.getBoundingClientRect();
      const cards = stage.current?.querySelectorAll<HTMLElement>('[data-fly]');
      if (!a || !b || !cards) return;
      playSound('trade');
      anims = [...cards].map((el) => {
        const forward = el.dataset.fly === 'give';
        const [x0, y0] = centre(forward ? a : b);
        const [x1, y1] = centre(forward ? b : a);
        const arc = forward ? -110 : 110;
        return el.animate(
          [
            { transform: flyAt(x0, y0, 0.3), opacity: 0 },
            { transform: flyAt(x0 + (x1 - x0) * 0.12, y0 + arc * 0.6, 1.15), opacity: 1, offset: 0.2 },
            { transform: flyAt((x0 + x1) / 2, (y0 + y1) / 2 + arc, 1.1), opacity: 1, offset: 0.55 },
            { transform: flyAt(x1, y1, 0.4), opacity: 0 },
          ],
          { duration: 1300, delay: Number(el.dataset.i) * 140, easing: 'cubic-bezier(0.45, 0, 0.55, 1)', fill: 'both' },
        );
      });
    }, 560);
    return () => {
      anims.forEach((x) => x.cancel());
      clearTimeout(timer);
    };
  }, []);
  const partner = trade.with === 'bank' ? t.bank : names[trade.with];

  return (
    <div ref={stage} className="el-overlay fixed inset-0 z-20 grid place-items-center bg-black/50 backdrop-blur-md" style={{ animationDuration: `${TRADE_MS}ms` }}>
      <div className="flex flex-col items-center gap-10">
        <ArrowLeftRight className="el-sum size-16 text-white/60" />
        <div className="flex items-center gap-[24vw]">
          <div className="el-slide" style={{ ['--from' as string]: '-30vw' }}><NamePill ref={left} name={names[trade.seat] ?? ''} color={colors[trade.seat]} /></div>
          <div className="el-slide" style={{ ['--from' as string]: '30vw', animationDelay: '60ms' }}><NamePill ref={right} name={partner ?? ''} color={trade.with === 'bank' ? undefined : colors[trade.with]} /></div>
        </div>
      </div>
      {give.map((r, i) => tradeCard(r, i, 'give'))}
      {get.map((r, i) => tradeCard(r, i + give.length, 'get'))}
    </div>
  );
}

function SeatChips({ state, names, payout }: { state: ElPublicState; names: string[]; payout: Payout | null }) {
  const over = state.phase === 'gameOver';
  return (
    <div className="absolute top-6 right-8 z-10 flex flex-wrap justify-end gap-3">
      {state.seats.map((s, i) => {
        const gain = payout?.gains[i] ?? 0;
        const landed = payout?.landed[i] ?? 0;
        // Stars still in the air haven't been counted yet.
        const vp = payout?.vp ? s.vp - Math.max(0, gain - landed) : s.vp;
        const lit = gain > 0 || (over && state.winner === i);
        return (
          <div
            key={i}
            data-seat-chip={i}
            className={`animate-enter flex items-center gap-3 rounded-full border bg-black/55 py-2.5 pr-4 pl-3 backdrop-blur-xl transition-all duration-500 ${
              lit ? 'scale-105' : payout || (state.phase === 'claim' && !s.playerId) ? 'opacity-50' : ''
            }`}
            style={{
              animationDelay: `${i * 60}ms`,
              borderColor: lit ? s.color : 'rgb(255 255 255 / 0.12)',
              boxShadow: landed ? `0 0 2rem ${s.color}90` : undefined,
            }}
          >
            <span className="size-4 rounded-full" style={{ backgroundColor: s.color }} />
            <span className="text-2xl font-medium">{names[i]}</span>
            <span className="inline-flex items-center gap-1 text-xl text-white/60 tabular-nums"><Trophy className="size-5" />{vp}</span>
            {landed > 0 && (
              <span
                key={landed}
                className={`animate-bump inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xl font-bold text-black tabular-nums ${payout?.vp ? 'bg-amber-300' : 'bg-good'}`}
              >
                +{landed}{payout?.vp && <Trophy className="size-4" strokeWidth={2.5} />}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Setup({ state, lobby }: TVGameProps<ElPublicState>) {
  const t = useT(STRINGS);
  const players = lobby.players.filter((p) => p.connected);
  const vip = lobby.players.find((p) => p.isVip);
  const on = FEATURES.filter((f) => state.settings.features[f.id]);
  return (
    <div className="relative h-full overflow-hidden">
      <Board state={{ ...state, seats: [] }} iso fill crop padding={[10, 110, 10, 10]} className="animate-enter absolute inset-0 size-full" />
      <div className="absolute inset-y-0 right-0 flex w-[34rem] flex-col justify-center gap-7 bg-gradient-to-l from-black/85 via-black/70 to-transparent py-12 pr-12 pl-20">
        <div className="animate-enter">
          <div className="eyebrow">{t.playersRange}</div>
          <h1 className="mt-1 text-6xl font-semibold tracking-tight">{t.title}</h1>
          <p className="mt-3 text-xl leading-snug text-white/65">{t.description}</p>
        </div>
        <div className="animate-enter flex items-center gap-3 text-2xl font-medium" style={{ animationDelay: '80ms' }}>
          <Trophy className="size-6 text-accent" /> {t.firstTo(state.settings.targetVp)}
        </div>
        <div className="animate-enter flex flex-wrap gap-2.5" style={{ animationDelay: '140ms' }}>
          {players.map((p) => <PlayerChip key={p.id} player={p} size="lg" />)}
        </div>
        <div className="animate-enter card flex flex-col gap-2 p-5" style={{ animationDelay: '200ms' }}>
          <div className="eyebrow">{t.extraRules}</div>
          {on.length ? on.map((f) => <div key={f.id} className="text-lg">{f.text[lobby.lang].name}</div>) : <div className="text-lg text-white/45">{t.noExtraRules}</div>}
        </div>
        <div className="animate-breathe text-xl text-white/70">
          {players.length < MIN_PLAYERS ? t.needPlayers(players.length) : players.length > MAX_PLAYERS ? t.tooManyPlayers : vip ? t.vipSetsUp(vip.name) : ''}
        </div>
      </div>
    </div>
  );
}

function Game({ state, lobby }: TVGameProps<ElPublicState>) {
  const t = useT(STRINGS);
  const later = useLater();
  const names = seatNames(state, lobby);
  const over = state.phase === 'gameOver';
  const current = state.seats[state.current];

  const [overlay, setOverlay] = useState<{ seq: number; values: [number, number] } | null>(null);
  const [glow, setGlow] = useState<{ sum: number; seq: number } | null>(null);
  const [fx, setFx] = useState<Fx | null>(null);
  const [lifting, setLifting] = useState<{ seq: number; hexes: number[] } | null>(null);
  const [toast, setToast] = useState<{ seq: number; seat: number; text: string } | null>(null);
  const [payout, setPayout] = useState<Payout | null>(null);
  const [flights, setFlights] = useState<Flight[]>([]);
  const [tradeShow, setTradeShow] = useState<TradeShow | null>(null);
  const [achievement, setAchievement] = useState<Achievement | null>(null);
  const achieveFree = useRef(0);
  const lastSeq = useRef<number | null>(null);
  const lastVp = useRef<number[] | null>(null);
  const lastCoin = useRef(0);
  const lastLaugh = useRef(0);

  // React to new log entries: dice, production and builds get their own animations.
  useEffect(() => {
    const newest = state.log.at(-1)?.seq ?? 0;
    const seen = lastSeq.current;
    lastSeq.current = newest;
    const prevVp = lastVp.current;
    lastVp.current = state.seats.map((s) => s.vp);
    if (seen === null) return;
    let sum: number | null = null;
    let wait = 0;
    /** When the card flights scheduled so far have landed (ms from now). */
    let busy = 0;
    const fresh = state.log.filter((x: LogEntry) => x.seq > seen);
    for (const e of fresh) {
      if (e.k === 'roll') {
        const { seq, dice } = e;
        sum = dice[0] + dice[1];
        const rolled = { sum, seq };
        wait = ROLL_MS - 250;
        later(0, () => setOverlay({ seq, values: dice }));
        later(ROLL_MS, () => setOverlay((o) => (o?.seq === seq ? null : o)));
        later(wait, () => setGlow(rolled));
      } else if (e.k === 'produce') {
        const plan = planFlights(state, e.gains, sum);
        if (!plan.length) continue;
        const gains = Object.fromEntries(Object.entries(e.gains).map(([seat, hand]) => [seat, handTotal(hand)]));
        const seq = e.seq;
        later(wait, () => setPayout({ seq, gains, landed: {} }));
        later(wait + 450, () => setFlights((f) => [...f, ...plan]));
        busy = Math.max(busy, wait + 450 + plan.length * 120 + FLIGHT_MS);
        later(busy + 2600, () => setPayout((p) => (p?.seq === seq ? null : p)));
      } else if (e.k === 'blocked') {
        // What the bandit/pirate kept: the cards set off for their owners, then get snatched back.
        const thief = state.tiles[e.hex]?.terrain === 'sea' ? '[data-pirate]' : '[data-robber]';
        // With a befriended bandit the kept cards go to the friend instead.
        const friend = e.friend;
        const plan = friend != null
          ? Object.values(e.lost).flatMap((hand) => cardsFrom([e.hex], friend, hand))
          : Object.entries(e.lost).flatMap(([seat, hand]) => cardsFrom([e.hex], Number(seat), hand, { thief }));
        if (!plan.length) continue;
        const seq = e.seq;
        const start = Math.max(wait + 450, busy + 250);
        later(start, () => {
          setPayout((p) => {
            const base = p ?? { seq, gains: {}, landed: {} };
            return friend == null ? base : { ...base, gains: { ...base.gains, [friend]: (base.gains[friend] ?? 0) + plan.length } };
          });
          setFlights((f) => [...f, ...stagger(plan)]);
        });
        busy = start + plan.length * 120 + THIEF_MS;
        later(busy + 900, () => setPayout((p) => (p?.seq === seq ? null : p)));
      } else if (e.k === 'gold') {
        const plan = cardsFrom(e.hexes ?? [], e.seat, e.got);
        if (!plan.length) continue;
        const { seq, seat } = e;
        later(300, () => {
          setPayout({ seq, gains: { [seat]: plan.length }, landed: {} });
          setFlights((f) => [...f, ...stagger(plan, 150)]);
        });
        busy = Math.max(busy, 450 + plan.length * 120 + FLIGHT_MS);
        later(busy + 2000, () => setPayout((p) => (p?.seq === seq ? null : p)));
      } else if (e.k === 'build' && e.piece === 'dev') {
        const { seq, seat } = e;
        const text = `${names[seat] ?? ''} ${t.built.dev}`;
        later(0, () => {
          setToast({ seq, seat, text });
          setPayout({ seq, gains: { [seat]: 1 }, landed: {} });
          setFlights((f) => [...f, { id: ++flightIds, from: 'centre', seat, look: { kind: 'dev' }, delay: 0 }]);
        });
        later(3200, () => setToast((x) => (x?.seq === seq ? null : x)));
        later(2300 + 1800, () => setPayout((p) => (p?.seq === seq ? null : p)));
      } else if ((e.k === 'build' && e.piece !== 'dev') || e.k === 'moveShip') {
        const piece = e.k === 'build' ? e.piece : 'ship';
        const color = state.seats[e.seat]?.color ?? '#fff';
        const text = `${names[e.seat] ?? ''} ${e.k === 'build' ? t.built[e.piece] : t.movedShip}`;
        const { seq, seat, at } = e;
        later(0, () => {
          setFx({ seq, kind: piece === 'settlement' || piece === 'city' || piece === 'metropolis' ? 'vertex' : 'edge', id: at, color });
          setToast({ seq, seat, text });
        });
        later(3200, () => setToast((x) => (x?.seq === seq ? null : x)));
      } else if (e.k === 'discover') {
        const { seq, seat, hexes, got } = e;
        later(0, () => setLifting({ seq, hexes }));
        const plan = stagger(RESOURCES.flatMap((resource) =>
          cardsFrom(hexes.filter((h) => TERRAIN_RESOURCE[state.tiles[h].terrain] === resource), seat, { [resource]: got[resource] ?? 0 }),
        ));
        if (!plan.length) continue;
        busy = Math.max(busy, 700 + plan.length * 120 + FLIGHT_MS);
        const text = `${names[seat] ?? ''} ${t.discovered}`;
        later(0, () => {
          setToast({ seq, seat, text });
          setPayout({ seq, gains: { [seat]: plan.length }, landed: {} });
        });
        later(700, () => setFlights((f) => [...f, ...plan]));
        later(3200, () => setToast((x) => (x?.seq === seq ? null : x)));
        later(700 + plan.length * 120 + FLIGHT_MS + 2000, () => setPayout((p) => (p?.seq === seq ? null : p)));
      } else if (e.k === 'trade') {
        const show: TradeShow = { seq: e.seq, seat: e.seat, with: e.with, give: e.give, get: e.get };
        later(0, () => setTradeShow(show));
        later(TRADE_MS, () => setTradeShow((x) => (x?.seq === show.seq ? null : x)));
      } else if ((e.k === 'longest' && e.seat !== null) || e.k === 'army' || e.k === 'island') {
        // Several at once (a village that settles an island and makes the longest route) take turns.
        const show: Achievement = { seq: e.seq, seat: e.seat!, kind: e.k };
        const now = performance.now();
        const start = Math.max(now + ACHIEVE_DELAY_MS, achieveFree.current);
        achieveFree.current = start + ACHIEVE_MS;
        later(start - now, () => setAchievement(show));
        later(start - now + ACHIEVE_MS, () => setAchievement((x) => (x?.seq === show.seq ? null : x)));
      } else if (e.k === 'find') {
        const { seq, seat, hex, card } = e;
        const text = `${names[seat] ?? ''} ${t.found(t.resources[card].toLowerCase())}`;
        later(1400, () => {
          setToast({ seq, seat, text });
          setPayout({ seq, gains: { [seat]: 1 }, landed: {} });
          setFlights((f) => [...f, { id: ++flightIds, from: hexSel(hex), seat, look: { kind: 'card', resource: card }, delay: 300 }]);
        });
        later(4600, () => setToast((x) => (x?.seq === seq ? null : x)));
        busy = Math.max(busy, 1400 + 300 + FLIGHT_MS);
        later(busy + 2000, () => setPayout((p) => (p?.seq === seq ? null : p)));
      }
    }

    // New victory points (buildings, islands, longest route, largest army) fly in as stars once the cards have landed.
    const earnedVp = fresh.some((e) => e.k === 'build' || e.k === 'longest' || e.k === 'army' || e.k === 'island');
    if (!prevVp || !earnedVp) return;
    const stars: Flight[] = [];
    const gains: Record<number, number> = {};
    state.seats.forEach((s, seat) => {
      const n = s.vp - (prevVp[seat] ?? s.vp);
      if (n <= 0) return;
      gains[seat] = n;
      const built = [...fresh].reverse().find((e) => e.k === 'build' && e.seat === seat && (e.piece === 'settlement' || e.piece === 'city' || e.piece === 'metropolis'));
      const from = built?.k === 'build' ? `[data-vertex="${built.at}"]` : 'centre';
      for (let i = 0; i < n; i++) stars.push({ id: ++flightIds, from, seat, look: { kind: 'vp' }, delay: 0 });
    });
    if (!stars.length) return;
    const now = performance.now();
    const achieved = fresh.some((e) => (e.k === 'longest' && e.seat !== null) || e.k === 'army' || e.k === 'island');
    const start = Math.max(1100, busy + 500, achieved ? achieveFree.current - now + 150 : 0);
    const seq = newest + 0.5;
    later(start, () => {
      setPayout({ seq, gains, landed: {}, vp: true });
      setFlights((f) => [...f, ...stagger(stars, 0, 280)]);
    });
    later(start + stars.length * 280 + VP_MS + 2200, () => setPayout((p) => (p?.seq === seq ? null : p)));
  }, [state, later, names, t]);

  const onLand = useCallback((f: Flight) => {
    setFlights((list) => list.filter((x) => x.id !== f.id));
    const now = performance.now();
    if (f.thief) {
      if (now - lastLaugh.current > 1500) {
        lastLaugh.current = now;
        playSound('laugh');
      }
      return;
    }
    setPayout((p) => (p ? { ...p, landed: { ...p.landed, [f.seat]: (p.landed[f.seat] ?? 0) + 1 } } : p));
    if (f.look.kind === 'dev') return;
    if (now - lastCoin.current > 160) {
      lastCoin.current = now;
      playSound(f.look.kind === 'vp' ? 'star' : 'coins');
    }
  }, []);

  const trade = state.trade;
  return (
    <div className="relative h-full overflow-hidden">
      <Board state={state} iso fill rolled={glow} fx={fx} lifting={lifting} calm={flights.length > 0 || !!overlay || !!tradeShow || !!achievement} className="absolute inset-0 size-full" />

      {!over && current && (
        <div className="absolute top-6 left-8 z-10 flex flex-col items-start gap-3">
          <div
            className="flex items-center gap-4 rounded-full border bg-black/55 py-3 pr-7 pl-5 backdrop-blur-xl transition-colors duration-500"
            style={{ borderColor: `${current.color}90` }}
          >
            <span className="size-5 rounded-full" style={{ backgroundColor: current.color, boxShadow: `0 0 1.25rem ${current.color}` }} />
            <span key={`${state.phase}-${state.current}-${state.freeRoutes}`} className="animate-enter text-3xl font-semibold tracking-tight">
              {promptFor(state, t, names)}
            </span>
          </div>
          {toast && (
            <div key={toast.seq} className="animate-enter-scale flex items-center gap-3 rounded-full border border-white/15 bg-black/55 py-2.5 pr-6 pl-4 text-2xl backdrop-blur-xl">
              <span className="size-4 rounded-full" style={{ backgroundColor: state.seats[toast.seat]?.color }} />
              {toast.text}
            </div>
          )}
        </div>
      )}

      {(payout || over) && <SeatChips state={state} names={names} payout={payout} />}

      {trade && !over && (
        <div className="animate-enter absolute bottom-8 left-1/2 z-10 flex -translate-x-1/2 items-center gap-5 rounded-3xl border bg-black/60 px-7 py-4 backdrop-blur-xl" style={{ borderColor: `${state.seats[trade.seat].color}80` }}>
          <span className="text-2xl font-medium">{t.offerFrom(names[trade.seat])}</span>
          <Cards hand={trade.give} size="size-8" className="text-2xl" />
          <ArrowLeftRight className="size-6 text-white/45" />
          <Cards hand={trade.get} size="size-8" className="text-2xl" />
        </div>
      )}

      {over && state.winner !== null && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-black/30 backdrop-blur-[2px]">
          <div className="animate-enter-scale card flex flex-col items-center gap-3 px-14 py-10 text-center" style={{ borderColor: `${state.seats[state.winner].color}80` }}>
            <Trophy className="size-14 text-accent" strokeWidth={1.5} />
            <div className="text-6xl font-semibold tracking-tight">{t.wins(names[state.winner])}</div>
            <div className="text-2xl text-white/55">{t.vp(state.seats[state.winner].vp)}</div>
          </div>
        </div>
      )}

      {overlay && <DiceOverlay key={overlay.seq} values={overlay.values} />}
      {achievement && !overlay && !tradeShow && (
        <AchievementOverlay key={achievement.seq} show={achievement} name={names[achievement.seat] ?? ''} color={state.seats[achievement.seat]?.color ?? '#fff'} />
      )}
      {tradeShow && !overlay && <TradeOverlay key={tradeShow.seq} trade={tradeShow} names={names} colors={state.seats.map((x) => x.color)} />}
      {flights.map((f) => <FlyingCard key={f.id} flight={f} onLand={onLand} />)}
    </div>
  );
}

/** Music, sea and birds on the TV; the arrangement grows as the leader nears the target. */
function useSoundscape(state: ElPublicState) {
  const scape = useRef<Soundscape | null>(null);
  useEffect(() => {
    const c = audio();
    if (!c) return;
    const s = new Soundscape(c).start();
    scape.current = s;
    return () => {
      s.stop();
      scape.current = null;
    };
  }, []);
  const { music, ambience } = { ...DEFAULT_SOUND, ...state.settings.sound };
  useEffect(() => scape.current?.setLevels({ music, ambience }), [music, ambience]);
  // Nature follows the board: open water swells the surf, land out of the fog brings the birds.
  // Rounded so the mix only moves when the map really changes.
  const open = state.tiles.filter((t) => t.terrain !== 'fog');
  const all = Math.max(1, state.tiles.length);
  const seaShare = Math.round(Math.min(1, (1.6 * open.filter((t) => t.terrain === 'sea').length) / all) * 10) / 10;
  const landShare = Math.round(Math.min(1, (2 * open.filter((t) => t.terrain !== 'sea').length) / all) * 10) / 10;
  const quiet = state.phase === 'gameOver';
  useEffect(() => scape.current?.setScene({ sea: seaShare, land: landShare, quiet }), [seaShare, landShare, quiet]);
  const lead = state.phase === 'setup' ? 0 : Math.max(0, ...state.seats.map((s) => s.vp)) / state.settings.targetVp;
  const era = lead < 0.4 ? 0 : lead < 0.6 ? 1 : lead < 0.8 ? 2 : 3;
  useEffect(() => scape.current?.setEra(era), [era]);
}

export default function EverlandsTV(props: TVGameProps<ElPublicState>) {
  useSoundscape(props.state);
  return props.state.phase === 'setup' ? <Setup {...props} /> : <Game {...props} />;
}
