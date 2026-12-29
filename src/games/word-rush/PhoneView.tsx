import type { ReactNode } from 'react';
import { useT } from '../../core/i18n';
import { PlayerChip, secondsLeft, useNow } from '../../core/ui';
import type { PhoneGameProps } from '../types';
import {
  ROUND_SECONDS_OPTIONS, SKIP_PENALTY_OPTIONS, TARGET_SCORE_OPTIONS, TEAM_COLORS,
  canBegin, maxTeamsFor, wordDelta,
  type WrAction, type WrPrivateState, type WrPublicState,
} from './rules';
import { STRINGS } from './strings';

function Big({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`flex flex-1 flex-col items-center justify-center gap-4 text-center ${className}`}>{children}</div>;
}

function Choice<T extends number>({ label, options, value, format, onPick }: {
  label: string; options: T[]; value: T; format: (v: T) => string; onPick: (v: T) => void;
}) {
  return (
    <div>
      <div className="mb-1 text-sm font-semibold text-white/70">{label}</div>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o}
            onClick={() => onPick(o)}
            className={`rounded-xl px-3 py-2 font-bold ${o === value ? 'bg-yellow-300 text-indigo-950' : 'bg-white/10'}`}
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
  return <div className={`text-5xl font-black tabular-nums ${secs <= 10 ? 'text-red-400' : 'text-yellow-300'}`}>⏱ {secs}</div>;
}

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
        <div className="flex flex-col gap-4">
          <div className="text-center text-lg">
            {t.youAreIn[0]} <b style={{ color: TEAM_COLORS[myTeam] }}>{t.teams[myTeam] ?? '–'}</b>. {t.youAreIn[1]}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {state.teams.map((team, i) => (
              <button
                key={i}
                onClick={() => act({ type: 'JOIN_TEAM', team: i })}
                className={`rounded-2xl bg-white/10 p-3 text-left ${i === myTeam ? 'ring-4 ring-white' : ''}`}
                style={{ borderTop: `6px solid ${TEAM_COLORS[i]}` }}
              >
                <div className="font-black" style={{ color: TEAM_COLORS[i] }}>{t.teams[i]}</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {team.playerIds.map((id) => {
                    const p = player(id);
                    return p ? <PlayerChip key={id} player={p} size="sm" /> : null;
                  })}
                </div>
              </button>
            ))}
          </div>

          {me.isVip ? (
            <div className="flex flex-col gap-4 rounded-2xl bg-black/20 p-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold">{t.teamCount}</span>
                <div className="flex items-center gap-3">
                  <button className="h-10 w-10 rounded-full bg-white/15 text-2xl" disabled={state.teams.length <= 1}
                    onClick={() => act({ type: 'SET_TEAM_COUNT', count: state.teams.length - 1 })}>−</button>
                  <span className="w-6 text-center text-2xl font-black">{state.teams.length}</span>
                  <button className="h-10 w-10 rounded-full bg-white/15 text-2xl" disabled={state.teams.length >= maxTeamsFor(lobby.players.length)}
                    onClick={() => act({ type: 'SET_TEAM_COUNT', count: state.teams.length + 1 })}>+</button>
                </div>
              </div>
              <button className="rounded-xl bg-white/15 py-2 font-bold" onClick={() => act({ type: 'SHUFFLE_TEAMS' })}>{t.shuffle}</button>
              <Choice label={t.turnTime} options={ROUND_SECONDS_OPTIONS} value={state.settings.roundSeconds} format={(v) => `${v} s`}
                onPick={(v) => act({ type: 'SET_SETTINGS', settings: { roundSeconds: v } })} />
              <Choice label={t.pointsToWin} options={TARGET_SCORE_OPTIONS} value={state.settings.targetScore} format={String}
                onPick={(v) => act({ type: 'SET_SETTINGS', settings: { targetScore: v } })} />
              <Choice label={t.passCosts} options={SKIP_PENALTY_OPTIONS} value={state.settings.skipPenalty} format={(v) => (v ? `−${t.points(v)}` : t.free)}
                onPick={(v) => act({ type: 'SET_SETTINGS', settings: { skipPenalty: v } })} />
              <button
                className="rounded-2xl bg-green-500 py-4 text-2xl font-black shadow-lg"
                disabled={!canBegin(state.teams)}
                onClick={() => act({ type: 'BEGIN' })}
              >
                {t.startGame}
              </button>
              {!canBegin(state.teams) && <div className="text-center text-sm text-white/70">{t.teamsNeedTwoShort}</div>}
            </div>
          ) : (
            <div className="text-center text-white/70">{t.waitingForVip(vip?.name ?? 'VIP')}</div>
          )}
        </div>
      );

    case 'turnIntro':
      return (
        <Big>
          <div className="text-2xl font-black" style={{ color: teamColor }}>{teamName}</div>
          {isGiver ? (
            <>
              <div className="text-3xl font-black">{t.yourTurn}</div>
              <div className="text-white/80">{t.howTo}</div>
              <button className="animate-pulse-soft mt-4 w-full rounded-3xl bg-green-500 py-8 text-4xl font-black shadow-xl"
                onClick={() => act({ type: 'START_TURN' })}>
                {t.start}
              </button>
              <button className="mt-2 text-sm text-white/60 underline" onClick={() => act({ type: 'NEXT_GIVER' })}>{t.skipMe}</button>
            </>
          ) : (
            <>
              <div className="text-3xl font-black">{onActiveTeam ? t.youGuess : t.cheer}</div>
              <div className="text-xl">
                {giver ? <PlayerChip player={giver} /> : t.someone} {t.describesFor(onActiveTeam ? t.you : teamName)}
              </div>
              {giver && !giver.connected && <div className="text-orange-200">{t.waitingForGiver(giver.name)}</div>}
              {me.isVip && (
                <button className="mt-6 rounded-xl bg-white/15 px-4 py-2 text-sm" onClick={() => act({ type: 'NEXT_GIVER' })}>
                  {t.switchDescriber}
                </button>
              )}
            </>
          )}
        </Big>
      );

    case 'playing':
      if (isGiver) {
        return (
          <div className="flex flex-1 flex-col gap-4">
            <div className="flex justify-center"><Timer endsAt={state.turnEndsAt} tvNow={tvNow} /></div>
            <div className="flex flex-1 items-center justify-center rounded-3xl bg-white p-4 text-center text-indigo-950 shadow-2xl">
              <span key={privateState?.word} className="animate-pop text-5xl font-black break-words">
                {timeUp ? t.timeUp : (privateState?.word ?? '…')}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <button className="rounded-3xl bg-red-500 py-10 text-3xl font-black shadow-lg active:scale-95" disabled={timeUp || !privateState}
                onClick={() => tap('SKIP')}>
                {t.pass}{state.settings.skipPenalty ? ` −${state.settings.skipPenalty}` : ''}
              </button>
              <button className="rounded-3xl bg-green-500 py-10 text-3xl font-black shadow-lg active:scale-95" disabled={timeUp || !privateState}
                onClick={() => tap('CORRECT')}>
                {t.correct}
              </button>
            </div>
          </div>
        );
      }
      return (
        <Big>
          <Timer endsAt={state.turnEndsAt} tvNow={tvNow} />
          <div className="text-4xl font-black">{onActiveTeam ? t.guess : t.listen}</div>
          <div className="text-xl">{t.isDescribingFor(giver?.name ?? t.someone, teamName)}</div>
          <div className="text-2xl font-bold">✓ {state.correctCount} · ⏭ {state.skipCount}</div>
          {!onActiveTeam && <div className="text-sm text-white/60">{t.noHints}</div>}
        </Big>
      );

    case 'turnSummary': {
      const canEdit = isGiver || me.isVip;
      return (
        <div className="flex flex-col gap-3">
          <div className="text-center text-2xl font-black" style={{ color: teamColor }}>
            {teamName}: {t.points(state.words.reduce((s, e) => s + wordDelta(e.result, state.settings), 0))}
          </div>
          {canEdit && <div className="text-center text-sm text-white/70">{t.tapToFix}</div>}
          <div className="flex flex-col gap-2">
            {state.words.map((e, i) => (
              <button key={i} disabled={!canEdit} onClick={() => act({ type: 'TOGGLE_RESULT', index: i })}
                className={`flex justify-between rounded-xl px-4 py-3 text-left text-lg font-bold disabled:opacity-100 ${
                  e.result === 'CORRECT' ? 'bg-green-600' : e.result === 'SKIP' ? 'bg-red-600/70' : 'bg-white/15'}`}>
                <span>{e.word}</span>
                <span>{e.result === 'CORRECT' ? '✓' : e.result === 'SKIP' ? '⏭' : '⏰'}</span>
              </button>
            ))}
          </div>
          {canEdit ? (
            <button className="mt-2 rounded-2xl bg-yellow-300 py-4 text-2xl font-black text-indigo-950" onClick={() => act({ type: 'NEXT_TURN' })}>
              {t.nextTeam}
            </button>
          ) : (
            <div className="text-center text-white/70">{t.waitingFor(giver?.name ?? t.theDescriber)}</div>
          )}
        </div>
      );
    }

    case 'gameOver': {
      const won = state.winners.includes(myTeam);
      return (
        <Big>
          <div className="text-7xl">{won ? '🏆' : '👏'}</div>
          <div className="text-3xl font-black">
            {state.teams.length === 1 ? t.reachedGoal : won ? t.youWon : t.teamWon(t.teams[state.winners[0] ?? 0])}
          </div>
          {me.isVip ? (
            <button className="mt-4 w-full rounded-2xl bg-green-500 py-4 text-2xl font-black" onClick={() => act({ type: 'PLAY_AGAIN' })}>
              {t.playAgain}
            </button>
          ) : (
            <div className="text-white/70">{t.vipDecides(vip?.name ?? 'VIP')}</div>
          )}
        </Big>
      );
    }
  }
}
