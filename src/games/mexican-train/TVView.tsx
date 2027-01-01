import { TrainFront, Trophy } from 'lucide-react';
import { useT } from '../../core/i18n';
import { PlayerChip } from '../../core/ui';
import type { TVGameProps } from '../types';
import type { PublicState, Tile, Train } from './rules';
import { STRINGS } from './strings';

const TILE_W = 30;
const TILE_H = 46;
const STEP = 35;
const MAX_VISIBLE = 13;
const COLORS = ['#fb7185', '#60a5fa', '#4ade80', '#fbbf24', '#c084fc', '#fb923c', '#2dd4bf'];

function Domino({ tile }: { tile: Tile }) {
  return <div className="relative flex h-[46px] w-[30px] flex-col items-center justify-center overflow-hidden rounded-[4px] border border-zinc-500 bg-zinc-100 font-bold text-zinc-900 shadow-[0_2px_5px_rgb(0_0_0/.4)]">
    <span className="absolute left-[10%] top-1/2 h-px w-[80%] -translate-y-1/2 bg-zinc-400" />
    <span className="flex h-1/2 w-full items-center justify-center">{tile.a}</span>
    <span className="flex h-1/2 w-full rotate-180 items-center justify-center">{tile.b}</span>
  </div>;
}

function TrainTrack({ train, index, count, center, selected, name, color }: { train: Train; index: number; count: number; center: number; selected: boolean; name: string; color: string }) {
  const angle = -90 + index * (360 / count);
  const radians = angle * Math.PI / 180;
  const ux = Math.cos(radians), uy = Math.sin(radians);
  const px = -uy, py = ux;
  const start = 100;
  const visible = train.tiles.slice(-MAX_VISIBLE);
  const hidden = Math.max(0, train.tiles.length - visible.length);
  const coords = visible.map((_, i) => {
    const offset = hidden + i;
    const lane = Math.floor(offset / 9);
    const step = offset % 9;
    const sign = lane % 2 === 0 ? 1 : -1;
    return { x: center + ux * (start + lane * 52) + px * (step * STEP * sign), y: center + uy * (start + lane * 52) + py * (step * STEP * sign), rot: angle + (lane % 2 ? 180 : 0) };
  });
  const lineEnd = coords.at(-1) ?? { x: center + ux * start, y: center + uy * start };
  return <g>
    <line x1={center + ux * 79} y1={center + uy * 79} x2={lineEnd.x + ux * 28} y2={lineEnd.y + uy * 28} stroke={color} opacity={selected ? 0.9 : 0.5} strokeWidth={selected ? 5 : 3} strokeLinecap="round" />
    <foreignObject x={center + ux * 42 - 48} y={center + uy * 42 - 14} width="96" height="28"><div className="flex h-7 items-center justify-center truncate rounded-full border border-white/10 bg-zinc-950/90 px-2 text-[10px] font-semibold text-white/80">{name}{train.open ? ' · OPEN' : ''}</div></foreignObject>
    {train.tiles.length === 0 && <circle cx={center + ux * (start + 22)} cy={center + uy * (start + 22)} r="15" fill="#ffffff12" stroke="#ffffff30" strokeDasharray="3 3" />}
    {hidden > 0 && <g><circle cx={center + ux * (start + 15)} cy={center + uy * (start + 15)} r="16" fill="#18181b" stroke="#fbbf2480" strokeWidth="2"/><text x={center + ux * (start + 15)} y={center + uy * (start + 15) + 4} textAnchor="middle" fill="#fbbf24" fontSize="10" fontWeight="700">+{hidden}</text></g>}
    {visible.map((tile, i) => { const double = tile.a === tile.b; const highlight = train.open || selected; const w = double ? TILE_H : TILE_W; const h = double ? TILE_W : TILE_H; return <g key={`${tile.id}-${i}`} className={highlight && i === visible.length - 1 ? 'mt-end-pulse' : undefined} transform={`translate(${coords[i].x} ${coords[i].y}) rotate(${coords[i].rot + (double ? 90 : 0)})`}><foreignObject x={-w/2} y={-h/2} width={w} height={h}><Domino tile={tile} /></foreignObject></g>; })}
  </g>;
}

function Board({ state, lobby }: { state: PublicState; lobby: TVGameProps<PublicState>['lobby'] }) {
  const players = state.players.map(id => lobby.players.find(p => p.id === id));
  const count = 8;
  const size = 760;
  const center = size / 2;
  const octagon = Array.from({ length: count }, (_, i) => {
    const a = (-67.5 + i * 45) * Math.PI / 180;
    return `${center + Math.cos(a) * 62},${center + Math.sin(a) * 62}`;
  }).join(' ');
  return <svg className="h-full w-full max-h-[min(72vh,800px)] overflow-visible" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Mexican Train board">
    <polygon points={octagon} fill="#27272a" stroke="#fbbf2460" strokeWidth="2" />
    <foreignObject x={center - TILE_H/2} y={center - TILE_W/2} width={TILE_H} height={TILE_W}><div className="flex h-[30px] w-[46px] -rotate-90 items-center justify-center"><Domino tile={state.trains.find(t => t.playerId === null)?.tiles[0] ?? { a: state.round, b: state.round, id: 'engine' }} /></div></foreignObject>
    <text x={center} y={center + 45} textAnchor="middle" fill="#ffffff70" fontSize="10">ENGINE · {state.round}|{state.round}</text>
    {state.trains.map((train, i) => {
      const playerIndex = train.playerId ? state.players.indexOf(train.playerId) : -1;
      const spoke = train.playerId === null ? 7 : playerIndex;
      const name = train.playerId === null ? 'MEXICAN TRAIN' : players[playerIndex]?.name ?? 'TRAIN';
      const color = train.playerId === null ? '#e4e4e7' : COLORS[playerIndex % COLORS.length];
      return <TrainTrack key={i} train={train} index={spoke} count={count} center={center} selected={state.phase === 'playing' && state.current === playerIndex} name={name} color={color} />;
    })}
    {players.map((p, i) => {
      const a = (-90 + i * 45) * Math.PI / 180;
      const x = center + Math.cos(a) * 314;
      const y = center + Math.sin(a) * 314;
      return p ? <g key={p.id} transform={`translate(${x} ${y})`}><circle r="37" fill={state.current === i && state.phase === 'playing' ? `${COLORS[i]}33` : '#18181b'} stroke={state.current === i && state.phase === 'playing' ? COLORS[i] : '#ffffff30'} strokeWidth="2"/><text y="-3" textAnchor="middle" fill={COLORS[i]} fontSize="13" fontWeight="700">{p.name.slice(0, 9)}</text><text y="15" textAnchor="middle" fill="#ffffff90" fontSize="11">{state.scores[p.id] ?? 0} pts</text></g> : null;
    })}
  </svg>;
}

export default function MexicanTrainTV({ state, lobby }: TVGameProps<PublicState>) {
  const t = useT(STRINGS);
  const players = state.players.map(id => lobby.players.find(p => p.id === id)).filter(Boolean);
  return <div className="flex h-full flex-col items-center gap-2 px-6 py-3 text-center">
    <header className="flex items-center gap-3 text-xl font-semibold text-white/75"><TrainFront className="size-6 text-accent" />{t.title}{state.round > 0 && <span className="text-white/40">· {t.round(state.round)}</span>}<span className="text-sm text-white/45">· {t.boneyard(state.boneyard)}</span></header>
    {state.phase === 'setup' ? <div className="my-auto flex flex-col items-center gap-5"><div className="text-5xl font-semibold">{t.title}</div><p className="max-w-3xl text-2xl text-white/60">{t.rules}</p><div className="flex flex-wrap justify-center gap-3">{players.map(p => <PlayerChip key={p!.id} player={p!} size="lg" />)}</div><div className="text-xl text-white/50">{t.startHint}</div></div> : <>
      <div className="min-h-0 w-full max-w-[min(100%,80vh)] flex-1"><Board state={state} lobby={lobby} /></div>
      {state.pendingDouble !== null && <div className="rounded-full border border-rose-300/30 bg-rose-400/10 px-4 py-1 text-sm text-rose-200">{t.mustCover}</div>}
      {(state.phase === 'roundEnd' || state.phase === 'gameOver') && <div className="animate-enter flex flex-wrap items-center justify-center gap-3"><div className="flex items-center gap-2 text-2xl font-semibold"><Trophy className="size-6 text-accent" />{state.phase === 'gameOver' ? t.final : t.roundOver}</div>{state.phase === 'gameOver' && <div className="text-xl text-accent-soft">{t.winner(lobby.players.find(p => p.id === state.winner)?.name ?? '')}</div>}{players.map(p => <div key={p!.id} className="rounded-xl border border-white/10 px-3 py-1"><PlayerChip player={p!} /> <b>{state.scores[p!.id]}</b> <span className="text-white/40">(+{state.roundScores[p!.id] ?? 0})</span></div>)}</div>}
    </>}
  </div>;
}