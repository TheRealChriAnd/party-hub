import type { CSSProperties, ReactNode } from 'react';
import { Check, Clock, MessagesSquare, SkipForward, Trophy } from 'lucide-react';
import { useT } from '../../core/i18n';
import type { LobbyState, PlayerInfo } from '../../core/protocol';
import { PlayerChip, secondsLeft, useNow } from '../../core/ui';
import type { TVGameProps } from '../types';
import { TEAM_COLORS, canBegin, wordDelta, type TeamState, type TurnEntry, type WordResult, type WrPublicState } from './rules';
import { STRINGS } from './strings';

function usePlayers(lobby: LobbyState) {
  return (id: string | null) => lobby.players.find((p) => p.id === id);
}

function Scoreboard({ state }: { state: WrPublicState }) {
  const t = useT(STRINGS);
  return (
    <div className="flex justify-center gap-4">
      {state.teams.map((team, i) => {
        const active = i === state.currentTeam && state.phase !== 'setup' && state.phase !== 'gameOver';
        const pct = Math.min(100, Math.max(0, (team.score / state.settings.targetScore) * 100));
        const color = TEAM_COLORS[i];
        return (
          <div
            key={i}
            className={`w-52 rounded-2xl border p-4 text-left transition-all duration-500 ${active ? '-translate-y-1' : 'border-white/[0.08] bg-white/[0.03] opacity-60'}`}
            style={active ? { borderColor: `${color}80`, backgroundColor: `${color}14`, boxShadow: `0 20px 50px -30px ${color}` } : undefined}
          >
            <div className="flex items-center gap-2 text-lg font-medium text-white/75">
              <span className="size-2.5 rounded-full" style={{ backgroundColor: color }} />
              {t.teams[i]}
            </div>
            <div key={team.score} className="animate-bump mt-1 origin-left text-5xl font-semibold tracking-tight tabular-nums">{team.score}</div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full transition-[width] duration-700 ease-out-expo" style={{ width: `${pct}%`, backgroundColor: color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TeamColumns({ teams, player }: { teams: TeamState[]; player: (id: string) => PlayerInfo | undefined }) {
  const t = useT(STRINGS);
  return (
    <div className="flex flex-wrap justify-center gap-6">
      {teams.map((team, i) => (
        <div
          key={i}
          className="animate-enter w-72 rounded-3xl border border-white/[0.08] bg-white/[0.03] p-6 text-left"
          style={{ animationDelay: `${i * 70}ms` }}
        >
          <div className="mb-4 flex items-center gap-3 text-2xl font-semibold">
            <span className="size-3 rounded-full" style={{ backgroundColor: TEAM_COLORS[i] }} />
            {t.teams[i]}
          </div>
          <div className="flex flex-col items-start gap-2.5">
            {team.playerIds.map((id) => {
              const p = player(id);
              return p ? <PlayerChip key={id} player={p} size="lg" /> : null;
            })}
            {team.playerIds.length < 2 && <div className="animate-breathe text-lg text-white/40">{t.needMorePlayers}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

function Countdown({ endsAt, total, tvNow }: { endsAt: number; total: number; tvNow(): number }) {
  const now = useNow(100, tvNow);
  const remainingMs = Math.max(0, endsAt - now);
  const secs = secondsLeft(endsAt, now);
  const r = 46;
  const c = 2 * Math.PI * r;
  const urgent = secs <= 10;
  const color = urgent ? 'var(--color-bad)' : 'var(--color-accent)';
  return (
    <div className="relative size-80">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="rgb(255 255 255 / 0.02)" stroke="rgb(255 255 255 / 0.07)" strokeWidth="3" />
        {[{ width: 9, opacity: 0.12 }, { width: 3.5, opacity: 1 }].map(({ width, opacity }) => (
          <circle
            key={width}
            cx="50" cy="50" r={r} fill="none"
            stroke={color} strokeWidth={width} strokeOpacity={opacity} strokeLinecap="round"
            strokeDasharray={c} strokeDashoffset={c * (1 - remainingMs / (total * 1000))}
            style={{ transition: 'stroke-dashoffset 0.1s linear, stroke 0.6s' }}
          />
        ))}
      </svg>
      <div
        key={urgent ? secs : undefined}
        className={`absolute inset-0 flex items-center justify-center text-[8rem] font-semibold tracking-tighter tabular-nums transition-colors duration-500 ${urgent ? 'animate-bump text-rose-300' : ''}`}
      >
        {secs}
      </div>
    </div>
  );
}

const RESULT_STYLE: Record<WordResult, string> = {
  CORRECT: 'border-good/25 bg-good/[0.08] text-emerald-50',
  SKIP: 'border-white/[0.06] bg-white/[0.02] text-white/40 line-through decoration-white/30',
  TIMEOUT: 'border-white/[0.06] bg-white/[0.02] text-white/50',
};

function ResultIcon({ result }: { result: WordResult }) {
  if (result === 'CORRECT') return <Check className="size-[0.8em] shrink-0 text-good" strokeWidth={2.5} />;
  if (result === 'SKIP') return <SkipForward className="size-[0.7em] shrink-0 text-white/35" />;
  return <Clock className="size-[0.7em] shrink-0 text-white/40" />;
}

function WordChip({ entry, className = '', style }: { entry: TurnEntry; className?: string; style?: CSSProperties }) {
  return (
    <span className={`inline-flex items-center gap-3 rounded-xl border px-4 py-1.5 font-medium ${RESULT_STYLE[entry.result]} ${className}`} style={style}>
      <ResultIcon result={entry.result} /> {entry.word}
    </span>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <div className="text-xl font-medium tracking-wide text-white/45 uppercase">{children}</div>;
}

export default function WordRushTV({ state, lobby, tvNow }: TVGameProps<WrPublicState>) {
  const t = useT(STRINGS);
  const player = usePlayers(lobby);
  const teamName = t.teams[state.currentTeam];
  const teamColor = TEAM_COLORS[state.currentTeam];
  const teamState = state.teams[state.currentTeam];
  const giver = player(state.giverId);
  const guessers = (teamState?.playerIds ?? []).filter((id) => id !== state.giverId).map(player).filter(Boolean) as PlayerInfo[];
  const vip = lobby.players.find((p) => p.isVip);
  const winner = state.winners[0] ?? 0;

  return (
    <div className="flex h-full flex-col items-center gap-6 px-12 pt-8 pb-20 text-center">
      <div className="flex items-center gap-3 text-2xl font-semibold tracking-tight text-white/70">
        <MessagesSquare className="size-7 text-accent" strokeWidth={1.75} /> {t.title}
      </div>

      {state.phase === 'setup' && (
        <div key="setup" className="animate-enter flex flex-1 flex-col items-center justify-center gap-10">
          <div className="text-5xl font-semibold tracking-tight">{t.pickTeams}</div>
          <TeamColumns teams={state.teams} player={player} />
          <div className="rounded-full border border-white/10 px-6 py-2 text-xl text-white/60">
            {t.settingsLine(state.settings.roundSeconds, state.settings.targetScore, state.settings.skipPenalty)}
          </div>
          <div className="text-2xl text-white/55">
            {canBegin(state.teams) ? t.vipStarts(vip?.name ?? 'VIP') : t.teamsNeedTwo}
          </div>
        </div>
      )}

      {state.phase === 'turnIntro' && (
        <div key={`intro-${state.giverId}`} className="animate-enter flex flex-1 flex-col items-center justify-center gap-8">
          <Scoreboard state={state} />
          <div className="animate-enter-scale mt-4 text-8xl font-semibold tracking-tight" style={{ color: teamColor, animationDelay: '120ms' }}>
            {teamName}
          </div>
          <div className="flex items-center gap-12">
            <div className="flex flex-col items-center gap-3">
              <Label>{t.describing}</Label>
              {giver ? <PlayerChip player={giver} size="lg" /> : '–'}
            </div>
            <span className="h-16 w-px bg-white/10" />
            <div className="flex flex-col items-center gap-3">
              <Label>{t.guessing}</Label>
              <div className="flex flex-wrap justify-center gap-3">{guessers.map((p) => <PlayerChip key={p.id} player={p} size="lg" />)}</div>
            </div>
          </div>
          {giver && !giver.connected ? (
            <div className="mt-4 text-3xl text-rose-200">{t.waitingForGiver(giver.name)}</div>
          ) : (
            <div className="animate-breathe mt-4 text-3xl text-accent-soft">{t.pressStart(giver?.name ?? t.theDescriber)}</div>
          )}
        </div>
      )}

      {state.phase === 'playing' && (
        <div key="playing" className="animate-enter flex w-full flex-1 items-center justify-between">
          <div className="flex w-[30%] flex-col items-start gap-6 text-left">
            <div className="flex items-center gap-3 text-5xl font-semibold tracking-tight" style={{ color: teamColor }}>
              {teamName}
            </div>
            <div className="flex flex-col items-start gap-2">
              <Label>{t.describing}</Label>
              {giver && <PlayerChip player={giver} size="lg" />}
            </div>
            <div className="flex flex-col items-start gap-2">
              <Label>{t.guessing}</Label>
              <div className="flex flex-wrap gap-2">{guessers.map((p) => <PlayerChip key={p.id} player={p} size="lg" />)}</div>
            </div>
          </div>
          <div className="relative">
            <Countdown endsAt={state.turnEndsAt} total={state.settings.roundSeconds} tvNow={tvNow} />
            {state.lastEvent && (
              <div
                key={state.lastEvent.seq}
                className={`animate-float-up pointer-events-none absolute inset-x-0 top-[72%] text-center text-3xl font-semibold ${state.lastEvent.result === 'CORRECT' ? 'text-good' : 'text-bad'}`}
              >
                {state.lastEvent.result === 'CORRECT' ? '+1' : state.settings.skipPenalty ? `−${state.settings.skipPenalty}` : t.pass}
              </div>
            )}
          </div>
          <div className="flex w-[30%] flex-col items-end gap-4">
            <div className="flex gap-3 text-3xl font-semibold tabular-nums">
              <span className="inline-flex items-center gap-2 rounded-full border border-good/25 bg-good/[0.08] px-4 py-1 text-good">
                <Check className="size-7" strokeWidth={2.5} /> <span key={state.correctCount} className="animate-bump">{state.correctCount}</span>
              </span>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-1 text-white/50">
                <SkipForward className="size-6" /> <span key={state.skipCount} className="animate-bump">{state.skipCount}</span>
              </span>
            </div>
            <div className="flex w-full flex-col items-end gap-2">
              {[...state.words].reverse().slice(0, 7).map((e, i) => (
                <WordChip
                  key={state.words.length - i}
                  entry={e}
                  className="animate-slide-in text-3xl transition-opacity duration-500"
                  style={{ opacity: 1 - i * 0.12 }}
                />
              ))}
              {state.words.length === 0 && <div className="text-2xl text-white/35">{t.wordsAppearHere}</div>}
            </div>
          </div>
        </div>
      )}
      {state.phase === 'playing' && <Scoreboard state={state} />}

      {state.phase === 'turnSummary' && (
        <div key="summary" className="animate-enter flex flex-1 flex-col items-center gap-8">
          <div className="text-5xl font-semibold tracking-tight">
            {t.timeUpScored(teamName, t.points(state.words.reduce((s, e) => s + wordDelta(e.result, state.settings), 0)))}
          </div>
          <div className="h-1 w-24 rounded-full" style={{ backgroundColor: teamColor }} />
          <div className="flex max-w-6xl flex-wrap justify-center gap-3">
            {state.words.map((e, i) => (
              <WordChip key={i} entry={e} className="animate-enter text-3xl" style={{ animationDelay: `${Math.min(i, 20) * 40}ms` }} />
            ))}
            {state.words.length === 0 && <div className="text-3xl text-white/45">{t.noWords}</div>}
          </div>
          <div className="mt-auto"><Scoreboard state={state} /></div>
          <div className="text-2xl text-white/55">{t.pressNextTeam(giver?.name ?? t.theDescriber)}</div>
        </div>
      )}

      {state.phase === 'gameOver' && (
        <div key="over" className="animate-enter flex flex-1 flex-col items-center justify-center gap-8">
          <div
            className="animate-enter-scale grid size-32 place-items-center rounded-full border"
            style={{ borderColor: `${TEAM_COLORS[winner]}60`, backgroundColor: `${TEAM_COLORS[winner]}14`, boxShadow: `0 0 120px -20px ${TEAM_COLORS[winner]}` }}
          >
            <Trophy className="size-14" style={{ color: TEAM_COLORS[winner] }} strokeWidth={1.5} />
          </div>
          <div className="animate-enter-scale text-8xl font-semibold tracking-tight" style={{ color: TEAM_COLORS[winner], animationDelay: '150ms' }}>
            {state.teams.length === 1 ? t.youDidIt : t.teamWins(t.teams[winner])}
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            {(state.teams[winner]?.playerIds ?? []).map((id) => {
              const p = player(id);
              return p ? <PlayerChip key={id} player={p} size="lg" /> : null;
            })}
          </div>
          <Scoreboard state={state} />
          <div className="text-2xl text-white/55">{t.vipNext(vip?.name ?? 'VIP')}</div>
        </div>
      )}
    </div>
  );
}
