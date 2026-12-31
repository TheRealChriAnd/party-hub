import type { ReactNode } from 'react';
import { Crown, Landmark, Search, Skull, Trophy, VenetianMask, type LucideProps } from 'lucide-react';
import { useT } from '../../core/i18n';
import { BLUE_TO_WIN, MAX_REJECTIONS, type Policy, type Power, type Role, type SaPublicState } from './rules';
import { STRINGS } from './strings';

const FACE: Record<Policy, string> = {
  blue: 'border-sky-300/40 bg-[radial-gradient(circle_at_30%_15%,rgb(125_211_252/0.55),transparent_55%),linear-gradient(160deg,#2563eb,#172554)] shadow-[0_0.8em_2em_-1em_rgb(37_99_235/0.9)]',
  red: 'border-rose-300/40 bg-[radial-gradient(circle_at_30%_15%,rgb(253_164_175/0.5),transparent_55%),linear-gradient(160deg,#dc2626,#450a0a)] shadow-[0_0.8em_2em_-1em_rgb(220_38_38/0.9)]',
};

/** A burning torch – the Alliance's emblem (lucide has none). */
export function Torch({ className = '', strokeWidth = 1.75 }: Pick<LucideProps, 'className' | 'strokeWidth'>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M12 1.8c2.3 2.1 3.6 3.9 3.6 5.6a3.6 3.6 0 0 1-7.2 0c0-1.3.6-2.3 1.4-3.1.2 1 .8 1.7 1.5 1.9-.2-1.6.1-3 .7-4.4z" />
      <path d="M7.5 11h9l-1.8 3.2H9.3z" />
      <path d="M10.2 14.2l.9 8h1.8l.9-8" />
    </svg>
  );
}

export const PolicyIcon = ({ policy, className = '' }: { policy: Policy; className?: string }) =>
  policy === 'blue' ? <Torch className={className} /> : <Crown className={className} strokeWidth={1.75} />;

/** A policy card. Size it with width/height and the font size of `className`. */
export function PolicyCard({ policy, className = '', label = true }: { policy: Policy; className?: string; label?: boolean }) {
  const t = useT(STRINGS);
  return (
    <div className={`flex flex-col items-center justify-center gap-[0.4em] rounded-[0.7em] border-2 text-white ${FACE[policy]} ${className}`}>
      <PolicyIcon policy={policy} className="size-[2.4em] drop-shadow" />
      {label && <span className="px-[0.3em] text-center text-[0.7em] font-bold tracking-wider uppercase">{t.policy[policy]}</span>}
    </div>
  );
}

export function CardBack({ className = '' }: { className?: string }) {
  return (
    <div className={`grid place-items-center rounded-[0.7em] border-2 border-white/15 bg-[radial-gradient(circle_at_50%_30%,rgb(251_191_36/0.22),transparent_60%),repeating-linear-gradient(45deg,#18181b_0_0.4em,#1f1f23_0.4em_0.8em)] ${className}`}>
      <VenetianMask className="size-[2.2em] text-accent/80" strokeWidth={1.5} />
    </div>
  );
}

/** Turns from its back to the front once mounted (after `delay` ms). */
export function RevealCard({ children, className = '', delay = 300 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <div className={`[perspective:1400px] ${className}`}>
      <div className="sa-reveal relative h-full [transform-style:preserve-3d]" style={{ animationDelay: `${delay}ms` }}>
        <div className="h-full [backface-visibility:hidden]">{children}</div>
        <CardBack className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]" />
      </div>
    </div>
  );
}

const ROLE_FACE: Record<Role, string> = { blue: FACE.blue, red: FACE.red, leader: `${FACE.red} ring-[0.25em] ring-accent/70` };

export function RoleIcon({ role, className = '' }: { role: Role; className?: string }) {
  if (role === 'leader') return <VenetianMask className={className} strokeWidth={1.5} />;
  return <PolicyIcon policy={role} className={className} />;
}

/** The secret role card. */
export function RoleCard({ role, className = '', goal = false }: { role: Role; className?: string; goal?: boolean }) {
  const t = useT(STRINGS);
  return (
    <div className={`flex flex-col items-center justify-center gap-[0.5em] rounded-[0.9em] border-2 p-[0.9em] text-center text-white ${ROLE_FACE[role]} ${className}`}>
      <RoleIcon role={role} className="size-[3em] drop-shadow" />
      <div className="text-[1.3em] leading-tight font-bold">{t.role[role]}</div>
      {goal && <div className="text-[0.75em] leading-snug text-white/85 text-balance">{t.roleGoal[role]}</div>}
    </div>
  );
}

const POWER_ICONS: Partial<Record<Power, typeof Search>> = { investigate: Search, choose: Landmark, eliminate: Skull, win: Trophy };

export function PowerIcon({ power, className = '', strokeWidth = 1.75 }: { power: Power; className?: string; strokeWidth?: number }) {
  const Icon = POWER_ICONS[power];
  return Icon ? <Icon className={className} strokeWidth={strokeWidth} /> : null;
}

function Slot({ children, tint }: { children?: ReactNode; tint: Policy }) {
  return (
    <div className={`relative grid h-[8.5em] w-[6em] place-items-center rounded-[0.7em] border-2 border-dashed ${tint === 'blue' ? 'border-sky-400/35 bg-sky-400/[0.08]' : 'border-rose-400/35 bg-rose-400/[0.08]'}`}>
      {children}
    </div>
  );
}

function Track({ team, count, spaces, fresh }: { team: Policy; count: number; spaces: Power[]; fresh: boolean }) {
  const t = useT(STRINGS);
  return (
    <div className={`flex flex-col gap-[0.6em] rounded-[1.1em] border p-[0.8em] ${team === 'blue' ? 'border-sky-400/20 bg-blue-950/40' : 'border-rose-400/20 bg-red-950/40'}`}>
      <div className={`flex items-center gap-[0.4em] text-[0.9em] font-semibold tracking-wide uppercase ${team === 'blue' ? 'text-sky-300' : 'text-rose-300'}`}>
        <PolicyIcon policy={team} className="size-[1.2em]" /> {t.team[team]}
        <span className="ml-auto tabular-nums opacity-70">{count}/{spaces.length}</span>
      </div>
      <div className="flex gap-[0.5em]">
        {spaces.map((power, i) => (
          <Slot key={i} tint={team}>
            {i < count ? (
              <PolicyCard policy={team} label={false} className={`absolute inset-0 text-[0.9em] ${fresh && i === count - 1 ? 'sa-slam' : ''}`} />
            ) : (
              <div className={`flex flex-col items-center gap-[0.3em] px-[0.3em] text-center text-[0.7em] leading-tight font-semibold ${team === 'blue' ? 'text-sky-100/90' : 'text-rose-100/90'}`}>
                {team === 'blue' && i === spaces.length - 1 ? (
                  <Trophy className="size-[1.8em] text-sky-300 drop-shadow-[0_0_0.5em_rgb(56_189_248/0.7)]" strokeWidth={2.25} />
                ) : (
                  <PowerIcon power={power} className={`size-[1.8em] ${power === 'win' ? 'text-amber-300' : 'text-rose-300'} drop-shadow-[0_0_0.5em_rgb(251_113_133/0.7)]`} strokeWidth={2.25} />
                )}
                {team === 'blue' ? (i === spaces.length - 1 ? t.blueWinsSlot : '') : t.power[power]}
              </div>
            )}
          </Slot>
        ))}
      </div>
    </div>
  );
}

/** Both boards. Scale with the font size of `className`. */
export function Boards({ state, className = '' }: { state: SaPublicState; className?: string }) {
  const fresh = state.phase === 'enacted';
  const blueSpaces: Power[] = Array.from({ length: BLUE_TO_WIN }, () => 'none');
  return (
    <div className={`flex items-start justify-center gap-[1em] ${className}`}>
      <Track team="blue" count={state.blue} spaces={blueSpaces} fresh={fresh && state.enacted === 'blue'} />
      <Track team="red" count={state.red} spaces={state.board} fresh={fresh && state.enacted === 'red'} />
    </div>
  );
}

export function Tracker({ state, className = '' }: { state: SaPublicState; className?: string }) {
  const t = useT(STRINGS);
  return (
    <div className={`flex items-center gap-[0.6em] text-white/55 ${className}`}>
      <span>{t.tracker}</span>
      {Array.from({ length: MAX_REJECTIONS }, (_, i) => (
        <span
          key={i}
          className={`size-[0.8em] rounded-full border transition-all duration-500 ${i < state.tracker ? 'scale-110 border-accent bg-accent shadow-[0_0_12px_var(--color-accent)]' : 'border-white/30'}`}
        />
      ))}
      <span className="ml-[0.8em] tabular-nums">{t.deck(state.deck)}</span>
      <span className="tabular-nums">· {t.discarded(state.discard)}</span>
    </div>
  );
}
