import { Component, useEffect, useState, type ReactNode } from 'react';
import { playerColor } from './colors';
import { useT } from './i18n';
import type { PlayerInfo } from './protocol';
import { STRINGS } from './strings';

/** Re-renders every `intervalMs` and returns the current time from `clock`. */
export function useNow(intervalMs = 200, clock: () => number = Date.now): number {
  const [now, setNow] = useState(clock);
  useEffect(() => {
    const id = setInterval(() => setNow(clock()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, clock]);
  return now;
}

export function secondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

export function PlayerChip({ player, size = 'md', onClick }: { player: PlayerInfo; size?: 'sm' | 'md' | 'lg'; onClick?: () => void }) {
  const sizes = { sm: 'text-sm px-2 py-0.5', md: 'text-base px-3 py-1', lg: 'text-2xl px-5 py-2' };
  const t = useT(STRINGS);
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-full font-bold text-white shadow ${sizes[size]} ${player.connected ? '' : 'opacity-40'}`}
      style={{ backgroundColor: playerColor(player.colorIdx) }}
    >
      {player.isVip && <span title="VIP">👑</span>}
      {player.name}
      {!player.connected && <span title={t.offline}>📵</span>}
    </Tag>
  );
}

/** Catches render errors so a bug shows a reload button instead of a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  render() {
    return this.state.failed ? <ErrorScreen /> : this.props.children;
  }
}

function ErrorScreen() {
  const t = useT(STRINGS);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="text-5xl">😵</div>
      <div className="text-2xl font-bold">{t.errorTitle}</div>
      <button className="rounded-xl bg-yellow-300 px-6 py-3 text-xl font-bold text-indigo-950" onClick={() => location.reload()}>
        {t.reload}
      </button>
    </div>
  );
}
