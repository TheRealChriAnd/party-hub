import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowBigDown, ArrowBigUp, ArrowDownRight, ArrowUpRight, Coins, Crown, Landmark, Medal, Newspaper, Percent, Trophy, TrendingUp } from 'lucide-react';
import { useT } from '../../core/i18n';
import type { LobbyState, PlayerInfo } from '../../core/protocol';
import { playSound } from '../../core/sound';
import { PlayerChip } from '../../core/ui';
import type { TVGameProps } from '../types';
import { CompanyIcon, LOOK, Sparkline } from './companies';
import { COMPANIES, MIN_PLAYERS, START_PRICE, dividendPerShare, netWorth, shareValue, type CompanyId, type LogEntry, type Roll, type SfPublicState } from './rules';
import { STRINGS } from './strings';

type Lookup = (id: string | null | undefined) => PlayerInfo | undefined;

const ROLL_MS = 3400;
const DIVIDEND_MS = 4400;
const NEWS_MS = 6200;
const overlayMs = (r: Roll) => (r.move === 'news' ? NEWS_MS : r.move === 'dividend' ? DIVIDEND_MS : ROLL_MS);

/**
 * Holds the board on the old prices while the dice overlay plays, so the new prices land after it.
 */
function useStaged(state: SfPublicState) {
  const [shown, setShown] = useState(state);
  const [overlay, setOverlay] = useState<Roll | null>(null);
  const latest = useRef(state);
  const lastSeq = useRef(state.roll?.seq ?? 0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    latest.current = state;
    const roll = state.roll;
    if (roll && roll.seq !== lastSeq.current) {
      lastSeq.current = roll.seq;
      if (timer.current) clearTimeout(timer.current);
      setOverlay(roll);
      timer.current = setTimeout(() => {
        timer.current = null;
        setOverlay(null);
        setShown(latest.current);
      }, overlayMs(roll) - 300);
    } else if (!timer.current || state.phase === 'gameOver' || state.phase === 'setup') {
      setShown(state);
    }
  }, [state]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return { shown, overlay };
}

function Header({ state }: { state: SfPublicState }) {
  const t = useT(STRINGS);
  const s = state.settings;
  const playing = state.phase === 'roll' || state.phase === 'trade';
  return (
    <div className="flex items-center gap-3 text-2xl text-white/70">
      <TrendingUp className="size-7 text-accent" strokeWidth={1.75} />
      <span className="font-semibold">{t.title}</span>
      {playing && (
        <span className="text-white/40">
          · {s.length === 'rounds' ? t.roundOf(state.round, s.rounds) : `${t.round(state.round)} · ${t.raceTo(t.money(s.target))}`}
        </span>
      )}
    </div>
  );
}

function Change({ value, className = '' }: { value: number; className?: string }) {
  const up = value > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold tabular-nums ${up ? 'bg-good/15 text-good' : 'bg-bad/15 text-bad'} ${className}`}>
      <Icon className="size-[1.1em]" strokeWidth={2.5} />
      {Math.abs(value)}
    </span>
  );
}

function CompanyCard({ state, company, player, index }: { state: SfPublicState; company: CompanyId; player: Lookup; index: number }) {
  const t = useT(STRINGS);
  const { color } = LOOK[company];
  const price = state.prices[company];
  const change = state.roll?.changes[company] ?? 0;
  const focus = state.roll?.company === company || change !== 0;
  const pct = Math.round(((price - START_PRICE) / START_PRICE) * 100);
  const holders = state.order
    .map((id) => ({ p: player(id), qty: state.players[id]?.shares[company] ?? 0 }))
    .filter((h) => h.p && h.qty > 0)
    .sort((a, b) => b.qty - a.qty);
  return (
    <div
      className="animate-enter relative flex min-h-0 flex-col overflow-hidden rounded-3xl border bg-zinc-900/85 p-4 text-left transition-[border-color,box-shadow,transform] duration-700"
      style={{
        animationDelay: `${index * 60}ms`,
        borderColor: focus ? `${color}aa` : 'rgb(255 255 255 / 0.08)',
        boxShadow: focus ? `0 0 70px -24px ${color}` : undefined,
        transform: focus ? 'translateY(-0.25rem)' : undefined,
      }}
    >
      <div className="flex items-center gap-3">
        <CompanyIcon company={company} className="size-12" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-xl font-semibold">{t.short[company]}</div>
          <div className="truncate text-base text-white/45">{t.companies[company]}</div>
        </div>
        {change !== 0 && <Change key={state.roll?.seq} value={change} className="animate-enter-scale shrink-0 text-lg" />}
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3">
        <span key={price} className="animate-bump text-[3.25rem] leading-tight font-semibold tracking-tight tabular-nums">{t.money(price)}</span>
        {pct !== 0 && <span className={`text-lg tabular-nums ${pct > 0 ? 'text-good/80' : 'text-bad/80'}`}>{pct > 0 ? '+' : ''}{pct}%</span>}
      </div>
      <Sparkline points={state.history[company]} color={color} className="mt-3 min-h-0 w-full flex-1" />
      <div className="mt-3 flex h-8 items-center gap-2 overflow-hidden">
        {holders.slice(0, 3).map(({ p, qty }) => (
          <span key={p!.id} className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] py-0.5 pr-2.5 pl-0.5">
            <PlayerChip player={p!} size="sm" />
            <span className="text-sm text-white/65 tabular-nums">{qty}</span>
          </span>
        ))}
        {holders.length > 3 && <span className="text-sm text-white/45">+{holders.length - 3}</span>}
      </div>
    </div>
  );
}

const rowSize = (players: number) => (players > 5 ? { row: 3.9, h: 3.5 } : { row: 4.6, h: 4 });

function Leaderboard({ state, player }: { state: SfPublicState; player: Lookup }) {
  const t = useT(STRINGS);
  const worth = (id: string) => (state.players[id] ? netWorth(state.players[id], state.prices) : 0);
  const ranked = [...state.order].sort((a, b) => worth(b) - worth(a));
  const { row, h: rowH } = rowSize(state.order.length);
  return (
    <div className="relative shrink-0" style={{ height: `${state.order.length * row}rem` }}>
      {state.order.map((id) => {
        const p = player(id);
        const h = state.players[id];
        if (!p || !h) return null;
        const rank = ranked.indexOf(id);
        const current = state.current === id;
        return (
          <div
            key={id}
            className={`absolute inset-x-0 flex items-center gap-3 rounded-2xl border px-4 transition-all duration-700 ${
              current ? 'border-accent/50 bg-accent/10' : 'border-white/[0.08] bg-zinc-900/85'
            } ${p.connected ? '' : 'opacity-45'}`}
            style={{ top: `${rank * row}rem`, height: `${rowH}rem` }}
          >
            <span className="w-6 text-xl font-semibold text-white/35 tabular-nums">{rank + 1}</span>
            <PlayerChip player={p} />
            {h.loan > 0 && <span className="rounded-full bg-bad/15 px-2 py-0.5 text-sm whitespace-nowrap text-bad tabular-nums">{t.loan} {t.money(h.loan)}</span>}
            <div className="ml-auto flex flex-col items-end leading-tight">
              <span key={worth(id)} className="animate-bump flex items-center gap-1.5 text-2xl font-semibold tabular-nums">
                {rank === 0 && <Crown className="size-5 text-accent" />}
                {t.money(worth(id))}
              </span>
              <span className="text-sm whitespace-nowrap text-white/45 tabular-nums">
                {t.cash} {t.money(h.cash)} · {t.stocks} {t.money(shareValue(h, state.prices))}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LogLine({ entry, player }: { entry: LogEntry; player: Lookup }) {
  const t = useT(STRINGS);
  const name = player(entry.playerId)?.name ?? '?';
  const money = t.money(entry.amount);
  const text =
    entry.kind === 'buy' ? t.bought(name, entry.qty ?? 0, t.short[entry.company!])
    : entry.kind === 'sell' ? t.sold(name, entry.qty ?? 0, t.short[entry.company!])
    : entry.kind === 'borrow' ? t.borrowed(name, money)
    : entry.kind === 'repay' ? t.repaid(name, money)
    : t.paidInterest(name, money);
  return (
    <div className="animate-slide-in flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2 text-lg text-white/70">
      {entry.company ? <CompanyIcon company={entry.company} className="size-8" />
        : <div className="grid size-8 shrink-0 place-items-center rounded-[28%] bg-white/[0.06] text-white/60">{entry.kind === 'interest' ? <Percent className="size-4" /> : <Landmark className="size-4" />}</div>}
      <span className="min-w-0 flex-1 truncate text-left">{text}</span>
      {entry.kind === 'buy' || entry.kind === 'sell' ? <span className="text-white/40 tabular-nums">{money}</span> : null}
    </div>
  );
}

function Play({ state, player }: { state: SfPublicState; player: Lookup }) {
  const t = useT(STRINGS);
  const cur = player(state.current);
  return (
    <div className="flex min-h-0 w-full flex-1 gap-6">
      <div className="grid min-h-0 flex-1 grid-cols-3 grid-rows-2 gap-5">
        {COMPANIES.map((c, i) => <CompanyCard key={c} state={state} company={c} player={player} index={i} />)}
      </div>
      <div className="flex min-h-0 w-[25rem] shrink-0 flex-col gap-4">
        {cur && (
          <div key={cur.id} className="animate-enter flex items-center gap-4 rounded-3xl border border-white/[0.08] bg-zinc-900/85 p-4">
            <PlayerChip player={cur} size="lg" />
            <span className={`ml-auto text-xl text-white/60 ${state.phase === 'roll' ? 'animate-breathe' : ''}`}>
              {state.phase === 'roll' ? t.rolling : t.trading}
            </span>
          </div>
        )}
        <Leaderboard state={state} player={player} />
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden [mask-image:linear-gradient(to_bottom,black_65%,transparent)]">
          {[...state.log].reverse().slice(0, 6).map((e) => <LogLine key={e.seq} entry={e} player={player} />)}
        </div>
      </div>
    </div>
  );
}

function Face({ children, className = '', style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div className={`grid size-40 place-items-center rounded-[2rem] border-2 border-white/70 bg-[#fbf7ee] text-ink shadow-[inset_0_-0.5rem_0_rgb(0_0_0/0.08)] ${className}`} style={style}>
      {children}
    </div>
  );
}

const MOVE_ICONS = { up: ArrowBigUp, down: ArrowBigDown, dividend: Coins, news: Newspaper };

function Payouts({ roll, player }: { roll: Roll; player: Lookup }) {
  const t = useT(STRINGS);
  const list = Object.entries(roll.payouts).filter(([, n]) => n !== 0);
  return (
    <div className="flex flex-wrap justify-center gap-3">
      {list.map(([id, n], i) => {
        const p = player(id);
        if (!p) return null;
        return (
          <div key={id} className="sf-pop flex items-center gap-2 rounded-full border border-white/10 bg-zinc-900/90 py-1 pr-4 pl-1" style={{ animationDelay: `${1300 + i * 120}ms` }}>
            <PlayerChip player={p} />
            <span className={`text-2xl font-semibold tabular-nums ${n > 0 ? 'text-good' : 'text-bad'}`}>{n > 0 ? '+' : '−'}{t.money(Math.abs(n))}</span>
          </div>
        );
      })}
    </div>
  );
}

function RollOverlay({ roll, player }: { roll: Roll; player: Lookup }) {
  const t = useT(STRINGS);
  const ms = overlayMs(roll);
  const { color, Icon } = LOOK[roll.company];
  const MoveIcon = MOVE_ICONS[roll.move];
  const change = roll.changes[roll.company] ?? 0;
  const name = t.short[roll.company];
  const newsCard = roll.news ? t.news[roll.news] : null;
  const total = Object.values(roll.changes).reduce((a, b) => a + (b ?? 0), 0) + Object.values(roll.payouts).reduce((a, b) => a + b, 0);

  useEffect(() => {
    const good = roll.move === 'news' ? total >= 0 : roll.move === 'dividend' ? !roll.noDividend : change > 0;
    const sound = roll.move === 'dividend' && good ? 'coins' : good ? 'correct' : 'skip';
    const first = setTimeout(() => playSound(roll.move === 'news' ? 'card' : sound), 900);
    const second = roll.move === 'news' ? setTimeout(() => playSound(good ? 'correct' : 'threat'), 1900) : null;
    return () => { clearTimeout(first); if (second) clearTimeout(second); };
  }, [roll, total, change]);

  let result: ReactNode;
  if (roll.move === 'up' || roll.move === 'down') {
    result = (
      <div className={`el-sum text-6xl font-semibold tracking-tight ${change > 0 ? 'text-good' : change < 0 ? 'text-bad' : 'text-white/70'}`}>
        {change > 0 ? t.rose(name, change) : change < 0 ? t.fell(name, -change) : t.stuck(name)}
      </div>
    );
  } else if (roll.move === 'dividend') {
    const paid = Object.keys(roll.payouts).length > 0;
    result = (
      <>
        <div className={`el-sum text-5xl font-semibold tracking-tight ${roll.noDividend ? 'text-white/70' : 'text-accent'}`}>
          {roll.noDividend ? t.noDividend(name) : t.dividendPaid(name, t.money(dividendPerShare(roll.amount)))}
        </div>
        {!roll.noDividend && (paid ? <Payouts roll={roll} player={player} /> : <div className="el-sum text-2xl text-white/50">{t.noShareholders}</div>)}
      </>
    );
  } else if (newsCard) {
    result = (
      <div className="sf-paper flex w-[54rem] flex-col items-center gap-4 rounded-[1.75rem] bg-[#f4efe3] px-10 py-7 text-ink shadow-[0_2rem_5rem_rgb(0_0_0/0.6)]">
        <div className="flex items-center gap-2 text-lg font-bold tracking-[0.2em] text-rose-700 uppercase">
          <Newspaper className="size-6" /> {t.breaking}
        </div>
        <div className="font-serif text-6xl leading-tight font-bold text-balance">{newsCard.head}</div>
        <div className="text-2xl text-ink/70 text-balance">{newsCard.body}</div>
        {Object.keys(roll.changes).length > 0 && (
          <div className="mt-1 flex flex-wrap justify-center gap-3">
            {COMPANIES.filter((c) => roll.changes[c]).map((c, i) => (
              <div key={c} className="sf-pop flex items-center gap-2 rounded-2xl bg-ink/[0.06] py-1 pr-3 pl-1" style={{ animationDelay: `${1900 + i * 110}ms` }}>
                <CompanyIcon company={c} className="size-10" />
                <Change value={roll.changes[c]!} className="text-xl" />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const by = player(roll.by);
  return (
    <div className="el-overlay fixed inset-0 z-20 grid place-items-center bg-zinc-950/75" style={{ animationDuration: `${ms}ms` }}>
      <div className="flex flex-col items-center gap-8">
        {by && <div className="animate-enter"><PlayerChip player={by} size="lg" /></div>}
        <div className="flex gap-8">
          <div className="el-tumble drop-shadow-[0_2rem_2rem_rgb(0_0_0/0.5)]" style={{ ['--from' as string]: '-45vw' }}>
            <Face className="border-transparent text-white" style={{ background: `linear-gradient(145deg, ${color}, ${color}99)` }}>
              <Icon className="size-20" strokeWidth={1.8} />
            </Face>
          </div>
          <div className="el-tumble drop-shadow-[0_2rem_2rem_rgb(0_0_0/0.5)]" style={{ ['--from' as string]: '0vw', animationDelay: '80ms' }}>
            <Face className={roll.move === 'up' ? 'text-emerald-600' : roll.move === 'down' ? 'text-rose-600' : roll.move === 'dividend' ? 'text-amber-600' : 'text-sky-700'}>
              <MoveIcon className="size-24" strokeWidth={1.6} />
            </Face>
          </div>
          {roll.move !== 'news' && (
            <div className="el-tumble drop-shadow-[0_2rem_2rem_rgb(0_0_0/0.5)]" style={{ ['--from' as string]: '45vw', animationDelay: '160ms' }}>
              <Face><span className="text-7xl font-bold tabular-nums">{roll.amount}</span></Face>
            </div>
          )}
        </div>
        {result}
      </div>
    </div>
  );
}

function Setup({ state, lobby, player }: { state: SfPublicState; lobby: LobbyState; player: Lookup }) {
  const t = useT(STRINGS);
  const vip = lobby.players.find((p) => p.isVip);
  const enough = lobby.players.length >= MIN_PLAYERS;
  const s = state.settings;
  const extras = [s.news && t.newsOn, s.dividends && t.dividendsOn, s.loans && t.loansOn].filter(Boolean) as string[];
  return (
    <div className="flex flex-1 items-center justify-center gap-16">
      <div className="grid w-[34rem] shrink-0 grid-cols-2 gap-4">
        {COMPANIES.map((c, i) => (
          <div key={c} className="animate-enter-scale flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-zinc-900/85 p-3 text-left" style={{ animationDelay: `${i * 70}ms` }}>
            <CompanyIcon company={c} className="size-12" />
            <div className="min-w-0">
              <div className="truncate text-xl font-semibold">{t.short[c]}</div>
              <div className="text-white/45 tabular-nums">{t.money(START_PRICE)}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="flex max-w-2xl flex-col gap-6 text-left">
        <p className="animate-enter text-3xl leading-snug font-medium text-white/85 text-balance">{t.howTo}</p>
        <p className="animate-enter text-2xl text-white/60" style={{ animationDelay: '80ms' }}>{t.howDice}</p>
        <div key={JSON.stringify(s)} className="animate-enter rounded-2xl border border-accent/25 bg-accent/[0.07] px-5 py-3 text-xl text-accent-soft">
          {t.settingsLine({ rounds: s.length === 'rounds' ? t.roundsLine(s.rounds) : t.targetLine(t.money(s.target)), extras })}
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

function GameOver({ state, player }: { state: SfPublicState; player: Lookup }) {
  const t = useT(STRINGS);
  const worth = (id: string) => (state.players[id] ? netWorth(state.players[id], state.prices) : 0);
  const ranked = [...state.order].sort((a, b) => worth(b) - worth(a));
  const winners = state.winners.map((id) => player(id)?.name).filter(Boolean);
  const vip = ranked.map((id) => player(id)).find((p) => p?.isVip);
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6">
      <div className="cc-win grid size-28 place-items-center rounded-full border border-accent/40 bg-accent/10 text-accent shadow-[0_0_80px_-10px_var(--color-accent)]">
        <Trophy className="size-16" strokeWidth={1.5} />
      </div>
      <div className="animate-enter text-6xl font-semibold tracking-tight">{winners.length === 1 ? t.winnerIs(winners[0]!) : t.tie}</div>
      <div className="flex flex-col gap-2.5">
        {ranked.map((id, i) => {
          const p = player(id);
          if (!p) return null;
          return (
            <div key={id} className="animate-slide-in flex w-[36rem] items-center gap-4 rounded-2xl border border-white/[0.08] bg-zinc-900/85 px-5 py-2" style={{ animationDelay: `${300 + i * 90}ms` }}>
              <span className="w-8 text-2xl font-semibold text-white/40 tabular-nums">{i + 1}</span>
              {state.winners.includes(id) ? <Trophy className="size-6 text-accent" /> : <Medal className="size-6 text-white/30" />}
              <PlayerChip player={p} size="lg" />
              <span className="ml-auto text-3xl font-semibold tabular-nums">{t.money(worth(id))}</span>
            </div>
          );
        })}
      </div>
      <div className="flex gap-3">
        {COMPANIES.map((c, i) => (
          <div key={c} className="animate-enter flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-zinc-900/85 py-1.5 pr-3 pl-1.5" style={{ animationDelay: `${700 + i * 60}ms` }}>
            <CompanyIcon company={c} className="size-9" />
            <span className="text-lg tabular-nums">{t.money(state.prices[c])}</span>
          </div>
        ))}
      </div>
      <div className="text-xl text-white/45">{t.vipPlayAgain(vip?.name ?? 'VIP')}</div>
    </div>
  );
}

export default function StockFeverTV({ state, lobby }: TVGameProps<SfPublicState>) {
  const { shown, overlay } = useStaged(state);
  const player: Lookup = (id) => lobby.players.find((p) => p.id === id);
  return (
    <div className="flex h-full flex-col items-center gap-5 overflow-hidden px-12 pt-8 pb-12 text-center">
      <Header state={shown} />
      {shown.phase === 'setup' && <Setup state={shown} lobby={lobby} player={player} />}
      {(shown.phase === 'roll' || shown.phase === 'trade') && <Play state={shown} player={player} />}
      {shown.phase === 'gameOver' && <GameOver state={shown} player={player} />}
      {overlay && <RollOverlay key={overlay.seq} roll={overlay} player={player} />}
    </div>
  );
}