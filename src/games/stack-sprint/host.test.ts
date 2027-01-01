import { describe, expect, it } from 'vitest';
import type { PlayerInfo } from '../../core/protocol';
import { StackSprintHost } from './host';
import type { Action, PublicState, PrivateState } from './rules';

function game() {
  const players: PlayerInfo[] = [
    { id: 'a', name: 'Ada', connected: true, isVip: true, colorIdx: 0 },
    { id: 'b', name: 'Bea', connected: true, isVip: false, colorIdx: 1 },
  ];
  const host = new StackSprintHost({ players: () => players, update: () => {}, sound: () => {}, now: () => 0 }, () => 0.42);
  const pub = () => host.getPublicState() as PublicState;
  const priv = (id: string) => host.getPrivateState(id) as PrivateState | null;
  const act = (id: string, action: Action) => host.handleAction(id, action);
  return { host, pub, priv, act };
}

describe('StackSprintHost', () => {
  it('starts for the VIP and keeps hands and stock faces private', () => {
    const g = game();
    g.act('b', { type: 'START' });
    expect(g.pub().phase).toBe('setup');
    g.act('a', { type: 'START' });
    expect(g.pub().phase).toBe('playing');
    expect(g.priv('a')?.hand).toHaveLength(5);
    expect(g.priv('a')?.stockTop).toEqual(expect.any(Number));
    expect(g.pub()).not.toHaveProperty('hands');
    expect(g.pub()).not.toHaveProperty('stocks');
    expect(g.pub().stockTops.a).toEqual(expect.any(Number));
    expect(g.pub().discardCounts.a).toEqual([0, 0, 0, 0]);
    expect(g.pub().buildCounts).toEqual([0, 0, 0, 0]);
  });

  it('rejects out-of-turn and nonascending plays', () => {
    const g = game();
    g.act('a', { type: 'START' });
    const before = g.pub();
    const card = g.priv('b')!.hand[0];
    g.act('b', { type: 'PLAY_HAND', cardId: card.id, pile: 0 });
    expect(g.pub()).toEqual(before);
    const wrong = g.priv('a')!.hand.find(c => c.value !== 1)!;
    g.act('a', { type: 'PLAY_HAND', cardId: wrong.id, pile: 0 });
    expect(g.pub()).toEqual(before);
  });

  it('plays a legal value one and ends a turn with a discarded hand card', () => {
    const g = game();
    g.act('a', { type: 'START' });
    const one = g.priv('a')!.hand.find(card => card.value === 1)!;
    g.act('a', { type: 'PLAY_HAND', cardId: one.id, pile: 0 });
    expect(g.pub().buildPiles[0]).toBe(1);
    expect(g.pub().buildCounts[0]).toBe(1);
    const discard = g.priv('a')!.hand[0];
    g.act('a', { type: 'END_TURN', cardId: discard.id, slot: 0 });
    expect(g.pub().current).toBe(1);
    expect(g.pub().discardTops.a[0]).toBe(discard.value);
    expect(g.priv('b')?.hand).toHaveLength(5);
  });
});