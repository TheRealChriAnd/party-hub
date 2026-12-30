import type { ReactNode } from 'react';
import { WalletCards } from 'lucide-react';
import { useT } from '../../core/i18n';
import { fillQuestion, type Question } from './rules';
import { STRINGS } from './strings';

function Brand({ dark = false }: { dark?: boolean }) {
  const t = useT(STRINGS);
  return (
    <div className={`mt-auto flex items-center gap-[0.4em] pt-[0.8em] text-[0.45em] font-semibold tracking-wide ${dark ? 'text-white/45' : 'text-ink/40'}`}>
      <WalletCards className="size-[1.3em]" strokeWidth={2} /> {t.brand}
    </div>
  );
}

/** The question with the given answers filled into its blanks. */
export function Sentence({ question, answers, highlight = 'text-accent' }: { question: string; answers: readonly string[]; highlight?: string }) {
  return (
    <>
      {fillQuestion(question, answers).map((s, i) =>
        s.answer === undefined ? (
          <span key={i}>{s.text}</span>
        ) : s.text ? (
          <span key={`${i}-${s.text}`} className={`cc-fill font-semibold ${highlight}`}>{s.text}</span>
        ) : (
          <span key={i} className="mx-[0.1em] inline-block w-[3.2em] translate-y-[0.1em] border-b-[0.1em] border-current opacity-50" />
        ),
      )}
    </>
  );
}

/** Black question card. Size it with the font size of `className`. */
export function QuestionCard({ question, answers = [], className = '', glow = false }: { question: Question; answers?: readonly string[]; className?: string; glow?: boolean }) {
  const t = useT(STRINGS);
  return (
    <div
      className={`relative flex flex-col rounded-[0.9em] border border-white/15 bg-gradient-to-br from-zinc-800 to-zinc-950 p-[1.1em] text-left leading-snug font-medium text-zinc-50 shadow-[0_1.5em_3em_-1.5em_rgb(0_0_0/0.9)] transition-shadow duration-700 ${glow ? 'cc-glow' : ''} ${className}`}
    >
      <div className="text-balance"><Sentence question={question.text} answers={answers} /></div>
      <div className="flex items-end justify-between">
        <Brand dark />
        {question.pick > 1 && (
          <span className="rounded-full bg-accent px-[0.6em] py-[0.15em] text-[0.45em] font-bold tracking-wide text-ink uppercase">{t.pickTwo}</span>
        )}
      </div>
    </div>
  );
}

/** White answer card. */
export function AnswerCard({ children, className = '', blank = false, badge }: { children: ReactNode; className?: string; blank?: boolean; badge?: ReactNode }) {
  return (
    <div
      className={`relative flex flex-col rounded-[0.8em] p-[0.9em] text-left leading-snug font-semibold text-ink shadow-[0_1em_2.5em_-1.2em_rgb(0_0_0/0.8)] ${
        blank ? 'border-2 border-dashed border-ink/25 bg-zinc-100' : 'bg-zinc-50'
      } ${className}`}
    >
      {badge}
      <div className="text-pretty break-words">{children}</div>
      <Brand />
    </div>
  );
}

/** Face-down card back. */
export function CardBack({ className = '' }: { className?: string }) {
  const t = useT(STRINGS);
  return (
    <div className={`grid place-items-center rounded-[0.8em] border border-white/10 bg-[radial-gradient(circle_at_30%_20%,rgb(251_191_36/0.25),transparent_60%),linear-gradient(135deg,#27272a,#09090b)] ${className}`}>
      <div className="flex flex-col items-center gap-[0.3em] text-[0.55em] font-semibold text-accent/80">
        <WalletCards className="size-[2em]" strokeWidth={1.75} />
        <span className="text-center leading-tight">{t.brand}</span>
      </div>
    </div>
  );
}

/** A card that turns from its back to `children` when `up` becomes true. */
export function FlipCard({ up, children, className = '', delay = 0 }: { up: boolean; children: ReactNode; className?: string; delay?: number }) {
  return (
    <div className={`cc-flip-wrap ${className}`}>
      <div className="cc-flip h-full" data-up={up} style={{ transitionDelay: `${delay}ms` }}>
        <div className="cc-face cc-front h-full">{children}</div>
        <CardBack className="cc-face absolute inset-0" />
      </div>
    </div>
  );
}
