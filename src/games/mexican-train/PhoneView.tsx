import { useState } from 'react';
import { Check, CircleHelp, RotateCcw, TrainFront } from 'lucide-react';
import { useT } from '../../core/i18n';
import type { PhoneGameProps } from '../types';
import type { Action, PrivateState, PublicState, Tile } from './rules';
import { fits, label } from './rules';
import { STRINGS } from './strings';

export default function MexicanTrainPhone({ state, privateState, lobby, me, sendAction }: PhoneGameProps<PublicState, PrivateState>) {
  const t = useT(STRINGS); const act = (a: Action) => sendAction(a);
  const hand = privateState?.hand ?? []; const myTrain = state.trains.findIndex(x => x.playerId === me.id);
  const active = state.phase === 'playing' && state.players[state.current] === me.id;
  const [tileId, setTileId] = useState('');
  const tile = hand.find(x => x.id === tileId);
  const legalTrains = (x: Tile) => state.trains.flatMap((tr,i) => {
    const allowed = state.pendingDouble !== null ? i === state.pendingTrain : tr.playerId === me.id || tr.open || tr.playerId === null;
    const end = tr.tiles.at(-1)?.b ?? state.round;
    return allowed && fits(x,end) ? [i] : [];
  });
  const start = () => act({ type: 'START' });
  if (state.phase === 'setup') return <div className="animate-enter flex flex-1 flex-col items-center justify-center gap-5 text-center"><TrainFront className="size-14 text-accent"/><div className="text-3xl font-semibold">{t.title}</div><div className="text-white/60">{t.rules}</div>{me.isVip ? <button className="btn btn-primary mt-4 w-full py-4 text-lg" disabled={lobby.players.length < 2} onClick={start}>{t.start}</button> : <div className="animate-breathe text-white/50">{t.waiting}</div>}</div>;
  if (state.phase === 'roundEnd' || state.phase === 'gameOver') return <div className="animate-enter flex flex-1 flex-col items-center justify-center gap-5 text-center"><div className="text-3xl font-semibold">{state.phase === 'gameOver' ? t.final : t.roundOver}</div><div className="flex w-full flex-col gap-2">{state.players.map(id => <div key={id} className="card flex justify-between p-3"><span>{lobby.players.find(p => p.id === id)?.name}</span><b>{state.scores[id]} <span className="font-normal text-white/40">(+{state.roundScores[id]})</span></b></div>)}</div>{me.isVip && state.phase === 'roundEnd' && <button className="btn btn-primary w-full py-4" onClick={() => act({ type: 'NEXT_ROUND' })}>{t.nextRound}</button>}</div>;
  return <div className="animate-enter flex flex-col gap-4">
    <div className="flex items-center justify-between"><span className="eyebrow">{t.round(state.round)}</span><span className="text-sm text-white/45">{t.boneyard(state.boneyard)}</span></div>
    <div className={`rounded-2xl border p-3 text-center ${active ? 'border-accent/40 bg-accent/[0.06]' : 'border-white/10 bg-white/[0.03]'}`}>{active ? t.yourTurn : t.waitingTurn(lobby.players.find(p => p.id === state.players[state.current])?.name ?? '')}{state.pendingDouble !== null && <div className="mt-1 text-sm text-rose-200">{t.mustCover}</div>}</div>
    <div className="eyebrow">{t.hand(hand.length)}</div>
    <div className="grid grid-cols-3 gap-2">{hand.map(x => <button key={x.id} onClick={() => setTileId(x.id)} className={`rounded-xl border px-2 py-3 text-xl font-bold text-zinc-900 transition ${x.id === tileId ? 'border-accent bg-amber-200 ring-2 ring-accent/50' : 'border-white/15 bg-zinc-100'}`}>{label(x)}</button>)}</div>
    {active && <>
      {tile && <><div className="eyebrow">{t.pickTrain}</div><div className="grid grid-cols-2 gap-2">{legalTrains(tile).map(i => <button key={i} className="btn btn-secondary py-3" onClick={() => act({ type: 'PLAY', tileId: tile.id, train: i })}><TrainFront className="size-4"/>{state.trains[i].playerId === null ? t.mexicanTrain : i === myTrain ? t.yourTrain : lobby.players.find(p => p.id === state.trains[i].playerId)?.name}</button>)}</div></>}
      <button className="btn btn-secondary w-full py-3" disabled={state.hasDrawn || state.pendingDouble === null && state.trains.some(tr => (tr.playerId === me.id || tr.open || tr.playerId === null) && hand.some(x => fits(x, tr.tiles.at(-1)?.b ?? state.round)))} onClick={() => act({ type: 'DRAW' })}><RotateCcw className="size-4"/>{t.draw}</button>
      {state.hasDrawn && state.pendingDouble === null && state.boneyard === 0 && <button className="btn btn-primary w-full py-4" onClick={() => act({ type: 'PASS' })}><Check className="size-5"/>{t.pass}</button>}
      {state.pendingDouble !== null && !state.hasDrawn && state.boneyard === 0 && <button className="btn btn-secondary w-full py-3" onClick={() => act({ type: 'PASS' })}>{t.pass}</button>}
    </>}
    {!active && <div className="flex items-center justify-center gap-2 text-sm text-white/40"><CircleHelp className="size-4"/>{t.rules}</div>}
  </div>;
}