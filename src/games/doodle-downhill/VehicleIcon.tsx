import { useEffect, useRef } from 'react';
import { Flame, PartyPopper, Skull, type LucideIcon } from 'lucide-react';
import { drawVehicle } from './render';
import type { Reaction } from './rules';
import type { VehicleId } from './vehicles';

export const REACTION_ICONS: Record<Reaction, LucideIcon> = { clean: Flame, chaos: PartyPopper, wipeout: Skull };
export const REACTION_COLORS: Record<Reaction, string> = { clean: 'text-orange-300', chaos: 'text-fuchsia-300', wipeout: 'text-sky-200' };

/** The vehicle (with a rider in the player's colour), drawn with the same art as on the course. */
export function VehicleIcon({ id, color, className = 'size-12' }: { id: VehicleId; color: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(c.clientWidth * dpr);
    c.height = Math.round(c.clientHeight * dpr);
    // The tallest vehicle is ~60 world px; fit 70 × 70 around the skis.
    const s = c.width / 70;
    g.setTransform(s, 0, 0, s, c.width / 2, c.height * 0.86);
    drawVehicle(g, id, -15, 0, 15, 0, color, 0.3);
  }, [id, color]);
  return <canvas ref={ref} className={className} aria-hidden />;
}
