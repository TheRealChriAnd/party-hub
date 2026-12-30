import type { GameAction } from '../../core/protocol';
import { shuffle } from '../../core/ids';
import type { GameHost, GameHostContext } from '../types';
import {
  BLANK_EVERY, DEFAULT_SETTINGS, HAND_SIZE, MAX_BLANK_LENGTH, MIN_PLAYERS, TARGET_SCORE_OPTIONS, toQuestion,
  type Card, type CardSet, type CcAction, type CcPrivateState, type CcPublicState, type Phase, type Question, type Settings, type Submission,
} from './rules';

interface Played {
  id: string;
  playerId: string;
  cards: Card[];
  answers: string[];
}

const cleanText = (s: unknown) =>
  typeof s === 'string' ? s.replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, MAX_BLANK_LENGTH) : '';

export class CheekyCardsHost implements GameHost {
  phase: Phase = 'setup';
  settings: Settings = { ...DEFAULT_SETTINGS };
  round = 0;
  question: Question | null = null;
  judgeId: string | null = null;
  scores: Record<string, number> = {};
  hands: Record<string, Card[]> = {};
  playing: string[] = [];
  played: Played[] = [];
  votes: Record<string, string> = {};
  revealed = 0;
  roundWinners: string[] = [];
  winningIds: string[] = [];
  winners: string[] = [];
  private seq = 0;
  private cards: Card[] = [];
  private drawPile: Card[] = [];
  private discard: Card[] = [];
  private questions: string[] = [];
  private questionPile: string[] = [];
  private judgeTurn = -1;
  private subSeq = 0;

  constructor(
    private ctx: GameHostContext,
    private set: CardSet,
    private random: () => number = Math.random,
  ) {}

  dispose(): void {}

  // ---------- state ----------

  getPublicState(): CcPublicState {
    const showSubs = this.phase === 'judging' || this.phase === 'result' || this.phase === 'gameOver';
    const reveal = this.phase === 'result' || this.phase === 'gameOver';
    const tally: Record<string, number> = {};
    if (reveal) for (const id of Object.values(this.votes)) tally[id] = (tally[id] ?? 0) + 1;
    return {
      phase: this.phase,
      settings: { ...this.settings },
      round: this.round,
      question: this.question,
      judgeId: this.judgeId,
      scores: { ...this.scores },
      playing: [...this.playing],
      submitted: this.played.map((p) => p.playerId),
      voted: Object.keys(this.votes),
      submissions: showSubs ? this.played.map((p): Submission => ({ id: p.id, answers: [...p.answers] })) : [],
      revealed: this.revealed,
      authors: reveal ? Object.fromEntries(this.played.map((p) => [p.id, p.playerId])) : {},
      votes: tally,
      roundWinners: reveal ? [...this.roundWinners] : [],
      winningIds: reveal ? [...this.winningIds] : [],
      winners: [...this.winners],
      seq: this.seq,
    };
  }

  getPrivateState(playerId: string): CcPrivateState | null {
    if (this.phase === 'setup') return null;
    return {
      hand: (this.hands[playerId] ?? []).map((c) => ({ ...c })),
      mine: this.played.find((p) => p.playerId === playerId)?.id ?? null,
      myVote: this.votes[playerId] ?? null,
    };
  }

  // ---------- helpers ----------

  private player(id: string) {
    return this.ctx.players().find((p) => p.id === id);
  }

  private connected(id: string): boolean {
    return !!this.player(id)?.connected;
  }

  private buildDecks(): void {
    const decks = this.settings.adult ? [this.set.family, this.set.adult] : [this.set.family];
    const answers = [...new Set(decks.flatMap((d) => d.answers))];
    let id = 0;
    this.cards = answers.map((text) => ({ id: id++, text }));
    if (this.settings.blanks) {
      for (let i = 0; i < Math.max(4, Math.round(answers.length / BLANK_EVERY)); i++) this.cards.push({ id: id++, text: '', blank: true });
    }
    this.drawPile = shuffle(this.cards, this.random);
    this.discard = [];
    this.questions = [...new Set(decks.flatMap((d) => d.questions))];
    this.questionPile = [];
  }

  private draw(): Card | undefined {
    if (this.drawPile.length === 0) {
      this.drawPile = shuffle(this.discard, this.random);
      this.discard = [];
    }
    return this.drawPile.pop();
  }

  private fill(playerId: string): void {
    const hand = (this.hands[playerId] ??= []);
    while (hand.length < HAND_SIZE) {
      const c = this.draw();
      if (!c) break;
      hand.push(c);
    }
  }

  private nextQuestion(): Question {
    if (this.questionPile.length === 0) this.questionPile = shuffle(this.questions, this.random);
    return toQuestion(this.questionPile.pop() ?? '_');
  }

  // ---------- rounds ----------

  private startRound(): void {
    const ids = this.ctx.players().map((p) => p.id);
    this.round++;
    this.judgeId = null;
    if (this.settings.mode === 'judge') {
      // The next connected player in join order judges.
      for (let i = 1; i <= ids.length; i++) {
        const idx = (this.judgeTurn + i) % ids.length;
        if (this.connected(ids[idx]) || i === ids.length) {
          this.judgeTurn = idx;
          this.judgeId = ids[idx];
          break;
        }
      }
    }
    for (const id of ids) this.fill(id);
    this.playing = ids.filter((id) => id !== this.judgeId);
    this.played = [];
    this.votes = {};
    this.revealed = 0;
    this.roundWinners = [];
    this.winningIds = [];
    this.question = this.nextQuestion();
    this.phase = 'picking';
  }

  /** The judge left mid-round: everyone gets their cards back and a new round starts. */
  private restartRound(): void {
    for (const p of this.played) this.hands[p.playerId]?.push(...p.cards);
    this.played = [];
    this.round--;
    this.startRound();
  }

  private waitingFor(): string[] {
    return this.playing.filter((id) => this.connected(id) && !this.played.some((p) => p.playerId === id));
  }

  private voters(): string[] {
    return this.ctx.players().filter((p) => p.connected).map((p) => p.id);
  }

  private checkProgress(): void {
    if (this.phase === 'picking' && this.played.length >= 2 && this.waitingFor().length === 0) this.toJudging();
    else if (this.phase === 'judging' && this.settings.mode === 'vote' && this.voters().every((id) => this.votes[id] || !this.canVote(id))) this.finishVote();
  }

  private canVote(id: string): boolean {
    return this.played.some((p) => p.playerId !== id);
  }

  private toJudging(): void {
    this.played = shuffle(this.played, this.random);
    this.phase = 'judging';
    this.revealed = this.settings.mode === 'vote' ? this.played.length : 0;
    this.seq++;
    this.ctx.sound('select');
  }

  private finishVote(): void {
    const tally: Record<string, number> = {};
    for (const id of Object.values(this.votes)) tally[id] = (tally[id] ?? 0) + 1;
    const best = Math.max(0, ...Object.values(tally));
    this.winningIds = best > 0 ? this.played.filter((p) => tally[p.id] === best).map((p) => p.id) : [];
    this.award();
  }

  private award(): void {
    this.roundWinners = [];
    for (const id of this.winningIds) {
      const author = this.played.find((p) => p.id === id)?.playerId;
      if (author && author in this.scores) {
        this.scores[author]++;
        this.roundWinners.push(author);
      }
    }
    for (const p of this.played) this.discard.push(...p.cards);
    this.phase = 'result';
    this.seq++;
    this.ctx.sound('fanfare');
  }

  // ---------- actions ----------

  handleAction(playerId: string, raw: GameAction): void {
    const action = raw as CcAction;
    const vip = !!this.player(playerId)?.isVip;
    // The VIP stands in for a judge who dropped out.
    const judge = playerId === this.judgeId || (vip && !!this.judgeId && !this.connected(this.judgeId));
    let changed = false;

    switch (action.type) {
      case 'SET_SETTINGS': {
        const s = action.settings;
        if (this.phase !== 'setup' || !vip || !s || typeof s !== 'object') break;
        if (s.mode === 'judge' || s.mode === 'vote') this.settings.mode = s.mode;
        if (typeof s.adult === 'boolean') this.settings.adult = s.adult;
        if (typeof s.blanks === 'boolean') this.settings.blanks = s.blanks;
        if (typeof s.swap === 'boolean') this.settings.swap = s.swap;
        if (typeof s.targetScore === 'number' && TARGET_SCORE_OPTIONS.includes(s.targetScore)) this.settings.targetScore = s.targetScore;
        changed = true;
        break;
      }
      case 'BEGIN': {
        if (this.phase !== 'setup' || !vip || this.ctx.players().length < MIN_PLAYERS) break;
        this.buildDecks();
        this.scores = Object.fromEntries(this.ctx.players().map((p) => [p.id, 0]));
        this.hands = {};
        this.winners = [];
        this.round = 0;
        this.judgeTurn = -1;
        this.startRound();
        this.ctx.sound('start');
        changed = true;
        break;
      }
      case 'SUBMIT': {
        if (this.phase !== 'picking' || !this.playing.includes(playerId) || this.played.some((p) => p.playerId === playerId) || !this.question) break;
        const hand = this.hands[playerId] ?? [];
        const ids = Array.isArray(action.cards) ? action.cards : [];
        if (ids.length !== this.question.pick || new Set(ids).size !== ids.length) break;
        const cards = ids.map((id) => hand.find((c) => c.id === id));
        if (cards.some((c) => !c)) break;
        const answers = (cards as Card[]).map((c) => (c.blank ? cleanText(action.texts?.[c.id]) : c.text));
        if (answers.some((a) => !a)) break;
        this.hands[playerId] = hand.filter((c) => !ids.includes(c.id));
        this.played.push({ id: `s${++this.subSeq}`, playerId, cards: cards as Card[], answers });
        this.seq++;
        this.ctx.sound('card');
        this.checkProgress();
        changed = true;
        break;
      }
      case 'SWAP': {
        if (this.phase !== 'picking' || !this.settings.swap || (this.scores[playerId] ?? 0) < 1) break;
        if (this.played.some((p) => p.playerId === playerId)) break;
        this.scores[playerId]--;
        this.discard.push(...(this.hands[playerId] ?? []));
        this.hands[playerId] = [];
        this.fill(playerId);
        this.ctx.sound('skip');
        changed = true;
        break;
      }
      case 'REVEAL':
        if (this.phase !== 'judging' || this.settings.mode !== 'judge' || !judge || this.revealed >= this.played.length) break;
        this.revealed++;
        this.seq++;
        this.ctx.sound('card');
        changed = true;
        break;
      case 'PICK_WINNER': {
        if (this.phase !== 'judging' || this.settings.mode !== 'judge' || !judge || this.revealed < this.played.length) break;
        if (!this.played.some((p) => p.id === action.id)) break;
        this.winningIds = [action.id];
        this.award();
        changed = true;
        break;
      }
      case 'VOTE': {
        if (this.phase !== 'judging' || this.settings.mode !== 'vote' || this.votes[playerId]) break;
        const sub = this.played.find((p) => p.id === action.id);
        if (!sub || sub.playerId === playerId) break;
        this.votes[playerId] = sub.id;
        this.seq++;
        this.ctx.sound('select');
        this.checkProgress();
        changed = true;
        break;
      }
      case 'HURRY':
        if (!vip) break;
        if (this.phase === 'picking' && this.played.length >= 2) this.toJudging();
        else if (this.phase === 'judging' && this.settings.mode === 'vote' && Object.keys(this.votes).length > 0) this.finishVote();
        else break;
        changed = true;
        break;
      case 'NEXT_ROUND': {
        if (this.phase !== 'result' || !(vip || judge || this.settings.mode === 'vote')) break;
        const best = Math.max(0, ...Object.values(this.scores));
        if (best >= this.settings.targetScore) {
          this.winners = Object.keys(this.scores).filter((id) => this.scores[id] === best);
          this.phase = 'gameOver';
          this.ctx.sound('win');
        } else {
          this.startRound();
          this.ctx.sound('start');
        }
        changed = true;
        break;
      }
      case 'PLAY_AGAIN':
        if (this.phase !== 'gameOver' || !vip) break;
        this.phase = 'setup';
        this.question = null;
        this.judgeId = null;
        this.played = [];
        this.scores = {};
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
    for (const id of Object.keys(this.hands)) {
      if (!ids.has(id)) {
        this.discard.push(...this.hands[id]);
        delete this.hands[id];
      }
    }
    for (const id of Object.keys(this.votes)) if (!ids.has(id)) delete this.votes[id];
    // Newcomers get a hand and play along straight away while answers are still being picked.
    for (const id of ids) {
      if (id in this.scores) continue;
      this.scores[id] = 0;
      this.fill(id);
      if (this.phase === 'picking' && id !== this.judgeId) this.playing.push(id);
    }
    if (this.judgeId && !ids.has(this.judgeId) && (this.phase === 'picking' || this.phase === 'judging')) {
      this.restartRound();
    } else if (this.phase === 'picking') {
      this.played = this.played.filter((p) => ids.has(p.playerId));
      this.playing = this.playing.filter((id) => ids.has(id));
    }
    if (this.phase !== 'gameOver' && this.phase !== 'result') this.checkProgress();
  }
}

export function createHost(ctx: GameHostContext, set: CardSet): GameHost {
  return new CheekyCardsHost(ctx, set);
}
