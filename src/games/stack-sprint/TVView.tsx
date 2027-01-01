import { Layers3, Trophy } from 'lucide-react';
import { useT } from '../../core/i18n';
import { PlayerChip } from '../../core/ui';
import type { TVGameProps } from '../types';
import type { PublicState } from './rules';
import { STRINGS } from './strings';

export default function StackSprintTV({ state, lobby }: TVGameProps<PublicState>) {
  const t = useT(STRINGS);
  const players = state.players.map(id => lobby.players.find(p => p.id === id)).filter(Boolean);
  return <div className="flex h-full flex-col items-center justify-center gap-8 overflow-auto px-8 py-6 text-center">
    <header className="flex items-center gap-3 text-3xl font-semibold text-white/75"><Layers3 className="size-8 text-accent"/>{t.title}</header>
    {state.phase === 'setup' ? <><p className="max-w-3xl text-2xl text-white/60">{t.rules}</p><div className="flex flex-wrap justify-center gap-3">{players.map(p => <PlayerChip key={p!.id} player={p!} size="lg"/>)}</div></> : <>
      <div className="grid w-full max-w-4xl grid-cols-4 gap-5">{state.buildPiles.map((v,i) => <div key={i} className="rounded-3xl border border-accent/30 bg-accent/[0.06] p-8 text-6xl font-bold">{v || '—'}</div>)}</div>
      <div className="flex flex-wrap justify-center gap-3">{players.map((p,i) => <div key={p!.id} className={`rounded-2xl border p-4 ${state.current === i && state.phase === 'playing' ? 'border-accent/60 bg-accent/10' : 'border-white/10 bg-white/[0.03]'}`}><PlayerChip player={p!}/><div className="mt-2 text-sm text-white/50">{t.stock}: {state.stockCounts[p!.id]}</div></div>)}</div>
      {state.phase === 'gameOver' && <div className="flex items-center gap-3 text-4xl font-semibold"><Trophy className="size-9 text-accent"/>{t.stockWon(lobby.players.find(p => p.id === state.winner)?.name ?? '')}</div>}
    </>}
  </div>;
}