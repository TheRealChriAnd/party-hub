import { useCallback, useEffect, useState } from 'react';
import type { LobbyState } from '../../core/protocol';
import { ResourceIcon } from './icons';
import { CARDS, type ElPublicState, type Hand, type LogEntry } from './rules';
import type { STRINGS } from './strings';

type T = (typeof STRINGS)['en'];

export function seatNames(state: ElPublicState, lobby: LobbyState): string[] {
  return state.seats.map((s) => lobby.players.find((p) => p.id === s.playerId)?.name ?? s.name ?? '?');
}

export function promptFor(state: ElPublicState, t: T, names: string[]): string {
  const name = names[state.current] ?? '';
  switch (state.phase) {
    case 'placement': return state.placement?.auto ? t.promptAutoPlacement : t.promptPlacement(name, state.placement?.round ?? 1);
    case 'roll': return t.promptRoll(name);
    case 'discard': return t.promptDiscard;
    case 'robber': return t.promptRobber(name);
    case 'steal': return t.promptSteal(name);
    case 'gold': {
      const who = Object.keys(state.pending).map((s) => names[Number(s)] ?? '?');
      return t.promptGold(who.join(' & '), who.length > 1);
    }
    case 'main': return t.promptMain(name);
    case 'roadBuilding': return t.promptRoadBuilding(name, state.freeRoutes);
    case 'claim': return t.promptClaim;
    case 'gameOver': return state.winner !== null ? t.wins(names[state.winner]) : '';
    default: return '';
  }
}

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

export function Die({ value, className = 'size-12', red = false }: { value: number; className?: string; red?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-label={String(value)}>
      <rect x="4" y="4" width="92" height="92" rx="22" fill={red ? '#d9473f' : '#f5f1e8'} stroke="rgb(0 0 0 / 0.2)" strokeWidth="3" />
      {PIPS[value]?.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="9" fill={red ? '#fff' : '#1c1c22'} />)}
    </svg>
  );
}

export function Dice({ dice, className }: { dice: ElPublicState['dice']; className?: string }) {
  if (!dice) return null;
  return (
    <div key={dice.seq} className="flex items-center gap-[0.4em]">
      <div className="el-roll"><Die value={dice.values[0]} className={className} /></div>
      <div className="el-roll" style={{ animationDelay: '80ms' }}><Die value={dice.values[1]} className={className} red /></div>
    </div>
  );
}

/** Inline list of resource icons with counts, e.g. for trades and production. */
export function Cards({ hand, size = 'size-5', className = '' }: { hand: Partial<Hand>; size?: string; className?: string }) {
  const entries = CARDS.filter((r) => (hand[r] ?? 0) > 0);
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-[0.5em] gap-y-1 ${className}`}>
      {entries.map((r) => (
        <span key={r} className="inline-flex items-center gap-[0.15em] tabular-nums">
          <ResourceIcon resource={r} className={size} />
          {(hand[r] ?? 0) > 1 && <span className="text-[0.85em] font-semibold">×{hand[r]}</span>}
        </span>
      ))}
    </span>
  );
}

export function logText(e: LogEntry, t: T, names: string[]): string {
  const n = (seat: number) => names[seat] ?? '?';
  switch (e.k) {
    case 'roll': return t.logRoll(n(e.seat), e.dice[0] + e.dice[1]);
    case 'build': return e.piece === 'dev' ? t.logBuyDev(n(e.seat)) : t.logBuild(n(e.seat), t.pieces[e.piece]);
    case 'moveShip': return t.logMoveShip(n(e.seat));
    case 'robber': return t.logRobber(n(e.seat), e.pirate);
    case 'steal': return t.logSteal(n(e.seat), n(e.from));
    case 'discard': return t.logDiscard(n(e.seat), e.count);
    case 'trade': return e.with === 'bank' ? t.logTradeBank(n(e.seat)) : t.logTrade(n(e.seat), n(e.with));
    case 'dev': return t.logDev(n(e.seat), t.dev[e.card]);
    case 'monopoly': return t.logMonopoly(n(e.seat), e.count, t.resources[e.resource].toLowerCase());
    case 'gold': return t.logGold(n(e.seat));
    case 'island': return t.logIsland(n(e.seat));
    case 'discover': return t.logDiscover(n(e.seat));
    case 'find': return t.logFind(n(e.seat), t.resources[e.card].toLowerCase());
    case 'longest': return e.seat === null ? t.logLongestNone : t.logLongest(n(e.seat));
    case 'army': return t.logArmy(n(e.seat));
    case 'shortage': return t.logShortage(t.resources[e.resource].toLowerCase());
    case 'win': return t.logWin(n(e.seat));
    case 'produce':
    case 'blocked': return '';
  }
}

/** setTimeout that is cleared when the component unmounts. */
export function useLater() {
  const [timers] = useState(() => new Set<number>());
  useEffect(() => () => timers.forEach((id) => clearTimeout(id)), [timers]);
  return useCallback((ms: number, fn: () => void) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  }, [timers]);
}
