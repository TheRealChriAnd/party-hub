import { useState, type ReactNode } from 'react';
import { ArrowRight, Check, Eye, FastForward, Gavel, Hourglass, Medal, PenLine, Play, RefreshCw, RotateCcw, Trophy, Vote } from 'lucide-react';
import { useT } from '../../core/i18n';
import { PlayerChip } from '../../core/ui';
import type { PhoneGameProps } from '../types';
import { AnswerCard, QuestionCard } from './Cards';
import { MAX_BLANK_LENGTH, MIN_PLAYERS, TARGET_SCORE_OPTIONS, type CcAction, type CcPrivateState, type CcPublicState, type Settings, type Submission } from './rules';
import { STRINGS } from './strings';

function Big({ children }: { children: ReactNode }) {
  return <div className="animate-enter flex flex-1 flex-col items-center justify-center gap-4 text-center">{children}</div>;
}

function IconBadge({ children, gold = false }: { children: ReactNode; gold?: boolean }) {
  return (
    <div className={`animate-enter-scale grid size-20 place-items-center rounded-full border ${gold ? 'border-accent/40 bg-accent/10 text-accent' : 'border-white/10 bg-white/[0.04] text-white/70'}`}>
      {children}
    </div>
  );
}

function Choice<T extends string | number | boolean>({ label, hint, options, value, onPick }: {
  label: string; hint?: string; options: { value: T; label: string }[]; value: T; onPick: (v: T) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="eyebrow">{label}</div>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={String(o.value)}
            onClick={() => onPick(o.value)}
            aria-pressed={o.value === value}
            className={`rounded-xl border px-3.5 py-2 text-sm font-medium transition-all duration-300 ${
              o.value === value ? 'border-accent/50 bg-accent/10 text-accent-soft' : 'border-white/10 bg-white/[0.03] text-white/65'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {hint && <div className="text-xs text-white/45">{hint}</div>}
    </div>
  );
}

function Answers({ sub }: { sub: Submission }) {
  return (
    <>
      {sub.answers.map((a, i) => (
        <div key={i} className={i > 0 ? 'mt-2 border-t border-ink/15 pt-2' : ''}>
          {sub.answers.length > 1 && <span className="mr-1 text-accent">{i + 1}.</span>}
          {a}
        </div>
      ))}
    </>
  );
}

function SetupView({ state, isVip, vipName, players, act }: { state: CcPublicState; isVip: boolean; vipName: string; players: number; act: (a: CcAction) => void }) {
  const t = useT(STRINGS);
  const s = state.settings;
  const set = (settings: Partial<Settings>) => act({ type: 'SET_SETTINGS', settings });
  if (!isVip) {
    return (
      <Big>
        <IconBadge gold><Hourglass className="size-8" strokeWidth={1.75} /></IconBadge>
        <div className="max-w-xs text-white/60">{t.settingsLine({ mode: s.mode, target: s.targetScore, adult: s.adult })}</div>
        <div className="animate-breathe text-white/55">{t.waitingForVip(vipName)}</div>
      </Big>
    );
  }
  return (
    <div className="animate-enter card flex flex-col gap-5 p-4">
      <Choice label={t.mode} value={s.mode} onPick={(mode) => set({ mode })}
        options={[{ value: 'judge', label: t.modeJudge }, { value: 'vote', label: t.modeVote }]}
        hint={s.mode === 'judge' ? t.howJudge : t.howVote} />
      <Choice label={t.target} value={s.targetScore} onPick={(targetScore) => set({ targetScore })}
        options={TARGET_SCORE_OPTIONS.map((v) => ({ value: v, label: String(v) }))} />
      <Choice label={t.adult} hint={t.adultHint} value={s.adult} onPick={(adult) => set({ adult })}
        options={[{ value: false, label: t.modeFamily }, { value: true, label: '18+' }]} />
      <Choice label={t.blanks} hint={t.blanksHint} value={s.blanks} onPick={(blanks) => set({ blanks })}
        options={[{ value: true, label: t.on }, { value: false, label: t.off }]} />
      <Choice label={t.swap} hint={t.swapHint} value={s.swap} onPick={(swap) => set({ swap })}
        options={[{ value: true, label: t.on }, { value: false, label: t.off }]} />
      <button className="btn btn-primary mt-1 py-4 text-lg" disabled={players < MIN_PLAYERS} onClick={() => act({ type: 'BEGIN' })}>
        <Play className="size-5 fill-current" /> {t.start}
      </button>
      {players < MIN_PLAYERS && <div className="-mt-2 text-center text-sm text-white/50">{t.needPlayers(MIN_PLAYERS)}</div>}
    </div>
  );
}

function PickView({ state, priv, score, act }: { state: CcPublicState; priv: CcPrivateState; score: number; act: (a: CcAction) => void }) {
  const t = useT(STRINGS);
  const q = state.question!;
  const [picked, setPicked] = useState<number[]>([]);
  const [texts, setTexts] = useState<Record<number, string>>({});
  const [confirmSwap, setConfirmSwap] = useState(false);
  const hand = priv.hand;
  // Drop picks that left the hand (e.g. after a swap).
  const sel = picked.filter((id) => hand.some((c) => c.id === id));
  const cardOf = (id: number) => hand.find((c) => c.id === id);
  const preview = sel.map((id) => {
    const c = cardOf(id);
    return c?.blank ? (texts[id]?.trim() || '…') : (c?.text ?? '');
  });
  const ready = sel.length === q.pick && sel.every((id) => !cardOf(id)?.blank || texts[id]?.trim());

  const toggle = (id: number) => {
    navigator.vibrate?.(10);
    setPicked((p) => {
      const cur = p.filter((x) => hand.some((c) => c.id === x));
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      return q.pick === 1 ? [id] : [...cur, id].slice(-q.pick);
    });
  };
  const submit = () => {
    if (!ready) return;
    navigator.vibrate?.(40);
    const blankTexts: Record<number, string> = {};
    for (const id of sel) if (cardOf(id)?.blank) blankTexts[id] = texts[id].trim();
    act({ type: 'SUBMIT', cards: sel, texts: blankTexts });
  };

  return (
    <div className="flex flex-col gap-4 pb-28">
      <QuestionCard question={q} answers={preview} className="animate-enter text-xl" />
      <div className="eyebrow text-center">{q.pick > 1 ? t.chooseCards(sel.length, q.pick) : t.chooseCard}</div>
      <div className="flex flex-col gap-2.5">
        {hand.map((c, i) => {
          const order = sel.indexOf(c.id);
          const on = order >= 0;
          return (
            <div key={c.id} className="cc-deal" style={{ animationDelay: `${Math.min(i, 10) * 45}ms` }}>
              <AnswerCard
                blank={c.blank}
                className={`text-lg transition-all duration-300 ${on ? 'translate-x-1 ring-4 ring-accent' : ''}`}
                badge={on && q.pick > 1 ? (
                  <span className="animate-enter-scale absolute -top-2 -right-2 grid size-8 place-items-center rounded-full bg-accent text-base font-bold text-ink">{order + 1}</span>
                ) : on ? (
                  <span className="animate-enter-scale absolute -top-2 -right-2 grid size-8 place-items-center rounded-full bg-accent text-ink"><Check className="size-5" strokeWidth={3} /></span>
                ) : undefined}
              >
                <button className="absolute inset-0 rounded-[0.8em]" aria-pressed={on} aria-label={c.blank ? t.blankCard : c.text} onClick={() => toggle(c.id)} />
                {c.blank ? (
                  on ? (
                    <textarea
                      autoFocus
                      rows={2}
                      maxLength={MAX_BLANK_LENGTH}
                      value={texts[c.id] ?? ''}
                      onChange={(e) => setTexts((x) => ({ ...x, [c.id]: e.target.value.replace(/\n/g, ' ') }))}
                      placeholder={t.writeHere}
                      className="relative z-10 w-full resize-none rounded-lg border border-ink/15 bg-white px-2 py-1.5 text-lg text-ink outline-none focus:border-accent"
                    />
                  ) : (
                    <span className="flex items-center gap-2 text-ink/50"><PenLine className="size-5" /> {t.blankCard}</span>
                  )
                ) : c.text}
              </AnswerCard>
            </div>
          );
        })}
      </div>
      {state.settings.swap && score >= 1 && (
        confirmSwap ? (
          <div className="animate-enter flex flex-col gap-2 rounded-2xl border border-white/10 p-3">
            <div className="text-center text-sm text-white/70">{t.swapConfirm}</div>
            <div className="grid grid-cols-2 gap-2">
              <button className="btn btn-secondary py-2.5" onClick={() => setConfirmSwap(false)}>✕</button>
              <button className="btn btn-danger py-2.5" onClick={() => { setConfirmSwap(false); setPicked([]); act({ type: 'SWAP' }); }}>
                <RefreshCw className="size-4" /> {t.swap}
              </button>
            </div>
          </div>
        ) : (
          <button className="btn btn-secondary py-2.5 text-sm" onClick={() => setConfirmSwap(true)}>
            <RefreshCw className="size-4" /> {t.swapHand(score)}
          </button>
        )
      )}
      <div className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-zinc-950 via-zinc-950/90 to-transparent px-4 pt-8 pb-5">
        <button className="btn btn-primary mx-auto w-full max-w-md py-4 text-lg" disabled={!ready} onClick={submit}>
          <Play className="size-5 fill-current" /> {t.play}
        </button>
      </div>
    </div>
  );
}

function SubmissionList({ subs, revealed, mine, selected, disabled, onPick }: {
  subs: Submission[]; revealed: number; mine: string | null; selected: string | null; disabled: (s: Submission) => boolean; onPick: (id: string) => void;
}) {
  const t = useT(STRINGS);
  return (
    <div className="flex flex-col gap-2.5">
      {subs.map((s, i) => {
        if (i >= revealed) return null;
        const on = selected === s.id;
        const own = s.id === mine;
        return (
          <button key={s.id} disabled={disabled(s)} onClick={() => onPick(s.id)} aria-pressed={on}
            className="cc-deal text-left disabled:cursor-default disabled:opacity-100" style={{ animationDelay: `${Math.min(i, 10) * 50}ms` }}>
            <AnswerCard className={`text-lg transition-all duration-300 ${on ? 'translate-x-1 ring-4 ring-accent' : ''} ${own ? 'opacity-55' : ''}`}
              badge={own ? <span className="absolute top-2 right-3 text-xs font-bold tracking-wide text-ink/45 uppercase">{t.yours}</span> : undefined}>
              <Answers sub={s} />
            </AnswerCard>
          </button>
        );
      })}
    </div>
  );
}

export default function CheekyCardsPhone({ state, privateState, lobby, me, sendAction }: PhoneGameProps<CcPublicState, CcPrivateState>) {
  const t = useT(STRINGS);
  const act = (a: CcAction) => sendAction(a);
  const player = (id: string | null | undefined) => lobby.players.find((p) => p.id === id);
  const vip = lobby.players.find((p) => p.isVip);
  const judge = player(state.judgeId);
  const isJudge = state.judgeId === me.id;
  const vote = state.settings.mode === 'vote';
  const score = state.scores[me.id] ?? 0;
  const priv = privateState;
  // The selected submission only counts for the round/phase it was made in.
  const stage = `${state.round}-${state.phase}`;
  const [picked, setPicked] = useState<{ stage: string; id: string } | null>(null);
  const choice = picked?.stage === stage ? picked.id : null;
  const setChoice = (id: string) => setPicked({ stage, id });

  // A judge who dropped out is stood in for by the VIP.
  const actsAsJudge = isJudge || (me.isVip && !!judge && !judge.connected);

  switch (state.phase) {
    case 'setup':
      return <SetupView state={state} isVip={me.isVip} vipName={vip?.name ?? 'VIP'} players={lobby.players.length} act={act} />;

    case 'picking': {
      const waiting = state.playing.filter((id) => !state.submitted.includes(id) && player(id)?.connected).length;
      const hurry = me.isVip && state.submitted.length >= 2 && waiting > 0 ? (
        <button className="btn btn-secondary mt-4 px-4 py-2.5 text-sm" onClick={() => act({ type: 'HURRY' })}>
          <FastForward className="size-4" /> {t.hurry}
        </button>
      ) : null;
      if (isJudge) {
        return (
          <Big>
            <IconBadge gold><Gavel className="size-8" strokeWidth={1.75} /></IconBadge>
            <div className="text-3xl font-semibold tracking-tight">{t.youJudge}</div>
            <div className="max-w-xs text-white/60">{t.youJudgeHint}</div>
            <QuestionCard question={state.question!} className="mt-2 w-full text-xl" />
            <div key={state.submitted.length} className="animate-bump text-lg text-white/70 tabular-nums">{t.answersIn(state.submitted.length, state.playing.length)}</div>
            {hurry}
          </Big>
        );
      }
      if (!state.playing.includes(me.id) || !priv) {
        return <Big><IconBadge><Hourglass className="size-8" strokeWidth={1.75} /></IconBadge><div className="max-w-xs text-white/60">{t.sitOut}</div></Big>;
      }
      if (priv.mine) {
        return (
          <Big>
            <IconBadge gold><Check className="size-9" strokeWidth={2.5} /></IconBadge>
            <div className="text-3xl font-semibold tracking-tight">{t.submitted}</div>
            <div className="animate-breathe text-white/55">{t.submittedHint}</div>
            <div className="text-white/45 tabular-nums">{t.answersIn(state.submitted.length, state.playing.length)}</div>
            {hurry}
          </Big>
        );
      }
      return <PickView key={state.round} state={state} priv={priv} score={score} act={act} />;
    }

    case 'judging': {
      const subs = state.submissions;
      if (vote) {
        const myVote = priv?.myVote ?? null;
        const canVote = subs.some((s) => s.id !== priv?.mine);
        return (
          <div className="animate-enter flex flex-col gap-4 pb-28">
            <QuestionCard question={state.question!} answers={subs.find((s) => s.id === (myVote ?? choice))?.answers ?? []} className="text-xl" />
            <div className="eyebrow text-center">{myVote ? t.voted : t.voteHint}</div>
            <SubmissionList subs={subs} revealed={subs.length} mine={priv?.mine ?? null} selected={myVote ?? choice}
              disabled={(s) => !!myVote || s.id === priv?.mine} onPick={(id) => { navigator.vibrate?.(10); setChoice(id); }} />
            {me.isVip && state.voted.length > 0 && (
              <button className="btn btn-secondary px-4 py-2.5 text-sm" onClick={() => act({ type: 'HURRY' })}>
                <FastForward className="size-4" /> {t.hurry}
              </button>
            )}
            {!myVote && canVote && (
              <div className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-zinc-950 via-zinc-950/90 to-transparent px-4 pt-8 pb-5">
                <button className="btn btn-primary mx-auto w-full max-w-md py-4 text-lg" disabled={!choice}
                  onClick={() => { if (choice) { navigator.vibrate?.(40); act({ type: 'VOTE', id: choice }); } }}>
                  <Vote className="size-5" /> {t.voteFor}
                </button>
              </div>
            )}
          </div>
        );
      }
      if (actsAsJudge) {
        const allUp = state.revealed >= subs.length;
        const current = subs[state.revealed - 1];
        return (
          <div className="animate-enter flex flex-col gap-4 pb-28">
            <QuestionCard question={state.question!} answers={(allUp ? subs.find((s) => s.id === choice) : current)?.answers ?? []} className="text-xl" />
            <div className="eyebrow text-center">{allUp ? t.pickBest : t.revealHint}</div>
            <SubmissionList subs={subs} revealed={state.revealed} mine={null} selected={allUp ? choice : (current?.id ?? null)}
              disabled={() => !allUp} onPick={(id) => { navigator.vibrate?.(10); setChoice(id); }} />
            <div className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-zinc-950 via-zinc-950/90 to-transparent px-4 pt-8 pb-5">
              {allUp ? (
                <button className="btn btn-primary mx-auto w-full max-w-md py-4 text-lg" disabled={!choice}
                  onClick={() => { if (choice) { navigator.vibrate?.(40); act({ type: 'PICK_WINNER', id: choice }); } }}>
                  <Trophy className="size-5" /> {t.confirmPick}
                </button>
              ) : (
                <button className="btn btn-primary mx-auto w-full max-w-md py-4 text-lg" onClick={() => { navigator.vibrate?.(15); act({ type: 'REVEAL' }); }}>
                  <Eye className="size-5" /> {t.reveal} <span className="text-ink/60 tabular-nums">{state.revealed + 1}/{subs.length}</span>
                </button>
              )}
            </div>
          </div>
        );
      }
      const mine = subs.find((s) => s.id === priv?.mine);
      return (
        <Big>
          <IconBadge gold><Gavel className="size-8" strokeWidth={1.75} /></IconBadge>
          <div className="text-2xl font-semibold tracking-tight">{t.judgeIsPicking(judge?.name ?? '')}</div>
          {mine && <QuestionCard question={state.question!} answers={mine.answers} className="mt-2 w-full text-xl" />}
        </Big>
      );
    }

    case 'result': {
      const won = state.roundWinners.includes(me.id);
      const winners = state.roundWinners.map((id) => player(id)).filter((p) => !!p);
      const main = state.submissions.find((s) => s.id === state.winningIds[0]);
      const canNext = me.isVip || actsAsJudge || vote;
      return (
        <Big>
          <IconBadge gold={won}>{won ? <Trophy className="size-9" strokeWidth={1.5} /> : <Medal className="size-9" strokeWidth={1.5} />}</IconBadge>
          <div className="text-3xl font-semibold tracking-tight">{won ? t.youWonRound : winners.length ? t.wonRound(winners.map((p) => p.name).join(', ')) : t.noWinner}</div>
          {main && <QuestionCard question={state.question!} answers={main.answers} glow={won} className="w-full text-xl" />}
          <div className="flex flex-wrap justify-center gap-2">
            {winners.map((p) => <PlayerChip key={p.id} player={p} />)}
          </div>
          <div className="text-white/55">{t.yourScore(score)}</div>
          {canNext ? (
            <button className="btn btn-primary mt-2 w-full py-4 text-lg" onClick={() => act({ type: 'NEXT_ROUND' })}>
              {t.nextRound} <ArrowRight className="size-5" />
            </button>
          ) : (
            <div className="animate-breathe text-white/55">{t.waitingNext}</div>
          )}
        </Big>
      );
    }

    case 'gameOver': {
      const won = state.winners.includes(me.id);
      return (
        <Big>
          <IconBadge gold={won}>{won ? <Trophy className="size-9" strokeWidth={1.5} /> : <Medal className="size-9" strokeWidth={1.5} />}</IconBadge>
          <div className="text-3xl font-semibold tracking-tight">{won ? t.youWon : t.youLost(state.winners.map((id) => player(id)?.name ?? '').join(', '))}</div>
          <div className="text-white/55">{t.yourScore(score)}</div>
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
