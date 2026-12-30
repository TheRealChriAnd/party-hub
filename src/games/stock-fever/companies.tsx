import { useId } from 'react';
import { Cpu, Pickaxe, Ship, TreePine, Wheat, Zap, type LucideIcon } from 'lucide-react';
import { PAR, type CompanyId } from './rules';

export const LOOK: Record<CompanyId, { color: string; Icon: LucideIcon }> = {
  energy: { color: '#f5b83d', Icon: Zap },
  mining: { color: '#9fb0c8', Icon: Pickaxe },
  forest: { color: '#4fd18b', Icon: TreePine },
  tech: { color: '#a78bfa', Icon: Cpu },
  shipping: { color: '#38bdf8', Icon: Ship },
  food: { color: '#fb7185', Icon: Wheat },
};

export function CompanyIcon({ company, className = 'size-12', iconClass = 'size-1/2' }: { company: CompanyId; className?: string; iconClass?: string }) {
  const { color, Icon } = LOOK[company];
  return (
    <div
      className={`grid shrink-0 place-items-center rounded-[28%] border ${className}`}
      style={{ background: `linear-gradient(145deg, ${color}38, ${color}12)`, borderColor: `${color}55`, color }}
    >
      <Icon className={iconClass} strokeWidth={1.9} />
    </div>
  );
}

/** A price chart with a soft fill and a dashed line at par. */
export function Sparkline({ points, color, className = '' }: { points: number[]; color: string; className?: string }) {
  const id = useId();
  const W = 100;
  const H = 40;
  const data = points.length > 1 ? points : [points[0] ?? PAR, points[0] ?? PAR];
  const lo = Math.min(...data, PAR) - 5;
  const hi = Math.max(...data, PAR) + 5;
  const span = Math.max(40, hi - lo);
  const mid = (lo + hi) / 2;
  const y = (p: number) => H - ((p - (mid - span / 2)) / span) * H;
  const x = (i: number) => (i / (data.length - 1)) * W;
  const line = data.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)},${y(p).toFixed(2)}`).join('');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={`overflow-visible ${className}`} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.35" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1="0" x2={W} y1={y(PAR)} y2={y(PAR)} stroke="white" strokeOpacity="0.18" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
      <path d={`${line}L${W},${H}L0,${H}Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}