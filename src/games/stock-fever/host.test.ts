import { describe, expect, it } from 'vitest';
import type { PlayerInfo } from '../../core/protocol';
import type { GameHostContext } from '../types';
import { StockFeverHost } from './host';
import { BLUFF_FINE, COMPANIES, START_CASH, moveTarget, type Settings, type WsAction } from './rules';

const company = (name: string) => COMPANIES.findIndex((c) => c.name === name);

function setup(names: string[], settings: Partial<Settings> = {}) {
  const players: PlayerInfo[] = names.map((n, i) => ({ id: n, name: n, connected: true, isVip: i === 0, colorIdx: i }));
  const ctx: GameHostContext = { players: () => players, update: () => {}, sound: () => {}, now: () => 0 };
  const queue: number[] = [];
  const host = new StockFeverHost(ctx, () => queue.shift() ?? 0);
  const act = (id: string, a: WsAction) => host.handleAction(id, a);
  const pub = () => host.getPublicState();
  act(names[0], { type: 'SET_SETTINGS', settings });
  act(names[0], { type: 'BEGIN' });
  /** Queues die faces for the next rolls. */
  const dice = (...faces: number[]) => queue.push(...faces.map((d) => (d - 0.5) / 6));
  /** The current player rolls the given faces from the given square. */
  const rollTo = (from: number, ...faces: number[]) => {
    const id = pub().current!;
    host.players[id].pos = from;
    dice(...faces);
    act(id, { type: 'ROLL' });
    return id;
  };
  return { host, act, pub, dice, rollTo, players };
}

describe('Stock Fever host', () => {
  it('always stops on square 40', () => {
    expect(moveTarget(40, 3)).toBe(3);
    expect(moveTarget(38, 5)).toBe(40);
    expect(moveTarget(36, 4)).toBe(40);
    expect(moveTarget(12, 6)).toBe(18);
  });

  it('buys an unowned company and only the current player may act', () => {
    const g = setup(['a', 'b']);
    const [first, second] = g.pub().order;
    g.act(second, { type: 'ROLL' });
    expect(g.pub().players[second].pos).toBe(40);
    g.rollTo(40, 3);
    expect(g.pub().players[first].pos).toBe(3);
    expect(g.pub().step).toBe('buy');
    g.act(second, { type: 'BUY_COMPANY' });
    expect(g.pub().owner[company('Kontoret')]).toBeNull();
    g.act(first, { type: 'BUY_COMPANY' });
    expect(g.pub().owner[company('Kontoret')]).toBe(first);
    expect(g.pub().players[first].cash).toBe(START_CASH - 10_000);
    expect(g.pub().step).toBe('post');
    g.act(first, { type: 'END_TURN' });
    expect(g.pub().current).toBe(second);
  });

  it('charges double rent for a complete group', () => {
    const g = setup(['a', 'b']);
    const [first, second] = g.pub().order;
    for (const n of ['Service', 'Kontoret', 'Firman']) g.host.owner[company(n)] = second;
    g.host.built[company('Firman')] = true;
    g.rollTo(40, 4);
    expect(g.pub().players[first].cash).toBe(START_CASH - 50_000);
    expect(g.pub().players[second].cash).toBe(START_CASH + 50_000);
    expect(g.pub().log.at(-1)).toMatchObject({ kind: 'rent', by: first, other: second, amount: 50_000 });
  });

  it('pays share and fund dividends and allows one share and one fund per visit', () => {
    const g = setup(['a', 'b']);
    const id = g.pub().current!;
    // Italia (square 5): own shares 3 and 5 and two funds.
    g.host.shares[0][2] = id;
    g.host.shares[0][4] = id;
    g.host.funds[0][id] = 2;
    // Move 5, share dice 3 + 1 (hits share 3), amount dice 4 + 2.
    g.rollTo(40, 5, 3, 1, 4, 2);
    expect(g.pub().step).toBe('bank');
    expect(g.pub().players[id].cash).toBe(START_CASH + 6 * 20_000 + 2 * 65_000);
    g.act(id, { type: 'BUY_SHARE', n: 3 }); // already mine
    g.act(id, { type: 'BUY_SHARE', n: 6 });
    g.act(id, { type: 'BUY_SHARE', n: 1 }); // only one per visit
    g.act(id, { type: 'BUY_FUND' });
    g.act(id, { type: 'BUY_FUND' });
    expect(g.pub().shares[0]).toEqual([null, null, id, null, id, id]);
    expect(g.pub().funds[0][id]).toBe(3);
  });

  it('pays the Swedish dividend for the best matching group', () => {
    const g = setup(['a', 'b']);
    const id = g.pub().current!;
    g.host.owner[company('Pillret')] = id;
    g.host.owner[company('Droppen')] = id;
    g.host.owner[company('Service')] = id;
    // Move 2 to square 32, group dice 4 (pharma) + 1 (service), amount 3 + 3.
    g.rollTo(30, 2, 4, 1, 3, 3);
    expect(g.pub().players[id].cash).toBe(START_CASH + 6 * 40_000);
    expect(g.pub().log.at(-1)).toMatchObject({ kind: 'swDiv', group: 'pharma' });
  });

  it('pays and charges interest on square 40', () => {
    const g = setup(['a', 'b']);
    const id = g.pub().current!;
    g.host.rate = 3;
    g.host.players[id].bank = 200_000;
    g.host.players[id].loans = 1;
    g.rollTo(37, 3);
    const log = g.pub().log;
    expect(log.find((e) => e.kind === 'interestIn')?.amount).toBe(60_000);
    expect(log.find((e) => e.kind === 'interestOut')?.amount).toBe(15_000);
    expect(g.pub().card?.deck).toBe('news');
  });

  it('insurance stops a bad card', () => {
    const g = setup(['a', 'b']);
    const id = g.pub().current!;
    g.host.players[id].insured = true;
    g.host['piles'].inspection = ['inAudit'];
    g.rollTo(10, 1);
    expect(g.pub().card).toMatchObject({ id: 'inAudit', insured: true });
    expect(g.pub().players[id].cash).toBe(START_CASH);
  });

  it('runs a forced auction where the winner pays the seller', () => {
    const g = setup(['a', 'b', 'c']);
    const [seller, b, c] = g.pub().order;
    const riska = company('Riska');
    g.host.owner[riska] = seller;
    g.rollTo(30, 3);
    expect(g.pub().step).toBe('auctionPick');
    g.act(seller, { type: 'AUCTION_PICK', company: riska });
    expect(g.pub().auction?.bidders).toEqual([b, c, seller]);
    g.act(c, { type: 'BID', amount: 100_000 }); // not c's turn
    g.act(b, { type: 'BID', amount: 102_000 });
    expect(g.pub().auction?.high).toBe(102_000);
    g.act(c, { type: 'PASS' });
    g.act(seller, { type: 'PASS' });
    expect(g.pub().auction).toBeNull();
    expect(g.pub().owner[riska]).toBe(b);
    expect(g.pub().players[b].cash).toBe(START_CASH - 102_000);
    expect(g.pub().players[seller].cash).toBe(START_CASH + 102_000);
  });

  it('fines a bluffing bidder and reruns the auction without them', () => {
    const g = setup(['a', 'b', 'c']);
    const [seller, b, c] = g.pub().order;
    const riska = company('Riska');
    g.host.owner[riska] = seller;
    g.rollTo(30, 3);
    g.act(seller, { type: 'AUCTION_PICK', company: riska });
    g.act(b, { type: 'BID', amount: 900_000 });
    g.act(c, { type: 'PASS' });
    g.act(seller, { type: 'PASS' });
    expect(g.pub().step).toBe('auctionPay');
    g.act(b, { type: 'PAY' }); // can't afford it
    g.act(b, { type: 'BLUFF' });
    expect(g.pub().players[b].cash).toBe(START_CASH - BLUFF_FINE);
    expect(g.pub().step).toBe('auction');
    expect(g.pub().auction?.bidders).toEqual([c, seller]);
  });

  it('does not count money from sales towards winning', () => {
    const g = setup(['a', 'b'], { target: 2_000_000 });
    const id = g.pub().current!;
    g.host.players[id].cash = 1_990_000;
    g.host.owner[company('Kvarteret')] = id;
    g.rollTo(40, 1); // cash machine
    g.act(id, { type: 'SELL', company: company('Kvarteret') });
    expect(g.pub().players[id].cash).toBe(2_015_000);
    g.host['piles'].atm = ['atmFee'];
    g.act(id, { type: 'DONE' });
    g.act(id, { type: 'END_TURN' });
    expect(g.pub().phase).toBe('play');
    expect(g.pub().current).not.toBe(id);
  });

  it('wins with enough capital', () => {
    const g = setup(['a', 'b'], { target: 2_000_000 });
    const id = g.pub().current!;
    g.host.players[id].cash = 2_100_000;
    g.rollTo(40, 2); // Service, unowned
    g.act(id, { type: 'DONE' });
    g.act(id, { type: 'END_TURN' });
    expect(g.pub().phase).toBe('gameOver');
    expect(g.pub().winners).toEqual([id]);
  });

  it('blocks ending the turn in debt while there is something to sell', () => {
    const g = setup(['a', 'b']);
    const [first, second] = g.pub().order;
    g.host.owner[company('Riska')] = second;
    g.host.built[company('Riska')] = true;
    g.host.players[first].cash = 50_000;
    g.rollTo(24, 6);
    expect(g.pub().players[first].cash).toBe(-50_000);
    g.act(first, { type: 'END_TURN' });
    expect(g.pub().current).toBe(first);
    g.act(first, { type: 'LOAN' });
    g.act(first, { type: 'END_TURN' });
    expect(g.pub().current).toBe(second);
  });
});
