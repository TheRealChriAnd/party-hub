import { describe, expect, it } from 'vitest';
import type { PlayerInfo } from '../../core/protocol';
import { MexicanTrainHost } from './host';
import type { Action, PublicState, PrivateState } from './rules';

function game() {
  const players: PlayerInfo[] = [
    { id: 'a', name: 'Ada', connected: true, isVip: true, colorIdx: 0 },
    { id: 'b', name: 'Bea', connected: true, isVip: false, colorIdx: 1 },
  ];
  let updates = 0;
  const host = new MexicanTrainHost({ players: () => players, update: () => updates++, sound: () => {}, now: () => 0 }, () => 0);
  const pub = () => host.getPublicState() as PublicState;
  const priv = (id: string) => host.getPrivateState(id) as PrivateState | null;
  const act = (id: string, action: Action) => host.handleAction(id, action);
  return { host, pub, priv, act, updates };
}

describe('MexicanTrainHost', () => {
  it('keeps hands private and deals the engine separately', () => {
    const g = game();
    g.act('a', { type: 'START' });
    expect(g.pub().phase).toBe('playing');
    expect(g.pub().trains.at(-1)?.tiles[0]).toMatchObject({ a: 12, b: 12 });
    expect(g.priv('a')?.hand).toHaveLength(15);
    expect(g.priv('b')?.hand).toHaveLength(15);
    expect(g.pub()).not.toHaveProperty('hands');
  });

  it('accepts only the current player and a matching tile', () => {
    const g = game();
    g.act('a', { type: 'START' });
    const before = g.pub();
    g.act('b', { type: 'PLAY', tileId: g.priv('b')!.hand[0].id, train: 0 });
    expect(g.pub()).toEqual(before);
    const hand = g.priv('a')!.hand;
    const tile = hand.find(t => t.a === 12 || t.b === 12)!;
    const train = tile ? (g.pub().trains.length - 1) : -1;
    g.act('a', { type: 'PLAY', tileId: tile.id, train });
    expect(g.pub().trains.at(-1)?.tiles).toHaveLength(2);
    expect(g.pub().current).toBe(1);
    expect(g.priv('a')!.hand).toHaveLength(14);
  });

  it('does not allow a player to draw while a legal move is available', () => {
    const g = game();
    g.act('a', { type: 'START' });
    const legal = g.priv('a')!.hand.find(t => t.a === 12 || t.b === 12);
    expect(legal).toBeDefined();
    g.act('a', { type: 'PLAY', tileId: legal!.id, train: g.pub().trains.length - 1 });
    const before = g.pub();
    g.act('b', { type: 'DRAW' });
    expect(g.pub()).toEqual(before);
  });
});