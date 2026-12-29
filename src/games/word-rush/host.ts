import type { GameAction } from '../../core/protocol';
import { shuffle } from '../../core/ids';
import type { GameHost, GameHostContext } from '../types';
import {
  DEFAULT_SETTINGS, ROUND_SECONDS_OPTIONS, SKIP_PENALTY_OPTIONS, TARGET_SCORE_OPTIONS,
  canBegin, maxTeamsFor, wordDelta,
  type WrAction, type WrPrivateState, type WrPublicState, type Phase, type Settings, type TeamState, type TurnEntry,
} from './rules';

interface Team extends TeamState {
  nextGiver: number;
}

export class WordRushHost implements GameHost {
  phase: Phase = 'setup';
  settings: Settings = { ...DEFAULT_SETTINGS };
  teams: Team[] = [];
  currentTeam = 0;
  giverId: string | null = null;
  turnEndsAt = 0;
  turn: TurnEntry[] = [];
  currentWord: string | null = null;
  winners: number[] = [];
  private turnStartScore = 0;
  private turnHadTimeout = false;
  private deck: string[] = [];
  private eventSeq = 0;
  private lastEvent: WrPublicState['lastEvent'] = null;
  private lastTickSecond = -1;
  private timer: ReturnType<typeof setInterval>;

  constructor(
    private ctx: GameHostContext,
    private words: readonly string[],
    private random: () => number = Math.random,
  ) {
    const count = this.ctx.players().length >= 4 ? 2 : 1;
    this.makeTeams(count);
    this.timer = setInterval(() => this.tick(), 200);
  }

  dispose(): void {
    clearInterval(this.timer);
  }

  // ---------- state ----------

  getPublicState(): WrPublicState {
    return {
      phase: this.phase,
      settings: { ...this.settings },
      teams: this.teams.map((t) => ({ playerIds: [...t.playerIds], score: t.score })),
      currentTeam: this.currentTeam,
      giverId: this.giverId,
      turnEndsAt: this.turnEndsAt,
      correctCount: this.turn.filter((e) => e.result === 'CORRECT').length,
      skipCount: this.turn.filter((e) => e.result === 'SKIP').length,
      lastEvent: this.lastEvent,
      words: this.turn.map((e) => ({ ...e })),
      winners: [...this.winners],
    };
  }

  getPrivateState(playerId: string): WrPrivateState | null {
    if (this.phase === 'playing' && playerId === this.giverId && this.currentWord && this.ctx.now() < this.turnEndsAt) {
      return { word: this.currentWord };
    }
    return null;
  }

  // ---------- players & teams ----------

  private makeTeams(count: number): void {
    const ids = shuffle(this.ctx.players().map((p) => p.id), this.random);
    this.teams = Array.from({ length: count }, () => ({ playerIds: [], score: 0, nextGiver: 0 }));
    ids.forEach((id, i) => this.teams[i % count].playerIds.push(id));
  }

  onPlayersChanged(): void {
    const ids = new Set(this.ctx.players().map((p) => p.id));
    for (const t of this.teams) t.playerIds = t.playerIds.filter((id) => ids.has(id));
    for (const id of ids) {
      if (this.teams.some((t) => t.playerIds.includes(id))) continue;
      const smallest = this.teams.reduce((a, b) => (b.playerIds.length < a.playerIds.length ? b : a));
      smallest.playerIds.push(id);
    }
    // The clue-giver left the room: pick someone else, or end the running turn.
    if (this.giverId && !ids.has(this.giverId)) {
      if (this.phase === 'turnIntro') this.beginIntro();
      else if (this.phase === 'playing') this.endTurn();
    }
  }

  private isConnected(id: string): boolean {
    return !!this.ctx.players().find((p) => p.id === id)?.connected;
  }

  private isVip(id: string): boolean {
    return !!this.ctx.players().find((p) => p.id === id)?.isVip;
  }

  /**
   * Hands the turn to the next player in the team. A brief network drop doesn't cost anyone
   * their turn; only an explicit "switch describer" (`skipOffline`) skips disconnected players.
   */
  private pickGiver(skipOffline: boolean): void {
    const team = this.teams[this.currentTeam];
    const n = team.playerIds.length;
    this.giverId = null;
    if (n === 0) return;
    for (let i = 0; i < n; i++) {
      const idx = (team.nextGiver + i) % n;
      if (!skipOffline || this.isConnected(team.playerIds[idx])) {
        this.giverId = team.playerIds[idx];
        team.nextGiver = (idx + 1) % n;
        return;
      }
    }
    // Everyone is offline: take the next in line anyway.
    const idx = team.nextGiver % n;
    this.giverId = team.playerIds[idx];
    team.nextGiver = (idx + 1) % n;
  }

  private drawWord(): string {
    if (this.deck.length === 0) this.deck = shuffle(this.words, this.random);
    return this.deck.pop()!;
  }

  // ---------- actions ----------

  handleAction(playerId: string, raw: GameAction): void {
    const action = raw as WrAction;
    const vip = this.isVip(playerId);
    const giver = playerId === this.giverId;
    let changed = false;

    switch (action.type) {
      case 'JOIN_TEAM': {
        const target = Number.isInteger(action.team) ? this.teams[action.team] : undefined;
        if (this.phase !== 'setup' || !target || target.playerIds.includes(playerId)) break;
        for (const t of this.teams) t.playerIds = t.playerIds.filter((id) => id !== playerId);
        target.playerIds.push(playerId);
        changed = true;
        break;
      }
      case 'SET_TEAM_COUNT': {
        const count = Number(action.count);
        if (this.phase !== 'setup' || !vip || !Number.isInteger(count) || count < 1 || count > maxTeamsFor(this.ctx.players().length)) break;
        this.makeTeams(count);
        changed = true;
        break;
      }
      case 'SHUFFLE_TEAMS':
        if (this.phase !== 'setup' || !vip) break;
        this.makeTeams(this.teams.length);
        changed = true;
        break;
      case 'SET_SETTINGS': {
        if (this.phase !== 'setup' || !vip || !action.settings || typeof action.settings !== 'object') break;
        const s = action.settings;
        if (s.roundSeconds !== undefined && ROUND_SECONDS_OPTIONS.includes(s.roundSeconds)) this.settings.roundSeconds = s.roundSeconds;
        if (s.targetScore !== undefined && TARGET_SCORE_OPTIONS.includes(s.targetScore)) this.settings.targetScore = s.targetScore;
        if (s.skipPenalty !== undefined && SKIP_PENALTY_OPTIONS.includes(s.skipPenalty)) this.settings.skipPenalty = s.skipPenalty;
        changed = true;
        break;
      }
      case 'BEGIN':
        if (this.phase !== 'setup' || !vip || !canBegin(this.teams)) break;
        for (const t of this.teams) {
          t.score = 0;
          t.nextGiver = 0;
        }
        this.winners = [];
        this.currentTeam = 0;
        this.beginIntro();
        this.ctx.sound('start');
        changed = true;
        break;
      case 'NEXT_GIVER':
        if (this.phase !== 'turnIntro' || !(vip || giver)) break;
        this.pickGiver(true);
        changed = true;
        break;
      case 'START_TURN':
        if (this.phase !== 'turnIntro' || !giver) break;
        this.phase = 'playing';
        this.turn = [];
        this.lastEvent = null;
        this.lastTickSecond = -1;
        this.turnStartScore = this.teams[this.currentTeam].score;
        this.turnEndsAt = this.ctx.now() + this.settings.roundSeconds * 1000;
        this.currentWord = this.drawWord();
        this.ctx.sound('start');
        changed = true;
        break;
      case 'WORD_RESULT': {
        if (this.phase !== 'playing' || !giver || !this.currentWord) break;
        if (this.ctx.now() >= this.turnEndsAt) break; // input locks the instant time is up
        const result = action.result === 'CORRECT' ? 'CORRECT' : 'SKIP';
        this.turn.push({ word: this.currentWord, result });
        this.recomputeScore();
        this.lastEvent = { seq: ++this.eventSeq, result };
        this.currentWord = this.drawWord();
        this.ctx.sound(result === 'CORRECT' ? 'correct' : 'skip');
        changed = true;
        break;
      }
      case 'TOGGLE_RESULT': {
        // Lets the clue-giver fix a mis-tap, or credit a word guessed right at the buzzer.
        const entry = Number.isInteger(action.index) ? this.turn[action.index] : undefined;
        if (this.phase !== 'turnSummary' || !(vip || giver) || !entry) break;
        const wasTimeout = action.index === this.turn.length - 1 && this.turnHadTimeout;
        entry.result = entry.result === 'CORRECT' ? (wasTimeout ? 'TIMEOUT' : 'SKIP') : 'CORRECT';
        this.recomputeScore();
        changed = true;
        break;
      }
      case 'NEXT_TURN':
        if (this.phase !== 'turnSummary' || !(vip || giver)) break;
        this.advance();
        changed = true;
        break;
      case 'PLAY_AGAIN':
        if (this.phase !== 'gameOver' || !vip) break;
        this.phase = 'setup';
        for (const t of this.teams) t.score = 0;
        this.winners = [];
        this.turn = [];
        changed = true;
        break;
    }
    if (changed) this.ctx.update();
  }

  private beginIntro(): void {
    this.phase = 'turnIntro';
    this.turn = [];
    this.currentWord = null;
    // Skip teams that have emptied out because players left.
    for (let i = 0; i < this.teams.length && this.teams[this.currentTeam].playerIds.length === 0; i++) {
      this.currentTeam = (this.currentTeam + 1) % this.teams.length;
    }
    this.pickGiver(false);
  }

  private recomputeScore(): void {
    const delta = this.turn.reduce((sum, e) => sum + wordDelta(e.result, this.settings), 0);
    this.teams[this.currentTeam].score = this.turnStartScore + delta;
  }

  /** Called every 200 ms: ticks the last 5 seconds and ends the turn on time. */
  tick(): void {
    if (this.phase !== 'playing') return;
    const remaining = this.turnEndsAt - this.ctx.now();
    if (remaining <= 0) {
      this.endTurn();
      return;
    }
    const sec = Math.ceil(remaining / 1000);
    if (sec <= 5 && sec !== this.lastTickSecond) {
      this.lastTickSecond = sec;
      this.ctx.sound('tick');
    }
  }

  private endTurn(): void {
    this.turnHadTimeout = !!this.currentWord;
    if (this.currentWord) this.turn.push({ word: this.currentWord, result: 'TIMEOUT' });
    this.currentWord = null;
    this.phase = 'turnSummary';
    this.ctx.sound('end');
    this.ctx.update();
  }

  /** Winner is decided only after every team has had the same number of turns. Ties play on. */
  private advance(): void {
    const roundComplete = this.currentTeam === this.teams.length - 1;
    if (roundComplete) {
      const best = Math.max(...this.teams.map((t) => t.score));
      if (best >= this.settings.targetScore) {
        const leaders = this.teams.flatMap((t, i) => (t.score === best ? [i] : []));
        if (leaders.length === 1 || this.teams.length === 1) {
          this.winners = leaders;
          this.phase = 'gameOver';
          this.ctx.sound('win');
          return;
        }
      }
    }
    this.currentTeam = (this.currentTeam + 1) % this.teams.length;
    this.beginIntro();
  }
}

export function createHost(ctx: GameHostContext, words: readonly string[]): GameHost {
  return new WordRushHost(ctx, words);
}
