import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CarFront, Crown, Gavel, House, Medal, ShieldCheck, TrendingUp, Trophy } from 'lucide-react';
import { playerColor } from '../../core/colors';
import { useT } from '../../core/i18n';
import type { LobbyState, PlayerInfo } from '../../core/protocol';
import { PlayerChip } from '../../core/ui';
import type { TVGameProps } from '../types';
import { DECK_LOOK, Die, Flag, GROUP_LOOK, SQUARE_ICON } from './look';
import {
  BANKS, COMPANIES, FUNDS_PER_BANK, GROUPS, LOAN_SIZE, MIN_PLAYERS, SQUARES, capital, groupCompanies, moveTarget, netWorth, rentFor, square,
  type DiceRoll, type DrawnCard, type LogEntry, type WsPublicState,
} from './rules';
import { STRINGS, logText, logTone, squareName, type Texts } from './strings';

type Lookup = (id: string | null | undefined) => PlayerInfo | undefined;
type Overlay = { kind: 'dice'; roll: DiceRoll } | { kind: 'card'; card: DrawnCard };

const DICE_MS = 1900;
const WALK_PAUSE_MS = 1500;
const CARD_MS = 4800;
const STEP_MS = 150;

/**
 * Holds the board on the old state while the dice tumble, lets the piece walk, then shows any drawn card.
 */
function useStaged(state: WsPublicState) {
  const [shown, setShown] = useState(state);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const latest = useRef(state);
  const seen = useRef({ dice: state.dice?.seq ?? 0, card: state.card?.seq ?? 0 });
  const queue = useRef<Overlay[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    latest.current = state;
    if (state.dice && state.dice.seq > seen.current.dice) {
      seen.current.dice = state.dice.seq;
      queue.current.push({ kind: 'dice', roll: state.dice });
    }
    if (state.card && state.card.seq > seen.current.card) {
      seen.current.card = state.card.seq;
      queue.current.push({ kind: 'card', card: state.card });
    }
    if (state.phase !== 'play') {
      queue.current = [];
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    }
    if (timer.current) return;

    let lastWasDice = false;
    const run = () => {
      const item = queue.current.shift();
      if (!item) {
        timer.current = null;
        setOverlay(null);
        setShown(latest.current);
        return;
      }
      if (item.kind === 'card' && lastWasDice) {
        // Let the piece walk to the square before the card covers the board.
        lastWasDice = false;
        setOverlay(null);
        setShown(latest.current);
        queue.current.unshift(item);
        timer.current = setTimeout(run, WALK_PAUSE_MS);
        return;
      }
      lastWasDice = item.kind === 'dice';
      setOverlay(item);
      if (item.kind === 'card') setShown(latest.current);
      timer.current = setTimeout(run, item.kind === 'dice' ? DICE_MS : CARD_MS);
    };
    run();
  }, [state]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return { shown, overlay };
}

/** Pieces walk one square at a time (long jumps from cards are instant). */
function useWalk(targets: Record<string, number>) {
  const key = JSON.stringify(targets);
  const [pos, setPos] = useState(targets);
  useEffect(() => {
    const goal = JSON.parse(key) as Record<string, number>;
    const id = setInterval(() => {
      setPos((prev) => {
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
    }, STEP_MS);
    return () => clearInterval(id);
  }, [key]);
  return pos;
}

// ---------- board geometry ----------

const CORNER = 1.35;
const TRACKS = [CORNER, ...Array<number>(9).fill(1), CORNER];
const TOTAL = TRACKS.reduce((a, b) => a + b, 0);
const centre = (i: number) => (TRACKS.slice(0, i).reduce((a, b) => a + b, 0) + TRACKS[i] / 2) / TOTAL;

/** Square 40 is top-left; 1–10 run along the top, 11–20 down the right, 21–30 along the bottom, 31–39 up the left. */
function cellOf(sq: number): [row: number, col: number] {
  if (sq === 40) return [0, 0];
  if (sq <= 10) return [0, sq];
  if (sq <= 20) return [sq - 10, 10];
  if (sq <= 30) return [10, 10 - (sq - 20)];
  return [10 - (sq - 30), 0];
}

const OFFSETS = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]];

function Cell({ sq, state, player, t }: { sq: number; state: WsPublicState; player: Lookup; t: Texts }) {
  const s = square(sq);
  const [row, col] = cellOf(sq);
  const corner = (row === 0 || row === 10) && (col === 0 || col === 10);
  const style = { gridRow: row + 1, gridColumn: col + 1 };
  const base = 'relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border text-center';

  if (s.kind === 'company') {
    const d = COMPANIES[s.c];
    const look = GROUP_LOOK[d.group];
    const owner = player(state.owner[s.c]);
    const color = owner ? playerColor(owner.colorIdx) : null;
    return (
      <div className={`${base} bg-zinc-900/90 transition-colors duration-500`} style={{ ...style, borderColor: color ?? 'rgb(255 255 255 / 0.08)', backgroundColor: color ? `color-mix(in srgb, ${color} 16%, rgb(24 24 27 / 0.92))` : undefined }}>
        <div className="flex h-[22%] shrink-0 items-center justify-center" style={{ backgroundColor: look.color }}>
          <look.Icon className="h-[75%] w-auto text-ink/70" strokeWidth={2.2} />
        </div>
        <div className="flex flex-1 flex-col items-center justify-center px-0.5 leading-tight">
          <span className={`w-full truncate font-semibold ${corner ? 'text-lg' : 'text-[0.85rem]'}`}>{d.name}</span>
          {color ? (
            <span key={rentFor(state, s.c)} className="animate-bump text-[0.72rem] font-semibold tabular-nums" style={{ color }}>{t.money(rentFor(state, s.c))}</span>
          ) : (
            <span className="text-[0.72rem] text-white/45 tabular-nums">{t.money(d.price)}</span>
          )}
        </div>
        {state.built[s.c] && (
          <span className="animate-enter-scale absolute top-[25%] right-0.5 grid size-5 place-items-center rounded-md bg-accent text-ink">
            <House className="size-3.5" strokeWidth={2.4} />
          </span>
        )}
      </div>
    );
  }

  if (s.kind === 'bank') {
    const bank = BANKS[s.b];
    return (
      <div className={`${base} items-center justify-center gap-0.5 border-white/[0.08] bg-zinc-900/90 p-0.5`} style={style}>
        <Flag bank={s.b} className={corner ? 'h-8 w-12' : 'h-5 w-8'} />
        <span className={`w-full truncate leading-tight font-semibold ${corner ? 'text-lg' : 'text-[0.78rem]'}`}>{bank.name}</span>
        <div className="flex gap-[2px]">
          {state.shares[s.b].map((o, i) => {
            const p = player(o);
            return <span key={i} className="size-2 rounded-full" style={{ backgroundColor: p ? playerColor(p.colorIdx) : 'rgb(255 255 255 / 0.15)' }} />;
          })}
        </div>
      </div>
    );
  }

  const Icon = SQUARE_ICON[s.kind];
  const tint = s.kind === 'news' ? 'text-sky-300' : s.kind === 'atm' ? 'text-emerald-300' : s.kind === 'inspection' ? 'text-rose-300' : 'text-accent';
  return (
    <div className={`${base} items-center justify-center gap-1 border-white/[0.06] bg-zinc-900/60 p-1`} style={style}>
      <Icon className={`${corner ? 'size-12' : 'size-6'} ${tint}`} strokeWidth={1.8} />
      <span className={`leading-tight text-white/70 text-balance ${corner ? 'text-lg font-semibold' : 'text-[0.66rem]'}`}>
        {s.kind === 'rate' ? `${t.squares.rate} · ${state.rate * 10} %` : t.squares[s.kind]}
      </span>
    </div>
  );
}

function Pieces({ state, player }: { state: WsPublicState; player: Lookup }) {
  const targets = Object.fromEntries(state.order.filter((id) => state.players[id]).map((id) => [id, state.players[id].pos]));
  const pos = useWalk(targets);
  return (
    <>
      {state.order.map((id) => {
        const p = player(id);
        const at = pos[id];
        if (!p || !at) return null;
        const [row, col] = cellOf(at);
        const here = state.order.filter((o) => pos[o] === at);
        const [dx, dy] = here.length > 1 ? OFFSETS[here.indexOf(id) % OFFSETS.length] : [0, 0];
        // Sit on the inner edge of the square so names stay readable.
        const ix = col === 0 ? 2.4 : col === 10 ? -2.4 : 0;
        const iy = row === 0 ? 2 : row === 10 ? -2 : 0;
        const current = state.current === id;
        return (
          <div
            key={id}
            className="absolute z-10 transition-[left,top] duration-150 ease-out"
            style={{ left: `calc(${centre(col) * 100}% + ${dx * 0.9 + (row === 0 || row === 10 ? 0 : ix)}rem)`, top: `calc(${centre(row) * 100}% + ${dy * 0.9 + iy}rem)` }}
          >
            <div
              className={`grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white font-bold text-ink shadow-[0_0.3rem_0.8rem_rgb(0_0_0/0.6)] transition-all duration-500 ${current ? 'size-10 text-lg' : 'size-7 text-sm'} ${p.connected ? '' : 'opacity-50'}`}
              style={{ backgroundColor: playerColor(p.colorIdx), boxShadow: current ? `0 0 0 4px rgb(0 0 0 / 0.35), 0 0 28px ${playerColor(p.colorIdx)}` : undefined }}
            >
              {p.name.slice(0, 1).toUpperCase()}
            </div>
          </div>
        );
      })}
    </>
  );
}

// ---------- centre panel ----------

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
    const rows: [string, string][] = [
      [t.price, t.money(d.price)],
      [t.rent, t.money(d.rent)],
      [t.rentBuilt, t.money(d.rentBuilt)],
      [t.buildCost, t.money(d.build)],
    ];
    return (
      <div className="animate-enter-scale w-[28rem] overflow-hidden rounded-2xl bg-[#f4efe3] text-ink shadow-[0_1.5rem_3rem_rgb(0_0_0/0.5)]">
        <div className="flex items-center gap-3 px-5 py-3" style={{ backgroundColor: look.color }}>
          <look.Icon className="size-8" strokeWidth={2} />
          <div className="text-left leading-tight">
            <div className="text-3xl font-bold">{d.name}</div>
            <div className="text-sm font-semibold tracking-wider uppercase opacity-70">{t.groups[d.group]} · {groupCompanies(d.group).length}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 px-5 py-3 text-left text-lg">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-2 whitespace-nowrap"><span className="text-ink/55">{k}</span><span className="font-semibold tabular-nums">{v}</span></div>
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-ink/10 px-5 py-2 text-base">
          <span className="text-ink/60">{t.dividendX(t.money(d.div))}</span>
          {owner ? <span className="font-semibold" style={{ color: playerColor(owner.colorIdx) }}>{owner.name}</span> : <span className="font-semibold text-emerald-700">{t.unowned}</span>}
        </div>
      </div>
    );
  }
  if (s.kind === 'bank') {
    const bank = BANKS[s.b];
    const sold = Object.values(state.funds[s.b]).reduce((a, b) => a + b, 0);
    return (
      <div className="animate-enter-scale w-[25rem] overflow-hidden rounded-2xl bg-[#f4efe3] text-ink shadow-[0_1.5rem_3rem_rgb(0_0_0/0.5)]">
        <div className="flex items-center gap-3 bg-ink px-5 py-3 text-white">
          <Flag bank={s.b} className="h-8 w-12" />
          <div className="text-3xl font-bold">{t.bank(s.b)}</div>
        </div>
        <div className="grid grid-cols-3 gap-2 px-4 py-3">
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

function AuctionPanel({ state, player, t }: { state: WsPublicState; player: Lookup; t: Texts }) {
  const a = state.auction!;
  const leader = player(a.leader);
  const bidder = player(a.bidders[a.at]);
  return (
    <div className="flex items-center gap-8">
      <Certificate state={state} sq={COMPANIES[a.company].sq} player={player} t={t} />
      <div className="flex flex-col items-start gap-3 text-left">
        <div className="flex items-center gap-2 text-2xl font-semibold text-accent"><Gavel className="size-7" /> {t.squares.auction}</div>
        <div className="text-lg text-white/55">{t.highBid}</div>
        <div key={a.high} className="animate-bump text-6xl font-semibold tabular-nums">{a.high ? t.money(a.high) : '—'}</div>
        {leader ? <PlayerChip player={leader} size="lg" /> : <span className="text-xl text-white/45">{t.noBids}</span>}
        {state.step === 'auction' && bidder && <div className="animate-breathe text-xl text-white/60">{t.waitingBid(bidder.name)}</div>}
      </div>
    </div>
  );
}

function LogLine({ entry, player, t, big = false }: { entry: LogEntry; player: Lookup; t: Texts; big?: boolean }) {
  const tone = logTone(entry);
  const text = logText(t, entry, (id) => player(id)?.name ?? '?');
  const by = player(entry.by);
  return (
    <div className={`animate-slide-in flex items-center gap-3 rounded-xl bg-white/[0.04] text-left ${big ? 'px-4 py-2 text-xl' : 'px-3 py-1 text-base'}`}>
      <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: by ? playerColor(by.colorIdx) : '#71717a' }} />
      <span className={`min-w-0 flex-1 truncate ${tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : 'text-white/80'}`}>{text}</span>
      {entry.dice && entry.kind !== 'roll' && (
        <span className="flex shrink-0 gap-1 text-[1.6em]">{entry.dice.map((d, i) => <Die key={i} value={d} />)}</span>
      )}
    </div>
  );
}

function Centre({ state, player, t }: { state: WsPublicState; player: Lookup; t: Texts }) {
  const cur = player(state.current);
  const p = state.current ? state.players[state.current] : null;
  const turnLog = state.log.slice(-4);
  const mod = state.mod;
  return (
    <div className="flex min-h-0 min-w-0 flex-col items-center gap-3 p-4" style={{ gridArea: '2 / 2 / 11 / 11' }}>
      <div className="flex w-full items-center justify-between">
        <div className="flex items-center gap-3 text-xl whitespace-nowrap text-white/70">
          <TrendingUp className="size-7 text-accent" strokeWidth={1.75} />
          <span className="font-semibold">{t.title}</span>
          <span className="text-white/40">· {t.round(state.round)}</span>
        </div>
        <RateBar rate={state.rate} t={t} />
      </div>
      {cur && p && (
        <div key={cur.id} className="animate-enter flex items-center gap-4">
          <PlayerChip player={cur} size="lg" />
          <span className="text-2xl text-white/60">{t.status[state.step]}</span>
          {state.dice && state.dice.by === cur.id && (
            <span className="flex gap-1.5 text-5xl">{state.dice.values.map((d, i) => <Die key={i} value={d} />)}</span>
          )}
        </div>
      )}
      <div className="flex min-h-0 flex-1 items-center justify-center">
        {state.auction ? <AuctionPanel state={state} player={player} t={t} />
          : p && <Certificate key={p.pos} state={state} sq={p.pos} player={player} t={t} />}
      </div>
      <div className="flex w-full items-end gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {turnLog.map((e, i) => <LogLine key={e.seq} entry={e} player={player} t={t} big={i === turnLog.length - 1} />)}
        </div>
        {mod && (
          <div key={mod.card} className="animate-enter-scale w-[17rem] shrink-0 rounded-2xl bg-[#f4efe3] px-4 py-3 text-left text-ink shadow-[0_1rem_2rem_rgb(0_0_0/0.4)]">
            <div className="text-xs font-bold tracking-[0.2em] text-sky-700 uppercase">{t.activeNews}</div>
            <div className="font-serif text-xl leading-tight font-bold">{t.cards[mod.card]?.title}</div>
            <div className="text-sm leading-snug text-ink/70">{t.cards[mod.card]?.body}</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- side panel ----------

function PlayerRow({ state, id, player, t }: { state: WsPublicState; id: string; player: Lookup; t: Texts }) {
  const p = player(id);
  const h = state.players[id];
  if (!p || !h) return null;
  const current = state.current === id;
  const cap = capital(h);
  const progress = Math.max(0, Math.min(1, cap / state.settings.target));
  const companies = state.owner.flatMap((o, i) => (o === id ? [i] : []));
  const shares = state.shares.reduce((n, list) => n + list.filter((o) => o === id).length, 0);
  const funds = state.funds.reduce((n, f) => n + (f[id] ?? 0), 0);
  return (
    <div className={`flex flex-col gap-1.5 rounded-2xl border px-4 py-2.5 transition-colors duration-500 ${current ? 'border-accent/50 bg-accent/10' : 'border-white/[0.08] bg-zinc-900/85'}`}>
      <div className="flex items-center gap-2">
        <PlayerChip player={p} />
        {h.car && <CarFront className={`size-5 ${h.car === 'sport' ? 'text-rose-400' : 'text-white/50'}`} />}
        {h.insured && <ShieldCheck className="size-5 text-good" />}
        <span key={h.cash} className={`animate-bump ml-auto text-2xl font-semibold tabular-nums ${h.cash < 0 ? 'text-bad' : ''}`}>{t.money(h.cash)}</span>
      </div>
      <div className="flex items-center gap-3 text-sm text-white/55 tabular-nums">
        {h.bank > 0 && <span>{t.savings} {t.money(h.bank)}</span>}
        {h.loans > 0 && <span className="text-bad">{t.loans} {t.money(h.loans * LOAN_SIZE)}</span>}
        {shares > 0 && <span>{t.shares} {shares}</span>}
        {funds > 0 && <span>{t.fundsOwned(funds)}</span>}
      </div>
      {companies.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {companies.map((c) => (
            <span key={c} className="flex items-center gap-0.5 rounded-md px-1.5 text-xs font-semibold text-ink" style={{ backgroundColor: GROUP_LOOK[COMPANIES[c].group].color }}>
              {COMPANIES[c].name}{state.built[c] && <House className="size-3" strokeWidth={2.6} />}
            </span>
          ))}
        </div>
      )}
      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${progress * 100}%`, backgroundColor: playerColor(p.colorIdx) }} />
      </div>
    </div>
  );
}

// ---------- overlays ----------

function DiceOverlay({ roll, player, t, landing }: { roll: DiceRoll; player: Lookup; t: Texts; landing: number | undefined }) {
  const by = player(roll.by);
  const sum = roll.values.reduce((a, b) => a + b, 0);
  const froms = roll.values.length === 1 ? ['0vw'] : ['-30vw', '30vw'];
  return (
    <div className="el-overlay fixed inset-0 z-30 grid place-items-center bg-zinc-950/75" style={{ animationDuration: `${DICE_MS}ms` }}>
      <div className="flex flex-col items-center gap-8">
        {by && <div className="animate-enter"><PlayerChip player={by} size="lg" /></div>}
        <div className="flex gap-10 text-[10rem]">
          {roll.values.map((v, i) => (
            <div key={i} className="el-tumble drop-shadow-[0_2rem_2rem_rgb(0_0_0/0.5)]" style={{ ['--from' as string]: froms[i], animationDelay: `${i * 80}ms` }}>
              <Die value={v} />
            </div>
          ))}
        </div>
        <div className="el-sum text-5xl font-semibold tracking-tight">
          {sum}{landing ? <span className="text-white/60"> → {squareName(t, landing)}</span> : null}
        </div>
      </div>
    </div>
  );
}

function CardOverlay({ card, player, t }: { card: DrawnCard; player: Lookup; t: Texts }) {
  const look = DECK_LOOK[card.deck];
  const text = t.cards[card.id];
  const by = player(card.by);
  return (
    <div className="el-overlay fixed inset-0 z-30 grid place-items-center bg-zinc-950/75" style={{ animationDuration: `${CARD_MS}ms` }}>
      <div className="flex flex-col items-center gap-6">
        {by && <div className="animate-enter"><PlayerChip player={by} size="lg" /></div>}
        <div className="sf-paper relative flex w-[50rem] flex-col items-center gap-4 overflow-hidden rounded-[1.75rem] bg-[#f4efe3] pb-8 text-ink shadow-[0_2rem_5rem_rgb(0_0_0/0.6)]" style={{ animationDelay: '150ms' }}>
          <div className="flex w-full items-center justify-center gap-3 py-3 text-xl font-bold tracking-[0.2em] text-white uppercase" style={{ backgroundColor: look.color }}>
            <look.Icon className="size-7" /> {t.decks[card.deck]}
          </div>
          <div className="px-10 font-serif text-6xl leading-tight font-bold text-balance">{text?.title}</div>
          <div className="px-10 text-3xl text-ink/70 text-balance">{text?.body}</div>
          {card.insured && (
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

function GameOver({ state, player, t }: { state: WsPublicState; player: Lookup; t: Texts }) {
  const ranked = [...state.order].sort((a, b) => (state.winners.includes(b) ? 1 : 0) - (state.winners.includes(a) ? 1 : 0) || netWorth(state, b) - netWorth(state, a));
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
          const h = state.players[id];
          if (!p || !h) return null;
          return (
            <div key={id} className="animate-slide-in flex w-[44rem] items-center gap-4 rounded-2xl border border-white/[0.08] bg-zinc-900/85 px-5 py-2" style={{ animationDelay: `${300 + i * 90}ms` }}>
              <span className="w-8 text-2xl font-semibold text-white/40 tabular-nums">{i + 1}</span>
              {state.winners.includes(id) ? <Crown className="size-6 text-accent" /> : <Medal className="size-6 text-white/30" />}
              <PlayerChip player={p} size="lg" />
              <div className="ml-auto flex flex-col items-end leading-tight">
                <span className="text-3xl font-semibold tabular-nums">{t.money(capital(h))}</span>
                <span className="text-sm text-white/45 tabular-nums">{t.netWorth} {t.money(netWorth(state, id))}</span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="text-xl text-white/45">{t.vipPlayAgain(vip?.name ?? 'VIP')}</div>
    </div>
  );
}

function Board({ state, player, t, children }: { state: WsPublicState; player: Lookup; t: Texts; children: ReactNode }) {
  const tracks = TRACKS.map((n) => `${n}fr`).join(' ');
  return (
    <div className="relative size-full">
      <div className="grid size-full gap-1" style={{ gridTemplateColumns: tracks, gridTemplateRows: tracks }}>
        {Array.from({ length: SQUARES }, (_, i) => <Cell key={i} sq={i + 1} state={state} player={player} t={t} />)}
        {children}
      </div>
      <Pieces state={state} player={player} />
    </div>
  );
}

export default function StockFeverTV({ state, lobby }: TVGameProps<WsPublicState>) {
  const t = useT(STRINGS);
  const { shown, overlay } = useStaged(state);
  const player: Lookup = (id) => lobby.players.find((p) => p.id === id);
  if (shown.phase === 'setup') {
    return <div className="flex h-full flex-col overflow-hidden py-10 text-center"><Setup state={shown} lobby={lobby} player={player} t={t} /></div>;
  }
  if (shown.phase === 'gameOver') {
    return <div className="flex h-full flex-col overflow-hidden py-10 text-center"><GameOver state={shown} player={player} t={t} /></div>;
  }
  const landing = overlay?.kind === 'dice' && shown.players[overlay.roll.by]
    ? moveTarget(shown.players[overlay.roll.by].pos, overlay.roll.values.reduce((a, b) => a + b, 0))
    : undefined;
  return (
    <div className="flex h-full gap-5 overflow-hidden px-6 py-5 text-center">
      <div className="flex min-w-0 flex-1 justify-center">
        <Board state={shown} player={player} t={t}>
          <Centre state={shown} player={player} t={t} />
        </Board>
      </div>
      <div className="flex w-[21rem] shrink-0 flex-col gap-2 overflow-hidden">
        {shown.order.map((id) => <PlayerRow key={id} state={shown} id={id} player={player} t={t} />)}
      </div>
      {overlay?.kind === 'dice' && <DiceOverlay key={overlay.roll.seq} roll={overlay.roll} player={player} t={t} landing={landing} />}
      {overlay?.kind === 'card' && <CardOverlay key={overlay.card.seq} card={overlay.card} player={player} t={t} />}
    </div>
  );
}
