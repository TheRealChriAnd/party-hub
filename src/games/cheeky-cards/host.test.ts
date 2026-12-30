import { describe, expect, it } from 'vitest';
import type { PlayerInfo } from '../../core/protocol';
import type { GameHostContext } from '../types';
import { CheekyCardsHost } from './host';
import { sentence, type CardSet, type CcAction, type CcPrivateState, type CcPublicState } from './rules';

const SET: CardSet = {
  family: {
    questions: ['Best snack: _.'],
    answers: Array.from({ length: 40 }, (_, i) => `Answer ${i}`),
  },
  adult: { questions: ['Two things: _ and _.'], answers: ['Spicy'] },
};

function setup(names: string[], settings: Partial<CcPublicState['settings']> = {}) {
  const players: PlayerInfo[] = names.map((n, i) => ({ id: n, name: n, connected: true, isVip: i === 0, colorIdx: i }));
  const ctx: GameHostContext = { players: () => players, update: () => {}, sound: () => {}, now: () => 0 };
  const host = new CheekyCardsHost(ctx, SET, () => 0.5);
  const act = (id: string, a: CcAction) => host.handleAction(id, a);
  const pub = () => host.getPublicState();
  const priv = (id: string) => host.getPrivateState(id) as CcPrivateState;
  act(names[0], { type: 'SET_SETTINGS', settings: { blanks: false, ...settings } });
  act(names[0], { type: 'BEGIN' });
  /** Plays the first non-blank card(s) from the hand. */
  const play = (id: string) => {
    const cards = priv(id).hand.filter((c) => !c.blank).slice(0, pub().question!.pick).map((c) => c.id);
    act(id, { type: 'SUBMIT', cards });
  };
  return { host, act, pub, priv, play, players };
}

describe('fillQuestion', () => {
  it('fits answers into the sentence', () => {
    expect(sentence('Best snack: _.', ['Cold pizza.'])).toBe('Best snack: cold pizza.');
    expect(sentence('_ is my hero.', ['grandma'])).toBe('Grandma is my hero.');
    expect(sentence('Why? _. Also _!', ['TV dinners', 'cats'])).toBe('Why? TV dinners. Also cats!');
    expect(sentence('What is in the box?', ['a cat'])).toBe('What is in the box? A cat');
  });
});

describe('Cheeky Cards host', () => {
  it('runs a judge round: hidden authors, reveal in order, judge picks and scores', () => {
    const g = setup(['vip', 'b', 'c']);
    expect(g.pub().phase).toBe('picking');
    expect(g.pub().judgeId).toBe('vip');
    expect(g.priv('b').hand).toHaveLength(8);
    g.play('vip'); // the judge can't play
    g.play('b');
    expect(g.pub().submissions).toEqual([]);
    g.play('c');
    const s = g.pub();
    expect(s.phase).toBe('judging');
    expect(s.authors).toEqual({});
    const winner = s.submissions[0].id;
    g.act('vip', { type: 'PICK_WINNER', id: winner }); // nothing revealed yet
    expect(g.pub().phase).toBe('judging');
    g.act('b', { type: 'REVEAL' });
    expect(g.pub().revealed).toBe(0);
    g.act('vip', { type: 'REVEAL' });
    g.act('vip', { type: 'REVEAL' });
    g.act('vip', { type: 'PICK_WINNER', id: winner });
    const r = g.pub();
    expect(r.phase).toBe('result');
    const author = r.authors[winner];
    expect(r.roundWinners).toEqual([author]);
    expect(r.scores[author]).toBe(1);
    g.act('vip', { type: 'NEXT_ROUND' });
    expect(g.pub().judgeId).toBe('b');
    expect(g.priv('c').hand).toHaveLength(8);
  });

  it('vote mode: no self-votes, ties all score, ends when everyone voted', () => {
    const g = setup(['a', 'b', 'c'], { mode: 'vote' });
    expect(g.pub().judgeId).toBeNull();
    for (const id of ['a', 'b', 'c']) g.play(id);
    const mineA = g.priv('a').mine!;
    const mineB = g.priv('b').mine!;
    const mineC = g.priv('c').mine!;
    g.act('a', { type: 'VOTE', id: mineA });
    expect(g.pub().voted).toEqual([]);
    g.act('a', { type: 'VOTE', id: mineB });
    g.act('b', { type: 'VOTE', id: mineC });
    expect(g.pub().phase).toBe('judging');
    g.act('c', { type: 'VOTE', id: mineA });
    const r = g.pub();
    expect(r.phase).toBe('result');
    expect(r.roundWinners.sort()).toEqual(['a', 'b', 'c']);
    expect(r.votes[mineA]).toBe(1);
  });

  it('pick-2 needs two cards and a blank card needs text', () => {
    const g = setup(['a', 'b', 'c'], { adult: true, blanks: true });
    g.host.question = { text: 'Two things: _ and _.', pick: 2 };
    const hand = g.priv('b').hand;
    hand[0] = { id: 999, text: '', blank: true };
    g.host.hands.b = hand;
    g.act('b', { type: 'SUBMIT', cards: [hand[1].id] });
    expect(g.pub().submitted).toEqual([]);
    g.act('b', { type: 'SUBMIT', cards: [999, hand[1].id], texts: { 999: '   ' } });
    expect(g.pub().submitted).toEqual([]);
    g.act('b', { type: 'SUBMIT', cards: [999, hand[1].id], texts: { 999: '  My  own\nidea ' } });
    expect(g.pub().submitted).toEqual(['b']);
    expect(g.host.played[0].answers).toEqual(['My own idea', hand[1].text]);
    expect(g.priv('b').hand).toHaveLength(6);
  });

  it('swapping the hand costs a point', () => {
    const g = setup(['a', 'b', 'c']);
    const before = g.priv('b').hand.map((c) => c.id);
    g.act('b', { type: 'SWAP' });
    expect(g.priv('b').hand.map((c) => c.id)).toEqual(before);
    g.host.scores.b = 2;
    g.act('b', { type: 'SWAP' });
    expect(g.pub().scores.b).toBe(1);
    expect(g.priv('b').hand.some((c) => before.includes(c.id))).toBe(false);
  });

  it('restarts the round with cards returned when the judge leaves', () => {
    const g = setup(['a', 'b', 'c', 'd']);
    expect(g.pub().judgeId).toBe('a');
    g.play('b');
    g.players.shift();
    g.players[0].isVip = true;
    g.host.onPlayersChanged();
    const s = g.pub();
    expect(s.phase).toBe('picking');
    expect(s.judgeId).not.toBe('a');
    expect(s.submitted).toEqual([]);
    expect(g.priv('b').hand).toHaveLength(8);
  });

  it('ends the game at the target score', () => {
    const g = setup(['a', 'b', 'c'], { targetScore: 5 });
    g.host.scores.c = 4;
    g.play('b');
    g.play('c');
    g.act('a', { type: 'REVEAL' });
    g.act('a', { type: 'REVEAL' });
    g.act('a', { type: 'PICK_WINNER', id: g.priv('c').mine! });
    g.act('a', { type: 'NEXT_ROUND' });
    expect(g.pub().phase).toBe('gameOver');
    expect(g.pub().winners).toEqual(['c']);
  });
});
