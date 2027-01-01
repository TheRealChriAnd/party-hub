import type { CSSProperties } from 'react';

const colors: Record<string, string> = {
  blue: 'linear-gradient(145deg,#60a5fa,#1d4ed8)',
  green: 'linear-gradient(145deg,#4ade80,#15803d)',
  yellow: 'linear-gradient(145deg,#fde047,#ca8a04)',
  red: 'linear-gradient(145deg,#fb7185,#b91c1c)',
  rainbow: 'linear-gradient(135deg,#f87171,#facc15,#4ade80,#60a5fa,#c084fc)',
};

export function cardColor(value: number | null): string {
  if (value === null) return 'rainbow';
  if (value <= 3) return 'blue';
  if (value <= 6) return 'green';
  if (value <= 9) return 'yellow';
  return 'red';
}

export function PlayingCard({ value, className = '' }: { value: number | null; className?: string }) {
  const color = cardColor(value);
  const style = { '--card-face': colors[color] } as CSSProperties;
  const label = value === null ? 'Skip-Bo' : String(value);
  return <div className={`relative aspect-[5/7] select-none overflow-hidden rounded-[0.8em] border border-white/70 bg-[image:var(--card-face)] text-white shadow-[0_2px_5px_#0008,inset_0_1px_2px_#ffffff70] ${className}`} style={style}>
    <span className="absolute left-[10%] top-[7%] text-[.22em] font-black leading-none drop-shadow">{label}</span>
    <span className="absolute inset-0 flex items-center justify-center text-[.68em] font-black leading-none drop-shadow-md">{value ?? '★'}</span>
    <span className="absolute bottom-[7%] right-[10%] rotate-180 text-[.22em] font-black leading-none drop-shadow">{label}</span>
  </div>;
}