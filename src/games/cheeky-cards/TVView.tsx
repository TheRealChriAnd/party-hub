import { Check, Crown, Gavel, Hand, Medal, Trophy, Vote, WalletCards } from 'lucide-react';
import { useT } from '../../core/i18n';
import type { LobbyState, PlayerInfo } from '../../core/protocol';
import { PlayerChip } from '../../core/ui';
import type { TVGameProps } from '../types';
import { AnswerCard, CardBack, FlipCard, QuestionCard } from './Cards';
import { MIN_PLAYERS, type CcPublicState, type Submission } from './rules';
import { STRINGS } from './strings';

type Lookup = (id: string | null | undefined) => PlayerInfo | undefined;

function names(list: (PlayerInfo | undefined)[], and: string) {
  const n = list.filter(Boolean).map((p) => p!.name);
  return n.length <= 1 ? (n[0] ?? '') : `${n.slice(0, -1).join(', ')} ${and} ${n[n.length - 1]}`;
}

function Scoreboard({ state, lobby }: { state: CcPublicState; lobby: LobbyState }) {
  const t = useT(STRINGS);
  const ranked = [...lobby.players].sort((a, b) => (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0));
  const best = Math.max(1, ...Object.values(state.scores));
  return (
    <div className="flex flex-wrap justify-center gap-3">
      {ranked.map((p) => {
        const score = state.scores[p.id] ?? 0;
        const won = state.roundWinners.includes(p.id);
        const judge = state.judgeId === p.id;
        return (
          <div
            key={p.id}
            className={`flex items-center gap-3 rounded-2xl border px-3.5 py-1.5 transition-all duration-500 ${
              won ? '-translate-y-1 border-accent/60 bg-accent/10 shadow-[0_18px_40px_-24px_var(--color-accent)]' : 'border-white/[0.08] bg-zinc-900/85'
            } ${p.connected ? '' : 'opacity-40'}`}
          >
            <PlayerChip player={p} />
            {judge && <Gavel className="size-5 text-accent" aria-label={t.judging} />}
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

function Header({ state }: { state: CcPublicState }) {
  const t = useT(STRINGS);
  return (
    <div className="flex items-center gap-3 text-2xl text-white/70">
      <WalletCards className="size-7 text-accent" strokeWidth={1.75} />
      <span className="font-semibold">{t.title}</span>
      {state.round > 0 && state.phase !== 'setup' && <span className="text-white/40">· {t.round(state.round)}</span>}
      <span className="text-white/40">· {t.points(state.settings.targetScore)}</span>
    </div>
  );
}

/** Size for the answer cards so up to ~15 fit nicely. */
function cardSize(n: number) {
  if (n <= 4) return 'w-60 h-64 text-2xl';
  if (n <= 8) return 'w-48 h-56 text-xl';
  return 'w-40 h-44 text-base';
}

function SubmissionCard({ sub, lines = true }: { sub: Submission; lines?: boolean }) {
  return (
    <>
      {sub.answers.map((a, i) => (
        <div key={i} className={i > 0 && lines ? 'mt-[0.5em] border-t border-ink/15 pt-[0.5em]' : ''}>
          {sub.answers.length > 1 && <span className="mr-[0.3em] text-accent">{i + 1}.</span>}
          {a}
        </div>
      ))}
    </>
  );
}

function Setup({ state, lobby, player }: { state: CcPublicState; lobby: LobbyState; player: Lookup }) {
  const t = useT(STRINGS);
  const vip = lobby.players.find((p) => p.isVip);
  const enough = lobby.players.length >= MIN_PLAYERS;
  const s = state.settings;
  return (
    <div className="flex flex-1 items-center justify-center gap-16">
      <div className="relative h-[24rem] w-[30rem] shrink-0">
        <div className="cc-deal absolute top-0 left-52 rotate-[14deg]" style={{ animationDelay: '120ms' }}>
          <CardBack className="h-72 w-56 text-2xl" />
        </div>
        <div className="cc-deal absolute top-2 left-0 -rotate-6" style={{ animationDelay: '240ms' }}>
          <QuestionCard question={{ text: t.sampleQuestion, pick: 1 }} className="h-80 w-64 text-2xl" />
        </div>
        <div className="cc-deal absolute top-28 left-40 rotate-[5deg]" style={{ animationDelay: '420ms' }}>
          <AnswerCard className="h-64 w-56 text-2xl">{t.sampleAnswer}</AnswerCard>
        </div>
      </div>
      <div className="flex max-w-2xl flex-col gap-6 text-left">
        <p className="animate-enter text-3xl leading-snug font-medium text-white/85 text-balance">{t.howTo}</p>
        <p className="animate-enter flex items-start gap-3 text-2xl text-white/60" style={{ animationDelay: '80ms' }}>
          {s.mode === 'judge' ? <Gavel className="mt-1 size-7 shrink-0 text-accent" /> : <Vote className="mt-1 size-7 shrink-0 text-accent" />}
          {s.mode === 'judge' ? t.howJudge : t.howVote}
        </p>
        <div key={JSON.stringify(s)} className="animate-enter rounded-2xl border border-accent/25 bg-accent/[0.07] px-5 py-3 text-xl text-accent-soft">
          {t.settingsLine({ mode: s.mode, target: s.targetScore, adult: s.adult })}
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

function Picking({ state, player }: { state: CcPublicState; player: Lookup }) {
  const t = useT(STRINGS);
  const judge = player(state.judgeId);
  const q = state.question!;
  const done = state.playing.filter((id) => state.submitted.includes(id) || !player(id)?.connected).length;
  return (
    <div className="flex flex-1 items-center justify-center gap-16">
      <div key={`q-${state.round}`} className="cc-deal">
        <QuestionCard question={q} className="min-h-[22rem] w-[32rem] text-4xl" />
      </div>
      <div className="flex w-[38rem] flex-col gap-6 text-left">
        {judge && (
          <div className="animate-enter flex items-center gap-3 text-3xl font-semibold">
            <Gavel className="size-8 text-accent" /> {t.isJudge(judge.name)}
          </div>
        )}
        <div className="animate-enter text-2xl text-white/60" style={{ animationDelay: '80ms' }}>
          {done >= state.playing.length && state.submitted.length >= 2 ? t.allIn : q.pick > 1 ? t.playYourCardsTwo : t.playYourCards}
        </div>
        {/* A stack of face-down cards grows as answers come in. */}
        <div className="relative mt-2 h-60">
          {state.submitted.map((id, i) => (
            <div
              key={id}
              className="cc-drop absolute top-4"
              style={{ left: `${i * Math.min(3.2, 24 / Math.max(1, state.playing.length))}rem`, rotate: `${((i * 37) % 15) - 7}deg`, zIndex: i }}
            >
              <CardBack className="h-52 w-40 text-xl shadow-[0_1em_2em_-1em_rgb(0_0_0/0.9)]" />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2.5">
          {state.playing.map((id) => {
            const p = player(id);
            if (!p) return null;
            const ok = state.submitted.includes(id);
            return (
              <div
                key={id}
                className={`flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 transition-all duration-500 ${
                  ok ? 'border-good/40 bg-good/10' : 'animate-breathe border-white/10 bg-zinc-900/85'
                }`}
              >
                <PlayerChip player={p} />
                {ok ? <Check className="animate-enter-scale size-5 text-good" strokeWidth={2.5} /> : <Hand className="size-5 text-white/35" />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Judging({ state, player }: { state: CcPublicState; player: Lookup }) {
  const t = useT(STRINGS);
  const judge = player(state.judgeId);
  const vote = state.settings.mode === 'vote';
  const subs = state.submissions;
  const focus = vote ? undefined : subs[state.revealed - 1];
  const allUp = state.revealed >= subs.length;
  const voters = state.voted.map((id) => player(id)).filter(Boolean) as PlayerInfo[];
  const totalVoters = Object.keys(state.scores).filter((id) => player(id)?.connected).length;
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6">
      <div className="text-3xl font-semibold">
        {vote ? (
          <span className="flex items-center gap-3"><Vote className="size-8 text-accent" /> {t.voteNow}</span>
        ) : (
          <span key={allUp ? 'pick' : 'read'} className="animate-enter flex items-center gap-3">
            <Gavel className="size-8 text-accent" /> {allUp ? t.judgePicks(judge?.name ?? '') : t.judgeReveals(judge?.name ?? '')}
          </span>
        )}
      </div>
      <QuestionCard question={state.question!} answers={focus?.answers ?? []} className="w-[56rem] max-w-full text-3xl" />
      <div className="flex flex-wrap items-stretch justify-center gap-5">
        {subs.map((s, i) => {
          const up = i < state.revealed;
          const current = !vote && i === state.revealed - 1;
          return (
            <div key={s.id} className="cc-deal" style={{ animationDelay: `${i * 70}ms` }}>
              <FlipCard up={up} delay={vote ? 300 + i * 120 : 0} className={`${cardSize(subs.length)} transition-transform duration-500 ${current ? '-translate-y-3 scale-105' : ''}`}>
                <AnswerCard className={`h-full ${current ? 'ring-4 ring-accent' : ''}`}>
                  <SubmissionCard sub={s} />
                </AnswerCard>
              </FlipCard>
            </div>
          );
        })}
      </div>
      {vote && (
        <div className="flex items-center gap-4 text-xl text-white/60">
          <span className="tabular-nums">{t.votesIn(voters.length, totalVoters)}</span>
          <div className="flex flex-wrap gap-2">
            {voters.map((p) => (
              <div key={p.id} className="animate-enter-scale"><PlayerChip player={p} size="sm" /></div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Result({ state, player }: { state: CcPublicState; player: Lookup }) {
  const t = useT(STRINGS);
  const vote = state.settings.mode === 'vote';
  const winners = state.roundWinners.map((id) => player(id));
  const main = state.submissions.find((s) => s.id === state.winningIds[0]);
  const others = state.submissions.filter((s) => s.id !== main?.id);
  const judge = player(state.judgeId);
  const vip = Object.keys(state.scores).map((id) => player(id)).find((p) => p?.isVip);
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5">
      <div className="animate-enter-scale flex items-center gap-4 text-[2.5rem] font-semibold">
        <Trophy className="size-9 text-accent" strokeWidth={1.75} />
        {winners.length === 0 ? t.noWinner : winners.length === 1 ? t.roundWinner(winners[0]?.name ?? '') : t.roundWinners(names(winners, t.and))}
      </div>
      <div className="cc-win">
        <QuestionCard question={state.question!} answers={main?.answers ?? []} glow={!!main} className="w-[52rem] max-w-full text-4xl" />
      </div>
      <div className="flex flex-wrap items-start justify-center gap-4">
        {others.map((s, i) => {
          const author = player(state.authors[s.id]);
          const won = state.winningIds.includes(s.id);
          return (
            <div key={s.id} className="animate-enter flex w-48 flex-col items-center gap-2" style={{ animationDelay: `${400 + i * 90}ms` }}>
              <AnswerCard className={`h-24 w-full text-base ${won ? 'ring-4 ring-accent' : 'opacity-85'}`}>
                <SubmissionCard sub={s} />
              </AnswerCard>
              <div className="flex items-center gap-2">
                {author && <PlayerChip player={author} size="sm" />}
                {vote && <span className="text-sm text-white/55 tabular-nums">{t.votes(state.votes[s.id] ?? 0)}</span>}
              </div>
            </div>
          );
        })}
      </div>
      {main && vote && <div className="-mt-2 text-lg text-accent-soft">{t.votes(state.votes[main.id] ?? 0)}</div>}
      <div className="text-lg text-white/45">{vote ? t.nextRoundAnyone : t.nextRoundBy(judge?.connected ? judge.name : (vip?.name ?? 'VIP'))}</div>
    </div>
  );
}

function GameOver({ state, player }: { state: CcPublicState; player: Lookup }) {
  const t = useT(STRINGS);
  const winners = state.winners.map((id) => player(id));
  const ranked = Object.keys(state.scores).sort((a, b) => state.scores[b] - state.scores[a]);
  const vip = ranked.map((id) => player(id)).find((p) => p?.isVip);
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6">
      <div className="cc-win grid size-28 place-items-center rounded-full border border-accent/40 bg-accent/10 text-accent shadow-[0_0_80px_-10px_var(--color-accent)]">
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

export default function CheekyCardsTV({ state, lobby }: TVGameProps<CcPublicState>) {
  const player: Lookup = (id) => lobby.players.find((p) => p.id === id);
  return (
    <div className="flex h-full flex-col items-center gap-5 overflow-hidden px-12 pt-8 pb-16 text-center">
      <Header state={state} />
      {state.phase === 'setup' && <Setup state={state} lobby={lobby} player={player} />}
      {state.phase === 'picking' && <Picking key={state.round} state={state} player={player} />}
      {state.phase === 'judging' && <Judging key={state.round} state={state} player={player} />}
      {state.phase === 'result' && <Result key={state.round} state={state} player={player} />}
      {state.phase === 'gameOver' && <GameOver state={state} player={player} />}
      {state.phase !== 'setup' && state.phase !== 'gameOver' && <Scoreboard state={state} lobby={lobby} />}
    </div>
  );
}
