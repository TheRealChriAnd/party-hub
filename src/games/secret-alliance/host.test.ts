import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerInfo } from '../../core/protocol';
import type { GameHostContext } from '../types';
import { SecretAllianceHost } from './host';
import { ENACTED_MS, POWER_RESULT_MS, SHOT_MS, VOTE_RESULT_MS, type Policy, type SaAction, type SaPrivateState } from './rules';

function setup(n: number) {
  const players: PlayerInfo[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, connected: true, isVip: i === 0, colorIdx: i }));
  const ctx: GameHostContext = { players: () => players, update: () => {}, sound: () => {}, now: () => Date.now() };
  // random() = 0 makes p0 the first President.
  const host = new SecretAllianceHost(ctx, () => 0);
  const act = (id: string, a: SaAction) => host.handleAction(id, a);
  const pub = () => host.getPublicState();
  const priv = (id: string) => host.getPrivateState(id) as SaPrivateState;
  const start = () => {
    act('p0', { type: 'BEGIN' });
    for (const p of players) act(p.id, { type: 'READY' });
  };
  /** Elects `chancellor` with everyone voting `yes`. */
  const elect = (chancellor: string, yes = true) => {
    act(pub().presidentId!, { type: 'NOMINATE', id: chancellor });
    for (const id of host.voters()) act(id, { type: 'VOTE', yes });
    vi.advanceTimersByTime(VOTE_RESULT_MS);
  };
  /** Stacks the deck so the next draws are `top` (first = drawn first). */
  const stack = (...top: Policy[]) => {
    host.deck = [...Array<Policy>(10).fill('blue'), ...[...top].reverse()];
  };
  /** Elected government passes the policy at `keep` of the 3 drawn cards. */
  const pass = (chancellor: string, cards: Policy[]) => {
    stack(...cards);
    elect(chancellor);
    act(pub().presidentId!, { type: 'DISCARD', index: 2 });
    act(chancellor, { type: 'DISCARD', index: 1 });
    vi.advanceTimersByTime(ENACTED_MS);
  };
  return { host, act, pub, priv, start, elect, stack, pass, players };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('Secret Alliance host', () => {
  it('deals roles secretly: Reds and the Secret Leader know each other, Blue knows nobody', () => {
    const g = setup(7);
    g.act('p0', { type: 'BEGIN' });
    const roles = g.host.roles;
    expect(Object.values(roles).filter((r) => r === 'leader')).toHaveLength(1);
    expect(Object.values(roles).filter((r) => r === 'red')).toHaveLength(2);
    expect(g.pub()).toMatchObject({ phase: 'roles', roles: {}, teams: { blue: 4, red: 3 }, board: ['none', 'investigate', 'choose', 'eliminate', 'eliminate', 'win'] });
    for (const id of g.host.seats) {
      const p = g.priv(id);
      expect(p.role).toBe(roles[id]);
      expect(p.allies.map((a) => a.id).sort()).toEqual(roles[id] === 'blue' ? [] : g.host.seats.filter((s) => s !== id && roles[s] !== 'blue').sort());
    }
    for (const p of g.players) g.act(p.id, { type: 'READY' });
    expect(g.pub()).toMatchObject({ phase: 'nominate', presidentId: 'p0' });
  });

  it('runs a government: vote, President discards, Chancellor discards, policy enacted', () => {
    const g = setup(5);
    g.start();
    g.stack('red', 'blue', 'red');
    g.act('p0', { type: 'NOMINATE', id: 'p0' });
    expect(g.pub().phase).toBe('nominate');
    g.act('p0', { type: 'NOMINATE', id: 'p2' });
    expect(g.host.voters()).toEqual(['p1', 'p3', 'p4']);
    g.act('p2', { type: 'VOTE', yes: true }); // the nominee can't vote
    g.act('p1', { type: 'VOTE', yes: true });
    g.act('p3', { type: 'VOTE', yes: false });
    expect(g.pub().votes).toEqual({});
    g.act('p4', { type: 'VOTE', yes: true });
    expect(g.pub()).toMatchObject({ phase: 'voteResult', elected: true, votes: { p1: true, p3: false, p4: true } });
    vi.advanceTimersByTime(VOTE_RESULT_MS);
    expect(g.pub().phase).toBe('president');
    expect(g.priv('p0').hand).toEqual(['red', 'blue', 'red']);
    expect(g.priv('p2').hand).toEqual([]);
    g.act('p2', { type: 'DISCARD', index: 0 });
    g.act('p0', { type: 'DISCARD', index: 0 });
    expect(g.pub()).toMatchObject({ phase: 'chancellor', discard: 1 });
    expect(g.priv('p2').hand).toEqual(['blue', 'red']);
    expect(g.priv('p0').hand).toEqual([]);
    g.act('p2', { type: 'DISCARD', index: 1 });
    expect(g.pub()).toMatchObject({ phase: 'enacted', enacted: 'blue', blue: 1, discard: 2 });
    vi.advanceTimersByTime(ENACTED_MS);
    // Next President; last Chancellor is term-limited (only 5 players, so the last President isn't).
    expect(g.pub()).toMatchObject({ phase: 'nominate', presidentId: 'p1', termLimited: ['p2'] });
    expect(g.host.eligibleChancellors()).toEqual(['p0', 'p3', 'p4']);
  });

  it('enacts the top policy after three rejected governments, without a power', () => {
    const g = setup(5);
    g.start();
    g.stack('red');
    g.host.red = 2; // the next Red space is "choose the next President"
    g.elect('p1', false);
    g.elect('p2', false);
    expect(g.pub()).toMatchObject({ tracker: 2, presidentId: 'p2' });
    g.elect('p3', false);
    expect(g.pub()).toMatchObject({ phase: 'enacted', enacted: 'red', chaos: true, tracker: 0, red: 3 });
    vi.advanceTimersByTime(ENACTED_MS);
    expect(g.pub()).toMatchObject({ phase: 'nominate', presidentId: 'p3', termLimited: [] });
  });

  it('lets the President pick the next President; rotation continues from them', () => {
    const g = setup(5);
    g.start();
    g.host.red = 2;
    g.pass('p1', ['red', 'red', 'red']);
    expect(g.pub()).toMatchObject({ phase: 'power', power: 'choose', presidentId: 'p0' });
    g.act('p0', { type: 'USE_POWER', id: 'p3' });
    vi.advanceTimersByTime(POWER_RESULT_MS);
    expect(g.pub().presidentId).toBe('p3');
    g.elect('p2', false);
    expect(g.pub().presidentId).toBe('p4');
  });

  it('shows an investigation only to the President', () => {
    const g = setup(9);
    g.start();
    g.pass('p1', ['red', 'red', 'red']);
    expect(g.pub().power).toBe('investigate');
    g.act('p0', { type: 'USE_POWER', id: 'p5' });
    expect(g.priv('p0').intel).toEqual([{ id: 'p5', role: g.host.roles.p5 }]);
    expect(g.priv('p1').intel).toEqual([]);
    expect(JSON.stringify(g.pub())).not.toContain(`"p5":"${g.host.roles.p5}"`);
  });

  it('investigating the Secret Leader reveals the exact role', () => {
    const g = setup(9);
    g.start();
    const leader = Object.keys(g.host.roles).find((id) => g.host.roles[id] === 'leader')!;
    [g.host.roles[leader], g.host.roles.p5] = [g.host.roles.p5, 'leader'];
    g.pass('p1', ['red', 'red', 'red']);
    g.act('p0', { type: 'USE_POWER', id: 'p5' });
    expect(g.priv('p0').intel).toEqual([{ id: 'p5', role: 'leader' }]);
  });

  it('Blue wins when the Secret Leader is eliminated; other eliminations stay secret', () => {
    const g = setup(5);
    g.start();
    g.host.roles = { p0: 'blue', p1: 'blue', p2: 'red', p3: 'leader', p4: 'blue' };
    g.host.red = 3;
    g.pass('p1', ['red', 'red', 'red']);
    expect(g.pub()).toMatchObject({ phase: 'power', power: 'eliminate', presidentId: 'p0' });
    g.act('p0', { type: 'USE_POWER', id: 'p0' }); // not yourself
    g.act('p0', { type: 'USE_POWER', id: 'p4' });
    expect(g.pub()).toMatchObject({ phase: 'power', out: ['p4'], roles: {} });
    vi.advanceTimersByTime(POWER_RESULT_MS);
    expect(g.pub().presidentId).toBe('p1');
    g.pass('p2', ['red', 'red', 'red']);
    g.act('p1', { type: 'USE_POWER', id: 'p4' }); // already out
    expect(g.pub().powerTarget).toBeNull();
    g.act('p1', { type: 'USE_POWER', id: 'p3' });
    expect(g.pub()).toMatchObject({ phase: 'power', out: ['p4', 'p3'], roles: {} }); // the shot plays first
    vi.advanceTimersByTime(SHOT_MS);
    expect(g.pub()).toMatchObject({ phase: 'gameOver', winner: 'blue', winReason: 'leaderEliminated' });
    expect(Object.keys(g.pub().roles)).toHaveLength(5);
  });

  it('ends on 5 Blue or 6 Red policies', () => {
    const g = setup(5);
    g.start();
    g.host.blue = 4;
    g.pass('p1', ['blue', 'blue', 'blue']);
    expect(g.pub()).toMatchObject({ phase: 'gameOver', winner: 'blue', winReason: 'bluePolicies' });
    g.act('p0', { type: 'PLAY_AGAIN' });
    g.start();
    g.host.red = 5;
    g.pass('p1', ['red', 'red', 'red']);
    expect(g.pub()).toMatchObject({ phase: 'gameOver', winner: 'red', winReason: 'redPolicies' });
  });

  it('skips a President who leaves and ends the game if the Secret Leader leaves', () => {
    const g = setup(6);
    g.start();
    g.host.roles = { p0: 'blue', p1: 'blue', p2: 'red', p3: 'leader', p4: 'blue', p5: 'blue' };
    g.players.splice(0, 1);
    g.host.onPlayersChanged();
    expect(g.pub()).toMatchObject({ phase: 'nominate', presidentId: 'p1', out: ['p0'] });
    g.players.splice(2, 1);
    g.host.onPlayersChanged();
    expect(g.pub()).toMatchObject({ phase: 'gameOver', winner: 'blue', winReason: 'leaderLeft' });
  });
});
