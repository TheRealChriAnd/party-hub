import { useEffect, useState, type ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Check, Dices, FastForward, Hourglass, Landmark, Medal, Minus, Newspaper, Play, Plus, RotateCcw, Trophy } from 'lucide-react';
import { useT } from '../../core/i18n';
import { playSound } from '../../core/sound';
import { PlayerChip } from '../../core/ui';
import type { PhoneGameProps } from '../types';
import { CompanyIcon, LOOK, Sparkline } from './companies';
import {
  COMPANIES, LOAN_STEP, MAX_LOAN, MAX_TRADE, MIN_PLAYERS, ROUND_OPTIONS, TARGET_OPTIONS, interestOn, netWorth, shareValue,
  type CompanyId, type Holding, type SfAction, type SfPublicState, type Settings,
} from './rules';
import { STRINGS } from './strings';

function Big({ children }: { children: ReactNode }) {
  return <div className="animate-enter flex flex-1 flex-col items-center justify-center gap-4 text-center">{children}</div>;
}

function IconBadge({ children, gold = false }: { children: ReactNode; gold?: boolean }) {
  return (
    <div className={`animate-enter-scale grid size-20 place-items-center rounded-full border ${gold ? 'border-accent/40 bg-accent/10 text-accent' : 'border-white/10 bg-white/[0.04] text-white/70'}`}>
      {children}
    </div>
  );
}

function Choice<T extends string | number | boolean>({ label, hint, options, value, onPick }: {
  label: string; hint?: string; options: { value: T; label: string }[]; value: T; onPick: (v: T) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="eyebrow">{label}</div>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={String(o.value)}
            onClick={() => onPick(o.value)}
            aria-pressed={o.value === value}
            className={`rounded-xl border px-3.5 py-2 text-sm font-medium transition-all duration-300 ${
              o.value === value ? 'border-accent/50 bg-accent/10 text-accent-soft' : 'border-white/10 bg-white/[0.03] text-white/65'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {hint && <div className="text-xs text-white/45">{hint}</div>}
    </div>
  );
}

function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-zinc-950 via-zinc-950/90 to-transparent px-4 pt-8 pb-5">
      <div className="mx-auto flex w-full max-w-md flex-col gap-2">{children}</div>
    </div>
  );
}

function SetupView({ state, isVip, vipName, players, act }: { state: SfPublicState; isVip: boolean; vipName: string; players: number; act: (a: SfAction) => void }) {
  const t = useT(STRINGS);
  const s = state.settings;
  const set = (settings: Partial<Settings>) => act({ type: 'SET_SETTINGS', settings });
  const onOff = [{ value: true, label: t.on }, { value: false, label: t.off }];
  if (!isVip) {
    const extras = [s.news && t.newsOn, s.dividends && t.dividendsOn, s.loans && t.loansOn].filter(Boolean) as string[];
    return (
      <Big>
        <IconBadge gold><Hourglass className="size-8" strokeWidth={1.75} /></IconBadge>
        <div className="max-w-xs text-white/60">
          {t.settingsLine({ rounds: s.length === 'rounds' ? t.roundsLine(s.rounds) : t.targetLine(t.money(s.target)), extras })}
        </div>
        <div className="animate-breathe text-white/55">{t.waitingForVip(vipName)}</div>
      </Big>
    );
  }
  return (
    <div className="animate-enter card flex flex-col gap-5 p-4">
      <div className="text-lg font-semibold">{t.setupTitle}</div>
      <Choice label={t.lengthLabel} value={s.length} onPick={(length) => set({ length })}
        options={[{ value: 'rounds', label: t.byRounds }, { value: 'target', label: t.byTarget }]}
        hint={s.length === 'rounds' ? t.byRoundsHint : t.byTargetHint} />
      {s.length === 'rounds' ? (
        <Choice label={t.roundsLabel} value={s.rounds} onPick={(rounds) => set({ rounds })}
          options={ROUND_OPTIONS.map((v) => ({ value: v, label: String(v) }))} />
      ) : (
        <Choice label={t.targetLabel} value={s.target} onPick={(target) => set({ target })}
          options={TARGET_OPTIONS.map((v) => ({ value: v, label: t.money(v) }))} />
      )}
      <Choice label={t.newsOn} hint={t.newsHint} value={s.news} onPick={(news) => set({ news })} options={onOff} />
      <Choice label={t.dividendsOn} hint={t.dividendsHint} value={s.dividends} onPick={(dividends) => set({ dividends })} options={onOff} />
      <Choice label={t.loansOn} hint={t.loansHint} value={s.loans} onPick={(loans) => set({ loans })} options={onOff} />
      <button className="btn btn-primary mt-1 py-4 text-lg" disabled={players < MIN_PLAYERS} onClick={() => act({ type: 'BEGIN' })}>
        <Play className="size-5 fill-current" /> {t.begin}
      </button>
      {players < MIN_PLAYERS && <div className="-mt-2 text-center text-sm text-white/50">{t.needPlayers(MIN_PLAYERS)}</div>}
    </div>
  );
}

function Wallet({ h, state }: { h: Holding; state: SfPublicState }) {
  const t = useT(STRINGS);
  const worth = netWorth(h, state.prices);
  return (
    <div className="card flex flex-col gap-1 p-4">
      <div className="eyebrow">{t.netWorth}</div>
      <div key={worth} className="animate-bump origin-left text-4xl font-semibold tracking-tight tabular-nums">{t.money(worth)}</div>
      <div className="mt-1 grid grid-cols-3 gap-2 text-sm">
        <div><div className="text-white/45">{t.cash}</div><div className="font-medium tabular-nums">{t.money(h.cash)}</div></div>
        <div><div className="text-white/45">{t.stocks}</div><div className="font-medium tabular-nums">{t.money(shareValue(h, state.prices))}</div></div>
        <div><div className="text-white/45">{t.loan}</div><div className={`font-medium tabular-nums ${h.loan > 0 ? 'text-bad' : ''}`}>{t.money(h.loan)}</div></div>
      </div>
    </div>
  );
}

function RollSummary({ state }: { state: SfPublicState }) {
  const t = useT(STRINGS);
  const r = state.roll;
  if (!r) return null;
  const change = r.changes[r.company] ?? 0;
  const mine = Object.entries(r.payouts).find(([id]) => id === state.current)?.[1] ?? 0;
  let text: string;
  if (r.move === 'news') text = r.news ? t.news[r.news].head : '';
  else if (r.move === 'dividend') text = r.noDividend ? t.noDividend(t.short[r.company]) : t.dividendPaid(t.short[r.company], t.money(r.amount));
  else text = change > 0 ? t.rose(t.short[r.company], change) : change < 0 ? t.fell(t.short[r.company], -change) : t.stuck(t.short[r.company]);
  return (
    <div className="animate-enter flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
      {r.move === 'news'
        ? <div className="grid size-11 shrink-0 place-items-center rounded-[28%] bg-sky-400/15 text-sky-300"><Newspaper className="size-5" /></div>
        : <CompanyIcon company={r.company} className="size-11" />}
      <div className="min-w-0 flex-1 text-sm">
        <div className="text-white/45">{t.youRolled}</div>
        <div className="font-medium">{text}</div>
      </div>
      {mine !== 0 && <span className={`font-semibold tabular-nums ${mine > 0 ? 'text-good' : 'text-bad'}`}>{mine > 0 ? '+' : '−'}{t.money(Math.abs(mine))}</span>}
    </div>
  );
}

function TradePanel({ company, h, price, act }: { company: CompanyId; h: Holding; price: number; act: (a: SfAction) => void }) {
  const t = useT(STRINGS);
  const [qty, setQty] = useState(10);
  const owned = h.shares[company];
  const maxBuy = Math.min(MAX_TRADE, Math.floor(h.cash / price));
  const q = Math.max(1, Math.min(MAX_TRADE, Math.floor(qty) || 1));
  const trade = (type: 'BUY' | 'SELL') => {
    navigator.vibrate?.(25);
    act({ type, company, qty: q });
  };
  const chip = (label: string, value: number, key: string) => (
    <button key={key} disabled={value < 1} onClick={() => setQty(value)} aria-pressed={q === value}
      className={`rounded-lg border px-2.5 py-1.5 text-sm tabular-nums transition-colors disabled:opacity-35 ${q === value ? 'border-accent/50 bg-accent/10 text-accent-soft' : 'border-white/10 bg-white/[0.03] text-white/65'}`}>
      {label}
    </button>
  );
  return (
    <div className="animate-enter flex flex-col gap-3 border-t border-white/[0.07] px-3 pt-3 pb-3.5">
      <div className="flex items-center gap-2">
        <span className="eyebrow mr-auto">{t.qty}</span>
        <button className="btn btn-secondary size-10 p-0" aria-label="−" onClick={() => setQty(Math.max(1, q - 5))}><Minus className="size-4" /></button>
        <input
          type="number" inputMode="numeric" min={1} max={MAX_TRADE} value={qty}
          onChange={(e) => setQty(Number(e.target.value))}
          className="field w-20 py-2 text-center text-lg tabular-nums"
          aria-label={t.qty}
        />
        <button className="btn btn-secondary size-10 p-0" aria-label="+" onClick={() => setQty(Math.min(MAX_TRADE, q + 5))}><Plus className="size-4" /></button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {chip('10', 10, '10')}
        {chip('50', 50, '50')}
        {chip('100', 100, '100')}
        {chip(`${t.max} ${maxBuy}`, maxBuy, 'max')}
        {owned > 0 && chip(t.allShares(owned), owned, 'all')}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn btn-primary py-3 text-sm" disabled={q * price > h.cash} onClick={() => trade('BUY')}>
          <ArrowUpRight className="size-4" /> {t.buy(t.money(q * price))}
        </button>
        <button className="btn btn-secondary py-3 text-sm" disabled={q > owned} onClick={() => trade('SELL')}>
          <ArrowDownRight className="size-4" /> {t.sell(t.money(q * price))}
        </button>
      </div>
    </div>
  );
}

function Market({ state, h, canTrade, act }: { state: SfPublicState; h: Holding; canTrade: boolean; act: (a: SfAction) => void }) {
  const t = useT(STRINGS);
  const [open, setOpen] = useState<CompanyId | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <div className="eyebrow">{canTrade ? t.market : t.portfolio}</div>
      {COMPANIES.map((c) => {
        const price = state.prices[c];
        const owned = h.shares[c];
        const change = state.roll?.changes[c] ?? 0;
        const isOpen = canTrade && open === c;
        return (
          <div key={c} className={`overflow-hidden rounded-2xl border transition-colors duration-300 ${isOpen ? 'border-accent/40 bg-accent/[0.05]' : 'border-white/[0.08] bg-white/[0.03]'}`}>
            <button
              className="flex w-full items-center gap-3 p-2.5 text-left disabled:cursor-default"
              disabled={!canTrade}
              aria-expanded={canTrade ? isOpen : undefined}
              onClick={() => { navigator.vibrate?.(8); setOpen(isOpen ? null : c); }}
            >
              <CompanyIcon company={c} className="size-11" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{t.short[c]}</div>
                <div className="text-xs text-white/45 tabular-nums">{owned > 0 ? `${t.owned(owned)} · ${t.money(owned * price)}` : t.owned(0)}</div>
              </div>
              <Sparkline points={state.history[c].slice(-12)} color={LOOK[c].color} className="h-7 w-14 shrink-0" />
              <div className="flex w-20 flex-col items-end">
                <span key={price} className="animate-bump font-semibold tabular-nums">{t.money(price)}</span>
                {change !== 0 && <span className={`text-xs tabular-nums ${change > 0 ? 'text-good' : 'text-bad'}`}>{change > 0 ? '+' : '−'}{Math.abs(change)}</span>}
              </div>
            </button>
            {isOpen && <TradePanel company={c} h={h} price={price} act={act} />}
          </div>
        );
      })}
    </div>
  );
}

function Loans({ h, act }: { h: Holding; act: (a: SfAction) => void }) {
  const t = useT(STRINGS);
  const repay = Math.min(LOAN_STEP, h.loan);
  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2">
        <Landmark className="size-5 text-white/60" />
        <span className="font-medium">{t.loan}</span>
        <span className={`ml-auto font-semibold tabular-nums ${h.loan > 0 ? 'text-bad' : 'text-white/60'}`}>{t.money(h.loan)}</span>
      </div>
      {h.loan > 0 && <div className="-mt-2 text-xs text-white/45">{t.interestNote(t.money(interestOn(h.loan)))}</div>}
      <div className="grid grid-cols-2 gap-2">
        <button className="btn btn-secondary py-2.5 text-sm" disabled={h.loan + LOAN_STEP > MAX_LOAN} onClick={() => act({ type: 'BORROW' })}>
          {t.borrow(t.money(LOAN_STEP))}
        </button>
        <button className="btn btn-secondary py-2.5 text-sm" disabled={h.loan <= 0 || h.cash < repay} onClick={() => act({ type: 'REPAY' })}>
          {t.repay(t.money(repay || LOAN_STEP))}
        </button>
      </div>
    </div>
  );
}

export default function StockFeverPhone({ state, lobby, me, sendAction }: PhoneGameProps<SfPublicState>) {
  const t = useT(STRINGS);
  const act = (a: SfAction) => sendAction(a);
  const player = (id: string | null | undefined) => lobby.players.find((p) => p.id === id);
  const vip = lobby.players.find((p) => p.isVip);
  const h = state.players[me.id];
  const myTurn = state.current === me.id;
  const myRoll = myTurn && state.phase === 'roll';

  // A little ping when it becomes my turn.
  const turnKey = myRoll ? `${state.round}-${state.order.indexOf(me.id)}` : null;
  useEffect(() => {
    if (!turnKey) return;
    playSound('turn');
    navigator.vibrate?.([40, 60, 40]);
  }, [turnKey]);

  if (state.phase === 'setup') {
    return <SetupView state={state} isVip={me.isVip} vipName={vip?.name ?? 'VIP'} players={lobby.players.length} act={act} />;
  }

  if (state.phase === 'gameOver') {
    const worth = (id: string) => (state.players[id] ? netWorth(state.players[id], state.prices) : 0);
    const place = [...state.order].sort((a, b) => worth(b) - worth(a)).indexOf(me.id) + 1;
    const won = state.winners.includes(me.id);
    return (
      <Big>
        <IconBadge gold={won}>{won ? <Trophy className="size-9" strokeWidth={1.5} /> : <Medal className="size-9" strokeWidth={1.5} />}</IconBadge>
        <div className="text-3xl font-semibold tracking-tight">{won ? t.youWon : place > 0 ? t.place(place) : ''}</div>
        {h && <div className="text-2xl tabular-nums text-white/75">{t.money(worth(me.id))}</div>}
        {me.isVip ? (
          <button className="btn btn-primary mt-2 w-full py-4 text-lg" onClick={() => act({ type: 'PLAY_AGAIN' })}>
            <RotateCcw className="size-5" /> {t.playAgain}
          </button>
        ) : (
          <div className="animate-breathe text-white/55">{t.vipPlayAgain(vip?.name ?? 'VIP')}</div>
        )}
      </Big>
    );
  }

  if (!h) return <Big><IconBadge><Hourglass className="size-8" strokeWidth={1.75} /></IconBadge></Big>;

  const cur = player(state.current);
  const skip = me.isVip && cur && !cur.connected && !myTurn ? (
    <button className="btn btn-secondary px-4 py-2.5 text-sm" onClick={() => act({ type: 'SKIP' })}>
      <FastForward className="size-4" /> {t.skip(cur.name)}
    </button>
  ) : null;

  if (myRoll) {
    return (
      <div className="flex flex-col gap-4 pb-28">
        <Wallet h={h} state={state} />
        <Big>
          <IconBadge gold><Dices className="size-9" strokeWidth={1.6} /></IconBadge>
          <div className="text-3xl font-semibold tracking-tight">{t.yourTurn}</div>
        </Big>
        <Market state={state} h={h} canTrade={false} act={act} />
        <BottomBar>
          <button className="btn btn-primary py-4 text-lg" onClick={() => { navigator.vibrate?.(40); act({ type: 'ROLL' }); }}>
            <Dices className="size-5" /> {t.roll}
          </button>
        </BottomBar>
      </div>
    );
  }

  if (myTurn) {
    return (
      <div className="animate-enter flex flex-col gap-4 pb-28">
        <Wallet h={h} state={state} />
        <RollSummary state={state} />
        <Market state={state} h={h} canTrade act={act} />
        {state.settings.loans && <Loans h={h} act={act} />}
        <BottomBar>
          <button className="btn btn-primary py-4 text-lg" onClick={() => { navigator.vibrate?.(30); act({ type: 'END_TURN' }); }}>
            <Check className="size-5" strokeWidth={2.5} /> {t.endTurn}
          </button>
        </BottomBar>
      </div>
    );
  }

  return (
    <div className="animate-enter flex flex-col gap-4">
      <Wallet h={h} state={state} />
      {cur && (
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <PlayerChip player={cur} />
          <span className={`ml-auto text-sm text-white/55 ${state.phase === 'roll' ? 'animate-breathe' : ''}`}>{state.phase === 'roll' ? t.rolling : t.trading}</span>
        </div>
      )}
      {skip}
      <Market state={state} h={h} canTrade={false} act={act} />
    </div>
  );
}
