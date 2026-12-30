import { describe, expect, it } from 'vitest';
import type { PlayerInfo } from '../../core/protocol';
import type { GameHostContext } from '../types';
import { StockFeverHost } from './host';
import { COMPANIES, MOVE_FACES, AMOUNT_FACES, START_CASH, netWorth, type Move, type SfAction, type Settings } from './rules';

/** Random numbers that land on a given index of a list of `n`. */
const at = (i: number, n: number) => (i + 0.5) / n;

function setup(names: string[], settings: Partial<Settings> = {}) {
  const players: PlayerInfo[] = names.map((n, i) => ({ id: n, name: n, connected: true, isVip: i === 0, colorIdx: i }));
  const ctx: GameHostContext = { players: () => players, update: () => {}, sound: () => {}, now: () => 0 };
  const queue: number[] = [];
  const host = new StockFeverHost(ctx, () => queue.shift() ?? 0);
  const act = (id: string, a: SfAction) => host.handleAction(id, a);
  const pub = () => host.getPublicState();
  act(names[0], { type: 'SET_SETTINGS', settings });
  act(names[0], { type: 'BEGIN' });
  /** Makes the current player roll the given dice. */
  const roll = (company: number, move: Move, amount: number) => {
    queue.push(at(company, COMPANIES.length), at(MOVE_FACES.indexOf(move), MOVE_FACES.length), at(AMOUNT_FACES.indexOf(amount), AMOUNT_FACES.length));
    act(pub().current!, { type: 'ROLL' });
  };
  const end = () => act(pub().current!, { type: 'END_TURN' });
  return { host, act, pub, roll, end, players, queue };
}

describe('Stock Fever host', () => {
  it('moves prices with the dice and lets only the current player trade', () => {
    const g = setup(['vip', 'b']);
    const [first, second] = g.pub().order;
    expect(g.pub().phase).toBe('roll');
    g.act(second, { type: 'ROLL' });
    expect(g.pub().phase).toBe('roll');
    g.roll(0, 'up', 20);
    expect(g.pub().prices.energy).toBe(120);
    expect(g.pub().roll?.changes).toEqual({ energy: 20 });
    g.act(second, { type: 'BUY', company: 'energy', qty: 10 });
    expect(g.pub().players[second].shares.energy).toBe(0);
    g.act(first, { type: 'BUY', company: 'energy', qty: 10 });
    expect(g.pub().players[first]).toMatchObject({ cash: START_CASH - 1200, shares: { energy: 10 } });
    g.act(first, { type: 'BUY', company: 'tech', qty: 1000 }); // too expensive
    g.act(first, { type: 'SELL', company: 'energy', qty: 11 }); // more than owned
    g.act(first, { type: 'BUY', company: 'gold' as never, qty: 1 });
    g.act(first, { type: 'BUY', company: 'tech', qty: 1.5 });
    expect(g.pub().players[first].shares.tech).toBe(0);
    g.act(first, { type: 'SELL', company: 'energy', qty: 4 });
    expect(g.pub().players[first]).toMatchObject({ cash: START_CASH - 720, shares: { energy: 6 } });
    g.end();
    expect(g.pub().current).toBe(second);
  });

  it('pays dividends only at or above par', () => {
    const g = setup(['vip', 'b']);
    const [first, second] = g.pub().order;
    g.roll(3, 'up', 5);
    g.act(first, { type: 'BUY', company: 'tech', qty: 20 });
    g.end();
    g.roll(3, 'dividend', 30);
    expect(g.pub().roll?.payouts).toEqual({ [first]: 600 });
    g.end();
    g.roll(3, 'down', 30);
    g.end();
    g.roll(3, 'dividend', 30);
    expect(g.pub().roll?.noDividend).toBe(true);
    expect(g.pub().roll?.payouts).toEqual({});
    expect(second).toBeTruthy();
  });

  it('turns switched-off dividend and news faces into up and down moves', () => {
    const g = setup(['vip', 'b'], { dividends: false, news: false });
    g.roll(1, 'dividend', 10);
    expect(g.pub().roll).toMatchObject({ rolled: 'dividend', move: 'up', changes: { mining: 10 } });
    g.end();
    g.roll(1, 'news', 10);
    expect(g.pub().roll).toMatchObject({ rolled: 'news', move: 'down', news: null });
    expect(g.pub().prices.mining).toBe(100);
  });

  it('draws news that moves prices or pays money', () => {
    const g = setup(['vip', 'b']);
    g.roll(0, 'news', 5);
    const roll = g.pub().roll!;
    expect(roll.news).toBeTruthy();
    expect(Object.keys(roll.changes).length + Object.keys(roll.payouts).length).toBeGreaterThan(0);
  });

  it('lends money with interest at the end of the round', () => {
    const g = setup(['vip', 'b']);
    const [first] = g.pub().order;
    g.roll(0, 'up', 5);
    for (let i = 0; i < 12; i++) g.act(first, { type: 'BORROW' });
    expect(g.pub().players[first]).toMatchObject({ loan: 10_000, cash: START_CASH + 10_000 });
    g.act(first, { type: 'REPAY' });
    expect(g.pub().players[first].loan).toBe(9_000);
    g.end();
    g.roll(0, 'up', 5);
    g.end();
    expect(g.pub().round).toBe(2);
    expect(g.pub().players[first]).toMatchObject({ loan: 9_000, cash: START_CASH + 9_000 - 900 });
    expect(g.pub().log.at(-1)).toMatchObject({ kind: 'interest', amount: 900 });
  });

  it('does not lend when loans are off', () => {
    const g = setup(['vip', 'b'], { loans: false });
    g.roll(0, 'up', 5);
    g.act(g.pub().current!, { type: 'BORROW' });
    expect(g.pub().players[g.pub().current!].loan).toBe(0);
  });

  it('ends after the chosen number of rounds with the richest player winning', () => {
    const g = setup(['vip', 'b'], { rounds: 5 });
    const [first] = g.pub().order;
    g.roll(2, 'up', 30);
    g.act(first, { type: 'BUY', company: 'forest', qty: 50 });
    g.end();
    for (let i = 0; i < 9; i++) {
      g.roll(2, 'up', 30);
      g.end();
    }
    const s = g.pub();
    expect(s.phase).toBe('gameOver');
    expect(s.winners).toEqual([first]);
    expect(netWorth(s.players[first], s.prices)).toBeGreaterThan(START_CASH);
  });

  it('ends at the end of the round when someone reaches the target', () => {
    const g = setup(['vip', 'b'], { length: 'target', target: 20_000 });
    const [first] = g.pub().order;
    g.roll(4, 'down', 30);
    g.act(first, { type: 'BUY', company: 'shipping', qty: 140 });
    g.end();
    let turns = 0;
    while (g.pub().phase !== 'gameOver' && turns++ < 40) {
      g.roll(4, 'up', 30);
      g.end();
    }
    expect(g.pub().phase).toBe('gameOver');
    expect(turns % 2).toBe(1);
    expect(g.pub().winners).toEqual([first]);
  });

  it('lets the VIP skip a disconnected player and handles players leaving and joining', () => {
    const g = setup(['vip', 'b', 'c']);
    const order = g.pub().order;
    const cur = g.players.find((p) => p.id === order[0])!;
    g.act('vip', { type: 'SKIP' });
    expect(g.pub().current).toBe(order[0]);
    cur.connected = false;
    if (cur.id !== 'vip') {
      g.act('vip', { type: 'SKIP' });
      expect(g.pub().current).toBe(order[1]);
    }
    const leaving = g.pub().current!;
    g.players.splice(g.players.findIndex((p) => p.id === leaving), 1);
    g.players.push({ id: 'd', name: 'd', connected: true, isVip: false, colorIdx: 3 });
    g.host.onPlayersChanged();
    const s = g.pub();
    expect(s.order).not.toContain(leaving);
    expect(s.order.at(-1)).toBe('d');
    expect(s.players.d.cash).toBe(START_CASH);
    expect(s.phase).toBe('roll');
    expect(s.current).not.toBe(leaving);
  });
});