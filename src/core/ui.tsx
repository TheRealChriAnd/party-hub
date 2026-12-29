import { Component, useEffect, useState, type ReactNode } from 'react';
import { Crown, Sparkles, TriangleAlert, WifiOff } from 'lucide-react';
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

export function Logo({ className = '' }: { className?: string }) {
  const t = useT(STRINGS);
  return (
    <div className={`inline-flex items-center gap-[0.5em] font-semibold tracking-tight ${className}`}>
      <span className="grid size-[1.6em] place-items-center rounded-[0.45em] bg-accent text-ink shadow-[0_8px_24px_-8px_rgb(251_191_36/0.6)]">
        <Sparkles className="size-[0.95em]" strokeWidth={2.25} />
      </span>
      {t.appName}
    </div>
  );
}

const CHIP_SIZES = {
  sm: 'gap-1.5 py-1 pl-1 pr-2.5 text-sm',
  md: 'gap-2 py-1 pl-1 pr-3 text-base',
  lg: 'gap-[0.6em] py-[0.35em] pl-[0.35em] pr-[0.9em] text-2xl',
};
const DOT_SIZES = { sm: 'size-5 text-[0.65rem]', md: 'size-6 text-xs', lg: 'size-[1.5em] text-[0.6em]' };

export function PlayerChip({ player, size = 'md', onClick }: { player: PlayerInfo; size?: 'sm' | 'md' | 'lg'; onClick?: () => void }) {
  const t = useT(STRINGS);
  const Tag = onClick ? 'button' : 'span';
  const color = playerColor(player.colorIdx);
  return (
    <Tag
      onClick={onClick}
      className={`animate-enter-scale inline-flex items-center rounded-full border border-white/10 bg-white/[0.06] font-medium text-zinc-100 transition-opacity ${CHIP_SIZES[size]} ${player.connected ? '' : 'opacity-45'}`}
    >
      <span
        className={`grid shrink-0 place-items-center rounded-full font-bold text-ink ${DOT_SIZES[size]}`}
        style={{ backgroundColor: color }}
        aria-hidden
      >
        {player.name.slice(0, 1).toUpperCase()}
      </span>
      {player.name}
      {player.isVip && <Crown className="size-[0.9em] text-accent" aria-label="VIP" />}
      {!player.connected && <WifiOff className="size-[0.85em] text-white/60" aria-label={t.offline} />}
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
    <div className="animate-enter flex h-full flex-col items-center justify-center gap-5 p-6 text-center">
      <TriangleAlert className="size-10 text-accent" strokeWidth={1.75} />
      <div className="text-2xl font-semibold tracking-tight">{t.errorTitle}</div>
      <button className="btn btn-primary px-6 py-3 text-lg" onClick={() => location.reload()}>
        {t.reload}
      </button>
    </div>
  );
}
