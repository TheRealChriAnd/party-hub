import { Check, Flag, RotateCcw, RotateCw } from 'lucide-react';
import { useT } from '../../core/i18n';
import type { Level } from './levels';
import type { Hud } from './RunCanvas';
import { STRINGS } from './strings';
/** The stunt contract as chips; with a HUD it ticks off live. */
export function Contract({ level, hud, goal, className = '' }: { level: Level; hud?: Hud; goal?: boolean; className?: string }) {
  const t = useT(STRINGS);
  const items = [
    { need: level.front, have: hud?.front ?? 0, air: hud?.pendingFront ?? 0, label: t.frontflips, Icon: RotateCw, tint: 'text-sky-400' },
    { need: level.back, have: hud?.back ?? 0, air: hud?.pendingBack ?? 0, label: t.backflips, Icon: RotateCcw, tint: 'text-violet-400' },
  ].filter((i) => i.need > 0);
  return (
    <div className={`flex flex-wrap items-center gap-[0.5em] ${className}`}>
      {items.map(({ need, have, air, label, Icon, tint }) => {
        const done = !!hud && have >= need;
        return (
          <div key={label} className={`flex items-center gap-[0.4em] rounded-full border px-[0.8em] py-[0.3em] transition-all duration-300 ${
            done ? 'border-good/50 bg-good/15' : 'border-white/10 bg-zinc-950/70'
          }`}>
            <Icon className={`size-[1.1em] ${tint}`} strokeWidth={2.25} />
            <span className="font-medium">{label}</span>
            <span key={have + air} className="animate-bump font-semibold tabular-nums">
              {hud ? `${Math.min(have, 99)}/${need}` : `× ${need}`}
              {air > 0 && <span className="ml-[0.3em] text-accent">+{air}</span>}
            </span>
            {done && <Check className="animate-enter-scale size-[1em] text-good" strokeWidth={3} />}
          </div>
        );
      })}
      {goal !== undefined && (
        <div className={`flex items-center gap-[0.4em] rounded-full border px-[0.8em] py-[0.3em] transition-all duration-300 ${
          goal ? 'border-good/50 bg-good/15' : 'border-white/10 bg-zinc-950/70'
        }`}>
          <Flag className="size-[1.1em] text-emerald-400" strokeWidth={2.25} />
          <span className="font-medium">{t.goal}</span>
          {goal && <Check className="animate-enter-scale size-[1em] text-good" strokeWidth={3} />}
        </div>
      )}
    </div>
  );
}
