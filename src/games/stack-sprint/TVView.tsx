import { Layers3, Trophy } from 'lucide-react';
import { useT } from '../../core/i18n';
import { PlayerChip } from '../../core/ui';
import type { TVGameProps } from '../types';
import type { PublicState } from './rules';
import { STRINGS } from './strings';
import { PlayingCard } from './Card';

function CardPile({ value, count, large = false }: { value: number | null; count: number; large?: boolean }) {
  return <div className="relative mx-auto w-full max-w-28" style={{ fontSize: large ? 'clamp(2rem,5vw,4rem)' : 'clamp(1.1rem,2vw,1.8rem)' }}>
    {count > 2 && <><div className="absolute inset-0 translate-x-1.5 translate-y-1.5 rounded-[.8em] border border-white/15 bg-zinc-800"/><div className="absolute inset-0 translate-x-0.5 translate-y-0.5 rounded-[.8em] border border-white/20 bg-zinc-700"/></>}
    <PlayingCard value={value} className="relative w-full" />
    {count > 0 && <span className="absolute -bottom-2 -right-2 z-10 rounded-full border border-white/20 bg-zinc-950 px-2 py-0.5 text-xs font-bold text-white">{count}</span>}
  </div>;
}

export default function StackSprintTV({ state, lobby }: TVGameProps<PublicState>) {
  const t = useT(STRINGS);
  const players = state.players.map(id => lobby.players.find(p => p.id === id)).filter(Boolean);
  return <div className="flex h-full flex-col items-center justify-center gap-8 overflow-auto px-8 py-6 text-center">
    <header className="flex items-center gap-3 text-3xl font-semibold text-white/75"><Layers3 className="size-8 text-accent"/>{t.title}</header>
    {state.phase === 'setup' ? <><p className="max-w-3xl text-2xl text-white/60">{t.rules}</p><div className="flex flex-wrap justify-center gap-3">{players.map(p => <PlayerChip key={p!.id} player={p!} size="lg"/>)}</div></> : <>
      <div className="grid w-full max-w-4xl grid-cols-4 gap-5">{state.buildPiles.map((v,i) => <CardPile key={i} value={v || null} count={state.buildCounts[i] ?? 0} large />)}</div>
      <div className="flex w-full flex-wrap justify-center gap-3">{players.map((p,i) => <div key={p!.id} className={`rounded-2xl border p-3 ${state.current === i && state.phase === 'playing' ? 'border-accent/60 bg-accent/10' : 'border-white/10 bg-white/[0.03]'}`}><PlayerChip player={p!}/><div className="mt-3 flex items-start gap-2"><div className="w-14 shrink-0 text-center"><CardPile value={state.stockTops[p!.id] ?? null} count={state.stockCounts[p!.id] ?? 0}/><div className="mt-1 text-xs text-white/50">{t.stock}</div></div><div className="grid grid-cols-4 gap-1">{(state.discardTops[p!.id] ?? []).map((v,slot) => <div key={slot} className="w-12 text-center"><CardPile value={v || null} count={state.discardCounts[p!.id]?.[slot] ?? 0}/><div className="mt-1 text-[10px] text-white/40">{slot + 1}</div></div>)}</div></div><div className="mt-2 text-xs text-white/45">{t.hand}: {state.handCounts[p!.id] ?? 0} {t.privateHand}</div></div>)}</div>
      {state.phase === 'gameOver' && <div className="flex items-center gap-3 text-4xl font-semibold"><Trophy className="size-9 text-accent"/>{t.stockWon(lobby.players.find(p => p.id === state.winner)?.name ?? '')}</div>}
    </>}
  </div>;
}