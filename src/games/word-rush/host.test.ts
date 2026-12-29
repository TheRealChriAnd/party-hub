import { afterEach, describe, expect, it } from 'vitest';
import type { PlayerInfo } from '../../core/protocol';
import type { GameHostContext } from '../types';
import { WordRushHost } from './host';
import type { WrAction, WrPublicState } from './rules';

function setup(names: string[]) {
  let now = 1_000_000;
  const players: PlayerInfo[] = names.map((n, i) => ({ id: n, name: n, connected: true, isVip: i === 0, colorIdx: i }));
  const ctx: GameHostContext = { players: () => players, update: () => {}, sound: () => {}, now: () => now };
  // Deterministic: random() = 0 keeps shuffle order predictable.
  const host = new WordRushHost(ctx, ['A', 'B', 'C', 'D', 'E'], () => 0);
  const act = (id: string, a: WrAction) => host.handleAction(id, a);
  const pub = () => host.getPublicState() as WrPublicState;
  return { host, act, pub, players, advance: (ms: number) => { now += ms; host.tick(); } };
}

let current: WordRushHost | null = null;
afterEach(() => current?.dispose());

/** Puts players into fixed teams and starts the game. */
function start(names: string[], teams: string[][]) {
  const g = setup(names);
  current = g.host;
  g.host.teams = teams.map((ids) => ({ playerIds: ids, score: 0, nextGiver: 0 }));
  g.act(names[0], { type: 'BEGIN' });
  return g;
}

describe('Word Rush host', () => {
  it('only the VIP can begin, and only when every team has 2+ players', () => {
    const g = setup(['vip', 'b', 'c']);
    current = g.host;
    g.host.teams = [{ playerIds: ['vip', 'b'], score: 0, nextGiver: 0 }, { playerIds: ['c'], score: 0, nextGiver: 0 }];
    g.act('vip', { type: 'BEGIN' });
    expect(g.pub().phase).toBe('setup');
    g.act('c', { type: 'JOIN_TEAM', team: 0 });
    g.host.teams.pop();
    g.act('b', { type: 'BEGIN' });
    expect(g.pub().phase).toBe('setup');
    g.act('vip', { type: 'BEGIN' });
    expect(g.pub().phase).toBe('turnIntro');
  });

  it('sends the word only to the clue-giver and locks input when time is up', () => {
    const g = start(['a', 'b', 'c', 'd'], [['a', 'b'], ['c', 'd']]);
    expect(g.pub().giverId).toBe('a');
    g.act('b', { type: 'START_TURN' }); // not the giver
    expect(g.pub().phase).toBe('turnIntro');
    g.act('a', { type: 'START_TURN' });
    expect(g.pub().phase).toBe('playing');

    const word = (g.host.getPrivateState('a') as { word: string }).word;
    expect(word).toBeTruthy();
    expect(g.host.getPrivateState('b')).toBeNull();
    expect(JSON.stringify(g.pub())).not.toContain(`"${word}"`);

    g.act('b', { type: 'WORD_RESULT', result: 'CORRECT' }); // guesser can't score
    g.act('a', { type: 'WORD_RESULT', result: 'CORRECT' });
    g.act('a', { type: 'WORD_RESULT', result: 'SKIP' });
    expect(g.pub().teams[0].score).toBe(1);
    // Played words are public live; the one being described is not.
    expect(g.pub().words.map((e) => e.result)).toEqual(['CORRECT', 'SKIP']);
    expect(g.pub().words[0].word).toBe(word);
    const describing = (g.host.getPrivateState('a') as { word: string }).word;
    expect(g.pub().words.map((e) => e.word)).not.toContain(describing);

    g.advance(60_000);
    expect(g.pub().phase).toBe('turnSummary');
    g.act('a', { type: 'WORD_RESULT', result: 'CORRECT' });
    expect(g.pub().teams[0].score).toBe(1);
    expect(g.host.getPrivateState('a')).toBeNull();
    expect(g.pub().words.map((e) => e.result)).toEqual(['CORRECT', 'SKIP', 'TIMEOUT']);
  });

  it('applies the skip penalty and lets the giver correct results in the summary', () => {
    const g = setup(['a', 'b']);
    current = g.host;
    g.act('a', { type: 'SET_SETTINGS', settings: { skipPenalty: 1 } });
    g.act('a', { type: 'BEGIN' });
    const giver = g.pub().giverId!;
    g.act(giver, { type: 'START_TURN' });
    g.act(giver, { type: 'WORD_RESULT', result: 'SKIP' });
    g.act(giver, { type: 'WORD_RESULT', result: 'SKIP' });
    expect(g.pub().teams[0].score).toBe(-2);
    g.advance(60_000);

    g.act(giver, { type: 'TOGGLE_RESULT', index: 0 });
    expect(g.pub().teams[0].score).toBe(0);
    g.act(giver, { type: 'TOGGLE_RESULT', index: 2 }); // word guessed at the buzzer
    expect(g.pub().teams[0].score).toBe(1);
    g.act(giver, { type: 'TOGGLE_RESULT', index: 2 });
    expect(g.pub().words[2].result).toBe('TIMEOUT');
  });

  it('rotates teams and clue-givers', () => {
    const g = start(['a', 'b', 'c', 'd', 'e'], [['a', 'b', 'e'], ['c', 'd']]);
    const playTurn = (giver: string) => {
      g.act(giver, { type: 'START_TURN' });
      g.advance(60_000);
      g.act(giver, { type: 'NEXT_TURN' });
    };
    const order = [g.pub().giverId!];
    for (let i = 0; i < 5; i++) {
      playTurn(order[order.length - 1]);
      order.push(g.pub().giverId!);
    }
    expect(order).toEqual(['a', 'c', 'b', 'd', 'e', 'c']);
  });

  it("doesn't skip a player whose phone briefly dropped, but 'switch describer' does", () => {
    const g = start(['a', 'b'], [['a', 'b']]);
    g.act('a', { type: 'START_TURN' });
    g.advance(60_000);
    const b = g.players.find((p) => p.id === 'b')!;
    b.connected = false; // e.g. b's screen locked during the summary
    g.act('a', { type: 'NEXT_TURN' });
    expect(g.pub().giverId).toBe('b');

    g.act('a', { type: 'NEXT_GIVER' }); // the VIP gives up waiting for b
    expect(g.pub().giverId).toBe('a');
    b.connected = true;
    g.act('a', { type: 'START_TURN' });
    g.advance(60_000);
    g.act('a', { type: 'NEXT_TURN' });
    expect(g.pub().giverId).toBe('b');
  });

  it('ends the turn if the clue-giver leaves, and picks a new giver if they leave before starting', () => {
    const g = start(['a', 'b', 'c', 'd', 'e'], [['a', 'b', 'e'], ['c', 'd']]);
    g.act('a', { type: 'START_TURN' });
    g.players.splice(g.players.findIndex((p) => p.id === 'a'), 1);
    g.host.onPlayersChanged();
    expect(g.pub().phase).toBe('turnSummary');
    expect(g.pub().teams[0].playerIds).toEqual(['b', 'e']);

    g.players[0].isVip = true; // the engine hands VIP to b
    g.act('b', { type: 'NEXT_TURN' }); // giver is gone, so the VIP (b now) moves on
    expect(g.pub().giverId).toBe('c');
    g.players.splice(g.players.findIndex((p) => p.id === 'c'), 1);
    g.host.onPlayersChanged();
    expect(g.pub().phase).toBe('turnIntro');
    expect(g.pub().giverId).toBe('d');
  });

  it('ignores actions with out-of-range or non-numeric fields', () => {
    const g = start(['a', 'b'], [['a', 'b']]);
    g.act('a', { type: 'START_TURN' });
    g.advance(60_000);
    const before = JSON.stringify(g.pub());
    for (const index of ['length', -1, 1.5, 99] as never[]) g.act('a', { type: 'TOGGLE_RESULT', index });
    expect(JSON.stringify(g.pub())).toBe(before);
    g.act('a', { type: 'PLAY_AGAIN' });
    g.act('b', { type: 'JOIN_TEAM', team: 'constructor' as never });
    g.act('a', { type: 'SET_SETTINGS', settings: null as never });
    g.act('a', { type: 'SET_SETTINGS', settings: { roundSeconds: 7 } });
    expect(g.pub().settings.roundSeconds).toBe(60);
  });

  it('declares a winner only after the round completes, and plays on when tied', () => {
    const g = start(['a', 'b', 'c', 'd'], [['a', 'b'], ['c', 'd']]);
    g.host.settings.targetScore = 10;
    const playTurn = (giver: string, correct: number) => {
      g.act(giver, { type: 'START_TURN' });
      for (let i = 0; i < correct; i++) g.act(giver, { type: 'WORD_RESULT', result: 'CORRECT' });
      g.advance(60_000);
      g.act(giver, { type: 'NEXT_TURN' });
    };
    playTurn('a', 10);
    expect(g.pub().phase).toBe('turnIntro'); // team 2 still gets its turn
    playTurn('c', 10);
    expect(g.pub().phase).toBe('turnIntro'); // tie → another round
    playTurn('b', 1);
    playTurn('d', 0);
    expect(g.pub().phase).toBe('gameOver');
    expect(g.pub().winners).toEqual([0]);
  });
});
