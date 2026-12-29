import { ArrowLeftRight, Crown, Layers, Route as RouteIcon, Swords, Trophy } from 'lucide-react';
import { useT } from '../../core/i18n';
import { PlayerChip } from '../../core/ui';
import type { TVGameProps } from '../types';
import { Board } from './Board';
import { FEATURES } from './features';
import { MAX_PLAYERS, MIN_PLAYERS, type ElPublicState, type LogEntry } from './rules';
import { Cards, Dice, logText, promptFor, seatNames } from './shared';
import { STRINGS } from './strings';

function Seats({ state, names }: { state: ElPublicState; names: string[] }) {
  const over = state.phase === 'gameOver';
  const order = over ? state.seats.map((_, i) => i).sort((a, b) => state.seats[b].vp - state.seats[a].vp) : state.seats.map((_, i) => i);
  return (
    <div className="flex flex-col gap-2">
      {order.map((i) => {
        const s = state.seats[i];
        const active = !over && i === state.current;
        const winner = over && i === state.winner;
        return (
          <div
            key={s.playerId}
            className={`rounded-2xl border px-4 py-3 transition-all duration-500 ${s.gone ? 'opacity-35' : ''} ${
              active || winner ? 'border-white/20 bg-white/[0.08]' : 'border-white/[0.06] bg-white/[0.025]'
            }`}
            style={active || winner ? { boxShadow: `inset 0.25rem 0 0 0 ${s.color}` } : undefined}
          >
            <div className="flex items-center gap-3">
              <span className="size-3.5 shrink-0 rounded-full ring-2 ring-black/30" style={{ backgroundColor: s.color }} />
              <span className="min-w-0 flex-1 truncate text-xl font-medium">{names[i]}</span>
              {winner && <Crown className="size-5 text-accent" />}
              <span key={s.vp} className="animate-bump text-3xl font-semibold tabular-nums tracking-tight">{s.vp}</span>
            </div>
            <div className="mt-1.5 flex items-center gap-4 pl-6.5 text-base text-white/50">
              <span className="inline-flex items-center gap-1.5 tabular-nums"><Layers className="size-4" />{s.cards}</span>
              <span className="inline-flex items-center gap-1.5 tabular-nums"><span className="grid h-4 w-3 place-items-center rounded-[3px] border border-current text-[0.55rem] font-bold">?</span>{s.devCards}</span>
              <span className={`inline-flex items-center gap-1.5 tabular-nums ${state.army === i ? 'text-accent' : ''}`}><Swords className="size-4" />{s.knights}</span>
              <span className={`inline-flex items-center gap-1.5 tabular-nums ${state.longest === i ? 'text-accent' : ''}`}><RouteIcon className="size-4" />{s.routeLength}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LogLine({ entry, names, state }: { entry: LogEntry; names: string[]; state: ElPublicState }) {
  const t = useT(STRINGS);
  if (entry.k === 'produce') {
    const seats = Object.entries(entry.gains);
    if (!seats.length) return <span className="text-white/40">{t.noProduction}</span>;
    return (
      <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {seats.map(([seat, hand]) => (
          <span key={seat} className="inline-flex items-center gap-2">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: state.seats[Number(seat)]?.color }} />
            <Cards hand={hand} size="size-5" />
          </span>
        ))}
      </span>
    );
  }
  if (entry.k === 'trade') {
    return (
      <span className="flex flex-wrap items-center gap-2">
        {logText(entry, t, names)}
        <Cards hand={entry.give} size="size-4.5" />
        <ArrowLeftRight className="size-4 text-white/40" />
        <Cards hand={entry.get} size="size-4.5" />
      </span>
    );
  }
  if (entry.k === 'gold') {
    return <span className="flex items-center gap-2">{logText(entry, t, names)} <Cards hand={entry.got} size="size-4.5" /></span>;
  }
  const seat = 'seat' in entry && typeof entry.seat === 'number' ? entry.seat : null;
  return (
    <span className="flex items-center gap-2">
      {seat !== null && <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: state.seats[seat]?.color }} />}
      {logText(entry, t, names)}
    </span>
  );
}

function Setup({ state, lobby }: TVGameProps<ElPublicState>) {
  const t = useT(STRINGS);
  const players = lobby.players.filter((p) => p.connected);
  const vip = lobby.players.find((p) => p.isVip);
  const on = FEATURES.filter((f) => state.settings.features[f.id]);
  return (
    <div className="flex h-full gap-8 p-8 pb-20">
      <div className="animate-enter-scale min-w-0 flex-1">
        <Board state={{ ...state, seats: [] }} iso className="size-full drop-shadow-[0_2rem_3rem_rgb(0_0_0/0.5)]" />
      </div>
      <div className="flex w-[26rem] shrink-0 flex-col justify-center gap-7">
        <div className="animate-enter">
          <div className="eyebrow">{t.playersRange}</div>
          <h1 className="mt-1 text-6xl font-semibold tracking-tight">{t.title}</h1>
          <p className="mt-3 text-xl leading-snug text-white/55">{t.description}</p>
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
        <div className="animate-breathe text-xl text-white/60">
          {players.length < MIN_PLAYERS ? t.needPlayers(players.length) : players.length > MAX_PLAYERS ? t.tooManyPlayers : vip ? t.vipSetsUp(vip.name) : ''}
        </div>
      </div>
    </div>
  );
}

export default function EverlandsTV({ state, lobby }: TVGameProps<ElPublicState>) {
  const t = useT(STRINGS);
  if (state.phase === 'setup') return <Setup state={state} lobby={lobby} />;

  const names = seatNames(state, lobby);
  const over = state.phase === 'gameOver';
  const currentColor = state.seats[state.current]?.color;
  const recent = state.log.slice(-6).reverse();
  const trade = state.trade;
  const rolled = state.dice ? { sum: state.dice.values[0] + state.dice.values[1], seq: state.dice.seq } : null;

  return (
    <div className="flex h-full gap-6 p-6 pb-20">
      <div className="relative min-w-0 flex-1">
        <Board state={state} iso rolled={rolled} className="size-full drop-shadow-[0_2rem_3rem_rgb(0_0_0/0.5)]" />
        {over && state.winner !== null && (
          <div className="absolute inset-0 grid place-items-center">
            <div className="animate-enter-scale card flex flex-col items-center gap-3 px-14 py-10 text-center" style={{ borderColor: `${state.seats[state.winner].color}80` }}>
              <Trophy className="size-14 text-accent" strokeWidth={1.5} />
              <div className="text-6xl font-semibold tracking-tight">{t.wins(names[state.winner])}</div>
              <div className="text-2xl text-white/55">{t.vp(state.seats[state.winner].vp)}</div>
            </div>
          </div>
        )}
      </div>

      <aside className="flex w-[24rem] shrink-0 flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="text-2xl font-semibold tracking-tight">{t.title}</div>
          <div className="inline-flex items-center gap-2 text-lg text-white/50"><Trophy className="size-5" />{state.settings.targetVp}</div>
        </div>

        <div className="card flex items-center gap-4 p-4" style={currentColor && !over ? { borderColor: `${currentColor}60` } : undefined}>
          <div key={`${state.phase}-${state.current}`} className="animate-enter min-w-0 flex-1 text-xl font-medium leading-snug">
            {promptFor(state, t, names)}
          </div>
          <Dice dice={state.dice} className="size-12" />
        </div>

        <Seats state={state} names={names} />

        {trade && (
          <div className="animate-slide-in card flex flex-col gap-2 p-4" style={{ borderColor: `${state.seats[trade.seat].color}60` }}>
            <div className="text-lg font-medium">{t.offerFrom(names[trade.seat])}</div>
            <div className="flex items-center gap-3 text-lg">
              <Cards hand={trade.give} size="size-6" />
              <ArrowLeftRight className="size-5 text-white/40" />
              <Cards hand={trade.get} size="size-6" />
            </div>
            {trade.declined.length > 0 && (
              <div className="text-base text-white/40">{t.declinedBy(trade.declined.map((s) => names[s]).join(', '))}</div>
            )}
          </div>
        )}

        <div className="relative flex min-h-0 flex-1 flex-col gap-2 overflow-hidden text-lg text-white/70 [mask-image:linear-gradient(to_bottom,black_60%,transparent)]">
          {recent.map((e) => (
            <div key={e.seq} className="animate-slide-in">
              <LogLine entry={e} names={names} state={state} />
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
