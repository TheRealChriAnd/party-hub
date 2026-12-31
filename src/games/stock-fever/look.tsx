import type { CSSProperties } from 'react';
import {
  Briefcase, ChartPie, Coins, Cpu, CreditCard, Factory, Gavel, Hammer, Landmark, Layers, Newspaper, Percent, Pill, SearchCheck, Trees,
  type LucideIcon,
} from 'lucide-react';
import { BANKS, type Deck, type GroupId, type Square } from './rules';

export const GROUP_LOOK: Record<GroupId, { color: string; Icon: LucideIcon }> = {
  service: { color: '#38bdf8', Icon: Briefcase },
  property: { color: '#fb923c', Icon: Factory },
  forest: { color: '#4ade80', Icon: Trees },
  pharma: { color: '#f472b6', Icon: Pill },
  electronics: { color: '#a78bfa', Icon: Cpu },
  finance: { color: '#facc15', Icon: Landmark },
};

export const SQUARE_ICON: Record<Exclude<Square['kind'], 'company' | 'bank'>, LucideIcon> = {
  news: Newspaper,
  atm: CreditCard,
  build: Hammer,
  inspection: SearchCheck,
  dividend: Coins,
  auction: Gavel,
  anyCard: Layers,
  rate: Percent,
  fund: ChartPie,
};

export const DECK_LOOK: Record<Deck, { color: string; Icon: LucideIcon }> = {
  atm: { color: '#34d399', Icon: CreditCard },
  inspection: { color: '#f87171', Icon: SearchCheck },
  news: { color: '#60a5fa', Icon: Newspaper },
};

export function Flag({ bank, className = '' }: { bank: number; className?: string }) {
  const { flag, vertical } = BANKS[bank];
  return (
    <span className={`inline-flex shrink-0 overflow-hidden rounded-[0.2em] ring-1 ring-black/20 ${vertical ? 'flex-row' : 'flex-col'} ${className}`}>
      {flag.map((c, i) => <span key={i} className="flex-1" style={{ backgroundColor: c }} />)}
    </span>
  );
}

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

/** A die face with pips. Size it with font-size via className (the die is 1em). */
export function Die({ value, className = '', style }: { value: number; className?: string; style?: CSSProperties }) {
  return (
    <span
      className={`grid size-[1em] shrink-0 grid-cols-3 grid-rows-3 gap-[0.04em] rounded-[0.2em] bg-[#fbf7ee] p-[0.14em] shadow-[inset_0_-0.06em_0_rgb(0_0_0/0.12)] ${className}`}
      style={style}
      aria-label={String(value)}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={`m-auto size-[0.17em] rounded-full ${PIPS[value]?.includes(i) ? 'bg-ink' : ''}`} />
      ))}
    </span>
  );
}
