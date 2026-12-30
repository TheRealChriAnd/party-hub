import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeftRight, Check, Dices, Download, Eye, FolderOpen, Hammer, History, Layers, Map as MapIcon, Minus, Music, Plus, RotateCcw, Sailboat, Share2, Shuffle, Trash2, Trophy, X } from 'lucide-react';
import { useT } from '../../core/i18n';
import type { PlayerInfo } from '../../core/protocol';
import { playSound, unlockAudio } from '../../core/sound';
import type { PhoneGameProps } from '../types';
import { Board, type PickKind } from './Board';
import { FEATURES } from './features';
import { ResourceIcon } from './icons';
import {
  COSTS, DEFAULT_SOUND, MAX_PLAYERS, MIN_PLAYERS, RESOURCES, TARGET_VP_OPTIONS,
  cardKinds, canBuildCity, canBuildMetropolis, canMoveRobberTo, canPlaceRoute, emptyHand, handTotal, hasCards, movableShips, shipTargets, tradeRates, validRoutes, validSettlements,
  type Card, type DevCard, type ElAction, type ElSave, type ElPrivateState, type ElPublicState, type Hand, type LogEntry, type Piece, type Resource,
} from './rules';
import { SOUND_MAX } from './music';
import { PanZoom } from './PanZoom';
import { SAVE_KEY } from './save';
import { canShareSave, downloadSave, importSave, shareSave } from './saveFile';
import { Cards, Dice, promptFor, seatNames, useLater } from './shared';
import { STRINGS } from './strings';

type Mode = 'road' | 'ship' | 'settlement' | 'city' | 'metropolis' | 'moveShip';
type Tab = 'build' | 'trade' | 'cards';

function Section({ title, children, className = '' }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`card animate-enter flex flex-col gap-3 p-4 ${className}`}>
      {title && <div className="eyebrow">{title}</div>}
      {children}
    </div>
  );
}

/** One equal column per card kind (5, or 6 with fish). */
const cols = (kinds: readonly Card[]) => ({ gridTemplateColumns: `repeat(${kinds.length}, minmax(0, 1fr))` });

function HandRow({ hand, kinds }: { hand: Hand; kinds: readonly Card[] }) {
  const t = useT(STRINGS);
  return (
    <div className="grid gap-1.5" style={cols(kinds)} aria-label={t.hand}>
      {kinds.map((r) => (
        <div key={r} className={`flex flex-col items-center rounded-xl border border-white/[0.07] bg-white/[0.03] py-1.5 transition-opacity ${hand[r] ? '' : 'opacity-40'}`}>
          <ResourceIcon resource={r} className="size-7" />
          <span key={hand[r]} className="animate-bump text-lg font-semibold tabular-nums leading-tight">{hand[r]}</span>
          <span className="text-[0.65rem] text-white/45">{t.resources[r]}</span>
        </div>
      ))}
    </div>
  );
}

/** +/- per resource. `limit` caps each resource, `max` caps the total. */
function Counter({ value, onChange, limit, max, kinds = RESOURCES }: { value: Hand; onChange(h: Hand): void; limit?: Partial<Hand>; max?: number; kinds?: readonly Card[] }) {
  const total = handTotal(value);
  return (
    <div className="grid gap-1.5" style={cols(kinds)}>
      {kinds.map((r) => {
        const canAdd = (limit?.[r] ?? Infinity) > value[r] && (max === undefined || total < max);
        return (
          <div key={r} className="flex flex-col items-center gap-1 rounded-xl border border-white/[0.07] bg-white/[0.03] py-1.5">
            <button className="btn size-8 rounded-lg bg-white/[0.06]" disabled={!canAdd} onClick={() => onChange({ ...value, [r]: value[r] + 1 })} aria-label={`+ ${r}`}>
              <Plus className="size-4" />
            </button>
            <ResourceIcon resource={r} className="size-6" />
            <span className={`text-base font-semibold tabular-nums ${value[r] ? 'text-accent' : 'text-white/35'}`}>{value[r]}</span>
            <button className="btn size-8 rounded-lg bg-white/[0.06]" disabled={value[r] === 0} onClick={() => onChange({ ...value, [r]: value[r] - 1 })} aria-label={`- ${r}`}>
              <Minus className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function Picker({ title, count, limit, kinds, onDone, onCancel }: { title: string; count: number; limit: Partial<Hand>; kinds?: readonly Card[]; onDone(h: Hand): void; onCancel?(): void }) {
  const t = useT(STRINGS);
  const [hand, setHand] = useState(emptyHand);
  const total = handTotal(hand);
  return (
    <Section title={title}>
      <Counter value={hand} onChange={setHand} limit={limit} max={count} kinds={kinds} />
      <div className="flex gap-2">
        {onCancel && <button className="btn btn-secondary flex-1 py-3" onClick={onCancel}>{t.cancel}</button>}
        <button className="btn btn-primary flex-1 py-3" disabled={total !== count} onClick={() => onDone(hand)}>
          <Check className="size-4" /> {t.done} · {t.chosen(total, count)}
        </button>
      </div>
    </Section>
  );
}

function ResourceChoice({ onPick, disabled }: { onPick(r: Resource): void; disabled?: (r: Resource) => boolean }) {
  const t = useT(STRINGS);
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {RESOURCES.map((r) => (
        <button key={r} className="btn flex-col gap-1 rounded-xl border border-white/10 bg-white/[0.04] py-2 text-[0.7rem] font-medium" disabled={disabled?.(r)} onClick={() => onPick(r)}>
          <ResourceIcon resource={r} className="size-7" />
          {t.resources[r]}
        </button>
      ))}
    </div>
  );
}

function readSave(): ElSave | null {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as ElSave | null;
    return s?.v === 1 && Array.isArray(s.seats) ? s : null;
  } catch {
    return null;
  }
}

function SaveFileButtons({ save }: { save: ElSave }) {
  const t = useT(STRINGS);
  const [share] = useState(canShareSave);
  return (
    <div className="flex gap-2">
      <button className="btn btn-secondary flex-1 py-3" onClick={() => downloadSave(save)}>
        <Download className="size-4" /> {t.downloadSave}
      </button>
      {share && (
        <button className="btn btn-secondary flex-1 py-3" onClick={() => void shareSave(save)}>
          <Share2 className="size-4" /> {t.shareSave}
        </button>
      )}
    </div>
  );
}

/** Lets the VIP keep a copy of the game outside the browser (backup, or to continue on another phone). */
function SaveBackup({ save }: { save: ElSave }) {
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

const SOUND_PREF = 'everlands.sound';

const isLevel = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= SOUND_MAX;

function readSoundPref(): { music: number; ambience: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(SOUND_PREF) ?? 'null') as { music?: unknown; ambience?: unknown } | null;
    return v && isLevel(v.music) && isLevel(v.ambience) ? { music: v.music, ambience: v.ambience } : null;
  } catch {
    return null;
  }
}

/** VIP: music and nature-sound volume on the TV (and second screens). */
function TvSound({ state, act, collapsible = false }: { state: ElPublicState; act(a: ElAction): void; collapsible?: boolean }) {
  const t = useT(STRINGS);
  const [open, setOpen] = useState(!collapsible);
  const sound = { ...DEFAULT_SOUND, ...state.settings.sound };
  // The VIP's phone remembers their volume and brings it to each new game.
  const synced = useRef(false);
  useEffect(() => {
    if (synced.current) return;
    synced.current = true;
    if (state.phase !== 'setup') return;
    const saved = readSoundPref();
    if (saved && (saved.music !== sound.music || saved.ambience !== sound.ambience)) act({ type: 'SET_SOUND', ...saved });
  }, [state.phase, sound.music, sound.ambience, act]);
  const setLevel = (key: 'music' | 'ambience', n: number) => {
    act({ type: 'SET_SOUND', [key]: n });
    try {
      localStorage.setItem(SOUND_PREF, JSON.stringify({ ...sound, [key]: n }));
    } catch {
      // Private mode: the volume just isn't remembered.
    }
  };
  if (!open) {
    return (
      <button className="btn mx-auto px-3 py-2 text-sm text-white/45" onClick={() => setOpen(true)}>
        <Music className="size-4" /> {t.tvSound}
      </button>
    );
  }
  const rows = [
    { key: 'music', label: t.music, value: sound.music },
    { key: 'ambience', label: t.ambience, value: sound.ambience },
  ] as const;
  return (
    <Section title={t.tvSound}>
      {rows.map((row) => (
        <div key={row.key} className="flex items-center gap-3">
          <span className="w-24 shrink-0 text-sm text-white/65">{row.label}</span>
          <div className="flex flex-1 gap-1.5" role="group" aria-label={row.label}>
            {Array.from({ length: SOUND_MAX + 1 }, (_, n) => (
              <button
                key={n}
                aria-pressed={n === row.value}
                aria-label={n === 0 ? `${row.label} ${t.soundOff}` : `${row.label} ${n}`}
                onClick={() => setLevel(row.key, n)}
                className={`flex h-9 flex-1 items-end justify-center gap-0.5 rounded-lg border pb-2 text-xs font-medium transition-all duration-300 ${
                  n === row.value ? 'border-accent/50 bg-accent/10 text-accent-soft' : 'border-white/10 bg-white/[0.03] text-white/55'
                }`}
              >
                {n === 0 ? t.soundOff : Array.from({ length: n }, (_bar, i) => <span key={i} className="w-1 rounded-sm bg-current" style={{ height: `${5 + i * 3}px` }} />)}
              </button>
            ))}
          </div>
        </div>
      ))}
      {collapsible && <button className="btn py-2 text-sm text-white/45" onClick={() => setOpen(false)}>{t.close}</button>}
    </Section>
  );
}

function SavedGame({ lang, act }: { lang: string; act(a: ElAction): void }) {
  const t = useT(STRINGS);
  const [save, setSave] = useState(readSave);
  const [bad, setBad] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const open = async (file: File | undefined) => {
    if (!file) return;
    const loaded = await importSave(file);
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
              <span key={i} className={`inline-flex items-center gap-1.5 text-sm ${s.gone ? 'text-white/35 line-through' : ''}`}>
                <span className="size-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                {s.name}
              </span>
            ))}
          </div>
          <div className="text-sm text-white/50">{t.savedInfo(save.turn, when!)}</div>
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

function Claim({ state, lobby, me, act }: { state: ElPublicState; lobby: PhoneGameProps['lobby']; me: PlayerInfo; act(a: ElAction): void }) {
  const t = useT(STRINGS);
  const names = seatNames(state, lobby);
  const claimed = state.seats.filter((s) => s.playerId).length;
  const open = state.seats.filter((s) => !s.gone && !s.playerId).length;
  return (
    <div className="animate-enter flex flex-1 flex-col gap-4">
      <div className="flex flex-col items-center gap-1 pt-2 text-center">
        <History className="size-9 text-accent" strokeWidth={1.5} />
        <div className="text-2xl font-semibold tracking-tight">{t.claimTitle}</div>
        <div className="text-sm text-white/50">{t.claimHelp}</div>
      </div>
      <div className="flex flex-col gap-2">
        {state.seats.map((s, i) => {
          const mine = s.playerId === me.id;
          return (
            <button
              key={i}
              disabled={s.gone || (!!s.playerId && !mine)}
              onClick={() => act({ type: 'CLAIM_SEAT', seat: i })}
              aria-pressed={mine}
              className="card btn flex items-center justify-start gap-3 p-4 text-left transition-all duration-300"
              style={mine ? { borderColor: s.color, boxShadow: `0 0 1.5rem ${s.color}40` } : undefined}
            >
              <span className="size-5 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="flex-1 text-lg font-medium">{s.gone ? s.name : names[i]}</span>
              <span className="text-sm text-white/45">
                {mine ? <Check className="size-5 text-accent" /> : s.gone ? t.claimLeft : s.playerId ? t.claimTaken : ''}
              </span>
            </button>
          );
        })}
      </div>
      {open > 0 && <Waiting text={t.claimWaiting(open)} />}
      {me.isVip && (
        <div className="mt-auto flex flex-col gap-2">
          {open > 0 && (
            <button className="btn btn-primary py-3" disabled={claimed < 2} onClick={() => act({ type: 'RESUME' })}>{t.claimContinue}</button>
          )}
          <button className="btn btn-secondary py-3" onClick={() => act({ type: 'CANCEL_LOAD' })}>{t.claimCancel}</button>
        </div>
      )}
    </div>
  );
}

function Setup({ state, lobby, me, act }: { state: ElPublicState; lobby: PhoneGameProps['lobby']; me: PlayerInfo; act(a: ElAction): void }) {
  const t = useT(STRINGS);
  const connected = lobby.players.filter((p) => p.connected).length;
  const vip = lobby.players.find((p) => p.isVip);
  const ok = connected >= MIN_PLAYERS && connected <= MAX_PLAYERS;
  if (!me.isVip) {
    return (
      <div className="animate-enter flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <MapIcon className="size-12 text-accent" strokeWidth={1.5} />
        <div className="text-2xl font-semibold tracking-tight">{t.title}</div>
        <div className="text-white/55">{vip ? t.vipSetsUp(vip.name) : ''}</div>
        <div className="w-full text-left">
          <SavedGame lang={lobby.lang} act={act} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <SavedGame lang={lobby.lang} act={act} />
      <Section title={t.pointsToWin}>
        <div className="flex flex-wrap gap-2">
          {TARGET_VP_OPTIONS.map((n) => (
            <button
              key={n}
              aria-pressed={n === state.settings.targetVp}
              onClick={() => act({ type: 'SET_TARGET', targetVp: n })}
              className={`rounded-xl border px-3.5 py-2 text-sm font-medium transition-all duration-300 ${
                n === state.settings.targetVp ? 'border-accent/50 bg-accent/10 text-accent-soft' : 'border-white/10 bg-white/[0.03] text-white/65'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </Section>
      <TvSound state={state} act={act} />
      <Section title={t.extraRules}>
        {FEATURES.length === 0 && <div className="text-sm text-white/45">{t.noExtraRules}</div>}
        {FEATURES.map((f) => {
          const on = !!state.settings.features[f.id];
          return (
            <button key={f.id} className="flex items-center gap-3 text-left" onClick={() => act({ type: 'SET_FEATURE', id: f.id, on: !on })} aria-pressed={on}>
              <span className={`relative h-6 w-10 shrink-0 rounded-full transition-colors duration-300 ${on ? 'bg-accent' : 'bg-white/15'}`}>
                <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all duration-300 ${on ? 'left-[1.125rem]' : 'left-0.5'}`} />
              </span>
              <span className="flex flex-col">
                <span className="font-medium">{f.text[lobby.lang].name}</span>
                <span className="text-sm text-white/50">{f.text[lobby.lang].description}</span>
              </span>
            </button>
          );
        })}
      </Section>
      <button className="btn btn-secondary py-3" onClick={() => act({ type: 'NEW_MAP' })}>
        <Shuffle className="size-4" /> {t.newMap}
      </button>
      <button className="btn btn-primary py-4 text-lg" disabled={!ok} onClick={() => act({ type: 'BEGIN' })}>
        {t.start}
      </button>
      {!ok && <div className="text-center text-sm text-white/50">{connected < MIN_PLAYERS ? t.needPlayers(connected) : t.tooManyPlayers}</div>}
    </div>
  );
}

function OfferCard({ state, names, seat, hand, act }: { state: ElPublicState; names: string[]; seat: number; hand: Hand; act(a: ElAction): void }) {
  const t = useT(STRINGS);
  const trade = state.trade!;
  const declined = trade.declined.includes(seat);
  const canPay = hasCards(hand, trade.get);
  return (
    <Section title={t.offerFrom(names[trade.seat])} className="animate-slide-in">
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div className="flex flex-col gap-1.5"><span className="text-white/50">{t.theyGive}</span><Cards hand={trade.give} size="size-7" /></div>
        <div className="flex flex-col gap-1.5"><span className="text-white/50">{t.theyWant}</span><Cards hand={trade.get} size="size-7" /></div>
      </div>
      {declined ? (
        <div className="text-center text-sm text-white/45">{t.declined}</div>
      ) : (
        <div className="flex gap-2">
          <button className="btn btn-secondary flex-1 py-3" onClick={() => act({ type: 'DECLINE_TRADE', id: trade.id })}><X className="size-4" />{t.decline}</button>
          <button className="btn btn-good flex-1 py-3" disabled={!canPay} onClick={() => act({ type: 'ACCEPT_TRADE', id: trade.id })}><Check className="size-4" />{t.accept}</button>
        </div>
      )}
      {!declined && !canPay && <div className="text-center text-xs text-white/40">{t.cantAfford}</div>}
    </Section>
  );
}

function TradePanel({ state, priv, names, act }: { state: ElPublicState; priv: ElPrivateState; names: string[]; act(a: ElAction): void }) {
  const t = useT(STRINGS);
  const rates = tradeRates(state, priv.seat);
  const kinds = cardKinds(state.settings);
  const [give, setGive] = useState<Card | null>(null);
  const [offerGive, setOfferGive] = useState(emptyHand);
  const [offerGet, setOfferGet] = useState(emptyHand);
  const mine = state.trade?.seat === priv.seat ? state.trade : null;

  return (
    <div className="flex flex-col gap-4">
      <Section title={t.bankTrade}>
        <div className="text-sm text-white/55">{t.youGive}</div>
        <div className="grid gap-1.5" style={cols(kinds)}>
          {kinds.map((r) => (
            <button
              key={r}
              aria-pressed={give === r}
              disabled={priv.hand[r] < rates[r]}
              onClick={() => setGive(give === r ? null : r)}
              className={`btn flex-col gap-0.5 rounded-xl border py-2 text-xs ${give === r ? 'border-accent/60 bg-accent/10 text-accent-soft' : 'border-white/10 bg-white/[0.04]'}`}
            >
              <ResourceIcon resource={r} className="size-7" />
              {t.rate(rates[r])}
            </button>
          ))}
        </div>
        {give && (
          <>
            <div className="text-sm text-white/55">{t.youGet}</div>
            <ResourceChoice
              disabled={(r) => r === give || state.bank[r] === 0}
              onPick={(r) => {
                act({ type: 'BANK_TRADE', give, get: r });
                setGive(null);
              }}
            />
          </>
        )}
      </Section>

      <Section title={t.offerPlayers}>
        {mine ? (
          <>
            <div className="flex items-center gap-3"><Cards hand={mine.give} size="size-7" /><ArrowLeftRight className="size-4 text-white/40" /><Cards hand={mine.get} size="size-7" /></div>
            <div className="animate-breathe text-sm text-white/60">{t.offerOpen}</div>
            {mine.declined.length > 0 && <div className="text-sm text-white/45">{t.declinedBy(mine.declined.map((s) => names[s]).join(', '))}</div>}
            <button className="btn btn-secondary py-3" onClick={() => act({ type: 'CANCEL_TRADE' })}>{t.withdraw}</button>
          </>
        ) : (
          <>
            <div className="text-sm text-white/55">{t.youGive}</div>
            <Counter value={offerGive} onChange={setOfferGive} limit={priv.hand} kinds={kinds} />
            <div className="text-sm text-white/55">{t.youGet}</div>
            <Counter value={offerGet} onChange={setOfferGet} kinds={kinds} />
            <button
              className="btn btn-primary py-3"
              disabled={!handTotal(offerGive) || !handTotal(offerGet) || kinds.some((r) => offerGive[r] && offerGet[r])}
              onClick={() => {
                act({ type: 'OFFER_TRADE', give: offerGive, get: offerGet });
                setOfferGive(emptyHand());
                setOfferGet(emptyHand());
              }}
            >
              <ArrowLeftRight className="size-4" /> {t.offer}
            </button>
          </>
        )}
      </Section>
    </div>
  );
}

function CardsPanel({ state, priv, act, onlyKnight = false }: { state: ElPublicState; priv: ElPrivateState; act(a: ElAction): void; onlyKnight?: boolean }) {
  const t = useT(STRINGS);
  const [choosing, setChoosing] = useState<'plenty' | 'monopoly' | null>(null);
  const counts = new Map<DevCard, { total: number; ready: number }>();
  for (const d of priv.dev) {
    const c = counts.get(d.card) ?? { total: 0, ready: 0 };
    c.total++;
    if (d.turn < state.turn) c.ready++;
    counts.set(d.card, c);
  }
  if (choosing === 'plenty') {
    return (
      <Picker
        title={t.pickTwo}
        count={2}
        limit={state.bank}
        onCancel={() => setChoosing(null)}
        onDone={(h) => {
          act({ type: 'PLAY_DEV', card: 'plenty', resources: RESOURCES.flatMap((r) => Array<Resource>(h[r]).fill(r)) });
          setChoosing(null);
        }}
      />
    );
  }
  if (choosing === 'monopoly') {
    return (
      <Section title={t.pickOne}>
        <ResourceChoice onPick={(r) => { act({ type: 'PLAY_DEV', card: 'monopoly', resources: [r] }); setChoosing(null); }} />
        <button className="btn btn-secondary py-3" onClick={() => setChoosing(null)}>{t.cancel}</button>
      </Section>
    );
  }
  const list = [...counts.entries()].filter(([card]) => !onlyKnight || card === 'knight' || card === 'friend');
  if (!list.length) return onlyKnight ? null : <Section><div className="text-sm text-white/50">{t.noCards}</div></Section>;
  return (
    <div className="flex flex-col gap-2">
      {list.map(([card, c]) => {
        const playable = card !== 'vp' && c.ready > 0 && !state.devPlayed;
        return (
          <div key={card} className="card animate-enter flex items-center gap-3 p-3.5">
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{t.dev[card]} {c.total > 1 && <span className="text-white/45">×{c.total}</span>}</div>
              <div className="text-sm text-white/50">{card !== 'vp' && c.ready === 0 ? t.newCard : t.devHelp[card]}</div>
            </div>
            {card !== 'vp' && (
              <button
                className="btn btn-primary shrink-0 px-4 py-2.5"
                disabled={!playable}
                onClick={() => (card === 'plenty' || card === 'monopoly' ? setChoosing(card) : act({ type: 'PLAY_DEV', card }))}
              >
                {t.play}
              </button>
            )}
          </div>
        );
      })}
      {state.devPlayed && !onlyKnight && <div className="text-center text-xs text-white/40">{t.onePerTurn}</div>}
    </div>
  );
}

const BUILD_ITEMS: { piece: Piece; mode?: Mode; left?: keyof ElPublicState['seats'][number]['left']; feature?: string }[] = [
  { piece: 'road', mode: 'road' },
  { piece: 'ship', mode: 'ship' },
  { piece: 'settlement', mode: 'settlement', left: 'settlements' },
  { piece: 'city', mode: 'city', left: 'cities' },
  { piece: 'metropolis', mode: 'metropolis', left: 'metropolises', feature: 'metropolis' },
  { piece: 'dev' },
];

function BuildPanel({ state, priv, spots, onMode, act }: {
  state: ElPublicState; priv: ElPrivateState; spots: Record<Mode, number>; onMode(m: Mode): void; act(a: ElAction): void;
}) {
  const t = useT(STRINGS);
  const seat = state.seats[priv.seat];
  return (
    <div className="flex flex-col gap-2">
      {BUILD_ITEMS.filter((item) => !item.feature || state.settings.features[item.feature]).map(({ piece, mode, left }) => {
        const afford = hasCards(priv.hand, COSTS[piece]);
        const remaining = left ? seat.left[left] : piece === 'dev' ? state.devLeft : Infinity;
        const where = mode ? spots[mode] : 1;
        return (
          <button
            key={piece}
            className="card flex items-center gap-3 p-3 text-left transition-colors duration-200 disabled:opacity-40"
            disabled={!afford || remaining <= 0 || where === 0}
            onClick={() => (mode ? onMode(mode) : act({ type: 'BUY_DEV' }))}
          >
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t.pieces[piece]}</span>
              <span className="block text-xs text-white/45">{remaining <= 0 ? t.piecesLeft(0) : where === 0 ? t.noSpot : Number.isFinite(remaining) ? t.piecesLeft(remaining) : t.noLimit}</span>
            </span>
            <Cards hand={COSTS[piece]} size="size-6" />
          </button>
        );
      })}
      <button className="btn btn-secondary py-3" disabled={state.shipMoved || spots.moveShip === 0} onClick={() => onMode('moveShip')}>
        <Sailboat className="size-4" /> {t.moveShip}
      </button>
    </div>
  );
}

/** Matches the TV: the cards land there once the dice overlay is gone. */
const PAYDAY_DELAY_MS = 2600;

/** Ka-ching and a short "You got …" note whenever resources come in. */
function Payday({ state, seat }: { state: ElPublicState; seat: number }) {
  const t = useT(STRINGS);
  const [shown, setShown] = useState<{ seq: number; hand: Partial<Hand> } | null>(null);
  const lastSeq = useRef<number | null>(null);
  const later = useLater();

  useEffect(() => {
    const unlock = () => unlockAudio();
    document.addEventListener('pointerdown', unlock);
    return () => document.removeEventListener('pointerdown', unlock);
  }, []);

  useEffect(() => {
    const seen = lastSeq.current;
    lastSeq.current = state.log.at(-1)?.seq ?? 0;
    if (seen === null) return;
    const fresh = state.log.filter((e: LogEntry) => e.seq > seen);
    const rolled = fresh.some((e) => e.k === 'roll');
    for (const e of fresh) {
      const hand = e.k === 'produce' ? e.gains[seat] : (e.k === 'gold' || e.k === 'discover') && e.seat === seat ? e.got : undefined;
      if (!hand || handTotal(hand) === 0) continue;
      const { seq } = e;
      later(e.k === 'produce' && rolled ? PAYDAY_DELAY_MS : 0, () => {
        playSound('coins');
        navigator.vibrate?.([40, 60, 40]);
        setShown({ seq, hand });
      });
      later((rolled ? PAYDAY_DELAY_MS : 0) + 3000, () => setShown((x) => (x?.seq === seq ? null : x)));
    }
  }, [state.log, seat, later]);

  if (!shown) return null;
  return (
    <div key={shown.seq} className="animate-enter-scale pointer-events-none fixed inset-x-0 top-[max(1rem,env(safe-area-inset-top))] z-40 flex justify-center px-4">
      <div className="flex items-center gap-3 rounded-full border border-good/40 bg-black/80 py-2.5 pr-5 pl-4 text-lg font-semibold shadow-[0_0_2rem_rgb(34_197_94/0.35)] backdrop-blur-xl">
        <span className="text-good">{t.youGot}</span>
        <Cards hand={shown.hand} size="size-7" />
      </div>
    </div>
  );
}

interface Ui {
  stamp: string;
  mode: Mode | null;
  selected: { kind: PickKind; id: number } | null;
  shipFrom: number | null;
  tab: Tab;
}

function Game({ state, priv, lobby, vip, act }: { state: ElPublicState; priv: ElPrivateState; lobby: PhoneGameProps['lobby']; vip: boolean; act(a: ElAction): void }) {
  const t = useT(STRINGS);
  const names = seatNames(state, lobby);
  const seat = priv.seat;
  const myTurn = state.current === seat;
  const stamp = `${state.phase}|${state.current}|${state.turn}|${state.placement?.round ?? ''}|${state.freeRoutes}|${state.log.at(-1)?.seq ?? 0}`;
  const [rawUi, setRawUi] = useState<Ui>({ stamp, mode: null, selected: null, shipFrom: null, tab: 'build' });
  // Any change on the board resets an in-progress selection (but keeps the open tab).
  const ui: Ui = rawUi.stamp === stamp ? rawUi : { ...rawUi, stamp, mode: null, selected: null, shipFrom: null };
  const setUi = (patch: Partial<Ui>) => setRawUi({ ...ui, ...patch });

  useEffect(() => {
    if (!myTurn) return;
    playSound('turn');
    navigator.vibrate?.(60);
  }, [myTurn]);

  const left = state.seats[seat].left;
  const view = state;
  const mainModes: Record<Mode, number[]> = {
    road: validRoutes(view, seat, false),
    ship: validRoutes(view, seat, true),
    settlement: left.settlements > 0 ? validSettlements(view, seat, false) : [],
    city: left.cities > 0 ? Object.keys(state.buildings).map(Number).filter((v) => canBuildCity(view, seat, v)) : [],
    metropolis: state.settings.features.metropolis && left.metropolises > 0 ? Object.keys(state.buildings).map(Number).filter((v) => canBuildMetropolis(view, seat, v)) : [],
    moveShip: movableShips(view, seat, state.turn),
  };

  // What can be tapped on the board right now?
  let target: { kind: PickKind; ids: number[] } | null = null;
  let hint = '';
  if (state.placement?.auto) {
    hint = t.autoPlacing;
  } else if (myTurn) {
    if (state.phase === 'placement') {
      target = { kind: 'vertex', ids: validSettlements(view, seat, true) };
      hint = t.tapVillage;
    } else if (state.phase === 'robber') {
      target = { kind: 'hex', ids: state.tiles.flatMap((_, h) => (canMoveRobberTo(view, h) ? [h] : [])) };
      hint = t.tapHex;
    } else if (state.phase === 'roadBuilding') {
      target = { kind: 'edge', ids: [...new Set([...mainModes.road, ...mainModes.ship])] };
      hint = t.tapSpot;
    } else if (state.phase === 'main' && ui.mode) {
      if (ui.mode === 'moveShip') {
        // Ships stay tappable so the player can switch to another one.
        target = { kind: 'edge', ids: ui.shipFrom === null ? mainModes.moveShip : [...mainModes.moveShip, ...shipTargets(view, seat, ui.shipFrom)] };
        hint = ui.shipFrom === null ? t.tapShipToMove : t.tapShipTarget;
      } else {
        target = { kind: ui.mode === 'road' || ui.mode === 'ship' ? 'edge' : 'vertex', ids: mainModes[ui.mode] };
        hint = t.tapSpot;
      }
    }
  }

  const moving = target && ui.mode === 'moveShip';
  const highlight = !target ? undefined
    : moving ? { ships: mainModes.moveShip, edges: ui.shipFrom === null ? [] : shipTargets(view, seat, ui.shipFrom) }
    : { [target.kind === 'vertex' ? 'vertices' : target.kind === 'edge' ? 'edges' : 'hexes']: target.ids };
  const onPick = (kind: PickKind, id: number) => {
    if (!target || kind !== target.kind || !target.ids.includes(id)) return;
    // Moving a ship: first pick the ship (tap it again to let go), then where it goes.
    if (moving && mainModes.moveShip.includes(id)) setUi({ shipFrom: ui.shipFrom === id ? null : id, selected: null });
    else setUi({ selected: { kind, id } });
    navigator.vibrate?.(15);
  };

  const sel = ui.selected;
  // A coastal edge can take either a road or a ship.
  const edgeChoices = (e: number): ('road' | 'ship')[] => {
    const opts: ('road' | 'ship')[] = [];
    if (canPlaceRoute(view, seat, e, false)) opts.push('road');
    if (canPlaceRoute(view, seat, e, true)) opts.push('ship');
    return opts;
  };

  let confirm: ReactNode = null;
  if (myTurn && sel && target) {
    const buttons: { label: string; action: ElAction }[] = [];
    if (state.phase === 'placement') {
      buttons.push({ label: t.place(t.pieces.settlement), action: { type: 'PLACE_SETTLEMENT', v: sel.id } });
    } else if (state.phase === 'robber') {
      buttons.push({ label: t.confirm, action: { type: 'MOVE_ROBBER', hex: sel.id } });
    } else if (state.phase === 'roadBuilding') {
      for (const k of edgeChoices(sel.id)) buttons.push({ label: t.place(t.pieces[k]), action: { type: 'PLACE_ROUTE', e: sel.id, ship: k === 'ship' } });
    } else if (ui.mode === 'road' || ui.mode === 'ship') {
      buttons.push({ label: t.place(t.pieces[ui.mode]), action: { type: 'PLACE_ROUTE', e: sel.id, ship: ui.mode === 'ship' } });
    } else if (ui.mode === 'settlement') {
      buttons.push({ label: t.place(t.pieces.settlement), action: { type: 'PLACE_SETTLEMENT', v: sel.id } });
    } else if (ui.mode === 'city') {
      buttons.push({ label: t.place(t.pieces.city), action: { type: 'BUILD_CITY', v: sel.id } });
    } else if (ui.mode === 'metropolis') {
      buttons.push({ label: t.place(t.pieces.metropolis), action: { type: 'BUILD_METROPOLIS', v: sel.id } });
    } else if (ui.mode === 'moveShip' && ui.shipFrom !== null && !mainModes.moveShip.includes(sel.id)) {
      buttons.push({ label: t.confirm, action: { type: 'MOVE_SHIP', from: ui.shipFrom, to: sel.id } });
    }
    if (buttons.length) {
      confirm = (
        <div className="animate-slide-in flex gap-2">
          {buttons.map((b) => (
            <button key={b.label} className="btn btn-primary flex-1 py-3.5 text-base" onClick={() => { act(b.action); setUi({ mode: null, selected: null, shipFrom: null }); navigator.vibrate?.(30); }}>
              <Check className="size-4" /> {b.label}
            </button>
          ))}
        </div>
      );
    }
  }

  let panel: ReactNode = null;
  const pendingMine = state.pending[seat];
  if (state.phase === 'discard') {
    panel = pendingMine
      ? <Picker key={`d${state.dice?.seq}`} title={t.discardTitle(pendingMine)} count={pendingMine} limit={priv.hand} kinds={cardKinds(state.settings)} onDone={(h) => act({ type: 'DISCARD', hand: h })} />
      : <Waiting text={t.promptDiscard} />;
  } else if (state.phase === 'gold') {
    const count = Math.min(pendingMine ?? 0, handTotal(state.bank));
    panel = pendingMine
      ? <Picker key={`g${state.dice?.seq}`} title={t.goldTitle(count)} count={count} limit={state.bank} onDone={(h) => act({ type: 'PICK_GOLD', hand: h })} />
      : <Waiting text={promptFor(state, t, names)} />;
  } else if (state.placement?.auto) {
    panel = null;
  } else if (!myTurn) {
    panel = state.trade && state.trade.seat !== seat
      ? <OfferCard state={state} names={names} seat={seat} hand={priv.hand} act={act} />
      : <Waiting text={t.waitingFor(names[state.current])} />;
  } else if (state.phase === 'roll') {
    panel = (
      <div className="flex flex-col gap-3">
        <button className="btn btn-primary py-5 text-xl" onClick={() => act({ type: 'ROLL' })}>
          <Dices className="size-6" /> {t.roll}
        </button>
        <CardsPanel state={state} priv={priv} act={act} onlyKnight />
      </div>
    );
  } else if (state.phase === 'steal') {
    panel = (
      <Section title={t.stealFrom}>
        <div className="flex flex-col gap-2">
          {state.victims.map((v) => (
            <button key={v} className="btn btn-secondary justify-start gap-3 px-4 py-3" onClick={() => act({ type: 'STEAL', seat: v })}>
              <span className="size-3 rounded-full" style={{ backgroundColor: state.seats[v].color }} />
              <span className="flex-1 text-left">{names[v]}</span>
              <span className="inline-flex items-center gap-1 text-sm text-white/50"><Layers className="size-4" />{state.seats[v].cards}</span>
            </button>
          ))}
        </div>
      </Section>
    );
  } else if (state.phase === 'main') {
    if (ui.mode) {
      panel = (
        <button className="btn btn-secondary py-3" onClick={() => setUi({ mode: null, selected: null, shipFrom: null })}>
          <X className="size-4" /> {t.cancel}
        </button>
      );
    } else {
      const tabs: { id: Tab; label: string; icon: ReactNode }[] = [
        { id: 'build', label: t.build, icon: <Hammer className="size-4" /> },
        { id: 'trade', label: t.trade, icon: <ArrowLeftRight className="size-4" /> },
        { id: 'cards', label: `${t.devCards}${priv.dev.length ? ` (${priv.dev.length})` : ''}`, icon: <Layers className="size-4" /> },
      ];
      const spots = Object.fromEntries(Object.entries(mainModes).map(([k, v]) => [k, v.length])) as Record<Mode, number>;
      panel = (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-1 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setUi({ tab: tab.id })}
                aria-pressed={ui.tab === tab.id}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-sm font-medium transition-all duration-300 ${ui.tab === tab.id ? 'bg-white/10 text-zinc-50' : 'text-white/55'}`}
              >
                {tab.icon}{tab.label}
              </button>
            ))}
          </div>
          {ui.tab === 'build' && <BuildPanel state={state} priv={priv} spots={spots} onMode={(mode) => setUi({ mode, selected: null, shipFrom: null })} act={act} />}
          {ui.tab === 'trade' && <TradePanel state={state} priv={priv} names={names} act={act} />}
          {ui.tab === 'cards' && <CardsPanel state={state} priv={priv} act={act} />}
          <button className="btn btn-secondary py-3.5" onClick={() => act({ type: 'END_TURN' })}>{t.endTurn}</button>
        </div>
      );
    }
  }

  const rolled = state.dice ? { sum: state.dice.values[0] + state.dice.values[1], seq: state.dice.seq } : null;
  return (
    <div className="flex flex-col gap-3">
      <Payday state={state} seat={seat} />
      <div className="flex items-center gap-3">
        <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: state.seats[state.current].color }} />
        <div key={stamp.split('|').slice(0, 3).join()} className="animate-enter min-w-0 flex-1 text-[0.95rem] font-medium leading-snug">
          {myTurn && state.phase !== 'discard' && state.phase !== 'gold' ? t.yourTurn : promptFor(state, t, names)}
        </div>
        <Dice dice={state.dice} className="size-8" />
        <span className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-1 text-sm font-semibold tabular-nums">
          <Trophy className="size-3.5 text-accent" />{state.seats[seat].vp}
        </span>
      </div>

      <PanZoom className="h-[42svh] rounded-2xl border border-white/[0.08] bg-[#0f2433]" focusKey={target && target.ids.length ? `${target.kind}:${target.ids.join()}` : null}>
        <Board state={state} crop fill still highlight={highlight} moving={moving ? ui.shipFrom : null} selected={sel} onPick={onPick} rolled={rolled} className="size-full" />
      </PanZoom>

      {hint && <div className="animate-enter text-center text-sm text-accent-soft">{hint}</div>}
      {confirm}
      <HandRow hand={priv.hand} kinds={cardKinds(state.settings)} />
      {panel}
      {priv.save && <SaveBackup save={priv.save} />}
      {vip && <TvSound state={state} act={act} collapsible />}
    </div>
  );
}

function Waiting({ text }: { text: string }) {
  return <div className="animate-breathe py-4 text-center text-white/55">{text}</div>;
}

export default function EverlandsPhone({ state, privateState, lobby, me, sendAction }: PhoneGameProps<ElPublicState, ElPrivateState>) {
  const t = useT(STRINGS);
  const act = (a: ElAction) => sendAction(a);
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

  if (state.phase === 'setup') return <Setup state={state} lobby={lobby} me={me} act={act} />;
  if (state.phase === 'claim') return <Claim state={state} lobby={lobby} me={me} act={act} />;

  const names = seatNames(state, lobby);
  if (state.phase === 'gameOver') {
    const vip = lobby.players.find((p) => p.isVip);
    const won = privateState && state.winner === privateState.seat;
    const order = state.seats.map((_, i) => i).sort((a, b) => state.seats[b].vp - state.seats[a].vp);
    return (
      <div className="animate-enter flex flex-1 flex-col gap-5">
        <div className="flex flex-col items-center gap-3 pt-4 text-center">
          <Trophy className="size-12 text-accent" strokeWidth={1.5} />
          <div className="text-3xl font-semibold tracking-tight">{won ? t.wonTitle : state.winner !== null ? t.wins(names[state.winner]) : ''}</div>
        </div>
        <div className="flex flex-col gap-2">
          {order.map((i) => (
            <div key={i} className="card flex items-center gap-3 p-3.5">
              <span className="size-3 rounded-full" style={{ backgroundColor: state.seats[i].color }} />
              <span className="flex-1 font-medium">{names[i]}</span>
              <span className="text-xl font-semibold tabular-nums">{state.seats[i].vp}</span>
            </div>
          ))}
        </div>
        {me.isVip ? (
          <button className="btn btn-primary py-4 text-lg" onClick={() => act({ type: 'PLAY_AGAIN' })}><RotateCcw className="size-5" /> {t.playAgain}</button>
        ) : (
          <div className="text-center text-white/55">{vip ? t.vipDecides(vip.name) : ''}</div>
        )}
      </div>
    );
  }

  if (!privateState) {
    return (
      <div className="animate-enter flex flex-col gap-4">
        <div className="flex flex-col items-center gap-2 pt-2 text-center">
          <Eye className="size-8 text-white/50" strokeWidth={1.5} />
          <div className="text-xl font-semibold">{t.watching}</div>
          <div className="text-sm text-white/50">{t.watchingHelp}</div>
        </div>
        <PanZoom className="h-[50svh] rounded-2xl border border-white/[0.08] bg-[#0f2433]">
          <Board state={state} crop still className="size-full" />
        </PanZoom>
        <div className="text-center text-sm text-white/60">{promptFor(state, t, names)}</div>
      </div>
    );
  }

  return <Game state={state} priv={privateState} lobby={lobby} vip={me.isVip} act={act} />;
}
