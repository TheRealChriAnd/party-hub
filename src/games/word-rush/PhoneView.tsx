import type { ReactNode } from 'react';
import {
  ArrowRight, Check, Clock, Lightbulb, Medal, Megaphone, Minus, Play, Plus, RotateCcw, Shuffle, SkipForward, Timer as TimerIcon, Trophy, UserRoundCog,
} from 'lucide-react';
import { useT } from '../../core/i18n';
import { PlayerChip, secondsLeft, useNow } from '../../core/ui';
import type { PhoneGameProps } from '../types';
import {
  ROUND_SECONDS_OPTIONS, SKIP_PENALTY_OPTIONS, TARGET_SCORE_OPTIONS, TEAM_COLORS,
  canBegin, maxTeamsFor, wordDelta,
  type WordResult, type WrAction, type WrPrivateState, type WrPublicState,
} from './rules';
import { STRINGS } from './strings';

function Big({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`animate-enter flex flex-1 flex-col items-center justify-center gap-4 text-center ${className}`}>{children}</div>;
}

function IconBadge({ children, color }: { children: ReactNode; color?: string }) {
  return (
    <div
      className="animate-enter-scale grid size-20 place-items-center rounded-full border border-white/10 bg-white/[0.04]"
      style={color ? { borderColor: `${color}55`, backgroundColor: `${color}14`, color } : undefined}
    >
      {children}
    </div>
  );
}

function TeamLabel({ name, color }: { name: string; color: string }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-white/10 px-3 py-1 text-sm font-medium text-white/75">
      <span className="size-2 rounded-full" style={{ backgroundColor: color }} />
      {name}
    </div>
  );
}

function Choice<T extends number>({ label, options, value, format, onPick }: {
  label: string; options: T[]; value: T; format: (v: T) => string; onPick: (v: T) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="eyebrow">{label}</div>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o}
            onClick={() => onPick(o)}
            aria-pressed={o === value}
            className={`rounded-xl border px-3.5 py-2 text-sm font-medium transition-all duration-300 ${
              o === value ? 'border-accent/50 bg-accent/10 text-accent-soft' : 'border-white/10 bg-white/[0.03] text-white/65'
            }`}
          >
            {format(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

function Timer({ endsAt, tvNow }: { endsAt: number; tvNow: () => number }) {
  const secs = secondsLeft(endsAt, useNow(200, tvNow));
  const urgent = secs <= 10;
  return (
    <div
      className={`inline-flex items-center gap-2.5 rounded-full border px-5 py-2 text-3xl font-semibold tabular-nums transition-colors duration-500 ${
        urgent ? 'border-bad/40 bg-bad/10 text-rose-300' : 'border-white/10 bg-white/[0.04]'
      }`}
    >
      <TimerIcon className="size-6 opacity-70" />
      <span key={urgent ? secs : undefined} className={urgent ? 'animate-bump' : ''}>{secs}</span>
    </div>
  );
}

const RESULT_STYLE: Record<WordResult, string> = {
  CORRECT: 'border-good/30 bg-good/10 text-emerald-50',
  SKIP: 'border-white/[0.08] bg-white/[0.03] text-white/45',
  TIMEOUT: 'border-white/[0.08] bg-white/[0.03] text-white/60',
};

export default function WordRushPhone({ state, privateState, lobby, me, sendAction, tvNow }: PhoneGameProps<WrPublicState, WrPrivateState>) {
  const t = useT(STRINGS);
  const act = (a: WrAction) => sendAction(a);
  const player = (id: string | null) => lobby.players.find((p) => p.id === id);
  const myTeam = state.teams.findIndex((team) => team.playerIds.includes(me.id));
  const isGiver = state.giverId === me.id;
  const onActiveTeam = myTeam === state.currentTeam;
  const giver = player(state.giverId);
  const teamName = t.teams[state.currentTeam];
  const teamColor = TEAM_COLORS[state.currentTeam];
  const vip = lobby.players.find((p) => p.isVip);
  const timeUp = useNow(200, tvNow) >= state.turnEndsAt;

  const tap = (result: 'CORRECT' | 'SKIP') => {
    navigator.vibrate?.(result === 'CORRECT' ? 40 : [20, 40, 20]);
    act({ type: 'WORD_RESULT', result });
  };

  switch (state.phase) {
    case 'setup':
      return (
        <div className="animate-enter flex flex-col gap-5">
          <div className="text-center text-white/60">
            {t.youAreIn[0]} <b className="font-semibold" style={{ color: TEAM_COLORS[myTeam] }}>{t.teams[myTeam] ?? '–'}</b>. {t.youAreIn[1]}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {state.teams.map((team, i) => {
              const mine = i === myTeam;
              const color = TEAM_COLORS[i];
              return (
                <button
                  key={i}
                  onClick={() => act({ type: 'JOIN_TEAM', team: i })}
                  aria-pressed={mine}
                  className="flex flex-col gap-2.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-left transition-all duration-300"
                  style={mine ? { borderColor: `${color}90`, backgroundColor: `${color}14` } : undefined}
                >
                  <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                    <span className="flex items-center gap-2">
                      <span className="size-2.5 rounded-full" style={{ backgroundColor: color }} />
                      {t.teams[i]}
                    </span>
                    {mine && <Check className="size-4" style={{ color }} />}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {team.playerIds.map((id) => {
                      const p = player(id);
                      return p ? <PlayerChip key={id} player={p} size="sm" /> : null;
                    })}
                  </div>
                </button>
              );
            })}
          </div>

          {me.isVip ? (
            <div className="card flex flex-col gap-5 p-4">
              <div className="flex items-center justify-between">
                <span className="eyebrow">{t.teamCount}</span>
                <div className="flex items-center gap-3">
                  <button className="btn btn-secondary size-10 rounded-full" disabled={state.teams.length <= 1} aria-label="−"
                    onClick={() => act({ type: 'SET_TEAM_COUNT', count: state.teams.length - 1 })}><Minus className="size-4" /></button>
                  <span key={state.teams.length} className="animate-bump w-6 text-center text-2xl font-semibold tabular-nums">{state.teams.length}</span>
                  <button className="btn btn-secondary size-10 rounded-full" disabled={state.teams.length >= maxTeamsFor(lobby.players.length)} aria-label="+"
                    onClick={() => act({ type: 'SET_TEAM_COUNT', count: state.teams.length + 1 })}><Plus className="size-4" /></button>
                </div>
              </div>
              <button className="btn btn-secondary py-2.5" onClick={() => act({ type: 'SHUFFLE_TEAMS' })}>
                <Shuffle className="size-4" /> {t.shuffle}
              </button>
              <Choice label={t.turnTime} options={ROUND_SECONDS_OPTIONS} value={state.settings.roundSeconds} format={(v) => `${v} s`}
                onPick={(v) => act({ type: 'SET_SETTINGS', settings: { roundSeconds: v } })} />
              <Choice label={t.pointsToWin} options={TARGET_SCORE_OPTIONS} value={state.settings.targetScore} format={String}
                onPick={(v) => act({ type: 'SET_SETTINGS', settings: { targetScore: v } })} />
              <Choice label={t.passCosts} options={SKIP_PENALTY_OPTIONS} value={state.settings.skipPenalty} format={(v) => (v ? `−${t.points(v)}` : t.free)}
                onPick={(v) => act({ type: 'SET_SETTINGS', settings: { skipPenalty: v } })} />
              <button className="btn btn-primary mt-1 py-4 text-lg" disabled={!canBegin(state.teams)} onClick={() => act({ type: 'BEGIN' })}>
                <Play className="size-5 fill-current" /> {t.startGame}
              </button>
              {!canBegin(state.teams) && <div className="-mt-2 text-center text-sm text-white/50">{t.teamsNeedTwoShort}</div>}
            </div>
          ) : (
            <div className="animate-breathe text-center text-white/55">{t.waitingForVip(vip?.name ?? 'VIP')}</div>
          )}
        </div>
      );

    case 'turnIntro':
      return (
        <Big key={`intro-${state.giverId}`}>
          <TeamLabel name={teamName} color={teamColor} />
          {isGiver ? (
            <>
              <div className="text-3xl font-semibold tracking-tight">{t.yourTurn}</div>
              <div className="max-w-xs leading-relaxed text-white/60">{t.howTo}</div>
              <div className="relative mt-6 w-full">
                <div className="animate-breathe absolute -inset-1 rounded-[1.75rem] bg-good/30 blur-xl" />
                <button className="btn btn-good relative w-full rounded-3xl py-8 text-3xl tracking-wide uppercase" onClick={() => act({ type: 'START_TURN' })}>
                  <Play className="size-7 fill-current" /> {t.start}
                </button>
              </div>
              <button className="mt-3 text-sm text-white/45 underline-offset-4 hover:underline" onClick={() => act({ type: 'NEXT_GIVER' })}>{t.skipMe}</button>
            </>
          ) : (
            <>
              <IconBadge color={onActiveTeam ? teamColor : undefined}>
                {onActiveTeam ? <Lightbulb className="size-8" strokeWidth={1.75} /> : <Megaphone className="size-8 text-white/70" strokeWidth={1.75} />}
              </IconBadge>
              <div className="text-3xl font-semibold tracking-tight">{onActiveTeam ? t.youGuess : t.cheer}</div>
              <div className="flex flex-wrap items-center justify-center gap-2 text-lg text-white/60">
                {giver ? <PlayerChip player={giver} /> : t.someone} {t.describesFor(onActiveTeam ? t.you : teamName)}
              </div>
              {giver && !giver.connected && <div className="text-rose-200">{t.waitingForGiver(giver.name)}</div>}
              {me.isVip && (
                <button className="btn btn-secondary mt-6 px-4 py-2.5 text-sm" onClick={() => act({ type: 'NEXT_GIVER' })}>
                  <UserRoundCog className="size-4" /> {t.switchDescriber}
                </button>
              )}
            </>
          )}
        </Big>
      );

    case 'playing':
      if (isGiver) {
        return (
          <div className="animate-enter flex flex-1 flex-col gap-4">
            <div className="flex justify-center"><Timer endsAt={state.turnEndsAt} tvNow={tvNow} /></div>
            <div className="flex flex-1 items-center justify-center rounded-[1.75rem] bg-zinc-50 p-6 text-center text-ink shadow-[0_30px_80px_-30px_rgb(251_191_36/0.35)]">
              <span key={timeUp ? 'up' : privateState?.word} className="animate-enter-scale text-5xl font-semibold tracking-tight break-words">
                {timeUp ? t.timeUp : (privateState?.word ?? '…')}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button className="btn btn-secondary flex-col rounded-3xl py-9 text-xl tracking-wider uppercase" disabled={timeUp || !privateState}
                onClick={() => tap('SKIP')}>
                <SkipForward className="size-7 text-white/60" />
                {t.pass}{state.settings.skipPenalty ? ` −${state.settings.skipPenalty}` : ''}
              </button>
              <button className="btn btn-good flex-col rounded-3xl py-9 text-xl tracking-wider uppercase" disabled={timeUp || !privateState}
                onClick={() => tap('CORRECT')}>
                <Check className="size-8" strokeWidth={2.5} />
                {t.correct}
              </button>
            </div>
          </div>
        );
      }
      return (
        <Big>
          <Timer endsAt={state.turnEndsAt} tvNow={tvNow} />
          <div className="mt-4 text-4xl font-semibold tracking-tight">{onActiveTeam ? t.guess : t.listen}</div>
          <div className="text-lg text-white/60">{t.isDescribingFor(giver?.name ?? t.someone, teamName)}</div>
          <div className="mt-2 flex gap-3 text-2xl font-semibold tabular-nums">
            <span className="inline-flex items-center gap-2 rounded-full border border-good/25 bg-good/[0.08] px-4 py-1 text-good">
              <Check className="size-5" strokeWidth={2.5} /> <span key={state.correctCount} className="animate-bump">{state.correctCount}</span>
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-1 text-white/50">
              <SkipForward className="size-5" /> <span key={state.skipCount} className="animate-bump">{state.skipCount}</span>
            </span>
          </div>
          {!onActiveTeam && <div className="text-sm text-white/40">{t.noHints}</div>}
        </Big>
      );

    case 'turnSummary': {
      const canEdit = isGiver || me.isVip;
      return (
        <div className="animate-enter flex flex-col gap-4">
          <div className="flex flex-col items-center gap-2 text-center">
            <TeamLabel name={teamName} color={teamColor} />
            <div className="text-3xl font-semibold tracking-tight">
              {t.points(state.words.reduce((s, e) => s + wordDelta(e.result, state.settings), 0))}
            </div>
          </div>
          {canEdit && <div className="text-center text-sm text-white/50">{t.tapToFix}</div>}
          <div className="flex flex-col gap-2">
            {state.words.map((e, i) => (
              <button key={i} disabled={!canEdit} onClick={() => act({ type: 'TOGGLE_RESULT', index: i })}
                style={{ animationDelay: `${Math.min(i, 15) * 30}ms` }}
                className={`animate-enter flex items-center justify-between rounded-xl border px-4 py-3 text-left text-lg font-medium transition-colors duration-300 disabled:opacity-100 ${RESULT_STYLE[e.result]}`}>
                <span className={e.result === 'SKIP' ? 'line-through decoration-white/30' : ''}>{e.word}</span>
                {e.result === 'CORRECT' ? <Check className="size-5 text-good" strokeWidth={2.5} />
                  : e.result === 'SKIP' ? <SkipForward className="size-5 text-white/35" /> : <Clock className="size-5 text-white/40" />}
              </button>
            ))}
          </div>
          {canEdit ? (
            <button className="btn btn-primary mt-2 py-4 text-lg" onClick={() => act({ type: 'NEXT_TURN' })}>
              {t.nextTeam} <ArrowRight className="size-5" />
            </button>
          ) : (
            <div className="animate-breathe text-center text-white/55">{t.waitingFor(giver?.name ?? t.theDescriber)}</div>
          )}
        </div>
      );
    }

    case 'gameOver': {
      const won = state.winners.includes(myTeam);
      return (
        <Big>
          <IconBadge color={won ? '#fbbf24' : undefined}>
            {won ? <Trophy className="size-9" strokeWidth={1.5} /> : <Medal className="size-9 text-white/70" strokeWidth={1.5} />}
          </IconBadge>
          <div className="text-3xl font-semibold tracking-tight">
            {state.teams.length === 1 ? t.reachedGoal : won ? t.youWon : t.teamWon(t.teams[state.winners[0] ?? 0])}
          </div>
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
