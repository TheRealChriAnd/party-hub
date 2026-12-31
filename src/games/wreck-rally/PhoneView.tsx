import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight, ChevronLeft, ChevronRight, Flag, Hourglass, LogOut, Medal, Play, RotateCcw, RotateCw, Skull, Sparkles, Square, Trophy, Tv, Zap,
} from 'lucide-react';
import { playerColor } from '../../core/colors';
import { useT } from '../../core/i18n';
import { useNow } from '../../core/ui';
import type { PhoneGameProps } from '../types';
import { drawVehiclePreview } from './render';
import { ROUND_OPTIONS, type Settings, type WrAction, type WrPublicState } from './rules';
import { STRINGS } from './strings';
import { VEHICLE_IDS, VEHICLES, type VehicleId } from './vehicles';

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

function Preview({ vehicle, color, className = '' }: { vehicle: VehicleId; color: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = c.clientWidth * dpr;
    c.height = c.clientHeight * dpr;
    drawVehiclePreview(c.getContext('2d')!, c.width, c.height, vehicle, color);
  }, [vehicle, color]);
  return <canvas ref={ref} className={className} />;
}

/** Swipe through the rides. */
function Picker({ vehicle, color, act }: { vehicle: VehicleId; color: string; act: (a: WrAction) => void }) {
  const t = useT(STRINGS);
  const i = VEHICLE_IDS.indexOf(vehicle);
  const go = (d: number) => {
    navigator.vibrate?.(8);
    act({ type: 'PICK_VEHICLE', vehicle: VEHICLE_IDS[(i + d + VEHICLE_IDS.length) % VEHICLE_IDS.length] });
  };
  const def = VEHICLES[vehicle];
  return (
    <div className="card flex flex-col items-center gap-2 p-3">
      <div className="eyebrow self-start">{t.pickRide}</div>
      <div className="flex w-full items-center gap-1">
        <button className="btn btn-secondary size-12 shrink-0 p-0" onClick={() => go(-1)} aria-label="previous"><ChevronLeft className="size-6" /></button>
        <Preview key={vehicle} vehicle={vehicle} color={color} className="animate-enter-scale h-36 min-w-0 flex-1" />
        <button className="btn btn-secondary size-12 shrink-0 p-0" onClick={() => go(1)} aria-label="next"><ChevronRight className="size-6" /></button>
      </div>
      <div className="text-xl font-semibold tracking-tight">{t.vehicles[vehicle]}</div>
      <div className="flex items-center gap-1.5 text-sm text-accent-soft"><Sparkles className="size-4" /> {t.specials[def.special]}</div>
      <div className="flex gap-1">
        {VEHICLE_IDS.map((id) => <span key={id} className={`size-1.5 rounded-full ${id === vehicle ? 'bg-accent' : 'bg-white/20'}`} />)}
      </div>
    </div>
  );
}

function SetupView({ state, isVip, vipName, vehicle, color, act }: { state: WrPublicState; isVip: boolean; vipName: string; vehicle: VehicleId; color: string; act: (a: WrAction) => void }) {
  const t = useT(STRINGS);
  const s = state.settings;
  const set = (settings: Partial<Settings>) => act({ type: 'SET_SETTINGS', settings });
  return (
    <div className="animate-enter flex flex-col gap-4">
      <Picker vehicle={vehicle} color={color} act={act} />
      {isVip ? (
        <div className="card flex flex-col gap-4 p-4">
          <div className="text-sm text-white/60">{t.howPoints}</div>
          <div className="flex flex-col gap-2">
            <div className="eyebrow">{t.rounds}</div>
            <div className="flex gap-2">
              {ROUND_OPTIONS.map((v) => (
                <button key={v} onClick={() => set({ rounds: v })} aria-pressed={v === s.rounds}
                  className={`rounded-xl border px-4 py-2 text-sm font-medium transition-all duration-300 ${
                    v === s.rounds ? 'border-accent/50 bg-accent/10 text-accent-soft' : 'border-white/10 bg-white/[0.03] text-white/65'
                  }`}>
                  {v}
                </button>
              ))}
            </div>
          </div>
          <button className="btn btn-primary py-4 text-lg" onClick={() => act({ type: 'BEGIN' })}>
            <Play className="size-5 fill-current" /> {t.start}
          </button>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1 text-center">
          <div className="text-white/60">{t.settingsLine(s.rounds)}</div>
          <div className="animate-breathe text-white/55">{t.waitingForVip(vipName)}</div>
        </div>
      )}
    </div>
  );
}

// ---------- the gamepad ----------

type Zone = 'gas' | 'brake' | 'back' | 'fwd';
type Tap = 'special' | 'eject' | 'respawn' | 'end';

function Pad({ zone, held, className, children }: { zone: Zone; held: boolean; className: string; children: ReactNode }) {
  return (
    <div data-zone={zone}
      className={`flex select-none flex-col items-center justify-center gap-1 rounded-3xl border text-lg font-semibold transition-[transform,background-color] duration-75 ${
        held ? 'scale-[0.97] brightness-125' : ''
      } ${className}`}>
      {children}
    </div>
  );
}

function Gamepad({ state, me, act, tvNow }: { state: WrPublicState; me: PhoneGameProps['me']; act: (a: WrAction) => void; tvNow: () => number }) {
  const t = useT(STRINGS);
  const now = useNow(100, tvNow);
  const def = VEHICLES[state.vehicles[me.id] ?? 'wheelchair'];
  const live = state.live[me.id];
  const [held, setHeld] = useState<Record<Zone, boolean>>({ gas: false, brake: false, back: false, fwd: false });
  const pointers = useRef(new Map<number, Zone>());
  const sent = useRef('0,0');
  const [readyAt, setReadyAt] = useState(0);
  const racing = state.phase === 'race';

  const sync = useCallback(() => {
    const z = new Set(pointers.current.values());
    const next = { gas: z.has('gas'), brake: z.has('brake'), back: z.has('back'), fwd: z.has('fwd') };
    setHeld(next);
    const gas = (next.gas ? 1 : 0) - (next.brake ? 1 : 0);
    const lean = (next.back ? 1 : 0) - (next.fwd ? 1 : 0);
    const key = `${gas},${lean}`;
    if (key === sent.current) return;
    sent.current = key;
    act({ type: 'INPUT', gas, lean });
  }, [act]);

  const zoneAt = (x: number, y: number): Zone | null => {
    const el = document.elementFromPoint(x, y)?.closest('[data-zone]');
    return (el?.getAttribute('data-zone') as Zone | null) ?? null;
  };

  const tap = (k: Tap) => {
    navigator.vibrate?.(k === 'special' ? 30 : 15);
    if (k === 'special') {
      if (tvNow() < readyAt) return;
      setReadyAt(tvNow() + def.cooldown * 1000);
      act({ type: 'SPECIAL' });
    } else act({ type: k === 'eject' ? 'EJECT' : k === 'end' ? 'END_RACE' : 'RESPAWN' });
  };

  const down = (e: React.PointerEvent) => {
    const target = (e.target as HTMLElement).closest('[data-tap]');
    if (target) {
      if (target.hasAttribute('disabled')) return;
      tap(target.getAttribute('data-tap') as Tap);
      return;
    }
    const z = zoneAt(e.clientX, e.clientY);
    if (!z) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, z);
    navigator.vibrate?.(6);
    sync();
  };
  const move = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const z = zoneAt(e.clientX, e.clientY);
    // Sliding a thumb between the lean buttons swaps; sliding off a pad keeps the last one.
    if (z && z !== pointers.current.get(e.pointerId)) {
      pointers.current.set(e.pointerId, z);
      sync();
    }
  };
  const up = (e: React.PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    sync();
  };

  // Let go of everything when the phone locks or the tab hides.
  useEffect(() => {
    const release = () => {
      pointers.current.clear();
      sync();
    };
    document.addEventListener('visibilitychange', release);
    window.addEventListener('blur', release);
    return () => {
      document.removeEventListener('visibilitychange', release);
      window.removeEventListener('blur', release);
    };
  }, [sync]);

  // Re-send held input when the race starts (input during the countdown is ignored for the lean).
  useEffect(() => {
    if (!racing) return;
    sent.current = '';
    sync();
  }, [racing, sync]);

  const cool = Math.max(0, readyAt - now);
  const coolPct = cool > 0 ? cool / (def.cooldown * 1000) : 0;
  const countdown = state.phase === 'countdown' ? Math.max(1, Math.ceil((state.startAt - now) / 1000)) : 0;
  const closing = state.closeAt ? Math.max(0, Math.ceil((state.closeAt - now) / 1000)) : 0;
  const status = live?.s ?? 'ride';
  const done = status === 'done';

  return (
    <div className="fixed inset-0 z-30 flex touch-none flex-col gap-2 bg-zinc-950 p-2 select-none"
      style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))', paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))', touchAction: 'none' }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}>
      <div className="flex shrink-0 items-center gap-2">
        <span className="size-3 rounded-full" style={{ background: playerColor(me.colorIdx) }} />
        <span className="truncate font-semibold">{me.name}</span>
        <span className="text-sm text-white/45">· {t.vehicles[def.id]}</span>
        <span className="ml-auto flex items-center gap-3 text-sm tabular-nums text-white/70">
          {countdown > 0 && <span key={countdown} className="animate-bump text-2xl font-semibold text-accent">{countdown}</span>}
          {closing > 0 && <span className="text-accent-soft">{t.closing(closing)}</span>}
          {live && live.place > 0 && <span className="flex items-center gap-1 text-good"><Flag className="size-4" /> {t.place(live.place)}</span>}
          {live && <span className="flex items-center gap-1"><Skull className="size-4 text-white/45" /> {live.kills}</span>}
          {me.isVip && racing && done && (
            <button data-tap="end" className="rounded-xl border border-white/10 bg-white/[0.06] px-3 py-1.5 text-white/80">{t.endRace}</button>
          )}
        </span>
      </div>
      <div className="flex shrink-0 gap-2">
        <button data-tap="special" disabled={!racing || done}
          className="relative flex flex-[2] items-center justify-center gap-2 overflow-hidden rounded-2xl border border-accent/40 bg-accent/15 py-3 font-semibold text-accent-soft disabled:opacity-40">
          <span className="absolute inset-y-0 left-0 bg-black/40" style={{ width: `${coolPct * 100}%` }} />
          <Zap className="relative size-5" /> <span className="relative">{t.specials[def.special]}</span>
        </button>
        <button data-tap="eject" disabled={!racing || done || status !== 'ride'}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.05] py-3 text-sm disabled:opacity-40">
          <LogOut className="size-4" /> {t.eject}
        </button>
        <button data-tap="respawn" disabled={!racing || done}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.05] py-3 text-sm disabled:opacity-40">
          <RotateCcw className="size-4" /> {status === 'dead' || status === 'loose' ? t.respawning : t.respawn}
        </button>
      </div>
      <div className="flex min-h-0 flex-1 gap-2">
        <div className="flex flex-1 gap-2">
          <Pad zone="back" held={held.back} className="flex-1 border-white/10 bg-white/[0.06]">
            <RotateCcw className="size-9" /> <span className="text-sm text-white/60">{t.leanBack}</span>
          </Pad>
          <Pad zone="fwd" held={held.fwd} className="flex-1 border-white/10 bg-white/[0.06]">
            <RotateCw className="size-9" /> <span className="text-sm text-white/60">{t.leanFwd}</span>
          </Pad>
        </div>
        <div className="flex flex-1 gap-2">
          <Pad zone="brake" held={held.brake} className="flex-[2] border-red-400/30 bg-red-500/15 text-red-200">
            <Square className="size-8 fill-current" /> {t.brake}
          </Pad>
          <Pad zone="gas" held={held.gas} className="flex-[3] border-emerald-400/30 bg-emerald-500/20 text-emerald-200">
            <Play className="size-10 fill-current" /> {t.gas}
          </Pad>
        </div>
      </div>
    </div>
  );
}

export default function WreckRallyPhone({ state, lobby, me, sendAction, tvNow }: PhoneGameProps<WrPublicState>) {
  const t = useT(STRINGS);
  const act = useCallback((a: WrAction) => sendAction(a), [sendAction]);
  const player = (id: string | null | undefined) => lobby.players.find((p) => p.id === id);
  const vip = lobby.players.find((p) => p.isVip);
  const score = state.scores[me.id] ?? 0;
  const color = playerColor(me.colorIdx);
  const vehicle = state.vehicles[me.id] ?? VEHICLE_IDS[me.colorIdx % VEHICLE_IDS.length];

  switch (state.phase) {
    case 'setup':
      return <SetupView state={state} isVip={me.isVip} vipName={vip?.name ?? 'VIP'} vehicle={vehicle} color={color} act={act} />;

    case 'countdown':
    case 'race':
      if (!state.live[me.id]) {
        return <Big><IconBadge><Tv className="size-8" strokeWidth={1.75} /></IconBadge><div className="text-white/60">{t.watchTv}</div></Big>;
      }
      return <Gamepad state={state} me={me} act={act} tvNow={tvNow} />;

    case 'roundEnd': {
      const last = state.round >= state.settings.rounds;
      const res = state.results.find((r) => r.id === me.id);
      return (
        <div className="animate-enter flex flex-col gap-4">
          <div className="flex flex-col items-center gap-2 text-center">
            <IconBadge gold={!!res?.place && res.place <= 3}><Flag className="size-8" strokeWidth={1.75} /></IconBadge>
            <div className="text-3xl font-semibold tracking-tight">{res?.place ? t.yourPlace(t.place(res.place)) : t.dnf}</div>
            <div className="text-white/55">+{res?.points ?? 0} · {t.pts(score)}</div>
          </div>
          {!last && (
            <>
              <div className="eyebrow">{t.changeRide}</div>
              <Picker vehicle={vehicle} color={color} act={act} />
            </>
          )}
          {me.isVip ? (
            <button className="btn btn-primary w-full py-4 text-lg" onClick={() => act({ type: 'NEXT_ROUND' })}>
              {last ? t.results : t.nextRound} <ArrowRight className="size-5" />
            </button>
          ) : (
            <div className="animate-breathe text-center text-white/55">{t.waitingNext}</div>
          )}
        </div>
      );
    }

    case 'gameOver': {
      const won = state.winners.includes(me.id);
      return (
        <Big>
          <IconBadge gold={won}>{won ? <Trophy className="size-9" strokeWidth={1.5} /> : <Medal className="size-9" strokeWidth={1.5} />}</IconBadge>
          <div className="text-3xl font-semibold tracking-tight">{won ? t.youWon : t.youLost(state.winners.map((id) => player(id)?.name ?? '').join(', '))}</div>
          <div className="text-white/55">{t.pts(score)}</div>
          {me.isVip ? (
            <button className="btn btn-primary mt-4 w-full py-4 text-lg" onClick={() => act({ type: 'PLAY_AGAIN' })}>
              <RotateCcw className="size-5" /> {t.playAgain}
            </button>
          ) : (
            <div className="text-white/55">{t.vipDecides(vip?.name ?? 'VIP')}</div>
          )}
        </Big>
      );
    }
  }
  return <Big><Hourglass className="size-8 text-white/40" /></Big>;
}
