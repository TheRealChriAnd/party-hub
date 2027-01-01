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

  it('opens the player train and advances when the drawn tile is unplayable', () => {
    const g = game();
    g.act('a', { type: 'START' });
    const internal = g.host as unknown as { hands: Record<string, { id: string; a: number; b: number }[]>; pile: { id: string; a: number; b: number }[]; trains: { playerId: string | null; tiles: { id: string; a: number; b: number }[]; open: boolean }[] };
    internal.hands.a = [{ id: '1-2', a: 1, b: 2 }];
    internal.pile = [{ id: '3-4', a: 3, b: 4 }];
    g.act('a', { type: 'DRAW' });
    expect(g.pub().current).toBe(1);
    expect(g.pub().hasDrawn).toBe(false);
    expect(g.pub().trains[0].open).toBe(true);
    expect(g.priv('a')?.hand).toContainEqual({ id: '3-4', a: 3, b: 4 });
  });

  it('keeps the turn after drawing a playable tile', () => {
    const g = game();
    g.act('a', { type: 'START' });
    const internal = g.host as unknown as { hands: Record<string, { id: string; a: number; b: number }[]>; pile: { id: string; a: number; b: number }[] };
    internal.hands.a = [{ id: '1-2', a: 1, b: 2 }];
    internal.pile = [{ id: '12-3', a: 12, b: 3 }];
    g.act('a', { type: 'DRAW' });
    expect(g.pub().current).toBe(0);
    expect(g.pub().hasDrawn).toBe(true);
    g.act('a', { type: 'PLAY', tileId: '12-3', train: g.pub().trains.length - 1 });
    expect(g.pub().current).toBe(1);
  });

  it('does not let a player play on another player\'s private train', () => {
    const g = game();
    g.act('a', { type: 'START' });
    const own = g.priv('a')!.hand.find(t => t.a === 12 || t.b === 12)!;
    g.act('a', { type: 'PLAY', tileId: own.id, train: g.pub().trains.length - 1 });
    const before = g.pub();
    const illegal = g.priv('b')!.hand.find(t => t.a === 12 || t.b === 12)!;
    g.act('b', { type: 'PLAY', tileId: illegal.id, train: 0 });
    expect(g.pub()).toEqual(before);
  });

  it('makes the player who lays a double cover it before passing the obligation onward', () => {
    const g = game();
    g.act('a', { type: 'START' });
    const train = g.pub().trains.length - 1;
    const internals = g.host as unknown as { hands: Record<string, { id: string; a: number; b: number }[]>; pile: { id: string; a: number; b: number }[]; trains: { playerId: string | null; tiles: { id: string; a: number; b: number }[]; open: boolean }[]; pendingDouble: number | null; pendingTrain: number | null; current: number };
    internals.hands.a = [{ id: '4-4', a: 4, b: 4 }, { id: '4-1', a: 4, b: 1 }];
    internals.hands.b = [{ id: '4-2', a: 4, b: 2 }];
    internals.trains[train].tiles = [{ id: '12-4-engine', a: 12, b: 4 }];
    internals.trains[train].playerId = 'a';
    g.act('a', { type: 'PLAY', tileId: '4-4', train });
    expect(g.pub().pendingTrain).toBe(train);
    expect(g.pub().trains[train].open).toBe(true);
    expect(g.pub().current).toBe(0);
    const beforeOtherTrain = g.pub();
    g.act('a', { type: 'PLAY', tileId: '4-1', train: 0 });
    expect(g.pub()).toEqual(beforeOtherTrain);
    internals.pile = [{ id: '4-3-drawn', a: 4, b: 3 }];
    internals.hands.a = [{ id: '4-8', a: 4, b: 8 }];
    g.act('a', { type: 'DRAW' });
    expect(g.pub().current).toBe(0);
    expect(g.pub().hasDrawn).toBe(true);
    g.act('a', { type: 'PLAY', tileId: '4-3-drawn', train });
    expect(g.pub().pendingDouble).toBeNull();
    expect(g.pub().trains[train].tiles.at(-1)).toMatchObject({ a: 4, b: 3 });
    expect(g.pub().current).toBe(1);
  });

  it('passes an uncovered double to the next player after one failed draw', () => {
    const g = game();
    g.act('a', { type: 'START' });
    const train = g.pub().trains.length - 1;
    const internals = g.host as unknown as { hands: Record<string, { id: string; a: number; b: number }[]>; pile: { id: string; a: number; b: number }[]; trains: { playerId: string | null; tiles: { id: string; a: number; b: number }[]; open: boolean }[]; current: number; pendingDouble: number | null; pendingTrain: number | null };
    internals.hands.a = [{ id: '8-9', a: 8, b: 9 }];
    internals.hands.b = [{ id: '6-7-b', a: 6, b: 7 }];
    internals.pile = [{ id: '6-7', a: 6, b: 7 }];
    internals.trains[train].tiles = [{ id: '12-4', a: 12, b: 4 }];
    internals.current = 0;
    g.act('a', { type: 'PLAY', tileId: '8-9', train });
    expect(g.pub().pendingDouble).toBeNull();
    internals.hands.a = [{ id: '4-4', a: 4, b: 4 }, { id: '8-9', a: 8, b: 9 }];
    g.act('a', { type: 'PLAY', tileId: '4-4', train });
    expect(g.pub().pendingDouble).toBe(4);
    expect(g.pub().current).toBe(0);
    g.act('a', { type: 'PLAY', tileId: '8-9', train });
    expect(g.pub().pendingDouble).toBe(4);
    internals.pile = [{ id: '6-7', a: 6, b: 7 }];
    g.act('a', { type: 'DRAW' });
    expect(g.pub().pendingDouble).toBe(4);
    expect(g.pub().current).toBe(1);
    expect(g.pub().hasDrawn).toBe(false);
    const beforeWrongTrain = g.pub();
    g.act('b', { type: 'PLAY', tileId: '6-7-b', train: 0 });
    expect(g.pub()).toEqual(beforeWrongTrain);
    internals.pile = [{ id: '4-9', a: 4, b: 9 }];
    g.act('b', { type: 'DRAW' });
    expect(g.pub().current).toBe(1);
    expect(g.pub().hasDrawn).toBe(true);
    g.act('b', { type: 'PLAY', tileId: '4-9', train });
    expect(g.pub().pendingDouble).toBeNull();
    expect(g.pub().current).toBe(0);
  });

  it('caps the board at seven players', () => {
    const players: PlayerInfo[] = Array.from({ length: 8 }, (_, i) => ({ id: `${i}`, name: `P${i}`, connected: true, isVip: i === 0, colorIdx: i }));
    const host = new MexicanTrainHost({ players: () => players, update: () => {}, sound: () => {}, now: () => 0 });
    host.handleAction('0', { type: 'START' });
    expect((host.getPublicState() as PublicState).phase).toBe('setup');
  });
});