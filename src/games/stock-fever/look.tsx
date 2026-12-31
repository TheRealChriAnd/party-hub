import { useId, type CSSProperties } from 'react';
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

/** A national flag, 3:2. Size it with className (default 1.5em × 1em). */
export function Flag({ bank, className = 'h-[1em] w-[1.5em]' }: { bank: number; className?: string }) {
  const code = BANKS[bank].flag;
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox={code === 'uk' ? '0 0 60 30' : '0 0 60 40'} preserveAspectRatio="none" className={`inline-block shrink-0 overflow-hidden rounded-[0.12em] ring-1 ring-black/25 ${className}`} aria-hidden>
      {code === 'it' && (<><rect width="20" height="40" fill="#009246" /><rect x="20" width="20" height="40" fill="#fff" /><rect x="40" width="20" height="40" fill="#ce2b37" /></>)}
      {code === 'fr' && (<><rect width="20" height="40" fill="#0055a4" /><rect x="20" width="20" height="40" fill="#fff" /><rect x="40" width="20" height="40" fill="#ef4135" /></>)}
      {code === 'de' && (<><rect width="60" height="14" fill="#000" /><rect y="13.3" width="60" height="14" fill="#dd0000" /><rect y="26.6" width="60" height="13.4" fill="#ffce00" /></>)}
      {code === 'mc' && (<><rect width="60" height="20" fill="#ce1126" /><rect y="20" width="60" height="20" fill="#fff" /></>)}
      {code === 'uk' && (
        <>
          <defs>
            <clipPath id={`${id}t`}><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" /></clipPath>
          </defs>
          <rect width="60" height="30" fill="#012169" />
          <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
          <path d="M0,0 L60,30 M60,0 L0,30" clipPath={`url(#${id}t)`} stroke="#c8102e" strokeWidth="4" />
          <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
          <path d="M30,0 v30 M0,15 h60" stroke="#c8102e" strokeWidth="6" />
        </>
      )}
      {code === 'us' && (
        <>
          {Array.from({ length: 13 }, (_, i) => <rect key={i} y={(i * 40) / 13} width="60" height={40 / 13 + 0.05} fill={i % 2 ? '#fff' : '#b22234'} />)}
          <rect width="25" height={(7 * 40) / 13} fill="#3c3b6e" />
          {Array.from({ length: 9 }, (_, r) =>
            Array.from({ length: r % 2 ? 5 : 6 }, (_s, c) => (
              <circle key={`${r}-${c}`} cx={2.1 + c * 4.16 + (r % 2 ? 2.08 : 0)} cy={1.5 + r * 2.3} r="0.75" fill="#fff" />
            )))}
        </>
      )}
    </svg>
  );
}

/** A player on foot, facing right. The legs swing while walking. */
export function Walker({ color, walking }: { color: string; walking: boolean }) {
  return (
    <svg viewBox="0 0 24 34" className={`h-full w-auto overflow-visible drop-shadow-[0_0.15em_0.15em_rgb(0_0_0/0.5)] ${walking ? 'sf-step' : ''}`} aria-hidden>
      <g className={walking ? 'sf-leg-a' : ''} style={{ transformOrigin: '12px 21px' }}>
        <path d="M12 21 L9 32" stroke="#1f2937" strokeWidth="3.4" strokeLinecap="round" />
      </g>
      <g className={walking ? 'sf-leg-b' : ''} style={{ transformOrigin: '12px 21px' }}>
        <path d="M12 21 L15 32" stroke="#334155" strokeWidth="3.4" strokeLinecap="round" />
      </g>
      <rect x="6.5" y="10" width="11" height="13" rx="4" fill={color} stroke="#0f172a" strokeWidth="1.2" />
      <path d="M17 13 l4 6" stroke={color} strokeWidth="3" strokeLinecap="round" />
      <circle cx="12.5" cy="5.8" r="4.6" fill="#fcd9b6" stroke="#0f172a" strokeWidth="1.2" />
      <path d="M8 4.5 Q12.5 -0.5 17 4.5 Z" fill="#3f2a1d" />
      <circle cx="14.6" cy="5.8" r="0.8" fill="#0f172a" />
    </svg>
  );
}

/** A tyre with a spoked hub that spins while driving. */
function Wheel({ x, y, r, hub, hubColor, spin }: { x: number; y: number; r: number; hub: number; hubColor: string; spin: boolean }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="#111827" />
      <g className={spin ? 'sf-wheel' : ''}>
        <circle cx={x} cy={y} r={hub} fill={hubColor} />
        <path d={`M${x - hub} ${y} H${x + hub} M${x} ${y - hub} V${y + hub}`} stroke="#111827" strokeWidth="0.6" />
      </g>
    </g>
  );
}

/** A battered old car, facing right. */
export function ScrapCar({ color, driving = false }: { color: string; driving?: boolean }) {
  return (
    <svg viewBox="0 0 48 28" className={`h-full w-auto overflow-visible drop-shadow-[0_0.15em_0.15em_rgb(0_0_0/0.5)] ${driving ? 'sf-rumble' : ''}`} aria-hidden>
      <path d="M3 19 L3 12 L10 11 L14 4 L31 4 L37 11 L45 12.5 L45 19 Z" fill={color} stroke="#0f172a" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M15.5 5.5 L12.5 10.5 L22 10.5 L22 5.5 Z M24 5.5 L24 10.5 L34 10.5 L30 5.5 Z" fill="#bae6fd" stroke="#0f172a" strokeWidth="0.8" />
      <path d="M24 6 L28 9" stroke="#0f172a" strokeWidth="0.6" />
      <rect x="22.5" y="11" width="10" height="7.5" fill="#94a3b8" stroke="#0f172a" strokeWidth="0.8" />
      <circle cx="8" cy="15" r="1.6" fill="#92400e" opacity="0.85" />
      <circle cx="39" cy="16" r="1.2" fill="#92400e" opacity="0.85" />
      <path d="M41 13 l2 1.5 -1.5 1" stroke="#0f172a" strokeWidth="0.7" fill="none" />
      <rect x="0.5" y="16.5" width="3" height="2" fill="#64748b" />
      <Wheel x={12} y={20.5} r={4.4} hub={1.6} hubColor="#9ca3af" spin={driving} />
      <Wheel x={36} y={20.5} r={4.4} hub={1.6} hubColor="#9ca3af" spin={driving} />
      <circle cx="-1" cy="15" r="2" fill="#9ca3af" opacity="0.6" />
    </svg>
  );
}

/** A low sports car, facing right. */
export function SportCar({ color, driving = false }: { color: string; driving?: boolean }) {
  return (
    <svg viewBox="0 0 56 24" className={`h-full w-auto overflow-visible drop-shadow-[0_0.15em_0.15em_rgb(0_0_0/0.5)] ${driving ? 'sf-rumble' : ''}`} aria-hidden>
      <path d="M2 9 L2 5 L7 5 L7 8.5 Z" fill="#0f172a" />
      <path d="M2 17 L2 11 Q6 8.5 14 8 L22 3.5 Q30 2 37 5 L46 9.5 Q53 11 54.5 14 L54 17 Z" fill={color} stroke="#0f172a" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M22.5 5 Q29 3.2 34.5 6 L38 9 L19 9 Z" fill="#bae6fd" stroke="#0f172a" strokeWidth="0.8" />
      <path d="M8 12.5 L48 12.5" stroke="#fff" strokeOpacity="0.55" strokeWidth="1.2" />
      <path d="M51 12 l3 0.8" stroke="#fde68a" strokeWidth="1.6" strokeLinecap="round" />
      <Wheel x={13} y={17.5} r={4.6} hub={2.2} hubColor="#e5e7eb" spin={driving} />
      <Wheel x={44} y={17.5} r={4.6} hub={2.2} hubColor="#e5e7eb" spin={driving} />
    </svg>
  );
}

/** A little office block, drawn on the sidewalk next to a built company. */
export function Office({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 24" className={`drop-shadow-[0_0.1em_0.1em_rgb(0_0_0/0.6)] ${className}`} aria-hidden>
      <rect x="2" y="3" width="16" height="21" rx="1" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
      <rect x="6" y="0.5" width="8" height="3" fill="#94a3b8" stroke="#0f172a" strokeWidth="0.8" />
      {[6, 11, 16].map((y) => [5, 11].map((x) => <rect key={`${x}${y}`} x={x} y={y} width="4" height="3" fill="#38bdf8" />))}
      <rect x="8" y="20" width="4" height="4" fill="#475569" />
    </svg>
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
