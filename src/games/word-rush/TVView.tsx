import { useT } from '../../core/i18n';
import type { LobbyState, PlayerInfo } from '../../core/protocol';
import { PlayerChip, secondsLeft, useNow } from '../../core/ui';
import type { TVGameProps } from '../types';
import { TEAM_COLORS, canBegin, wordDelta, type TeamState, type WrPublicState } from './rules';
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
        return (
          <div
            key={i}
            className={`w-48 rounded-2xl p-3 transition-all ${active ? 'scale-110 ring-4 ring-white/80' : 'opacity-80'}`}
            style={{ backgroundColor: TEAM_COLORS[i] }}
          >
            <div className="text-lg font-bold">{t.teams[i]}</div>
            <div className="text-5xl font-black tabular-nums">{team.score}</div>
            <div className="mt-2 h-2 rounded-full bg-black/30">
              <div className="h-2 rounded-full bg-white transition-all" style={{ width: `${pct}%` }} />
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
    <div className="flex justify-center gap-6">
      {teams.map((team, i) => (
        <div key={i} className="w-64 rounded-3xl bg-white/10 p-5" style={{ borderTop: `0.6rem solid ${TEAM_COLORS[i]}` }}>
          <div className="mb-3 text-2xl font-black" style={{ color: TEAM_COLORS[i] }}>{t.teams[i]}</div>
          <div className="flex flex-col items-start gap-2">
            {team.playerIds.map((id) => {
              const p = player(id);
              return p ? <PlayerChip key={id} player={p} size="lg" /> : null;
            })}
            {team.playerIds.length < 2 && <div className="text-lg text-white/60">{t.needMorePlayers}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

function Countdown({ endsAt, total }: { endsAt: number; total: number }) {
  const now = useNow(100);
  const remainingMs = Math.max(0, endsAt - now);
  const secs = secondsLeft(endsAt, now);
  const r = 45;
  const c = 2 * Math.PI * r;
  const urgent = secs <= 10;
  return (
    <div className={`relative h-80 w-80 ${secs <= 5 && secs > 0 ? 'animate-pulse-soft' : ''}`}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="rgba(0,0,0,0.25)" stroke="rgba(255,255,255,0.15)" strokeWidth="8" />
        <circle
          cx="50" cy="50" r={r} fill="none"
          stroke={urgent ? '#ef4444' : '#facc15'} strokeWidth="8" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - remainingMs / (total * 1000))}
          style={{ transition: 'stroke-dashoffset 0.1s linear' }}
        />
      </svg>
      <div className={`absolute inset-0 flex items-center justify-center text-9xl font-black tabular-nums ${urgent ? 'text-red-400' : ''}`}>
        {secs}
      </div>
    </div>
  );
}

export default function WordRushTV({ state, lobby }: TVGameProps<WrPublicState>) {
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
    <div className="flex h-full flex-col items-center gap-6 px-10 pt-6 pb-16 text-center">
      <h1 className="text-4xl font-black tracking-tight text-yellow-300 drop-shadow">🗣️ {t.title}</h1>

      {state.phase === 'setup' && (
        <div className="flex flex-1 flex-col items-center justify-center gap-8">
          <div className="text-4xl font-bold">{t.pickTeams}</div>
          <TeamColumns teams={state.teams} player={player} />
          <div className="text-2xl text-white/80">
            {t.settingsLine(state.settings.roundSeconds, state.settings.targetScore, state.settings.skipPenalty)}
          </div>
          <div className="text-2xl text-white/70">
            {canBegin(state.teams) ? t.vipStarts(vip?.name ?? 'VIP') : t.teamsNeedTwo}
          </div>
        </div>
      )}

      {state.phase === 'turnIntro' && (
        <div className="flex flex-1 flex-col items-center justify-center gap-6">
          <Scoreboard state={state} />
          <div className="animate-pop mt-6 text-8xl font-black" style={{ color: teamColor }}>{teamName}</div>
          <div className="text-4xl">
            {t.describing} {giver ? <PlayerChip player={giver} size="lg" /> : '–'}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 text-3xl">
            {t.guessing} {guessers.map((p) => <PlayerChip key={p.id} player={p} size="lg" />)}
          </div>
          {giver && !giver.connected ? (
            <div className="mt-4 text-center text-3xl text-orange-200">{t.waitingForGiver(giver.name)}</div>
          ) : (
            <div className="animate-pulse-soft mt-4 text-3xl text-yellow-200">{t.pressStart(giver?.name ?? t.theDescriber)}</div>
          )}
        </div>
      )}

      {state.phase === 'playing' && (
        <div className="flex w-full flex-1 items-center justify-around">
          <div className="flex w-1/4 flex-col items-center gap-4">
            <div className="text-5xl font-black" style={{ color: teamColor }}>{teamName}</div>
            <div className="text-3xl">🗣️ {giver?.name}</div>
            <div className="text-2xl text-white/70">{t.guessers(guessers.map((p) => p.name).join(', '))}</div>
          </div>
          <div className="relative">
            <Countdown endsAt={state.turnEndsAt} total={state.settings.roundSeconds} />
            {state.lastEvent && (
              <div
                key={state.lastEvent.seq}
                className={`animate-flash-up pointer-events-none absolute inset-x-0 top-0 text-8xl font-black ${state.lastEvent.result === 'CORRECT' ? 'text-green-400' : 'text-red-400'}`}
              >
                {state.lastEvent.result === 'CORRECT' ? '+1 ✓' : state.settings.skipPenalty ? `−${state.settings.skipPenalty}` : t.pass}
              </div>
            )}
          </div>
          <div className="flex w-1/4 flex-col items-center gap-3">
            <div className="flex gap-6 text-4xl font-black">
              <span className="text-green-400">✓ {state.correctCount}</span>
              <span className="text-red-400">⏭ {state.skipCount}</span>
            </div>
            <div className="flex w-full flex-col items-center gap-2">
              {[...state.words].reverse().slice(0, 7).map((e, i) => (
                <span
                  key={state.words.length - i}
                  className={`${i === 0 ? 'animate-pop' : ''} rounded-xl px-4 py-1 text-3xl font-bold ${
                    e.result === 'CORRECT' ? 'bg-green-500/80' : 'bg-red-500/60 line-through'
                  }`}
                  style={{ opacity: 1 - i * 0.12 }}
                >
                  {e.result === 'CORRECT' ? '✓' : '⏭'} {e.word}
                </span>
              ))}
              {state.words.length === 0 && <div className="text-2xl text-white/50">{t.wordsAppearHere}</div>}
            </div>
          </div>
        </div>
      )}
      {state.phase === 'playing' && <Scoreboard state={state} />}

      {state.phase === 'turnSummary' && (
        <div className="flex flex-1 flex-col items-center gap-5">
          <div className="text-6xl font-black" style={{ color: teamColor }}>
            {t.timeUpScored(teamName, t.points(state.words.reduce((s, e) => s + wordDelta(e.result, state.settings), 0)))}
          </div>
          <div className="flex max-w-6xl flex-wrap justify-center gap-3">
            {state.words.map((e, i) => (
              <span
                key={i}
                className={`rounded-xl px-4 py-2 text-3xl font-bold ${
                  e.result === 'CORRECT' ? 'bg-green-500/80' : e.result === 'SKIP' ? 'bg-red-500/60 line-through' : 'bg-white/20'
                }`}
              >
                {e.result === 'CORRECT' ? '✓' : e.result === 'SKIP' ? '⏭' : '⏰'} {e.word}
              </span>
            ))}
            {state.words.length === 0 && <div className="text-3xl text-white/60">{t.noWords}</div>}
          </div>
          <div className="mt-auto"><Scoreboard state={state} /></div>
          <div className="text-2xl text-white/70">{t.pressNextTeam(giver?.name ?? t.theDescriber)}</div>
        </div>
      )}

      {state.phase === 'gameOver' && (
        <div className="flex flex-1 flex-col items-center justify-center gap-8">
          <div className="text-8xl">🏆</div>
          <div className="animate-pop text-8xl font-black" style={{ color: TEAM_COLORS[winner] }}>
            {state.teams.length === 1 ? t.youDidIt : t.teamWins(t.teams[winner])}
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            {(state.teams[winner]?.playerIds ?? []).map((id) => {
              const p = player(id);
              return p ? <PlayerChip key={id} player={p} size="lg" /> : null;
            })}
          </div>
          <Scoreboard state={state} />
          <div className="text-2xl text-white/70">{t.vipNext(vip?.name ?? 'VIP')}</div>
        </div>
      )}
    </div>
  );
}
