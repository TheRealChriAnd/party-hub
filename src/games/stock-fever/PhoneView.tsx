import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CarFront, Check, Dices, Download, FastForward, FolderOpen, Gavel, Hammer, History, Hourglass, House, Landmark, Lock, Medal, Play, RotateCcw, Share2,
  ShieldCheck, Timer, Trash2, Trophy,
} from 'lucide-react';
import { playerColor } from '../../core/colors';
import { useT } from '../../core/i18n';
import { canShareFiles, downloadJson, readJsonFile, saveFileName, shareJson } from '../../core/saveFile';
import { playSound } from '../../core/sound';
import { PlayerChip, useNow } from '../../core/ui';
import type { PhoneGameProps } from '../types';
import { DECK_LOOK, Die, Flag, GROUP_LOOK } from './look';
import {
  BANKS, BID_SECONDS_OPTIONS, BID_STEP, CARS, COMPANIES, DECKS, DEPOSIT_STEP, FUNDS_PER_BANK, GROUP_TARGET_OPTIONS, INSURANCE, LOAN_SIZE, MAX_DEPOSIT,
  MAX_LOANS, MIN_PLAYERS, PASSES_OUT, TARGET_OPTIONS, assetValue, auctionable, capital, ownedCompanies, rentFor, rollCount, square,
  type CarKind, type HostPlayer, type LogEntry, type Settings, type SfSave, type WsAction, type WsPrivateState, type WsPublicState,
} from './rules';
import { SAVE_KEY, parseSave } from './save';
import { STRINGS, logText, logTone, squareName, type Texts } from './strings';

type Act = (a: WsAction) => void;
type Lookup = (id: string | null | undefined) => PhoneGameProps['me'] | undefined;
/** My public piece plus my private wallet. */
type Me = HostPlayer;

const BID_STEPS = [BID_STEP, 10_000, 25_000, 50_000, 100_000];

function Big({ children }: { children: ReactNode }) {
  return <div className="animate-enter flex flex-1 flex-col items-center justify-center gap-4 py-4 text-center">{children}</div>;
}

function IconBadge({ children, gold = false }: { children: ReactNode; gold?: boolean }) {
  return (
    <div className={`animate-enter-scale grid size-20 place-items-center rounded-full border ${gold ? 'border-accent/40 bg-accent/10 text-accent' : 'border-white/10 bg-white/[0.04] text-white/70'}`}>
      {children}
    </div>
  );
}

function Choice<T extends string | number>({ label, hint, options, value, onPick }: {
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

function Section({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  return (
    <div className="animate-enter card flex flex-col gap-2.5 p-4">
      <div className="eyebrow">{title}</div>
      {children}
      {hint && <div className="text-xs text-white/45">{hint}</div>}
    </div>
  );
}

/** A full-width row button with a label on the left and an optional detail on the right. */
function RowButton({ onClick, disabled, children, detail, tone = 'secondary' }: {
  onClick: () => void; disabled?: boolean; children: ReactNode; detail?: ReactNode; tone?: 'primary' | 'secondary';
}) {
  return (
    <button className={`btn ${tone === 'primary' ? 'btn-primary' : 'btn-secondary'} justify-between px-4 py-3 text-left`} disabled={disabled} onClick={onClick}>
      <span className="flex min-w-0 items-center gap-2">{children}</span>
      {detail && <span className="shrink-0 text-sm tabular-nums opacity-75">{detail}</span>}
    </button>
  );
}

function readSave(): SfSave | null {
  try {
    return parseSave(JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null'));
  } catch {
    return null;
  }
}

const fileName = (save: SfSave) => saveFileName('stock-fever', save.seats.map((s) => s.name), save.round, save.savedAt);

function SaveFileButtons({ save }: { save: SfSave }) {
  const t = useT(STRINGS);
  const [share] = useState(canShareFiles);
  return (
    <div className="flex gap-2">
      <button className="btn btn-secondary flex-1 py-3" onClick={() => downloadJson(fileName(save), save)}>
        <Download className="size-4" /> {t.downloadSave}
      </button>
      {share && (
        <button className="btn btn-secondary flex-1 py-3" onClick={() => void shareJson(fileName(save), save)}>
          <Share2 className="size-4" /> {t.shareSave}
        </button>
      )}
    </div>
  );
}

/** Lets the VIP keep a copy of the game outside the browser (backup, or to continue on another phone). */
function SaveBackup({ save }: { save: SfSave }) {
  const t = useT(STRINGS);
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button className="btn mx-auto px-3 py-2 text-sm text-white/45" onClick={() => setOpen(true)}>
        <Download className="size-4" /> {t.saveBackup}
      </button>
    );
  }
  return (
    <Section title={t.saveBackup}>
      <div className="text-sm text-white/50">{t.saveBackupHelp}</div>
      <SaveFileButtons save={save} />
      <button className="btn py-2 text-sm text-white/45" onClick={() => setOpen(false)}>{t.cancel}</button>
    </Section>
  );
}

function SavedGame({ lang, act }: { lang: string; act: Act }) {
  const t = useT(STRINGS);
  const [save, setSave] = useState(readSave);
  const [bad, setBad] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const open = async (file: File | undefined) => {
    if (!file) return;
    const loaded = await readJsonFile(file, parseSave);
    setBad(!loaded);
    if (!loaded) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(loaded));
    } catch {
      // Still usable for this session.
    }
    setSave(loaded);
  };

  const when = save && new Date(save.savedAt).toLocaleString(lang === 'sv' ? 'sv-SE' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <Section title={t.savedGame}>
      {save && (
        <>
          <div className="flex flex-wrap gap-x-3 gap-y-1.5">
            {save.seats.map((s, i) => (
              <span key={i} className="inline-flex items-center gap-1.5 text-sm">
                <span className="size-2.5 rounded-full" style={{ backgroundColor: playerColor(s.colorIdx) }} />
                {s.name}
              </span>
            ))}
          </div>
          <div className="text-sm text-white/50">{t.savedInfo(save.round, when!)}</div>
          <div className="flex gap-2">
            <button
              className="btn btn-secondary px-4 py-3"
              onClick={() => {
                localStorage.removeItem(SAVE_KEY);
                setSave(null);
              }}
            >
              <Trash2 className="size-4" /> {t.deleteSave}
            </button>
            <button className="btn btn-primary flex-1 py-3" onClick={() => act({ type: 'LOAD', save })}>
              <History className="size-4" /> {t.resume}
            </button>
          </div>
          <SaveFileButtons save={save} />
        </>
      )}
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        data-testid="save-file"
        onChange={(e) => {
          void open(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <button className={`btn py-3 ${save ? 'text-sm text-white/60' : 'btn-secondary'}`} onClick={() => fileInput.current?.click()}>
        <FolderOpen className="size-4" /> {t.openSaveFile}
      </button>
      {bad && <div className="animate-enter text-center text-sm text-rose-300">{t.badSaveFile}</div>}
    </Section>
  );
}

function ClaimView({ state, me, act }: { state: WsPublicState; me: PhoneGameProps['me']; act: Act }) {
  const t = useT(STRINGS);
  const seats = state.claim ?? [];
  const claimed = seats.filter((s) => s.playerId).length;
  const open = seats.length - claimed;
  return (
    <div className="animate-enter flex flex-1 flex-col gap-4">
      <div className="flex flex-col items-center gap-1 pt-2 text-center">
        <History className="size-9 text-accent" strokeWidth={1.5} />
        <div className="text-2xl font-semibold tracking-tight">{t.claimTitle}</div>
        <div className="text-sm text-white/50">{t.claimHelp}</div>
      </div>
      <div className="flex flex-col gap-2">
        {seats.map((s, i) => {
          const mine = s.playerId === me.id;
          const color = playerColor(s.colorIdx);
          return (
            <button
              key={i}
              disabled={!!s.playerId && !mine}
              onClick={() => act({ type: 'CLAIM_SEAT', seat: i })}
              aria-pressed={mine}
              className="card btn flex items-center justify-start gap-3 p-4 text-left transition-all duration-300"
              style={mine ? { borderColor: color, boxShadow: `0 0 1.5rem ${color}40` } : undefined}
            >
              <span className="size-5 rounded-full" style={{ backgroundColor: color }} />
              <span className="flex-1 text-lg font-medium">{s.name}</span>
              <span className="text-sm text-white/45">{mine ? <Check className="size-5 text-accent" /> : s.playerId ? t.claimTaken : ''}</span>
            </button>
          );
        })}
      </div>
      {open > 0 && <div className="animate-breathe text-center text-white/55">{t.claimWaiting(open)}</div>}
      {me.isVip && (
        <div className="mt-auto flex flex-col gap-2">
          {open > 0 && <button className="btn btn-primary py-3" disabled={claimed < 2} onClick={() => act({ type: 'RESUME' })}>{t.claimContinue}</button>}
          <button className="btn btn-secondary py-3" onClick={() => act({ type: 'CANCEL_LOAD' })}>{t.claimCancel}</button>
        </div>
      )}
    </div>
  );
}

function SetupView({ state, isVip, vipName, players, lang, act }: { state: WsPublicState; isVip: boolean; vipName: string; players: number; lang: string; act: Act }) {
  const t = useT(STRINGS);
  const s = state.settings;
  const set = (settings: Partial<Settings>) => act({ type: 'SET_SETTINGS', settings });
  if (!isVip) {
    return (
      <div className="flex flex-1 flex-col gap-4">
        <Big>
          <IconBadge gold><Hourglass className="size-8" strokeWidth={1.75} /></IconBadge>
          <div className="max-w-xs text-white/60">{t.howWin(t.money(s.target), t.money(s.groupTarget))}</div>
          <div className="animate-breathe text-white/55">{t.waitingForVip(vipName)}</div>
        </Big>
        <SavedGame lang={lang} act={act} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="animate-enter card flex flex-col gap-5 p-4">
        <div className="text-lg font-semibold">{t.setupTitle}</div>
        <div className="text-sm text-white/60">{t.howTo}</div>
        <Choice label={t.targetLabel} hint={t.targetHint} value={s.target} onPick={(target) => set({ target })}
          options={TARGET_OPTIONS.map((v) => ({ value: v, label: t.money(v) }))} />
        <Choice label={t.groupTargetLabel} value={s.groupTarget} onPick={(groupTarget) => set({ groupTarget })}
          options={GROUP_TARGET_OPTIONS.map((v) => ({ value: v, label: t.money(v) }))} />
        <Choice label={t.bidSecondsLabel} hint={t.bidTimeHint} value={s.bidSeconds} onPick={(bidSeconds) => set({ bidSeconds })}
          options={BID_SECONDS_OPTIONS.map((v) => ({ value: v, label: t.seconds(v) }))} />
        <button className="btn btn-primary mt-1 py-4 text-lg" disabled={players < MIN_PLAYERS} onClick={() => act({ type: 'BEGIN' })}>
          <Play className="size-5 fill-current" /> {t.begin}
        </button>
        {players < MIN_PLAYERS && <div className="-mt-2 text-center text-sm text-white/50">{t.needPlayers(MIN_PLAYERS)}</div>}
      </div>
      <SavedGame lang={lang} act={act} />
    </div>
  );
}

function Wallet({ h, state, t }: { h: Me; state: WsPublicState; t: Texts }) {
  const cap = capital(h);
  const progress = Math.max(0, Math.min(1, cap / state.settings.target));
  return (
    <div className="card flex flex-col gap-1 p-4">
      <div className="flex items-center gap-2">
        <div className="eyebrow">{t.cash}</div>
        <div className="ml-auto flex items-center gap-2">
          {h.car && <span className="flex items-center gap-1 text-xs text-white/60"><CarFront className="size-4" /> {t.cars[h.car]}</span>}
          {h.insured && <span className="flex items-center gap-1 text-xs text-good"><ShieldCheck className="size-4" /> {t.insured}</span>}
        </div>
      </div>
      <div key={h.cash} className={`animate-bump origin-left text-4xl font-semibold tracking-tight tabular-nums ${h.cash < 0 ? 'text-bad' : ''}`}>{t.money(h.cash)}</div>
      <div className="mt-1 grid grid-cols-3 gap-2 text-sm">
        <div><div className="text-white/45">{t.savings}</div><div className="font-medium tabular-nums">{t.money(h.bank)}</div></div>
        <div><div className="text-white/45">{t.loans}</div><div className={`font-medium tabular-nums ${h.loans ? 'text-bad' : ''}`}>{t.money(h.loans * LOAN_SIZE)}</div></div>
        <div><div className="text-white/45">{t.capital}</div><div className="font-medium tabular-nums">{t.money(cap)}</div></div>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="flex items-center justify-between text-xs text-white/40">
        <span className="flex items-center gap-1"><Lock className="size-3" /> {t.privateHint}</span>
        <span className="tabular-nums">{t.ofTarget(t.money(state.settings.target))}</span>
      </div>
    </div>
  );
}

function CompanyCard({ state, c, player, t }: { state: WsPublicState; c: number; player: Lookup; t: Texts }) {
  const d = COMPANIES[c];
  const look = GROUP_LOOK[d.group];
  const owner = player(state.owner[c]);
  return (
    <div className="animate-enter-scale overflow-hidden rounded-2xl bg-[#f4efe3] text-ink">
      <div className="flex items-center gap-3 px-4 py-2.5" style={{ backgroundColor: look.color }}>
        <look.Icon className="size-6" strokeWidth={2} />
        <div className="leading-tight">
          <div className="text-xl font-bold">{d.name}</div>
          <div className="text-xs font-semibold tracking-wider uppercase opacity-70">{t.groups[d.group]}</div>
        </div>
        {owner && <span className="ml-auto text-sm font-semibold">{owner.name}</span>}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm">
        <div className="flex justify-between"><span className="text-ink/55">{t.price}</span><b className="tabular-nums">{t.money(d.price)}</b></div>
        <div className="flex justify-between"><span className="text-ink/55">{t.rent}</span><b className="tabular-nums">{t.money(d.rent)}</b></div>
        <div className="flex justify-between"><span className="text-ink/55">{t.buildCost}</span><b className="tabular-nums">{t.money(d.build)}</b></div>
        <div className="flex justify-between"><span className="text-ink/55">{t.rentBuilt}</span><b className="tabular-nums">{t.money(d.rentBuilt)}</b></div>
      </div>
      <div className="border-t border-ink/10 px-4 py-1.5 text-xs text-ink/60">{t.dividendX(t.money(d.div))}</div>
    </div>
  );
}

function RecentLog({ state, notes, player, t, showPublic = true }: { state: WsPublicState; notes: LogEntry[]; player: Lookup; t: Texts; showPublic?: boolean }) {
  const lines = [...(showPublic ? state.log : []), ...notes].sort((x, y) => x.seq - y.seq).slice(-3);
  if (!lines.length) return null;
  return (
    <div className="flex flex-col gap-1.5">
      {lines.map((e) => {
        const tone = logTone(e);
        return (
          <div key={e.seq} className={`animate-slide-in flex items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2 text-sm ${tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : 'text-white/70'}`}>
            <span className="min-w-0 flex-1">{logText(t, e, (id) => player(id)?.name ?? '?')}</span>
            {e.dice && <span className="flex shrink-0 gap-0.5 text-lg">{e.dice.map((d, i) => <Die key={i} value={d} />)}</span>}
          </div>
        );
      })}
    </div>
  );
}

// ---------- my turn ----------

function Shop({ h, t, act }: { h: Me; t: Texts; act: Act }) {
  const cars: CarKind[] = ['scrap', 'sport'];
  if (h.car && h.insured) return null;
  return (
    <Section title={t.shop}>
      {!h.car && cars.map((car) => (
        <div key={car} className="flex flex-col gap-1">
          <RowButton onClick={() => act({ type: 'BUY_CAR', car })} disabled={h.cash < CARS[car].price} detail={t.money(CARS[car].price)}>
            <CarFront className="size-5" /> {t.cars[car]}
          </RowButton>
          <div className="px-1 text-xs text-white/45">{t.carHint[car]}</div>
        </div>
      ))}
      {!h.insured && (
        <div className="flex flex-col gap-1">
          <RowButton onClick={() => act({ type: 'INSURE' })} disabled={h.cash < INSURANCE} detail={t.money(INSURANCE)}>
            <ShieldCheck className="size-5" /> {t.insured}
          </RowButton>
          <div className="px-1 text-xs text-white/45">{t.insureHint}</div>
        </div>
      )}
    </Section>
  );
}

function RollPrompt({ state, t }: { state: WsPublicState; t: Texts }) {
  const p = state.pending;
  if (!p) return null;
  const hint = p.kind === 'shareHit' ? t.rollHint.shareHit(t.bank(p.bank))
    : p.kind === 'shareAmount' ? t.rollHint.shareAmount(p.share)
    : p.kind === 'swAmount' ? t.rollHint.swAmount(t.groups[p.group])
    : t.rollHint[p.kind];
  return (
    <Big>
      <IconBadge gold><Dices className="size-9" strokeWidth={1.6} /></IconBadge>
      <div className="text-2xl font-semibold tracking-tight">{t.rollFor[p.kind]}</div>
      <div className="max-w-xs text-white/60">{hint}</div>
    </Big>
  );
}

function BankStep({ state, me, h, player, t, act }: { state: WsPublicState; me: string; h: Me; player: Lookup; t: Texts; act: Act }) {
  const v = state.bankVisit!;
  const bank = BANKS[v.b];
  const sold = Object.values(state.funds[v.b]).reduce((a, b) => a + b, 0);
  const mine = state.funds[v.b][me] ?? 0;
  return (
    <div className="animate-enter card flex flex-col gap-3 p-4">
      <div className="flex items-center gap-3">
        <Flag bank={v.b} className="h-7 w-10" />
        <div className="text-xl font-semibold">{t.bank(v.b)}</div>
      </div>
      <div className="text-xs text-white/50">{t.bankHint}</div>
      <div className="grid grid-cols-2 gap-2">
        {bank.shares.map((sh, i) => {
          const o = player(state.shares[v.b][i]);
          return (
            <button
              key={i}
              className="btn btn-secondary flex-col items-start gap-0.5 px-3 py-2 text-left"
              disabled={!!o || v.share || h.cash < sh.price}
              onClick={() => act({ type: 'BUY_SHARE', n: i + 1 })}
            >
              <span className="flex items-center gap-2 font-semibold"><Die value={i + 1} className="text-lg" /> {t.money(sh.price)}</span>
              <span className="text-xs text-white/50">{o ? o.name : `× ${t.money(sh.mult)}`}</span>
            </button>
          );
        })}
      </div>
      <RowButton onClick={() => act({ type: 'BUY_FUND' })} disabled={v.fund || sold >= FUNDS_PER_BANK || h.cash < bank.fund.price} detail={t.fundsLeft(FUNDS_PER_BANK - sold)}>
        <Landmark className="size-5" /> {t.buyFund(t.money(bank.fund.price))}
      </RowButton>
      <div className="text-xs text-white/45">{t.fund}: {t.money(bank.fund.div)} {mine > 0 ? `· ${t.fundsOwned(mine)}` : ''}</div>
    </div>
  );
}

function MyStep({ state, me, h, notes, player, t, act }: { state: WsPublicState; me: string; h: Me; notes: LogEntry[]; player: Lookup; t: Texts; act: Act }) {
  const sq = square(h.pos);
  switch (state.step) {
    case 'pre':
      return (
        <Big>
          <IconBadge gold><Dices className="size-9" strokeWidth={1.6} /></IconBadge>
          <div className="text-3xl font-semibold tracking-tight">{t.yourTurn}</div>
        </Big>
      );
    case 'roll':
      return <RollPrompt state={state} t={t} />;
    case 'buy':
      return sq.kind === 'company' ? <CompanyCard state={state} c={sq.c} player={player} t={t} /> : null;
    case 'bank':
      return state.bankVisit ? <BankStep state={state} me={me} h={h} player={player} t={t} act={act} /> : null;
    case 'build': {
      const list = ownedCompanies(state.owner, me).filter((c) => !state.built[c]);
      return (
        <Section title={t.squares.build} hint={t.buildHint}>
          {list.map((c) => (
            <RowButton key={c} onClick={() => act({ type: 'BUILD', company: c })} disabled={h.cash < COMPANIES[c].build} detail={t.money(COMPANIES[c].build)}>
              <Hammer className="size-4" style={{ color: GROUP_LOOK[COMPANIES[c].group].color }} /> {COMPANIES[c].name}
            </RowButton>
          ))}
        </Section>
      );
    }
    case 'atm':
      return (
        <Section title={t.squares.atm} hint={t.atmHint}>
          {h.loans > 0 && <RowButton onClick={() => act({ type: 'REPAY' })} disabled={h.cash < LOAN_SIZE}>{t.repay(t.money(LOAN_SIZE))}</RowButton>}
          <RowButton onClick={() => act({ type: 'DEPOSIT' })} disabled={h.loans > 0 || h.cash < DEPOSIT_STEP || h.bank + DEPOSIT_STEP > MAX_DEPOSIT}>
            {t.deposit(t.money(DEPOSIT_STEP))}
          </RowButton>
          <RowButton onClick={() => act({ type: 'WITHDRAW' })} disabled={h.bank < DEPOSIT_STEP}>{t.withdraw(t.money(DEPOSIT_STEP))}</RowButton>
        </Section>
      );
    case 'pickDeck':
      return (
        <Section title={t.pickDeck}>
          {DECKS.map((d) => {
            const look = DECK_LOOK[d];
            return (
              <button key={d} className="btn btn-secondary justify-start gap-3 px-4 py-4 text-lg" onClick={() => act({ type: 'PICK_DECK', deck: d })}>
                <look.Icon className="size-6" style={{ color: look.color }} /> {t.decks[d]}
              </button>
            );
          })}
        </Section>
      );
    case 'auctionPick':
      return (
        <Section title={t.auctionPick} hint={t.auctionPickHint}>
          {auctionable(state.owner, me).map((c) => (
            <RowButton key={c} onClick={() => act({ type: 'AUCTION_PICK', company: c })} detail={t.money(COMPANIES[c].price)}>
              <Gavel className="size-4" style={{ color: GROUP_LOOK[COMPANIES[c].group].color }} /> {COMPANIES[c].name}
            </RowButton>
          ))}
        </Section>
      );
    case 'post':
      return (
        <div className="flex flex-col gap-3">
          <div className="text-sm text-white/50">{t.landedOn(squareName(t, h.pos))}</div>
          <RecentLog state={state} notes={notes} player={player} t={t} />
          {h.cash < 0 && <div className="animate-enter rounded-2xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad">{t.inDebt(t.money(-h.cash))}</div>}
        </div>
      );
    default:
      return null;
  }
}

function MyBottom({ state, me, h, t, act }: { state: WsPublicState; me: string; h: Me; t: Texts; act: Act }) {
  const sq = square(h.pos);
  const roll = (dice?: number) => { navigator.vibrate?.(40); act({ type: 'ROLL', dice }); };
  switch (state.step) {
    case 'roll':
      return state.pending ? (
        <button className="btn btn-primary py-4 text-lg" onClick={() => roll()}><Dices className="size-5" /> {t.rollDice(rollCount(state.pending))}</button>
      ) : null;
    case 'pre':
      return h.car === 'sport' ? (
        <div className="grid grid-cols-2 gap-2">
          <button className="btn btn-primary py-4 text-lg" onClick={() => roll(1)}><Dices className="size-5" /> {t.rollN(1)}</button>
          <button className="btn btn-primary py-4 text-lg" onClick={() => roll(2)}><Dices className="size-5" /> {t.rollN(2)}</button>
        </div>
      ) : (
        <button className="btn btn-primary py-4 text-lg" onClick={() => roll()}><Dices className="size-5" /> {t.rollN(h.car === 'scrap' ? 2 : 1)}</button>
      );
    case 'buy':
      return sq.kind === 'company' ? (
        <div className="grid grid-cols-2 gap-2">
          <button className="btn btn-secondary py-4" onClick={() => act({ type: 'DONE' })}>{t.pass}</button>
          <button className="btn btn-primary py-4" disabled={h.cash < COMPANIES[sq.c].price} onClick={() => act({ type: 'BUY_COMPANY' })}>{t.buyCompany(t.money(COMPANIES[sq.c].price))}</button>
        </div>
      ) : null;
    case 'bank':
    case 'build':
      return <button className="btn btn-primary py-4 text-lg" onClick={() => act({ type: 'DONE' })}><Check className="size-5" /> {t.done}</button>;
    case 'atm':
      return <button className="btn btn-primary py-4 text-lg" onClick={() => act({ type: 'DONE' })}>{t.atmDone}</button>;
    case 'post': {
      const stuck = h.cash < 0 && (assetValue(state, me) > 0 || (h.loans < MAX_LOANS && !state.mod?.mod.noLoans));
      return (
        <button className="btn btn-primary py-4 text-lg" disabled={stuck} onClick={() => { navigator.vibrate?.(30); act({ type: 'END_TURN' }); }}>
          <Check className="size-5" strokeWidth={2.5} /> {t.endTurn}
        </button>
      );
    }
    default:
      return null;
  }
}

// ---------- auction ----------

function BidTimer({ a, tvNow }: { a: NonNullable<WsPublicState['auction']>; tvNow: () => number }) {
  const now = useNow(100, tvNow);
  const left = Math.max(0, a.deadline - now);
  const frac = a.limit > 0 ? left / a.limit : 0;
  return (
    <div className="flex items-center gap-2">
      <Timer className={`size-4 ${frac < 0.3 ? 'text-bad' : 'text-white/55'}`} />
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
        <div className={`h-full rounded-full ${frac < 0.3 ? 'bg-bad' : 'bg-accent'}`} style={{ width: `${frac * 100}%` }} />
      </div>
      <span className="w-8 text-right text-sm tabular-nums text-white/65">{Math.ceil(left / 1000)}</span>
    </div>
  );
}

function AuctionView({ state, me, h, player, t, act, tvNow }: { state: WsPublicState; me: string; h: Me; player: Lookup; t: Texts; act: Act; tvNow: () => number }) {
  const a = state.auction!;
  const leader = player(a.leader);
  const bidder = player(a.bidders[a.at]);
  const myBid = state.step === 'auction' && a.bidders[a.at] === me;
  const paying = state.step === 'auctionPay' && a.leader === me;
  return (
    <div className="flex flex-col gap-3">
      <CompanyCard state={state} c={a.company} player={player} t={t} />
      <div className="card flex items-center gap-3 p-4">
        <Gavel className="size-6 text-accent" />
        <div className="flex flex-col">
          <span className="text-xs text-white/50">{t.highBid}</span>
          <span key={a.high} className="animate-bump origin-left text-3xl font-semibold tabular-nums">{a.high ? t.money(a.high) : '—'}</span>
        </div>
        <div className="ml-auto">{a.leader === me ? <span className="text-sm text-good">{t.youLead}</span> : leader ? <PlayerChip player={leader} size="sm" /> : <span className="text-sm text-white/45">{t.noBids}</span>}</div>
      </div>
      {state.step === 'auction' && <BidTimer a={a} tvNow={tvNow} />}
      {myBid && (
        <Section title={t.yourBid} hint={t.passesLeft(PASSES_OUT - (a.passes[me] ?? 0))}>
          <div className="grid grid-cols-2 gap-2">
            {BID_STEPS.map((inc) => (
              <button key={inc} className="btn btn-secondary py-3 tabular-nums" onClick={() => { navigator.vibrate?.(15); act({ type: 'BID', amount: a.high + inc }); }}>
                {t.bidAmount(t.money(a.high + inc))}
              </button>
            ))}
            <button className="btn btn-secondary py-3 text-white/70" onClick={() => act({ type: 'PASS' })}>{t.passBid}</button>
          </div>
        </Section>
      )}
      {paying && (
        <Section title={t.squares.auction}>
          <div className="text-sm text-white/70">{t.mustPay(t.money(a.high))}</div>
          <button className="btn btn-primary py-3" disabled={h.cash < a.high} onClick={() => act({ type: 'PAY' })}>{t.payBid(t.money(a.high))}</button>
          <button className="btn btn-secondary py-3 text-bad" onClick={() => act({ type: 'BLUFF' })}>{t.admitBluff(t.money(50_000))}</button>
        </Section>
      )}
      {!myBid && !paying && bidder && state.step === 'auction' && <div className="animate-breathe text-center text-white/55">{t.waitingBid(bidder.name)}</div>}
    </div>
  );
}

// ---------- assets ----------

function Assets({ state, me, h, canManage, t, act }: { state: WsPublicState; me: string; h: Me; canManage: boolean; t: Texts; act: Act }) {
  const companies = ownedCompanies(state.owner, me);
  const shares = state.shares.flatMap((list, b) => list.flatMap((o, i) => (o === me ? [{ b, n: i + 1 }] : [])));
  const funds = state.funds.flatMap((f, b) => (f[me] ? [{ b, n: f[me] }] : []));
  const loanBlocked = h.loans >= MAX_LOANS || !!state.mod?.mod.noLoans;
  const sellBtn = (label: string, onClick: () => void) => canManage && (
    <button className="shrink-0 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-white/80 active:scale-95" onClick={onClick}>{label}</button>
  );
  const empty = !companies.length && !shares.length && !funds.length && !h.car;
  return (
    <Section title={t.yourStuff} hint={canManage ? t.sellHint : undefined}>
      {empty && <div className="text-sm text-white/45">{t.nothingOwned}</div>}
      {companies.map((c) => {
        const d = COMPANIES[c];
        return (
          <div key={c} className="flex items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2">
            <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: GROUP_LOOK[d.group].color }} />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{d.name}{state.built[c] && <House className="ml-1 inline size-3.5 text-accent" />}</span>
            <span className="text-xs text-white/50 tabular-nums">{t.rent} {t.money(rentFor(state, c))}</span>
            {state.built[c] && sellBtn(t.sellBuilding(t.money(d.build)), () => act({ type: 'SELL_BUILDING', company: c }))}
            {state.auction?.company !== c && sellBtn(t.sellFor(t.money(d.price + (state.built[c] ? d.build : 0))), () => act({ type: 'SELL', company: c }))}
          </div>
        );
      })}
      {shares.map(({ b, n }) => (
        <div key={`${b}-${n}`} className="flex items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2">
          <Flag bank={b} className="h-3.5 w-5" />
          <span className="min-w-0 flex-1 truncate text-sm">{BANKS[b].name} · {t.share(n)}</span>
          {sellBtn(t.sellFor(t.money(BANKS[b].shares[n - 1].price)), () => act({ type: 'SELL_SHARE', bank: b, n }))}
        </div>
      ))}
      {funds.map(({ b, n }) => (
        <div key={`f${b}`} className="flex items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2">
          <Flag bank={b} className="h-3.5 w-5" />
          <span className="min-w-0 flex-1 truncate text-sm">{BANKS[b].name} · {t.fundsOwned(n)}</span>
          {sellBtn(t.sellFor(t.money(BANKS[b].fund.price)), () => act({ type: 'SELL_FUND', bank: b }))}
        </div>
      ))}
      {h.car && (
        <div className="flex items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2">
          <CarFront className="size-4 text-white/60" />
          <span className="min-w-0 flex-1 truncate text-sm">{t.cars[h.car]}</span>
          {sellBtn(t.sellCar(t.money(CARS[h.car].resale)), () => act({ type: 'SELL_CAR' }))}
        </div>
      )}
      {canManage && (
        <RowButton onClick={() => act({ type: 'LOAN' })} disabled={loanBlocked} detail={`${MAX_LOANS - h.loans}/${MAX_LOANS}`}>
          <Landmark className="size-4" /> {state.mod?.mod.noLoans ? t.noLoans : t.loan(t.money(LOAN_SIZE))}
        </RowButton>
      )}
    </Section>
  );
}

export default function StockFeverPhone({ state, privateState, lobby, me, sendAction, tvNow }: PhoneGameProps<WsPublicState, WsPrivateState>) {
  const t = useT(STRINGS);
  const act: Act = (a) => sendAction(a);
  const player: Lookup = (id) => lobby.players.find((p) => p.id === id);
  const vip = lobby.players.find((p) => p.isVip);
  const myTurn = state.phase === 'play' && state.current === me.id;
  const a = state.auction;
  const myBid = state.step === 'auction' && a?.bidders[a.at] === me.id;
  const save = privateState?.save;
  const savedKey = useRef<string>(undefined);

  // The VIP's phone keeps the latest save (taken at the start of every turn).
  useEffect(() => {
    const key = save ? `${save.id}|${save.savedAt}` : String(save);
    if (save === undefined || key === savedKey.current) return;
    savedKey.current = key;
    try {
      if (save) localStorage.setItem(SAVE_KEY, JSON.stringify(save));
      else localStorage.removeItem(SAVE_KEY);
    } catch {
      // Storage full or blocked (private mode): the game just isn't saved.
    }
  }, [save]);

  // A little ping when it becomes my turn or my turn to bid.
  const pingKey = myTurn && state.step === 'pre' ? `turn-${state.round}-${state.order.indexOf(me.id)}` : myBid ? `bid-${a!.company}-${a!.high}-${a!.at}` : null;
  useEffect(() => {
    if (!pingKey) return;
    playSound('turn');
    navigator.vibrate?.([40, 60, 40]);
  }, [pingKey]);

  if (state.phase === 'setup') {
    return <SetupView state={state} isVip={me.isVip} vipName={vip?.name ?? 'VIP'} players={lobby.players.length} lang={lobby.lang} act={act} />;
  }

  if (state.phase === 'claim') return <ClaimView state={state} me={me} act={act} />;

  if (state.phase === 'gameOver') {
    const mine = privateState?.result;
    const place = (state.results ?? []).indexOf(me.id) + 1;
    const won = state.winners.includes(me.id);
    return (
      <Big>
        <IconBadge gold={won}>{won ? <Trophy className="size-9" strokeWidth={1.5} /> : <Medal className="size-9" strokeWidth={1.5} />}</IconBadge>
        <div className="text-3xl font-semibold tracking-tight">{won ? t.youWon : place > 0 ? t.place(place) : ''}</div>
        {mine && (
          <div className="flex flex-col items-center leading-tight">
            <div className="text-2xl tabular-nums text-white/75">{t.money(mine.capital)}</div>
            <div className="text-sm tabular-nums text-white/45">{t.worth(t.money(mine.worth))}</div>
          </div>
        )}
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

  const pub = state.players[me.id];
  if (!pub || !privateState) return <Big><IconBadge><Hourglass className="size-8" strokeWidth={1.75} /></IconBadge></Big>;
  const h: Me = { ...pub, ...privateState };
  const notes = privateState.notes ?? [];

  const canManage = state.step === 'auctionPay' ? a?.leader === me.id : myTurn && state.step !== 'auction';
  const cur = player(state.current);
  const stuckId = state.step === 'auction' && a ? a.bidders[a.at] : state.step === 'auctionPay' && a ? a.leader : state.current;
  const stuck = player(stuckId);
  const skip = me.isVip && stuck && !stuck.connected && stuck.id !== me.id ? (
    <button className="btn btn-secondary px-4 py-2.5 text-sm" onClick={() => act({ type: 'SKIP' })}>
      <FastForward className="size-4" /> {t.skip(stuck.name)}
    </button>
  ) : null;
  const inAuction = !!a && (state.step === 'auction' || state.step === 'auctionPay');
  const bottom = myTurn && !inAuction ? <MyBottom state={state} me={me.id} h={h} t={t} act={act} /> : null;

  return (
    <div className={`animate-enter flex flex-col gap-4 ${bottom ? 'pb-28' : ''}`}>
      <Wallet h={h} state={state} t={t} />
      {inAuction ? (
        <AuctionView state={state} me={me.id} h={h} player={player} t={t} act={act} tvNow={tvNow} />
      ) : myTurn ? (
        <MyStep state={state} me={me.id} h={h} notes={notes} player={player} t={t} act={act} />
      ) : (
        cur && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
              <PlayerChip player={cur} />
              <span className="ml-auto text-right text-sm text-white/55">{t.status[state.step]}</span>
            </div>
            <RecentLog state={state} notes={notes} player={player} t={t} showPublic={false} />
          </div>
        )
      )}
      {myTurn && !inAuction && <Shop h={h} t={t} act={act} />}
      {skip}
      <Assets state={state} me={me.id} h={h} canManage={canManage} t={t} act={act} />
      {privateState.save && <SaveBackup save={privateState.save} />}
      {bottom && <BottomBar>{bottom}</BottomBar>}
    </div>
  );
}
