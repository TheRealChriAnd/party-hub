import type { GameAction } from '../../core/protocol';
import { playerColor } from '../../core/colors';
import type { GameHost, GameHostContext } from '../types';
import { courseById, pickCourses, type Course } from './courses';
import { setLiveWorld } from './live';
import {
  CLOSE_MS, COUNTDOWN_MS, DEFAULT_ROUNDS, MIN_PLAYERS, RACE_MS, ROUND_OPTIONS, axis, score,
  type FeedItem, type LiveRacer, type Phase, type Result, type Settings, type WrAction, type WrPublicState,
} from './rules';
import { isVehicle, VEHICLE_IDS, type VehicleId } from './vehicles';
import { RaceWorld } from './world';

const FEED_MAX = 6;
/** How often the public race summary may be re-broadcast. */
const LIVE_MS = 350;

export class WreckRallyHost implements GameHost {
  phase: Phase = 'setup';
  settings: Settings = { rounds: DEFAULT_ROUNDS };
  round = 0;
  courses: string[] = [];
  match = 0;
  vehicles: Record<string, VehicleId> = {};
  startAt = 0;
  endsAt = 0;
  closeAt = 0;
  live: Record<string, LiveRacer> = {};
  feed: FeedItem[] = [];
  results: Result[] = [];
  scores: Record<string, number> = {};
  winners: string[] = [];
  world: RaceWorld | null = null;
  private feedId = 0;
  private liveKey = '';
  private liveAt = 0;
  private lastTick = 0;
  private timer: ReturnType<typeof setInterval>;
  private ctx: GameHostContext;

  constructor(ctx: GameHostContext) {
    this.ctx = ctx;
    this.timer = setInterval(() => this.tick(), 100);
  }

  dispose(): void {
    clearInterval(this.timer);
    this.dropWorld();
  }

  get course(): Course | null {
    return courseById(this.courses[this.round - 1]) ?? null;
  }

  // ---------- state ----------

  getPublicState(): WrPublicState {
    return {
      phase: this.phase,
      settings: { ...this.settings },
      match: this.match,
      round: this.round,
      courseId: this.course?.id ?? null,
      vehicles: { ...this.vehicles },
      startAt: this.startAt,
      endsAt: this.endsAt,
      closeAt: this.closeAt,
      live: this.live,
      feed: this.feed,
      results: this.results,
      scores: { ...this.scores },
      winners: [...this.winners],
    };
  }

  getPrivateState(): null {
    return null;
  }

  // ---------- helpers ----------

  private player(id: string) {
    return this.ctx.players().find((p) => p.id === id);
  }

  private vehicleOf(id: string): VehicleId {
    const v = this.vehicles[id];
    if (v) return v;
    const p = this.player(id);
    const pick = VEHICLE_IDS[(p?.colorIdx ?? 0) % VEHICLE_IDS.length];
    this.vehicles[id] = pick;
    return pick;
  }

  private dropWorld(): void {
    this.world?.dispose();
    this.world = null;
    setLiveWorld(null);
  }

  private startRound(): void {
    const course = courseById(this.courses[this.round]);
    if (!course) return;
    this.round++;
    this.dropWorld();
    const order = this.ctx.players().map((p) => p.id);
    // The trailing players start at the front.
    const riders = this.ctx.players()
      .filter((p) => p.connected)
      .sort((a, b) => (this.scores[a.id] ?? 0) - (this.scores[b.id] ?? 0) || order.indexOf(a.id) - order.indexOf(b.id));
    this.world = new RaceWorld(course, riders.map((p) => ({ id: p.id, color: playerColor(p.colorIdx), vehicle: this.vehicleOf(p.id) })));
    setLiveWorld(this.world);
    const now = this.ctx.now();
    this.startAt = now + COUNTDOWN_MS;
    this.endsAt = this.startAt + RACE_MS;
    this.closeAt = 0;
    this.world.goAt = this.startAt;
    this.world.advance(now);
    this.feed = [];
    this.results = [];
    this.live = {};
    this.liveKey = '';
    this.refreshLive(true);
    this.phase = 'countdown';
    this.ctx.sound('start');
  }

  /** Rebuilds the public race summary; returns whether it changed. */
  private refreshLive(force = false): boolean {
    const w = this.world;
    if (!w) return false;
    const live: Record<string, LiveRacer> = {};
    for (const r of w.racers) {
      if (!r.active && r.status !== 'done') continue;
      live[r.id] = { p: Math.round(r.progress * 100) / 100, s: r.status, place: r.place, deaths: r.deaths, kills: r.kills };
    }
    const key = JSON.stringify(live);
    if (key === this.liveKey && !force) return false;
    this.liveKey = key;
    this.live = live;
    return true;
  }

  private endRace(): void {
    const w = this.world;
    if (!w) return;
    w.paused = true;
    this.refreshLive(true);
    const rows = w.racers.filter((r) => r.id in this.scores);
    rows.sort((a, b) => (a.place || 99) - (b.place || 99) || b.progress - a.progress);
    this.results = rows.map((r) => ({ id: r.id, place: r.place, points: score(r.place, r.kills), kills: r.kills, deaths: r.deaths }));
    for (const res of this.results) this.scores[res.id] = (this.scores[res.id] ?? 0) + res.points;
    this.phase = 'roundEnd';
    this.ctx.sound('fanfare');
  }

  /** Everyone still connected has crossed the line. */
  private allDone(): boolean {
    const w = this.world;
    if (!w) return true;
    const riding = w.racers.filter((r) => r.active && this.player(r.id)?.connected);
    return riding.length > 0 && riding.every((r) => r.status === 'done');
  }

  /** Called every 100 ms: runs physics when the TV view doesn't, and drives the race clock. */
  tick(): void {
    const now = this.ctx.now();
    const w = this.world;
    if (!w || (this.phase !== 'countdown' && this.phase !== 'race')) return;
    w.advance(now);
    let changed = false;
    if (this.phase === 'countdown') {
      const left = Math.ceil((this.startAt - now) / 1000);
      if (left !== this.lastTick && left > 0 && left <= 3) this.ctx.sound('tick');
      this.lastTick = left;
      if (now >= this.startAt) {
        this.phase = 'race';
        this.ctx.sound('whoosh');
        changed = true;
      }
    }
    for (const d of w.deaths.splice(0)) {
      this.feed = [...this.feed, { id: ++this.feedId, victim: d.victim, killer: d.killer, cause: d.cause }].slice(-FEED_MAX);
      changed = true;
    }
    if (w.finishes.splice(0).length && !this.closeAt) {
      this.closeAt = Math.min(this.endsAt, now + CLOSE_MS);
      changed = true;
    }
    if (this.phase === 'race' && (this.allDone() || now >= this.endsAt || (this.closeAt && now >= this.closeAt))) {
      this.endRace();
      changed = true;
    }
    if (changed || now - this.liveAt >= LIVE_MS) {
      if (this.refreshLive() || changed) {
        this.liveAt = now;
        this.ctx.update();
      }
    }
  }

  // ---------- actions ----------

  handleAction(playerId: string, raw: GameAction): void {
    const action = raw as WrAction;
    const vip = !!this.player(playerId)?.isVip;
    const w = this.world;
    let changed = false;

    switch (action.type) {
      case 'SET_SETTINGS': {
        const s = action.settings;
        if (this.phase !== 'setup' || !vip || !s || typeof s !== 'object') break;
        if (typeof s.rounds === 'number' && (ROUND_OPTIONS as readonly number[]).includes(s.rounds)) this.settings.rounds = s.rounds;
        changed = true;
        break;
      }
      case 'PICK_VEHICLE':
        if ((this.phase !== 'setup' && this.phase !== 'roundEnd') || !isVehicle(action.vehicle)) break;
        this.vehicles[playerId] = action.vehicle;
        changed = true;
        break;
      case 'BEGIN':
        if (this.phase !== 'setup' || !vip || this.ctx.players().filter((p) => p.connected).length < MIN_PLAYERS) break;
        this.courses = pickCourses(this.settings.rounds);
        this.match = this.ctx.now();
        this.scores = Object.fromEntries(this.ctx.players().map((p) => [p.id, 0]));
        for (const p of this.ctx.players()) this.vehicleOf(p.id);
        this.winners = [];
        this.round = 0;
        this.startRound();
        changed = true;
        break;
      case 'INPUT':
        if (!w || (this.phase !== 'race' && this.phase !== 'countdown')) break;
        w.setInput(playerId, axis(action.gas), axis(action.lean));
        break;
      case 'SPECIAL':
        if (!w || this.phase !== 'race') break;
        w.special(playerId);
        break;
      case 'EJECT':
        if (!w || this.phase !== 'race') break;
        w.eject(playerId);
        break;
      case 'RESPAWN':
        if (!w || this.phase !== 'race') break;
        w.respawnSoon(playerId);
        break;
      case 'END_RACE':
        if (this.phase !== 'race' || !vip) break;
        this.endRace();
        changed = true;
        break;
      case 'NEXT_ROUND':
        if (this.phase !== 'roundEnd' || !vip) break;
        if (this.round >= this.courses.length) {
          this.dropWorld();
          const best = Math.max(0, ...Object.values(this.scores));
          this.winners = Object.keys(this.scores).filter((id) => this.scores[id] === best);
          this.phase = 'gameOver';
          this.ctx.sound('win');
        } else this.startRound();
        changed = true;
        break;
      case 'PLAY_AGAIN':
        if (this.phase !== 'gameOver' || !vip) break;
        this.dropWorld();
        this.phase = 'setup';
        this.round = 0;
        this.courses = [];
        this.live = {};
        this.feed = [];
        this.results = [];
        this.scores = {};
        this.winners = [];
        changed = true;
        break;
    }
    if (changed) this.ctx.update();
  }

  onPlayersChanged(): void {
    const players = this.ctx.players();
    const ids = new Set(players.map((p) => p.id));
    for (const id of Object.keys(this.vehicles)) if (!ids.has(id)) delete this.vehicles[id];
    if (this.phase === 'setup') return;
    for (const id of Object.keys(this.scores)) if (!ids.has(id)) delete this.scores[id];
    for (const p of players) if (!(p.id in this.scores)) this.scores[p.id] = 0;
    const w = this.world;
    if (w && (this.phase === 'countdown' || this.phase === 'race')) {
      for (const r of w.racers) if (r.active && !this.player(r.id)?.connected) w.remove(r.id);
      for (const p of players) {
        if (!p.connected) continue;
        const r = w.racer(p.id);
        if (!r || !r.active) w.join({ id: p.id, color: playerColor(p.colorIdx), vehicle: this.vehicleOf(p.id) });
      }
      this.refreshLive();
      if (this.phase === 'race' && this.allDone()) this.endRace();
    }
  }
}

export function createHost(ctx: GameHostContext): GameHost {
  return new WreckRallyHost(ctx);
}
