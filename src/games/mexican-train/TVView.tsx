import { TrainFront, Trophy } from 'lucide-react';
import { useT } from '../../core/i18n';
import { PlayerChip } from '../../core/ui';
import type { TVGameProps } from '../types';
import type { PublicState, Tile } from './rules';
import { label } from './rules';
import { STRINGS } from './strings';

function Domino({ tile, small = false }: { tile: Tile; small?: boolean }) {
  return <span className={`inline-flex items-center rounded-xl border border-white/15 bg-zinc-100 font-bold text-zinc-900 shadow-lg ${small ? 'px-2 py-1 text-base' : 'px-3 py-2 text-2xl'}`}>{label(tile)}</span>;
}
export default function MexicanTrainTV({ state, lobby }: TVGameProps<PublicState>) {
  const t = useT(STRINGS);
  const players = state.players.map(id => lobby.players.find(p => p.id === id)).filter(Boolean);
  return <div className="flex h-full flex-col items-center gap-5 overflow-auto px-8 py-6 text-center">
    <header className="flex items-center gap-3 text-2xl font-semibold text-white/75"><TrainFront className="size-7 text-accent" />{t.title}{state.round > 0 && <span className="text-white/40">· {t.round(state.round)}</span>}</header>
    {state.phase === 'setup' ? <div className="my-auto flex flex-col items-center gap-5"><div className="text-5xl font-semibold">{t.title}</div><p className="max-w-3xl text-2xl text-white/60">{t.rules}</p><div className="flex flex-wrap justify-center gap-3">{players.map(p => <PlayerChip key={p!.id} player={p!} size="lg" />)}</div><div className="text-xl text-white/50">{t.startHint}</div></div> : <>
      <div className="flex flex-wrap justify-center gap-3">{players.map((p,i) => <div key={p!.id} className={`rounded-2xl border px-4 py-2 ${state.phase === 'playing' && i === state.current ? 'border-accent/60 bg-accent/10' : 'border-white/10 bg-white/[0.03]'}`}><PlayerChip player={p!} /><div className="text-sm text-white/45">{t.scores}: {state.scores[p!.id] ?? 0}</div></div>)}</div>
      {state.phase === 'playing' && <div className="text-xl text-accent-soft">{t.waitingTurn(lobby.players.find(p => p.id === state.players[state.current])?.name ?? '')} · {t.boneyard(state.boneyard)}</div>}
      {state.pendingDouble !== null && <div className="rounded-full border border-rose-300/30 bg-rose-400/10 px-5 py-2 text-rose-200">{t.mustCover}</div>}
      <div className="grid w-full max-w-6xl grid-cols-2 gap-4">
        {state.trains.map((train,i) => <section key={i} className={`min-h-32 rounded-3xl border p-4 ${i === state.trains.length-1 ? 'border-accent/30 bg-accent/[0.04]' : train.open ? 'border-sky-300/30 bg-sky-400/[0.04]' : 'border-white/10 bg-white/[0.025]'}`}>
          <div className="mb-3 text-sm font-semibold uppercase tracking-wider text-white/50">{train.playerId === null ? t.mexicanTrain : `${lobby.players.find(p => p.id === train.playerId)?.name ?? t.yourTrain} · ${train.open ? t.openTrain : t.closedTrain}`}</div>
          <div className="flex min-h-12 flex-wrap items-center justify-center gap-2">{train.tiles.map((tile,j) => <Domino key={`${tile.id}-${j}`} tile={tile} small />)}</div>
        </section>)}
      </div>
      {state.lastAction && <div className="text-lg text-white/50">{lobby.players.find(p => p.id === state.lastAction.split(' ')[0])?.name} {t.played} {state.lastAction.split(' played ')[1]}</div>}
      {(state.phase === 'roundEnd' || state.phase === 'gameOver') && <div className="animate-enter flex flex-col items-center gap-4"><div className="flex items-center gap-2 text-4xl font-semibold"><Trophy className="size-8 text-accent" />{state.phase === 'gameOver' ? t.final : t.roundOver}</div>{state.phase === 'gameOver' && <div className="text-3xl text-accent-soft">{t.winner(lobby.players.find(p => p.id === state.winner)?.name ?? '')}</div>}<div className="flex flex-wrap justify-center gap-4">{players.map(p => <div key={p!.id} className="rounded-xl border border-white/10 px-4 py-2"><PlayerChip player={p!} /> <b>{state.scores[p!.id]}</b> <span className="text-white/40">(+{state.roundScores[p!.id] ?? 0})</span></div>)}</div></div>}
    </>}
  </div>;
}