import type { ReactNode } from 'react';
import { Check, Hourglass, Landmark, ScrollText, Skull, ThumbsDown, ThumbsUp, VenetianMask } from 'lucide-react';
import { useT } from '../../core/i18n';
import type { LobbyState, PlayerInfo } from '../../core/protocol';
import { PlayerChip } from '../../core/ui';
import type { TVGameProps } from '../types';
import { Boards, CardBack, PolicyCard, PowerIcon, RevealCard, RoleCard, RoleIcon, Tracker } from './Cards';
import { MAX_PLAYERS, MIN_PLAYERS, redCount, type SaPublicState } from './rules';
import { STRINGS } from './strings';

type Lookup = (id: string | null | undefined) => PlayerInfo | undefined;

function Headline({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="animate-enter flex flex-col items-center gap-3">
      <div className="flex items-center gap-4 text-5xl font-semibold tracking-tight text-balance">{children}</div>
      {sub && <div className="text-2xl text-white/55">{sub}</div>}
    </div>
  );
}

function Office({ icon, label, player }: { icon: ReactNode; label: string; player?: PlayerInfo }) {
  if (!player) return null;
  return (
    <div className="animate-enter-scale flex flex-col items-center gap-2">
      <div className="flex items-center gap-2 text-lg font-semibold tracking-wider text-accent uppercase">{icon} {label}</div>
      <PlayerChip player={player} size="lg" />
    </div>
  );
}

function Setup({ lobby, player }: { lobby: LobbyState; player: Lookup }) {
  const t = useT(STRINGS);
  const n = lobby.players.length;
  const ok = n >= MIN_PLAYERS && n <= MAX_PLAYERS;
  const vip = lobby.players.find((p) => p.isVip);
  const shown = Math.min(Math.max(n, MIN_PLAYERS), MAX_PLAYERS);
  return (
    <div className="flex flex-1 items-center justify-center gap-20">
      <div className="relative h-[24rem] w-[28rem] shrink-0 text-2xl">
        <div className="cc-deal absolute top-6 left-0 -rotate-12" style={{ animationDelay: '100ms' }}><RoleCard role="blue" className="h-72 w-52" /></div>
        <div className="cc-deal absolute top-10 left-60 rotate-12" style={{ animationDelay: '250ms' }}><RoleCard role="red" className="h-72 w-52" /></div>
        <div className="cc-deal absolute top-0 left-30 z-10" style={{ animationDelay: '420ms' }}><RoleCard role="leader" className="h-80 w-56" /></div>
      </div>
      <div className="flex max-w-2xl flex-col gap-6 text-left">
        <p className="animate-enter text-3xl leading-snug font-medium text-white/85 text-balance">{t.howTo}</p>
        <p className="animate-enter text-2xl leading-snug text-white/60" style={{ animationDelay: '80ms' }}>{t.howRounds}</p>
        <div key={shown} className="animate-enter rounded-2xl border border-accent/25 bg-accent/[0.07] px-5 py-3 text-xl text-accent-soft">
          {t.teamsLine(shown - redCount(shown), redCount(shown))}
        </div>
        <div className="flex flex-wrap gap-2.5">
          {lobby.players.map((p, i) => (
            <div key={p.id} className="animate-enter-scale" style={{ animationDelay: `${i * 50}ms` }}><PlayerChip player={p} size="lg" /></div>
          ))}
        </div>
        <div className="animate-breathe text-2xl text-white/55">{ok ? t.vipStarts(player(vip?.id)?.name ?? 'VIP') : t.needPlayers(MIN_PLAYERS, MAX_PLAYERS)}</div>
      </div>
    </div>
  );
}

function Seats({ state, player }: { state: SaPublicState; player: Lookup }) {
  const t = useT(STRINGS);
  const showVotes = state.phase === 'voteResult';
  return (
    <div className="flex flex-wrap justify-center gap-3">
      {state.seats.map((id) => {
        const p = player(id);
        if (!p) return null;
        const out = state.out.includes(id);
        const pres = id === state.presidentId && !out;
        const chan = id === state.chancellorId && !out;
        const vote = state.votes[id];
        const waiting =
          (state.phase === 'roles' && !state.ready.includes(id)) ||
          (state.phase === 'vote' && !pres && !chan && !state.voted.includes(id));
        const done = (state.phase === 'roles' && state.ready.includes(id)) || (state.phase === 'vote' && state.voted.includes(id));
        const role = state.roles[id];
        return (
          <div
            key={id}
            className={`relative flex items-center gap-2 rounded-2xl border px-2.5 py-1.5 transition-all duration-500 ${
              pres || chan ? '-translate-y-1 border-accent/50 bg-accent/10' : 'border-white/[0.08] bg-zinc-900/85'
            } ${out ? 'sa-out' : ''} ${waiting ? 'animate-breathe' : ''}`}
          >
            <PlayerChip player={p} />
            {pres && <Landmark className="size-5 text-accent" aria-label={t.president} />}
            {chan && <ScrollText className="size-5 text-accent" aria-label={t.chancellor} />}
            {out && <Skull className="size-5 text-white/60" />}
            {state.termLimited.includes(id) && <span className="text-xs text-white/40">{t.termLimited}</span>}
            {done && <Check className="animate-enter-scale size-5 text-good" strokeWidth={2.5} />}
            {waiting && <Hourglass className="size-4 text-white/35" />}
            {role && <RoleIcon role={role} className={`size-5 ${role === 'blue' ? 'text-sky-300' : 'text-rose-300'}`} />}
            {showVotes && vote !== undefined && (
              <span
                className={`cc-drop rounded-lg px-2 py-0.5 text-base font-bold ${vote ? 'bg-good text-ink' : 'bg-bad text-ink'}`}
                style={{ animationDelay: `${state.seats.indexOf(id) * 60}ms` }}
              >
                {vote ? t.yes : t.no}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Stage({ state, player }: { state: SaPublicState; player: Lookup }) {
  const t = useT(STRINGS);
  const pres = player(state.presidentId);
  const chan = player(state.chancellorId);
  const target = player(state.powerTarget);
  switch (state.phase) {
    case 'roles':
      return (
        <>
          <div className="flex gap-4 text-xl">
            {state.seats.map((id, i) => (
              <div key={id} className="cc-deal" style={{ animationDelay: `${i * 80}ms`, rotate: `${(i - (state.seats.length - 1) / 2) * 4}deg` }}>
                <CardBack className="h-36 w-24" />
              </div>
            ))}
          </div>
          <Headline sub={t.keepSecret}><VenetianMask className="size-12 text-accent" strokeWidth={1.5} /> {t.lookAtRole}</Headline>
        </>
      );
    case 'nominate':
      return (
        <>
          <Office icon={<Landmark className="size-5" />} label={t.president} player={pres} />
          <Headline sub={t.discuss}>{t.choosingChancellor(pres?.name ?? '')}</Headline>
        </>
      );
    case 'vote':
    case 'voteResult': {
      const voters = state.seats.filter((id) => !state.out.includes(id) && id !== state.presidentId && id !== state.chancellorId).length;
      const yes = Object.values(state.votes).filter(Boolean).length;
      return (
        <>
          <div className="flex items-end gap-16">
            <Office icon={<Landmark className="size-5" />} label={t.president} player={pres} />
            <Office icon={<ScrollText className="size-5" />} label={t.chancellor} player={chan} />
          </div>
          {state.phase === 'vote' ? (
            <Headline sub={<span className="tabular-nums">{t.votesIn(state.voted.length, voters)}</span>}>{t.voteOn}</Headline>
          ) : (
            <div key="result" className="cc-win flex flex-col items-center gap-3">
              <div className={`flex items-center gap-4 text-7xl font-bold ${state.elected ? 'text-good' : 'text-bad'}`}>
                {state.elected ? <ThumbsUp className="size-16" /> : <ThumbsDown className="size-16" />}
                {state.elected ? t.elected : t.rejected}
              </div>
              <div className="text-3xl text-white/70 tabular-nums">
                {t.yes} {yes} · {t.no} {voters - yes}
              </div>
              {!state.elected && <div className="text-xl text-white/50">{t.rejectedHint}</div>}
            </div>
          )}
        </>
      );
    }
    case 'president':
    case 'chancellor': {
      const n = state.phase === 'president' ? 3 : 2;
      return (
        <>
          <div className="flex items-end gap-6 text-2xl">
            {Array.from({ length: n }, (_, i) => (
              <div key={`${state.phase}-${i}`} className="cc-deal" style={{ animationDelay: `${i * 120}ms`, rotate: `${(i - (n - 1) / 2) * 7}deg` }}>
                <CardBack className="h-48 w-32" />
              </div>
            ))}
          </div>
          <Headline>{state.phase === 'president' ? t.presidentDraws(pres?.name ?? '') : t.chancellorPicks(chan?.name ?? '')}</Headline>
        </>
      );
    }
    case 'enacted':
      return (
        <>
          {state.chaos && <div className="animate-enter text-2xl font-semibold text-accent">{t.chaos}</div>}
          <RevealCard key={state.seq} className="h-72 w-48 text-3xl">
            <PolicyCard policy={state.enacted!} className="h-full w-full" />
          </RevealCard>
          <div className="animate-enter text-5xl font-semibold" style={{ animationDelay: '900ms' }}>
            <span className={state.enacted === 'blue' ? 'text-sky-300' : 'text-rose-300'}>{state.enacted === 'blue' ? t.enactedBlue : t.enactedRed}</span>
          </div>
        </>
      );
    case 'power': {
      const power = state.power!;
      if (!target) {
        return (
          <>
            <div className="animate-enter-scale grid size-28 place-items-center rounded-full border border-rose-400/40 bg-rose-500/10 text-rose-300 shadow-[0_0_80px_-10px_rgb(244_63_94/0.7)]">
              <PowerIcon power={power} className="size-14" />
            </div>
            <Headline>{t.powerWaiting[power as 'investigate' | 'choose' | 'eliminate'](pres?.name ?? '')}</Headline>
          </>
        );
      }
      return (
        <div key="done" className="flex flex-col items-center gap-6">
          <div className={`el-medal text-3xl ${power === 'eliminate' ? 'sa-out' : ''}`}><PlayerChip player={target} size="lg" /></div>
          {power === 'investigate' && <Headline>{t.investigated(pres?.name ?? '', target.name)}</Headline>}
          {power === 'choose' && <Headline><Landmark className="size-12 text-accent" /> {t.chosen(target.name)}</Headline>}
          {power === 'eliminate' && <Headline sub={t.eliminatedHint}><Skull className="size-12 text-bad" /> {t.eliminated(target.name)}</Headline>}
        </div>
      );
    }
    default:
      return null;
  }
}

function GameOver({ state, lobby, player }: { state: SaPublicState; lobby: LobbyState; player: Lookup }) {
  const t = useT(STRINGS);
  const leader = player(state.seats.find((id) => state.roles[id] === 'leader'));
  const vip = lobby.players.find((p) => p.isVip);
  const winner = state.winner ?? 'blue';
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-8">
      <div className="cc-win flex flex-col items-center gap-3">
        <div className={`text-7xl font-bold tracking-tight ${winner === 'blue' ? 'text-sky-300' : 'text-rose-300'}`}>{t.wins[winner]}</div>
        <div className="text-3xl text-white/70">{state.winReason ? t.reason[state.winReason](leader?.name ?? '') : ''}</div>
      </div>
      <div className="flex flex-wrap justify-center gap-5">
        {state.seats.map((id, i) => {
          const p = player(id);
          const role = state.roles[id];
          if (!role) return null;
          return (
            <div key={id} className="flex flex-col items-center gap-2">
              <RevealCard delay={600 + i * 180} className={`h-44 w-32 text-sm ${role !== 'blue' && winner === 'red' ? 'drop-shadow-[0_0_30px_rgb(244_63_94/0.6)]' : ''}`}>
                <RoleCard role={role} className={`h-full w-full ${state.out.includes(id) ? 'grayscale-[0.6]' : ''}`} />
              </RevealCard>
              {p && <PlayerChip player={p} />}
            </div>
          );
        })}
      </div>
      <div className="text-xl text-white/45">{t.vipNext(vip?.name ?? 'VIP')}</div>
    </div>
  );
}

export default function SecretAllianceTV({ state, lobby }: TVGameProps<SaPublicState>) {
  const t = useT(STRINGS);
  const player: Lookup = (id) => lobby.players.find((p) => p.id === id);
  const playing = state.phase !== 'setup' && state.phase !== 'gameOver';
  return (
    <div className="relative flex h-full flex-col items-center gap-5 overflow-hidden px-12 pt-8 pb-16 text-center">
      <div className="sa-glow pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_0%_100%,rgb(37_99_235/0.16),transparent_55%),radial-gradient(ellipse_at_100%_100%,rgb(220_38_38/0.16),transparent_55%)]" />
      <div className="relative flex items-center gap-3 text-2xl text-white/70">
        <VenetianMask className="size-7 text-accent" strokeWidth={1.75} />
        <span className="font-semibold">{t.title}</span>
      </div>
      {state.phase === 'setup' && <Setup lobby={lobby} player={player} />}
      {playing && (
        <>
          <Boards state={state} className="relative shrink-0 flex-nowrap text-[0.95rem]" />
          <Tracker state={state} className="relative shrink-0 text-xl" />
          <div key={`${state.phase}-${state.seq}`} className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-8">
            <Stage state={state} player={player} />
          </div>
          <div className="relative shrink-0"><Seats state={state} player={player} /></div>
        </>
      )}
      {state.phase === 'gameOver' && (
        <div className="relative flex min-h-0 flex-1 flex-col"><GameOver state={state} lobby={lobby} player={player} /></div>
      )}
    </div>
  );
}
