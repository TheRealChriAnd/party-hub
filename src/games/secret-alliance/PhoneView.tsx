import { useState, type ReactNode } from 'react';
import { Check, FastForward, Gavel, Hourglass, Landmark, Play, RotateCcw, ScrollText, Send, Skull, ThumbsDown, ThumbsUp, Trash2, Trophy, Tv, VenetianMask } from 'lucide-react';
import { useT } from '../../core/i18n';
import type { PlayerInfo } from '../../core/protocol';
import { PlayerChip } from '../../core/ui';
import type { PhoneGameProps } from '../types';
import { Boards, CardBack, PolicyCard, PowerIcon, RoleCard, RoleIcon } from './Cards';
import { MAX_PLAYERS, MIN_PLAYERS, teamOf, type SaAction, type SaPrivateState, type SaPublicState } from './rules';
import { STRINGS } from './strings';

type Lookup = (id: string | null | undefined) => PlayerInfo | undefined;

function Big({ children }: { children: ReactNode }) {
  return <div className="animate-enter flex flex-1 flex-col items-center justify-center gap-4 text-center">{children}</div>;
}

function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'gold' | 'bad' }) {
  const cls = tone === 'gold' ? 'border-accent/40 bg-accent/10 text-accent' : tone === 'bad' ? 'border-bad/40 bg-bad/10 text-bad' : 'border-white/10 bg-white/[0.04] text-white/70';
  return <div className={`animate-enter-scale grid size-20 place-items-center rounded-full border ${cls}`}>{children}</div>;
}

/** Press and hold to peek at the secret role, so neighbours can't glance at it. */
function RolePeek({ priv, player, large = false }: { priv: SaPrivateState; player: Lookup; large?: boolean }) {
  const t = useT(STRINGS);
  const [open, setOpen] = useState(false);
  const show = () => {
    navigator.vibrate?.(15);
    setOpen(true);
  };
  const hide = () => setOpen(false);
  return (
    <div
      className="flex touch-none flex-col items-center gap-3 select-none [-webkit-touch-callout:none]"
      onPointerDown={show}
      onPointerUp={hide}
      onPointerLeave={hide}
      onPointerCancel={hide}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className={`${large ? 'h-80 w-56 text-xl' : 'h-44 w-32 text-sm'} transition-transform duration-200 ${open ? 'scale-[1.03]' : ''}`}>
        {open ? <RoleCard role={priv.role} goal={large} className="h-full w-full" /> : <CardBack className="h-full w-full" />}
      </div>
      {open && priv.allies.length > 0 ? (
        <div className="flex flex-col items-center gap-1.5">
          <div className="eyebrow">{t.yourAllies}</div>
          <div className="flex flex-wrap justify-center gap-1.5">
            {priv.allies.map((a) => {
              const p = player(a.id);
              return p ? (
                <span key={a.id} className="flex items-center gap-1">
                  <PlayerChip player={p} size="sm" />
                  <RoleIcon role={a.role} className="size-4 text-rose-300" />
                  {a.role === 'leader' && <span className="text-xs text-rose-200">{t.role.leader}</span>}
                </span>
              ) : null;
            })}
          </div>
        </div>
      ) : (
        <div className="text-sm text-white/45">{open ? t.yourRole : t.holdToSee}</div>
      )}
    </div>
  );
}

function Intel({ priv, player }: { priv: SaPrivateState; player: Lookup }) {
  const t = useT(STRINGS);
  if (priv.intel.length === 0) return null;
  return (
    <div className="card flex flex-col gap-2 p-3">
      <div className="eyebrow">{t.intelTitle}</div>
      {priv.intel.map((i) => {
        const p = player(i.id);
        return p ? (
          <div key={i.id} className="flex items-center gap-2 text-sm">
            <PlayerChip player={p} size="sm" />
            <span className={i.role === 'blue' ? 'text-sky-300' : 'text-rose-300'}>{t.intelLine(i.role)}</span>
          </div>
        ) : null;
      })}
    </div>
  );
}

function PickPlayer({ ids, disabled = [], note, confirm, danger = false, player, onPick }: {
  ids: string[]; disabled?: string[]; note?: string; confirm: (name: string) => string; danger?: boolean; player: Lookup; onPick: (id: string) => void;
}) {
  const [sel, setSel] = useState<string | null>(null);
  const chosen = player(sel);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        {ids.map((id, i) => {
          const p = player(id);
          if (!p) return null;
          const off = disabled.includes(id);
          return (
            <button
              key={id}
              disabled={off}
              onClick={() => {
                navigator.vibrate?.(10);
                setSel(id);
              }}
              className={`animate-enter flex flex-col items-start gap-1 rounded-2xl border p-2 text-left transition-all duration-300 disabled:opacity-35 ${
                sel === id ? 'border-accent/60 bg-accent/10 ring-2 ring-accent/50' : 'border-white/10 bg-white/[0.03]'
              }`}
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <PlayerChip player={p} />
              {off && note && <span className="pl-1 text-xs text-white/50">{note}</span>}
            </button>
          );
        })}
      </div>
      <button className={`btn py-4 text-lg ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={!chosen} onClick={() => sel && onPick(sel)}>
        {chosen ? confirm(chosen.name) : '…'}
      </button>
    </div>
  );
}

/** Tap the cards to pass on (President: 2 of 3, Chancellor: 1 of 2); the rest is discarded. */
function Keep({ priv, president, act }: { priv: SaPrivateState; president: boolean; act: (a: SaAction) => void }) {
  const t = useT(STRINGS);
  const need = priv.hand.length - 1;
  const [sel, setSel] = useState<number[]>([]);
  const full = sel.length === need;
  const who = president ? 'president' : 'chancellor';
  const toggle = (i: number) => {
    navigator.vibrate?.(10);
    setSel((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i].slice(-need)));
  };
  const discard = full ? priv.hand.findIndex((_, i) => !sel.includes(i)) : -1;
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="text-center text-2xl font-semibold">{t.keepTitle[who]}</div>
      <div className="text-sm text-white/55">{t.keepHint[who]}</div>
      <div className="flex justify-center gap-3 pt-4 pb-2 text-base">
        {priv.hand.map((p, i) => {
          const kept = sel.includes(i);
          const tossed = i === discard;
          return (
            <button key={`${i}-${p}`} onClick={() => toggle(i)} className="cc-deal relative" style={{ animationDelay: `${i * 90}ms` }} aria-pressed={kept}>
              <div className={`rounded-[0.75em] transition-all duration-300 ease-out ${kept ? '-translate-y-4 scale-105 ring-4 ring-accent shadow-[0_1.2em_2em_-0.8em_rgb(251_191_36/0.7)]' : tossed ? 'translate-y-3 scale-90 rotate-6 opacity-35 grayscale' : ''}`}>
                <PolicyCard policy={p} className="h-40 w-26" />
              </div>
              {kept && (
                <span className="animate-enter-scale absolute -top-6 left-1/2 grid size-8 -translate-x-1/2 place-items-center rounded-full bg-accent text-ink shadow-lg">
                  <Check className="size-5" strokeWidth={3} />
                </span>
              )}
              {tossed && (
                <span className="animate-enter-scale absolute inset-0 grid place-items-center">
                  <Trash2 className="size-10 text-white/85 drop-shadow" />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <button className="btn btn-primary w-full py-4 text-lg" disabled={!full} onClick={() => full && act({ type: 'DISCARD', index: discard })}>
        {president ? <Send className="size-5" /> : <Gavel className="size-5" />} {t.keepDo[who]}
      </button>
    </div>
  );
}

function VoteView({ state, priv, player, act }: { state: SaPublicState; priv: SaPrivateState; player: Lookup; act: (a: SaAction) => void }) {
  const t = useT(STRINGS);
  const [sel, setSel] = useState<boolean | null>(null);
  const pres = player(state.presidentId);
  const chan = player(state.chancellorId);
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex flex-wrap items-center justify-center gap-2">
        {pres && <span className="flex items-center gap-1"><Landmark className="size-4 text-accent" /><PlayerChip player={pres} /></span>}
        {chan && <span className="flex items-center gap-1"><ScrollText className="size-4 text-accent" /><PlayerChip player={chan} /></span>}
      </div>
      {priv.myVote !== null ? (
        <Big>
          <Badge tone="gold">{priv.myVote ? <ThumbsUp className="size-8" /> : <ThumbsDown className="size-8" />}</Badge>
          <div className="text-2xl font-semibold">{t.youVoted(priv.myVote)}</div>
          <div className="animate-breathe text-white/55">{t.waitingOthers}</div>
        </Big>
      ) : (
        <>
          <div className="text-xl font-semibold">{t.voteTitle}</div>
          <div className="grid w-full grid-cols-2 gap-3">
            {[true, false].map((yes) => (
              <button
                key={String(yes)}
                onClick={() => {
                  navigator.vibrate?.(10);
                  setSel(yes);
                }}
                className={`flex h-36 flex-col items-center justify-center gap-2 rounded-2xl border-2 text-3xl font-black transition-all duration-300 ${
                  yes ? 'border-good/40 bg-good/10 text-good' : 'border-bad/40 bg-bad/10 text-bad'
                } ${sel === yes ? 'scale-[1.03] ring-4 ring-white/70' : sel !== null ? 'opacity-45' : ''}`}
              >
                {yes ? <ThumbsUp className="size-10" /> : <ThumbsDown className="size-10" />}
                {yes ? t.yes : t.no}
              </button>
            ))}
          </div>
          <button className="btn btn-primary w-full py-4 text-lg" disabled={sel === null} onClick={() => sel !== null && act({ type: 'VOTE', yes: sel })}>
            <Check className="size-5" /> {sel === null ? '…' : sel ? t.yes : t.no}
          </button>
        </>
      )}
    </div>
  );
}

function Waiting({ text, icon }: { text: string; icon?: ReactNode }) {
  return (
    <Big>
      <Badge>{icon ?? <Hourglass className="size-8" strokeWidth={1.75} />}</Badge>
      <div className="animate-breathe max-w-xs text-lg text-white/65">{text}</div>
    </Big>
  );
}

function Turn({ state, priv, me, player, act }: { state: SaPublicState; priv: SaPrivateState; me: PlayerInfo; player: Lookup; act: (a: SaAction) => void }) {
  const t = useT(STRINGS);
  const pres = player(state.presidentId);
  const chan = player(state.chancellorId);
  const iAmPres = me.id === state.presidentId;
  const alive = state.seats.filter((id) => !state.out.includes(id));
  switch (state.phase) {
    case 'roles':
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-5">
          <RolePeek priv={priv} player={player} large />
          {state.ready.includes(me.id) ? (
            <div className="animate-breathe text-white/55">{t.waitingOthers}</div>
          ) : (
            <button className="btn btn-primary w-full max-w-xs py-4 text-lg" onClick={() => act({ type: 'READY' })}>
              <Check className="size-5" /> {t.gotIt}
            </button>
          )}
        </div>
      );
    case 'nominate':
      if (!iAmPres) return <Waiting text={t.choosingChancellor(pres?.name ?? '')} icon={<Landmark className="size-8" />} />;
      return (
        <div className="animate-enter flex flex-col gap-3">
          <div className="flex items-center gap-2 text-2xl font-semibold"><Landmark className="size-6 text-accent" /> {t.youArePresident}</div>
          <div className="text-white/60">{t.nominateHint}</div>
          <PickPlayer
            ids={alive.filter((id) => id !== me.id)}
            disabled={state.termLimited}
            note={t.termLimited}
            confirm={t.nominate}
            player={player}
            onPick={(id) => act({ type: 'NOMINATE', id })}
          />
        </div>
      );
    case 'vote':
      if (me.id === state.presidentId || me.id === state.chancellorId) return <Waiting text={t.notVoting} icon={<ScrollText className="size-8" />} />;
      return <VoteView state={state} priv={priv} player={player} act={act} />;
    case 'voteResult':
      return (
        <Big>
          <Badge tone={state.elected ? 'gold' : 'bad'}>{state.elected ? <ThumbsUp className="size-8" /> : <ThumbsDown className="size-8" />}</Badge>
          <div className={`text-3xl font-bold ${state.elected ? 'text-good' : 'text-bad'}`}>{state.elected ? t.elected : t.rejected}</div>
        </Big>
      );
    case 'president':
      if (iAmPres && priv.hand.length === 3) return <Keep key="p" priv={priv} president act={act} />;
      return <Waiting text={t.presidentDraws(pres?.name ?? '')} />;
    case 'chancellor':
      if (me.id === state.chancellorId && priv.hand.length === 2) return <Keep key="c" priv={priv} president={false} act={act} />;
      return <Waiting text={t.chancellorPicks(chan?.name ?? '')} />;
    case 'enacted':
      return (
        <Big>
          <div className="cc-win text-lg"><PolicyCard policy={state.enacted!} className="h-44 w-30" /></div>
          <div className="text-xl font-semibold">{state.enacted === 'blue' ? t.enactedBlue : t.enactedRed}</div>
          {state.chaos && <div className="text-sm text-accent">{t.chaos}</div>}
        </Big>
      );
    case 'power': {
      const power = state.power!;
      const target = player(state.powerTarget);
      if (iAmPres && !target) {
        return (
          <div className="animate-enter flex flex-col gap-3">
            <div className="flex items-center gap-2 text-2xl font-semibold"><PowerIcon power={power} className="size-6 text-rose-300" /> {t.powerTitle[power]}</div>
            <div className="text-white/60">{t.powerHint[power]}</div>
            <PickPlayer
              ids={alive.filter((id) => id !== me.id)}
              disabled={power === 'investigate' ? priv.intel.map((i) => i.id) : []}
              confirm={(name) => `${t.powerDo[power]} ${name}`}
              danger={power === 'eliminate'}
              player={player}
              onPick={(id) => act({ type: 'USE_POWER', id })}
            />
          </div>
        );
      }
      if (!target) return <Waiting text={t.powerWaiting[power as 'investigate' | 'choose' | 'eliminate'](pres?.name ?? '')} icon={<PowerIcon power={power} className="size-8" />} />;
      const intel = iAmPres && power === 'investigate' ? priv.intel.find((i) => i.id === target.id) : undefined;
      return (
        <Big>
          <PlayerChip player={target} size="lg" />
          {intel ? (
            <div className={`cc-win text-2xl font-bold ${intel.role === 'blue' ? 'text-sky-300' : 'text-rose-300'}`}>{t.intelLine(intel.role)}</div>
          ) : (
            <div className="text-lg text-white/65">
              {power === 'investigate' ? t.investigated(pres?.name ?? '', target.name) : power === 'choose' ? t.chosen(target.name) : t.eliminated(target.name)}
            </div>
          )}
        </Big>
      );
    }
    default:
      return null;
  }
}

/** Whether the VIP may move on: someone the game waits for has dropped out. */
function stalled(state: SaPublicState, player: Lookup): boolean {
  const gone = (id: string | null) => !player(id)?.connected;
  switch (state.phase) {
    case 'roles':
      return true;
    case 'vote':
      return state.seats.some((id) => !state.out.includes(id) && id !== state.presidentId && id !== state.chancellorId && !state.voted.includes(id) && gone(id));
    case 'nominate':
    case 'president':
      return gone(state.presidentId);
    case 'power':
      return !state.powerTarget && gone(state.presidentId);
    case 'chancellor':
      return gone(state.chancellorId);
    default:
      return false;
  }
}

export default function SecretAlliancePhone({ state, privateState, lobby, me, sendAction }: PhoneGameProps<SaPublicState, SaPrivateState>) {
  const t = useT(STRINGS);
  const act = (a: SaAction) => sendAction(a);
  const player: Lookup = (id) => lobby.players.find((p) => p.id === id);
  const vip = lobby.players.find((p) => p.isVip);

  if (state.phase === 'setup') {
    const n = lobby.players.length;
    const ok = n >= MIN_PLAYERS && n <= MAX_PLAYERS;
    return (
      <Big>
        <Badge tone="gold"><VenetianMask className="size-9" strokeWidth={1.5} /></Badge>
        <div className="max-w-xs text-white/65">{t.howTo}</div>
        {me.isVip ? (
          <>
            <button className="btn btn-primary w-full max-w-xs py-4 text-lg" disabled={!ok} onClick={() => act({ type: 'BEGIN' })}>
              <Play className="size-5 fill-current" /> {t.start}
            </button>
            {!ok && <div className="text-sm text-white/50">{t.needPlayers(MIN_PLAYERS, MAX_PLAYERS)}</div>}
          </>
        ) : (
          <div className="animate-breathe text-white/55">{t.waitingForVip(vip?.name ?? 'VIP')}</div>
        )}
      </Big>
    );
  }

  if (state.phase === 'gameOver') {
    const role = privateState?.role;
    const won = role ? teamOf(role) === state.winner : null;
    return (
      <Big>
        <Badge tone={won === false ? 'bad' : 'gold'}><Trophy className="size-9" strokeWidth={1.5} /></Badge>
        <div className={`text-3xl font-bold ${state.winner === 'blue' ? 'text-sky-300' : 'text-rose-300'}`}>{t.wins[state.winner ?? 'blue']}</div>
        {won !== null && <div className="text-xl text-white/70">{won ? t.youWon : t.youLost}</div>}
        {role && <RoleCard role={role} className="h-40 w-28 text-sm" />}
        {me.isVip ? (
          <button className="btn btn-primary w-full max-w-xs py-4 text-lg" onClick={() => act({ type: 'PLAY_AGAIN' })}>
            <RotateCcw className="size-5" /> {t.playAgain}
          </button>
        ) : (
          <div className="text-white/50">{t.vipDecides(vip?.name ?? 'VIP')}</div>
        )}
      </Big>
    );
  }

  if (!privateState) return <Waiting text={t.spectator} icon={<Tv className="size-8" />} />;

  const out = state.out.includes(me.id);
  return (
    <div className="flex min-h-full flex-col gap-5 pb-6">
      {out ? (
        <Big>
          <Badge tone="bad"><Skull className="size-9" strokeWidth={1.5} /></Badge>
          <div className="text-2xl font-semibold">{t.outTitle}</div>
          <div className="max-w-xs text-white/60">{t.outHint}</div>
        </Big>
      ) : (
        <div key={`${state.phase}-${state.seq}`} className="flex flex-1 flex-col">
          <Turn state={state} priv={privateState} me={me} player={player} act={act} />
        </div>
      )}
      {me.isVip && stalled(state, player) && (
        <button className="btn btn-secondary py-3" onClick={() => act({ type: 'HURRY' })}>
          <FastForward className="size-5" /> {t.hurry}
        </button>
      )}
      {state.phase !== 'roles' && (
        <>
          <Intel priv={privateState} player={player} />
          <RolePeek priv={privateState} player={player} />
          <Boards state={state} className="flex-wrap text-[0.5rem]" />
        </>
      )}
    </div>
  );
}
