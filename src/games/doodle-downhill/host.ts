import type { GameAction } from '../../core/protocol';
import type { GameHost, GameHostContext } from '../types';
import { inkOf, simulate, FPS, type Stroke } from './physics';
import { pickLevels, type Level } from './levels';
import { isVehicle, type VehicleId } from './vehicles';
import {
  DEFAULT_SETTINGS, DRAW_OPTIONS, GRACE_MS, INTRO_MS, MIN_PLAYERS, ROUND_OPTIONS, cleanStrokes, isReaction, runLength, scoreRun, styleOf,
  type DdAction, type DdPrivateState, type DdPublicState, type Phase, type PublicRun, type Settings,
} from './rules';

export class DoodleDownhillHost implements GameHost {
  phase: Phase = 'setup';
  settings: Settings = { ...DEFAULT_SETTINGS };
  round = 0;
  levels: Level[] = [];
  drawEndsAt = 0;
  drawing: string[] = [];
  tracks: Record<string, Stroke[]> = {};
  vehicles: Record<string, VehicleId> = {};
  match = 0;
  runs: PublicRun[] = [];
  runIndex = 0;
  runStartsAt = 0;
  scores: Record<string, number> = {};
  roundScores: Record<string, number> = {};
  winners: string[] = [];
  private lastTick = 0;
  private timer: ReturnType<typeof setInterval>;
  private ctx: GameHostContext;

  constructor(ctx: GameHostContext) {
    this.ctx = ctx;
    this.timer = setInterval(() => this.tick(), 200);
  }

  dispose(): void {
    clearInterval(this.timer);
  }

  get level(): Level | null {
    return this.levels[this.round - 1] ?? null;
  }

  // ---------- state ----------

  getPublicState(): DdPublicState {
    return {
      phase: this.phase,
      settings: { ...this.settings },
      match: this.match,
      round: this.round,
      levelId: this.level?.id ?? null,
      drawEndsAt: this.drawEndsAt,
      drawing: [...this.drawing],
      submitted: Object.keys(this.tracks),
      runs: this.runs,
      runIndex: this.runIndex,
      runStartsAt: this.runStartsAt,
      scores: { ...this.scores },
      roundScores: { ...this.roundScores },
      winners: [...this.winners],
    };
  }

  getPrivateState(playerId: string): DdPrivateState | null {
    if (this.phase !== 'drawing') return null;
    return { submitted: this.tracks[playerId] ?? null };
  }

  // ---------- helpers ----------

  private player(id: string) {
    return this.ctx.players().find((p) => p.id === id);
  }

  private startRound(): void {
    this.round++;
    this.drawing = this.ctx.players().map((p) => p.id);
    this.tracks = {};
    this.vehicles = {};
    this.runs = [];
    this.runIndex = 0;
    this.roundScores = {};
    this.drawEndsAt = this.ctx.now() + this.settings.drawSeconds * 1000;
    this.phase = 'drawing';
    this.ctx.sound('start');
  }

  /** Everyone still here has handed in (and at least one track exists). */
  private allIn(): boolean {
    const ids = Object.keys(this.tracks);
    return ids.length > 0 && this.drawing.every((id) => this.tracks[id] || !this.player(id)?.connected);
  }

  private toShowcase(): void {
    const level = this.level;
    if (!level) return;
    const order = this.ctx.players().map((p) => p.id);
    // Empty tracks have nothing to show; the leaders go last for suspense.
    this.runs = this.drawing
      .filter((id) => this.tracks[id]?.length)
      .sort((a, b) => (this.scores[a] ?? 0) - (this.scores[b] ?? 0) || order.indexOf(a) - order.indexOf(b))
      .map((playerId) => {
        const strokes = this.tracks[playerId];
        const vehicle = this.vehicles[playerId] ?? 'classic';
        const result = simulate(level, strokes, vehicle);
        const ink = Math.round(inkOf(strokes));
        return { playerId, strokes, result, ink, score: scoreRun(level, result, ink), ms: Math.round((result.frames * 1000) / FPS), vehicle, votes: {} };
      });
    this.roundScores = Object.fromEntries(this.drawing.map((id) => [id, 0]));
    this.runIndex = 0;
    this.runStartsAt = this.ctx.now();
    this.phase = 'showcase';
    if (this.runs.length === 0) this.endRound();
    else this.ctx.sound('select');
  }

  /** Adds the current run's points and moves on to the next run. */
  private finishRun(): void {
    const run = this.runs[this.runIndex];
    if (run && run.playerId in this.scores) {
      const total = run.score.total + styleOf(run);
      this.scores[run.playerId] += total;
      this.roundScores[run.playerId] = total;
    }
    this.runIndex++;
    this.runStartsAt = this.ctx.now();
    if (this.runIndex >= this.runs.length) this.endRound();
  }

  private endRound(): void {
    this.phase = 'roundEnd';
    this.ctx.sound('fanfare');
  }

  /** Called every 200 ms: the drawing clock and the showcase schedule. */
  tick(): void {
    const now = this.ctx.now();
    if (this.phase === 'drawing') {
      const left = Math.ceil((this.drawEndsAt - now) / 1000);
      if (left !== this.lastTick && left > 0 && left <= 5) this.ctx.sound('tick');
      this.lastTick = left;
      if (now >= this.drawEndsAt + GRACE_MS) {
        this.toShowcase();
        this.ctx.update();
      }
    } else if (this.phase === 'showcase') {
      const run = this.runs[this.runIndex];
      if (run && now >= this.runStartsAt + runLength(run)) {
        this.finishRun();
        this.ctx.update();
      }
    }
  }

  // ---------- actions ----------

  handleAction(playerId: string, raw: GameAction): void {
    const action = raw as DdAction;
    const vip = !!this.player(playerId)?.isVip;
    let changed = false;

    switch (action.type) {
      case 'SET_SETTINGS': {
        const s = action.settings;
        if (this.phase !== 'setup' || !vip || !s || typeof s !== 'object') break;
        if (typeof s.rounds === 'number' && ROUND_OPTIONS.includes(s.rounds)) this.settings.rounds = s.rounds;
        if (typeof s.drawSeconds === 'number' && DRAW_OPTIONS.includes(s.drawSeconds)) this.settings.drawSeconds = s.drawSeconds;
        changed = true;
        break;
      }
      case 'BEGIN':
        if (this.phase !== 'setup' || !vip || this.ctx.players().length < MIN_PLAYERS) break;
        this.levels = pickLevels(this.settings.rounds);
        this.match = this.ctx.now();
        this.scores = Object.fromEntries(this.ctx.players().map((p) => [p.id, 0]));
        this.winners = [];
        this.round = 0;
        this.startRound();
        changed = true;
        break;
      case 'SUBMIT': {
        const level = this.level;
        if (this.phase !== 'drawing' || !level || !this.drawing.includes(playerId)) break;
        if (this.ctx.now() > this.drawEndsAt + GRACE_MS) break;
        const strokes = cleanStrokes(action.strokes, level.ink);
        if (!strokes) break;
        this.tracks[playerId] = strokes;
        this.vehicles[playerId] = isVehicle(action.vehicle) ? action.vehicle : 'classic';
        this.ctx.sound('select');
        if (this.allIn()) this.toShowcase();
        changed = true;
        break;
      }
      case 'UNSUBMIT':
        if (this.phase !== 'drawing' || !this.tracks[playerId] || this.ctx.now() >= this.drawEndsAt) break;
        delete this.tracks[playerId];
        changed = true;
        break;
      case 'HURRY':
        if (this.phase !== 'drawing' || !vip || Object.keys(this.tracks).length === 0) break;
        this.toShowcase();
        changed = true;
        break;
      case 'REACT': {
        const run = this.runs[this.runIndex];
        // Once per run, not for your own, and only after the run has started.
        if (this.phase !== 'showcase' || !run || run.playerId === playerId || playerId in run.votes) break;
        if (!isReaction(action.reaction) || this.ctx.now() < this.runStartsAt + INTRO_MS) break;
        run.votes = { ...run.votes, [playerId]: action.reaction };
        this.ctx.sound('react');
        changed = true;
        break;
      }
      case 'SKIP':
        if (this.phase !== 'showcase' || !vip) break;
        this.finishRun();
        changed = true;
        break;
      case 'NEXT_ROUND': {
        if (this.phase !== 'roundEnd' || !vip) break;
        if (this.round >= this.levels.length) {
          const best = Math.max(0, ...Object.values(this.scores));
          this.winners = Object.keys(this.scores).filter((id) => this.scores[id] === best);
          this.phase = 'gameOver';
          this.ctx.sound('win');
        } else this.startRound();
        changed = true;
        break;
      }
      case 'PLAY_AGAIN':
        if (this.phase !== 'gameOver' || !vip) break;
        this.phase = 'setup';
        this.round = 0;
        this.levels = [];
        this.runs = [];
        this.tracks = {};
        this.scores = {};
        this.roundScores = {};
        this.winners = [];
        changed = true;
        break;
    }
    if (changed) this.ctx.update();
  }

  onPlayersChanged(): void {
    if (this.phase === 'setup') return;
    const ids = new Set(this.ctx.players().map((p) => p.id));
    for (const id of Object.keys(this.scores)) if (!ids.has(id)) delete this.scores[id];
    for (const id of Object.keys(this.tracks)) if (!ids.has(id)) delete this.tracks[id];
    this.drawing = this.drawing.filter((id) => ids.has(id));
    for (const id of ids) {
      if (id in this.scores) continue;
      this.scores[id] = 0;
      // Newcomers draw along if the round is still on.
      if (this.phase === 'drawing' && this.ctx.now() < this.drawEndsAt) this.drawing.push(id);
    }
    if (this.phase === 'drawing' && this.allIn()) this.toShowcase();
  }
}

export function createHost(ctx: GameHostContext): GameHost {
  return new DoodleDownhillHost(ctx);
}
