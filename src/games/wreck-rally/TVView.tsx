import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Car, Crown, Flag, HeartCrack, Medal, Skull, Timer, Trophy } from 'lucide-react';
import { playerColor } from '../../core/colors';
import { useT } from '../../core/i18n';
import type { LobbyState, PlayerInfo } from '../../core/protocol';
import { PlayerChip, useNow } from '../../core/ui';
import type { TVGameProps } from '../types';
import { courseById } from './courses';
import { liveWorld } from './live';
import { drawVehiclePreview, RaceRenderer } from './render';
import type { FeedItem, WrPublicState } from './rules';
import { STRINGS } from './strings';
import { VEHICLE_IDS, type VehicleId } from './vehicles';

type Lookup = (id: string | null | undefined) => PlayerInfo | undefined;

function names(list: (PlayerInfo | undefined)[], and: string) {
  const n = list.filter(Boolean).map((p) => p!.name);
  return n.length <= 1 ? (n[0] ?? '') : `${n.slice(0, -1).join(', ')} ${and} ${n[n.length - 1]}`;
}

function Header({ state }: { state: WrPublicState }) {
  const t = useT(STRINGS);
  const course = courseById(state.courseId);
  return (
    <div className="flex items-center gap-3 text-2xl text-white/70">
      <Car className="size-7 text-accent" strokeWidth={1.75} />
      <span className="font-semibold">{t.title}</span>
      {state.round > 0 && state.phase !== 'setup' && state.phase !== 'gameOver' && (
        <span className="text-white/40">· {t.round(state.round, state.settings.rounds)}</span>
      )}
      {course && state.phase !== 'gameOver' && state.phase !== 'setup' && <span className="text-white/40">· {t.courses[course.id]}</span>}
    </div>
  );
}

function Preview({ vehicle, color, className = '' }: { vehicle: VehicleId; color: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = c.clientWidth;
    c.height = c.clientHeight;
    drawVehiclePreview(c.getContext('2d')!, c.width, c.height, vehicle, color);
  }, [vehicle, color]);
  return <canvas ref={ref} className={className} />;
}

function Setup({ state, lobby, player }: { state: WrPublicState; lobby: LobbyState; player: Lookup }) {
  const t = useT(STRINGS);
  const vip = lobby.players.find((p) => p.isVip);
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-8">
      <div className="flex max-w-5xl flex-col gap-3 text-center">
        <p className="animate-enter text-3xl leading-snug font-medium text-white/85 text-balance">{t.howTo}</p>
        <p className="animate-enter text-2xl text-white/55" style={{ animationDelay: '80ms' }}>{t.howPoints}</p>
      </div>
      <div className="flex max-w-[110rem] flex-wrap justify-center gap-4">
        {lobby.players.map((p, i) => {
          const v = state.vehicles[p.id] ?? VEHICLE_IDS[p.colorIdx % VEHICLE_IDS.length];
          return (
            <div key={p.id} className="animate-enter-scale flex w-60 flex-col items-center gap-1 rounded-3xl border border-white/[0.08] bg-zinc-900/85 p-3"
              style={{ animationDelay: `${i * 60}ms` }}>
              <Preview key={v} vehicle={v} color={playerColor(p.colorIdx)} className="animate-enter-scale h-32 w-full" />
              <PlayerChip player={p} />
              <div className="text-lg text-white/60">{t.vehicles[v]}</div>
            </div>
          );
        })}
      </div>
      <div key={JSON.stringify(state.settings)} className="animate-enter rounded-2xl border border-accent/25 bg-accent/[0.07] px-5 py-3 text-xl text-accent-soft">
        {t.settingsLine(state.settings.rounds)}
      </div>
      <div className="animate-breathe text-2xl text-white/55">{t.vipStarts(player(vip?.id)?.name ?? 'VIP')}</div>
    </div>
  );
}

/** The live physics world, drawn every frame. Only exists on the main TV. */
function RaceCanvas({ lobby, tvNow }: { lobby: LobbyState; tvNow: () => number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const namesRef = useRef<Record<string, string>>({});
  useEffect(() => {
    namesRef.current = Object.fromEntries(lobby.players.map((p) => [p.id, p.name]));
  }, [lobby.players]);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    let renderer: RaceRenderer | null = null;
    let world = liveWorld();
    let raf = 0;
    let last = performance.now();
    const frame = (time: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (time - last) / 1000);
      last = time;
      const w = liveWorld();
      if (!w) return;
      if (w !== world || !renderer) {
        world = w;
        renderer = new RaceRenderer(w.course);
      }
      w.advance(tvNow());
      const W = canvas.clientWidth;
      const H = canvas.clientHeight;
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      renderer.draw(ctx, W, H, w, namesRef.current, dt);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [tvNow]);
  return <canvas ref={ref} className="absolute inset-0 size-full" />;
}

function Feed({ feed, player }: { feed: FeedItem[]; player: Lookup }) {
  const t = useT(STRINGS);
  return (
    <div className="flex w-[34rem] flex-col items-end gap-2">
      {feed.slice(-5).map((f) => {
        const v = player(f.victim);
        const k = player(f.killer);
        const lines = t.feed[f.cause];
        const text = lines[f.id % lines.length](v?.name ?? '?', k?.name ?? null);
        return (
          <div key={f.id} className="animate-slide-in flex items-center gap-2.5 rounded-2xl bg-zinc-950/75 px-4 py-2 text-xl font-medium backdrop-blur">
            {k && <span className="size-3 shrink-0 rounded-full" style={{ background: playerColor(k.colorIdx) }} />}
            <Skull className="size-5 shrink-0 text-red-400" />
            <span className="size-3 shrink-0 rounded-full" style={{ background: v ? playerColor(v.colorIdx) : '#fff' }} />
            <span className="text-right">{text}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Everyone's progress along the course. */
function Track({ state, player }: { state: WrPublicState; player: Lookup }) {
  const ids = Object.keys(state.live).filter((id) => player(id));
  return (
    <div className="relative mx-auto h-14 w-[min(100%,80rem)]">
      <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-white/20" />
      <Flag className="absolute top-1/2 -right-3 size-7 -translate-y-1/2 text-white" />
      {ids.map((id) => {
        const r = state.live[id];
        const p = player(id)!;
        return (
          <div key={id} className="absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center transition-[left] duration-300 ease-linear"
            style={{ left: `${Math.min(100, r.p * 100)}%` }}>
            <div className={`grid size-9 place-items-center rounded-full border-2 border-zinc-950 text-sm font-bold text-zinc-950 ${r.s === 'dead' ? 'opacity-50' : ''}`}
              style={{ background: playerColor(p.colorIdx) }}>
              {r.place > 0 ? r.place : r.s === 'dead' ? <Skull className="size-5" /> : p.name.slice(0, 1).toUpperCase()}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Overlay({ children }: { children: ReactNode }) {
  return <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-zinc-950/70 backdrop-blur-sm">{children}</div>;
}

function RoundEnd({ state, player }: { state: WrPublicState; player: Lookup }) {
  const t = useT(STRINGS);
  const vip = Object.keys(state.scores).map((id) => player(id)).find((p) => p?.isVip);
  return (
    <Overlay>
      <div className="animate-enter-scale flex items-center gap-4 text-[2.5rem] font-semibold">
        <Flag className="size-9 text-accent" strokeWidth={1.75} /> {t.roundScores}
      </div>
      <div className="flex flex-col gap-2.5">
        {state.results.filter((r) => player(r.id)).map((r, i) => (
          <div key={r.id} className="animate-slide-in flex w-[48rem] items-center gap-4 rounded-2xl border border-white/[0.08] bg-zinc-900/90 px-5 py-2"
            style={{ animationDelay: `${200 + i * 90}ms` }}>
            <span className={`w-16 text-2xl font-semibold tabular-nums ${r.place ? 'text-white/70' : 'text-white/35'}`}>{r.place ? t.place(r.place) : t.dnf}</span>
            <PlayerChip player={player(r.id)!} size="lg" />
            <span className="ml-auto flex items-center gap-1.5 text-xl text-white/60 tabular-nums"><Skull className="size-5 text-red-400" /> {r.kills}</span>
            <span className="flex w-16 items-center gap-1.5 text-xl text-white/35 tabular-nums"><HeartCrack className="size-5" /> {r.deaths}</span>
            <span className="w-16 text-right text-2xl font-semibold text-accent tabular-nums">+{r.points}</span>
            <span className="w-20 text-right text-3xl font-semibold tabular-nums">{state.scores[r.id] ?? 0}</span>
          </div>
        ))}
      </div>
      <div className="text-xl text-white/45">{t.nextBy(vip?.name ?? 'VIP')}</div>
    </Overlay>
  );
}

function GameOver({ state, player }: { state: WrPublicState; player: Lookup }) {
  const t = useT(STRINGS);
  const winners = state.winners.map((id) => player(id));
  const ranked = Object.keys(state.scores).sort((a, b) => state.scores[b] - state.scores[a]);
  const vip = ranked.map((id) => player(id)).find((p) => p?.isVip);
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6">
      <div className="animate-enter-scale grid size-28 place-items-center rounded-full border border-accent/40 bg-accent/10 text-accent shadow-[0_0_80px_-10px_var(--color-accent)]">
        <Trophy className="size-16" strokeWidth={1.5} />
      </div>
      <div className="animate-enter text-6xl font-semibold tracking-tight">
        {winners.length === 1 ? t.gameWinner(winners[0]?.name ?? '') : t.gameWinners(names(winners, t.and))}
      </div>
      <div className="flex flex-col gap-2.5">
        {ranked.map((id, i) => {
          const p = player(id);
          if (!p) return null;
          return (
            <div key={id} className="animate-slide-in flex w-[30rem] items-center gap-4 rounded-2xl border border-white/[0.08] bg-zinc-900/85 px-5 py-2"
              style={{ animationDelay: `${300 + i * 90}ms` }}>
              <span className="w-8 text-2xl font-semibold text-white/40 tabular-nums">{i + 1}</span>
              {state.winners.includes(id) ? <Trophy className="size-6 text-accent" /> : <Medal className="size-6 text-white/30" />}
              <PlayerChip player={p} size="lg" />
              <span className="ml-auto text-3xl font-semibold tabular-nums">{state.scores[id]}</span>
            </div>
          );
        })}
      </div>
      <div className="text-xl text-white/45">{t.vipNext(vip?.name ?? 'VIP')}</div>
    </div>
  );
}

function Race({ state, lobby, player, tvNow }: { state: WrPublicState; lobby: LobbyState; player: Lookup; tvNow: () => number }) {
  const t = useT(STRINGS);
  const now = useNow(100, tvNow);
  const [hasWorld] = useState(() => !!liveWorld());
  const left = Math.max(0, Math.ceil(((state.closeAt || state.endsAt) - now) / 1000));
  const count = Math.ceil((state.startAt - now) / 1000);
  const goShown = state.phase === 'race' && now - state.startAt < 1200;
  const leader = Object.entries(state.scores).sort((a, b) => b[1] - a[1])[0];
  return (
    <div className="absolute inset-0 overflow-hidden">
      {hasWorld ? <RaceCanvas lobby={lobby} tvNow={tvNow} /> : (
        <div className="absolute inset-0 grid place-items-center bg-zinc-900 text-3xl text-white/45">{t.noWorld}</div>
      )}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-zinc-950/60 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-zinc-950/60 to-transparent" />
      <div className="absolute top-6 left-10"><Header state={state} /></div>
      <div className="absolute top-5 left-1/2 -translate-x-1/2">
        {state.phase === 'race' && (
          <div className={`flex items-center gap-2 rounded-2xl bg-zinc-950/70 px-5 py-2 text-4xl font-semibold tabular-nums ${state.closeAt ? 'text-red-400' : ''}`}>
            <Timer className="size-8" /> {state.closeAt ? t.closing(left) : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
          </div>
        )}
      </div>
      <div className="absolute top-20 right-10"><Feed feed={state.feed} player={player} /></div>
      {state.phase === 'countdown' && count > 0 && (
        <div className="absolute inset-0 grid place-items-center">
          <div key={count} className="animate-enter-scale text-[14rem] font-black text-white drop-shadow-[0_8px_30px_rgb(0_0_0/0.7)]">{count}</div>
        </div>
      )}
      {goShown && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="animate-enter-scale text-[12rem] font-black text-accent drop-shadow-[0_8px_30px_rgb(0_0_0/0.7)]">{t.go}</div>
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 flex items-center gap-6 px-10 pb-5">
        {leader && leader[1] > 0 && player(leader[0]) && (
          <div className="flex shrink-0 items-center gap-2 text-xl text-white/70"><Crown className="size-6 text-accent" /> {player(leader[0])!.name} · {leader[1]}</div>
        )}
        <div className="min-w-0 flex-1"><Track state={state} player={player} /></div>
      </div>
      {state.phase === 'roundEnd' && <RoundEnd state={state} player={player} />}
    </div>
  );
}

export default function WreckRallyTV({ state, lobby, tvNow }: TVGameProps<WrPublicState>) {
  const player: Lookup = (id) => lobby.players.find((p) => p.id === id);
  if (state.phase === 'countdown' || state.phase === 'race' || state.phase === 'roundEnd') {
    return <Race key={`${state.match}-${state.round}`} state={state} lobby={lobby} player={player} tvNow={tvNow} />;
  }
  return (
    <div className="flex h-full flex-col items-center gap-5 overflow-hidden px-12 pt-8 pb-16 text-center">
      <Header state={state} />
      {state.phase === 'setup' && <Setup state={state} lobby={lobby} player={player} />}
      {state.phase === 'gameOver' && <GameOver state={state} player={player} />}
    </div>
  );
}
