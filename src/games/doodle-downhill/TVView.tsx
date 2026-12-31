import { useCallback, useState, type ReactNode } from 'react';
import { Check, Crown, Flag, Medal, Mountain, PenLine, RotateCw, Trophy } from 'lucide-react';
import { playerColor } from '../../core/colors';
import { useT } from '../../core/i18n';
import type { LobbyState, PlayerInfo } from '../../core/protocol';
import { PlayerChip, secondsLeft, useNow } from '../../core/ui';
import type { TVGameProps } from '../types';
import { levelById, LEVELS, type Level } from './levels';
import type { Stroke } from './physics';
import { CRASH_MS, INTRO_MS, STYLE_POINTS, styleOf, type DdPublicState, type PublicRun, type Reaction, type Score } from './rules';
import { Splatter } from './splatter';
import { REACTION_COLORS, REACTION_ICONS, VehicleIcon } from './VehicleIcon';
import { Contract } from './Contract';
import { RunCanvas, type Hud } from './RunCanvas';
import { STRINGS } from './strings';
import solutions from './solutions.json';

type Lookup = (id: string | null | undefined) => PlayerInfo | undefined;

const DEMO_LEVEL = LEVELS[0];
const DEMO: Stroke[] = (solutions as Record<string, number[][]>)[DEMO_LEVEL.id].map((pts) => ({ pts }));

function names(list: (PlayerInfo | undefined)[], and: string) {
  const n = list.filter(Boolean).map((p) => p!.name);
  return n.length <= 1 ? (n[0] ?? '') : `${n.slice(0, -1).join(', ')} ${and} ${n[n.length - 1]}`;
}

function Header({ state }: { state: DdPublicState }) {
  const t = useT(STRINGS);
  const level = levelById(state.levelId ?? '');
  return (
    <div className="flex items-center gap-3 text-2xl text-white/70">
      <Mountain className="size-7 text-accent" strokeWidth={1.75} />
      <span className="font-semibold">{t.title}</span>
      {state.round > 0 && state.phase !== 'setup' && state.phase !== 'gameOver' && (
        <span className="text-white/40">· {t.round(state.round, state.settings.rounds)}</span>
      )}
      {level && state.phase !== 'gameOver' && <span className="text-white/40">· {t.levels[level.id]}</span>}
    </div>
  );
}

function Scoreboard({ state, lobby }: { state: DdPublicState; lobby: LobbyState }) {
  const ranked = [...lobby.players].filter((p) => p.id in state.scores).sort((a, b) => (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0));
  const best = Math.max(1, ...Object.values(state.scores));
  return (
    <div className="flex flex-wrap justify-center gap-3">
      {ranked.map((p) => {
        const score = state.scores[p.id] ?? 0;
        return (
          <div key={p.id} className={`flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-zinc-900/85 px-3.5 py-1.5 ${p.connected ? '' : 'opacity-40'}`}>
            <PlayerChip player={p} />
            <span key={score} className="animate-bump flex items-center gap-1 text-2xl font-semibold tabular-nums">
              {score === best && score > 0 && <Crown className="size-5 text-accent" />}
              {score}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** The course fills the whole TV; the HUD floats on soft gradients at the top and bottom edges. */
function FullBleed({ canvas, top, corner, bottom, children }: { canvas: ReactNode; top: ReactNode; corner: ReactNode; bottom: ReactNode; children?: ReactNode }) {
  return (
    <div className="absolute inset-0 overflow-hidden">
      {canvas}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-zinc-950/70 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-zinc-950/70 to-transparent" />
      {/* Centred, clear of the start ramp in the top-left corner. */}
      <div className="absolute inset-x-0 top-0 flex flex-col items-center gap-2 pt-6">{top}</div>
      <div className="absolute top-6 right-10 flex flex-col items-end gap-3">{corner}</div>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2.5 px-10 pb-6">{bottom}</div>
      {children}
    </div>
  );
}

function Setup({ state, lobby, player, tvNow }: { state: DdPublicState; lobby: LobbyState; player: Lookup; tvNow: () => number }) {
  const t = useT(STRINGS);
  const vip = lobby.players.find((p) => p.isVip);
  const [start] = useState(() => tvNow() + 1200);
  const flip = useCallback((back: boolean) => t.plusFlip(back), [t]);
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center gap-12">
      <div className="animate-enter-scale relative aspect-video w-[46rem] shrink-0 overflow-hidden rounded-3xl border border-white/10 shadow-[0_30px_80px_-30px_rgb(0_0_0/0.9)]">
        <RunCanvas level={DEMO_LEVEL} strokes={DEMO} color="#fbbf24" startAt={start} clock={tvNow} sounds={false} loopAfter={2500}
          labels={{ flip }} className="size-full" />
      </div>
      <div className="flex max-w-xl flex-col gap-6 text-left">
        <p className="animate-enter text-3xl leading-snug font-medium text-white/85 text-balance">{t.howTo}</p>
        <p className="animate-enter flex items-start gap-3 text-2xl text-white/60" style={{ animationDelay: '80ms' }}>
          <RotateCw className="mt-1 size-7 shrink-0 text-accent" /> {t.howFlips}
        </p>
        <div key={JSON.stringify(state.settings)} className="animate-enter rounded-2xl border border-accent/25 bg-accent/[0.07] px-5 py-3 text-xl text-accent-soft">
          {t.settingsLine(state.settings.rounds, state.settings.drawSeconds)}
        </div>
        <div className="flex flex-wrap gap-2.5">
          {lobby.players.map((p, i) => (
            <div key={p.id} className="animate-enter-scale" style={{ animationDelay: `${i * 50}ms` }}>
              <PlayerChip player={p} size="lg" />
            </div>
          ))}
        </div>
        <div className="animate-breathe text-2xl text-white/55">{t.vipStarts(player(vip?.id)?.name ?? 'VIP')}</div>
      </div>
    </div>
  );
}

function Drawing({ state, lobby, level, player, tvNow }: { state: DdPublicState; lobby: LobbyState; level: Level; player: Lookup; tvNow: () => number }) {
  const t = useT(STRINGS);
  const now = useNow(200, tvNow);
  const left = secondsLeft(state.drawEndsAt, now);
  const total = state.settings.drawSeconds;
  const allIn = state.drawing.every((id) => state.submitted.includes(id) || !player(id)?.connected);
  return (
    <FullBleed
      canvas={<RunCanvas level={level} strokes={[]} color="#e0f2fe" startAt={null} clock={tvNow} className="size-full" />}
      top={
        <>
          <Header state={state} />
          <div className="flex items-center gap-3 text-3xl font-semibold">
            <PenLine className="size-8 text-accent" /> {left === 0 ? t.timeUp : allIn ? t.allIn : t.drawNow}
          </div>
        </>
      }
      corner={
        <>
          <div className={`relative grid size-20 shrink-0 place-items-center rounded-full bg-zinc-950/70 text-3xl font-semibold tabular-nums ${left <= 10 ? 'text-rose-300' : ''}`}>
            <svg className="absolute inset-0 -rotate-90" viewBox="0 0 40 40">
              <circle cx="20" cy="20" r="18" fill="none" stroke="rgb(255 255 255 / 0.1)" strokeWidth="3" />
              <circle cx="20" cy="20" r="18" fill="none" stroke={left <= 10 ? '#fb7185' : '#fbbf24'} strokeWidth="3" strokeLinecap="round"
                strokeDasharray={113.1} strokeDashoffset={113.1 * (1 - left / total)} className="transition-[stroke-dashoffset] duration-1000 ease-linear" />
            </svg>
            {left}
          </div>
          <Contract level={level} className="flex-col items-end text-2xl" />
        </>
      }
      bottom={
        <>
          <div className="flex flex-wrap justify-center gap-2.5">
            {state.drawing.map((id) => {
              const p = player(id);
              if (!p) return null;
              const ok = state.submitted.includes(id);
              return (
                <div key={id} className={`flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 transition-all duration-500 ${
                  ok ? 'border-good/40 bg-emerald-950/85' : 'animate-breathe border-white/10 bg-zinc-900/85'
                }`}>
                  <PlayerChip player={p} />
                  {ok ? <Check className="animate-enter-scale size-5 text-good" strokeWidth={2.5} /> : <PenLine className="size-5 text-white/35" />}
                </div>
              );
            })}
          </div>
          <Scoreboard state={state} lobby={lobby} />
        </>
      }
    />
  );
}

function Breakdown({ score, run }: { score: Score; run: PublicRun }) {
  const t = useT(STRINGS);
  const rows = (['flips', 'extra', 'goal', 'ink', 'contract'] as const).filter((k) => score[k] > 0);
  const style = styleOf(run);
  return (
    <div className="flex flex-col gap-1.5 text-2xl">
      {rows.map((k, i) => (
        <div key={k} className="animate-slide-in flex items-center justify-between gap-10" style={{ animationDelay: `${200 + i * 140}ms` }}>
          <span className="text-white/65">{t.breakdown[k]}</span>
          <span className="font-semibold tabular-nums">+{score[k]}</span>
        </div>
      ))}
      {style > 0 && (
        <div key={style} className="animate-bump flex items-center justify-between gap-10 text-fuchsia-200">
          <span>{t.style}</span>
          <span className="font-semibold tabular-nums">+{style}</span>
        </div>
      )}
      {run.result.status !== 'goal' && score.flips + score.extra > 0 && <div className="text-lg text-white/45">{t.halfPoints}</div>}
      <div className="animate-enter-scale mt-2 flex items-center justify-between gap-10 border-t border-white/10 pt-3 text-4xl font-semibold"
        style={{ animationDelay: `${300 + rows.length * 140}ms` }}>
        <span>{t.pts(score.total + style)}</span>
        <span className="text-xl text-white/45">{t.inkUsed(run.ink)}</span>
      </div>
    </div>
  );
}

/** A cheap per-string number, so each voter's burst rises at its own spot. */
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Each crowd reaction bursts up from the bottom of the screen (pure CSS, so it costs nothing per frame). */
function Reactions({ votes, player }: { votes: Record<string, Reaction>; player: Lookup }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {Object.entries(votes).map(([voter, r]) => {
        const Icon = REACTION_ICONS[r];
        const h = hash(voter);
        const x = 12 + (h % 76);
        const p = player(voter);
        return (
          <div key={voter}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="dd-react absolute bottom-24" style={{
                left: `${x + ((i * 37 + h) % 9) - 4}%`, animationDelay: `${i * 160}ms`,
                ['--dx' as string]: `${((h >> (i + 2)) % 120) - 60}px`,
              }}>
                <Icon className={`${i === 0 ? 'size-20' : 'size-12'} ${REACTION_COLORS[r]} drop-shadow-[0_4px_12px_rgb(0_0_0/0.6)]`} strokeWidth={2} />
              </div>
            ))}
            <div className="dd-react absolute bottom-20 rounded-full bg-zinc-900/90 px-3 py-1 text-lg font-semibold whitespace-nowrap"
              style={{ left: `${x}%`, ['--dx' as string]: '0px', color: playerColor(p?.colorIdx ?? 0) }}>
              {p?.name} +{STYLE_POINTS}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Showcase({ state, lobby, level, player, tvNow }: { state: DdPublicState; lobby: LobbyState; level: Level; player: Lookup; tvNow: () => number }) {
  const t = useT(STRINGS);
  const run = state.runs[state.runIndex];
  const now = useNow(250, tvNow);
  const [hud, setHud] = useState<Hud | null>(null);
  // Crash marks stay for the whole round, so later riders pass everyone's wipeouts (the component is keyed by round).
  const [splatter] = useState(() => new Splatter());
  const flip = useCallback((back: boolean) => t.plusFlip(back), [t]);
  if (!run) return null;
  const p = player(run.playerId);
  const color = playerColor(p?.colorIdx ?? 0);
  const intro = now < state.runStartsAt + INTRO_MS;
  // After a crash the rider tumbles for a while before the result shows.
  const ended = !!hud && hud.status !== 'running' && (hud.status !== 'crash' || now >= state.runStartsAt + INTRO_MS + run.ms + CRASH_MS);
  return (
    <FullBleed
      canvas={
        <RunCanvas key={`${state.round}-${state.runIndex}`} level={level} strokes={run.strokes} color={color}
          startAt={state.runStartsAt + INTRO_MS} clock={tvNow} onHud={setHud} labels={{ flip }} vehicle={run.vehicle} splatter={splatter} name={p?.name}
          className="size-full" />
      }
      top={
        <>
          <Header state={state} />
          <div className="flex items-center gap-4 text-3xl font-semibold">
            {p && <PlayerChip player={p} size="lg" />}
            <span className="text-xl text-white/55 tabular-nums">{state.runIndex + 1}/{state.runs.length}</span>
          </div>
        </>
      }
      corner={<Contract level={level} hud={hud ?? undefined} goal={hud?.status === 'goal'} className="flex-col items-end text-2xl" />}
      bottom={<Scoreboard state={state} lobby={lobby} />}
    >
      {intro && (
        <div className="absolute inset-0 grid place-items-center bg-zinc-950/55">
          <div className="animate-enter-scale flex flex-col items-center gap-4 rounded-3xl border border-white/10 bg-zinc-900/90 px-14 py-8">
            <div className="eyebrow text-xl">{t.upNext}</div>
            {p && <PlayerChip player={p} size="lg" />}
            <div className="flex items-center gap-3 text-2xl text-white/70">
              <VehicleIcon id={run.vehicle} color={color} className="size-16" />
              {t.vehicles[run.vehicle]}
            </div>
          </div>
        </div>
      )}
      {!intro && <Reactions key={state.runIndex} votes={run.votes} player={player} />}
      {ended && hud && (
        <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/45">
          <div className="animate-enter-scale flex min-w-[26rem] flex-col gap-4 rounded-3xl border border-white/10 bg-zinc-900/95 px-10 py-7 text-left shadow-2xl">
            <div className={`text-5xl font-semibold tracking-tight ${hud.status === 'goal' ? 'text-good' : 'text-rose-300'}`}>
              {t.status[hud.status]}
            </div>
            {hud.lost > 0 && <div className="-mt-2 text-xl text-white/50">{t.lost(hud.lost)}</div>}
            <Breakdown score={run.score} run={run} />
          </div>
        </div>
      )}
    </FullBleed>
  );
}

function RoundEnd({ state, player }: { state: DdPublicState; player: Lookup }) {
  const t = useT(STRINGS);
  const ids = Object.keys(state.roundScores).filter((id) => player(id));
  ids.sort((a, b) => state.roundScores[b] - state.roundScores[a] || (state.scores[b] ?? 0) - (state.scores[a] ?? 0));
  const vip = Object.keys(state.scores).map((id) => player(id)).find((p) => p?.isVip);
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6">
      {state.runs.length === 0 && <div className="text-2xl text-white/55">{t.noTracks}</div>}
      <div className="animate-enter-scale flex items-center gap-4 text-[2.5rem] font-semibold">
        <Flag className="size-9 text-accent" strokeWidth={1.75} /> {t.roundScores}
      </div>
      <div className="flex flex-col gap-2.5">
        {ids.map((id, i) => {
          const p = player(id)!;
          const run = state.runs.find((r) => r.playerId === id);
          return (
            <div key={id} className="animate-slide-in flex w-[42rem] items-center gap-4 rounded-2xl border border-white/[0.08] bg-zinc-900/85 px-5 py-2"
              style={{ animationDelay: `${200 + i * 90}ms` }}>
              <span className="w-8 text-2xl font-semibold text-white/40 tabular-nums">{i + 1}</span>
              <PlayerChip player={p} size="lg" />
              <span className={`text-lg ${run?.result.status === 'goal' ? 'text-good' : 'text-white/45'}`}>{run ? t.status[run.result.status] : '–'}</span>
              <span className="ml-auto text-2xl font-semibold text-accent tabular-nums">+{state.roundScores[id]}</span>
              <span className="w-24 text-right text-3xl font-semibold tabular-nums">{state.scores[id] ?? 0}</span>
            </div>
          );
        })}
      </div>
      <div className="text-xl text-white/45">{t.nextBy(vip?.name ?? 'VIP')}</div>
    </div>
  );
}

function GameOver({ state, player }: { state: DdPublicState; player: Lookup }) {
  const t = useT(STRINGS);
  const winners = state.winners.map((id) => player(id));
  const ranked = Object.keys(state.scores).sort((a, b) => state.scores[b] - state.scores[a]);
  const vip = ranked.map((id) => player(id)).find((p) => p?.isVip);
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6">
      <div className="animate-enter-scale grid size-28 place-items-center rounded-full border border-accent/40 bg-accent/10 text-accent shadow-[0_0_80px_-10px_var(--color-accent)]">
        <Trophy className="size-16" strokeWidth={1.5} />
      </div>
      <div className="animate-enter text-6xl font-semibold tracking-tight">
        {winners.length === 1 ? t.gameWinner(winners[0]?.name ?? '') : t.gameWinners(names(winners, t.and))}
      </div>
      <div className="flex flex-col gap-2.5">
        {ranked.map((id, i) => {
          const p = player(id);
          if (!p) return null;
          return (
            <div key={id} className="animate-slide-in flex w-[30rem] items-center gap-4 rounded-2xl border border-white/[0.08] bg-zinc-900/85 px-5 py-2"
              style={{ animationDelay: `${300 + i * 90}ms` }}>
              <span className="w-8 text-2xl font-semibold text-white/40 tabular-nums">{i + 1}</span>
              {state.winners.includes(id) ? <Trophy className="size-6 text-accent" /> : <Medal className="size-6 text-white/30" />}
              <PlayerChip player={p} size="lg" />
              <span className="ml-auto text-3xl font-semibold tabular-nums">{state.scores[id]}</span>
            </div>
          );
        })}
      </div>
      <div className="text-xl text-white/45">{t.vipNext(vip?.name ?? 'VIP')}</div>
    </div>
  );
}

export default function DoodleDownhillTV({ state, lobby, tvNow }: TVGameProps<DdPublicState>) {
  const player: Lookup = (id) => lobby.players.find((p) => p.id === id);
  const level = levelById(state.levelId ?? '');
  if ((state.phase === 'drawing' || state.phase === 'showcase') && level) {
    return (
      <div className="relative h-full overflow-hidden">
        {state.phase === 'drawing'
          ? <Drawing key={state.round} state={state} lobby={lobby} level={level} player={player} tvNow={tvNow} />
          : <Showcase key={state.round} state={state} lobby={lobby} level={level} player={player} tvNow={tvNow} />}
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col items-center gap-5 overflow-hidden px-12 pt-8 pb-16 text-center">
      <Header state={state} />
      {state.phase === 'setup' && <Setup state={state} lobby={lobby} player={player} tvNow={tvNow} />}
      {state.phase === 'roundEnd' && <RoundEnd key={state.round} state={state} player={player} />}
      {state.phase === 'gameOver' && <GameOver state={state} player={player} />}
    </div>
  );
}
