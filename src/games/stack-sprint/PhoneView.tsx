import { useState } from 'react';
import { Layers3 } from 'lucide-react';
import { useT } from '../../core/i18n';
import type { PhoneGameProps } from '../types';
import type { Action, PublicState, PrivateState } from './rules';
import { canBuild } from './rules';
import { STRINGS } from './strings';
import { PlayingCard } from './Card';

export default function StackSprintPhone({ state, privateState, lobby, me, sendAction }: PhoneGameProps<PublicState, PrivateState>) {
  const t = useT(STRINGS); const [selected, setSelected] = useState<number | null>(null);
  const act = (action: Action) => sendAction(action);
  const active = state.phase === 'playing' && state.players[state.current] === me.id;
  const hand = privateState?.hand ?? [];
  const piles = state.buildPiles;
  if (state.phase === 'setup') return <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center"><Layers3 className="size-14 text-accent"/><div className="text-3xl font-semibold">{t.title}</div><p className="text-white/60">{t.rules}</p>{me.isVip ? <button className="btn btn-primary w-full py-4 text-lg" disabled={lobby.players.length < 2} onClick={() => act({ type: 'START' })}>{t.start}</button> : <div className="text-white/50">{t.waiting}</div>}</div>;
  if (state.phase === 'gameOver') return <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center"><div className="text-3xl font-semibold">{t.stockWon(lobby.players.find(p => p.id === state.winner)?.name ?? '')}</div></div>;
  return <div className="flex flex-col gap-4">
    <div className={`rounded-2xl border p-3 text-center ${active ? 'border-accent/40 bg-accent/[0.06]' : 'border-white/10 bg-white/[0.03]'}`}>{active ? t.yourTurn : t.waitingTurn(lobby.players.find(p => p.id === state.players[state.current])?.name ?? '')}</div>
    <section className="card p-3"><div className="eyebrow">{t.build} · {t.selectPile}</div><div className="grid grid-cols-4 gap-2">{piles.map((top, pile) => <button key={pile} className={`rounded-xl border p-2 ${selected !== null && selected >= 0 && canBuild(hand.find(c => c.id === selected)?.value ?? 0, top) ? 'border-accent bg-accent/20' : 'border-white/10 bg-white/[0.03]'}`} onClick={() => { const cardId = selected; if (!active || cardId === null) return; const handCard = hand.find(c => c.id === cardId); const discardSlot = cardId <= -100 && cardId > -104 ? -100 - cardId : -1; const value = handCard?.value ?? (discardSlot >= 0 ? state.discardTops[me.id]?.[discardSlot] : cardId === -2 ? privateState?.stockTop : undefined); if (value == null || !canBuild(value, top)) return; if (handCard) act({ type: 'PLAY_HAND', cardId: handCard.id, pile }); else if (discardSlot >= 0) act({ type: 'PLAY_DISCARD', slot: discardSlot, pile }); else if (cardId === -2) act({ type: 'PLAY_STOCK', pile }); setSelected(null); }}><div className="text-xs text-white/45">{pile + 1}</div><PlayingCard value={top || null} className="mx-auto w-full max-w-16 text-3xl" /></button>)}</div></section>
    <section className="card p-3"><div className="eyebrow">{t.stock} · {state.stockCounts[me.id] ?? 0}</div><button className={`mx-auto block w-20 rounded-xl border p-1 ${selected === -2 ? 'border-accent bg-accent/20' : 'border-white/15 bg-white/[0.05]'}`} onClick={() => setSelected(-2)}><PlayingCard value={privateState?.stockTop ?? null} className="w-full text-3xl" /></button></section>
    <div className="eyebrow">{t.hand}</div><div className="grid grid-cols-5 gap-2">{hand.map(c => <button key={c.id} className={`rounded-xl border p-1 ${selected === c.id ? 'border-accent bg-accent/20' : 'border-white/10 bg-white/[0.05]'}`} onClick={() => setSelected(c.id)}><PlayingCard value={c.value} className="w-full text-3xl" /></button>)}</div>
    <div className="eyebrow">{t.discards}{active && selected !== null && selected >= 0 ? ` · ${t.endTurn}` : ''}</div><div className="grid grid-cols-4 gap-2">{(state.discardTops[me.id] ?? []).map((v, slot) => <button key={slot} className={`rounded-xl border p-2 ${selected === -100-slot ? 'border-accent bg-accent/20' : 'border-white/10 bg-white/[0.04]'}`} onClick={() => { if (active && selected !== null && selected >= 0) { act({ type: 'END_TURN', cardId: selected, slot }); setSelected(null); } else setSelected(-100-slot); }}><PlayingCard value={v || null} className="mx-auto w-full max-w-14 text-2xl" /><span className="text-xs text-white/40">{state.discardCounts[me.id]?.[slot] ?? 0} cards</span></button>)}</div>
  </div>;
}