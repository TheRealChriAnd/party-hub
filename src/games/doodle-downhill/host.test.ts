import { describe, expect, it } from 'vitest';
import type { PlayerInfo } from '../../core/protocol';
import type { GameHostContext } from '../types';
import { DoodleDownhillHost } from './host';
import { GRACE_MS, runLength, type DdAction, type DdPrivateState } from './rules';
import solutions from './solutions.json';

const SOLS = solutions as Record<string, number[][]>;

function setup(names: string[]) {
  const players: PlayerInfo[] = names.map((n, i) => ({ id: n, name: n, connected: true, isVip: i === 0, colorIdx: i }));
  let now = 1000;
  const ctx: GameHostContext = { players: () => players, update: () => {}, sound: () => {}, now: () => now };
  const host = new DoodleDownhillHost(ctx);
  host.dispose();
  const act = (id: string, a: DdAction) => host.handleAction(id, a);
  const pub = () => host.getPublicState();
  const wait = (ms: number) => {
    now += ms;
    host.tick();
  };
  const solve = (id: string) => act(id, { type: 'SUBMIT', strokes: SOLS[pub().levelId!].map((pts) => ({ pts })) });
  return { host, act, pub, wait, solve, players };
}

describe('Doodle Downhill host', () => {
  it('plays a round: draw, showcase in order, score', () => {
    const g = setup(['vip', 'b', 'c']);
    g.act('b', { type: 'BEGIN' });
    expect(g.pub().phase).toBe('setup');
    g.act('vip', { type: 'SET_SETTINGS', settings: { rounds: 3, drawSeconds: 60 } });
    g.act('vip', { type: 'BEGIN' });
    expect(g.pub()).toMatchObject({ phase: 'drawing', round: 1, levelId: 'first-flip' });

    g.solve('vip');
    expect((g.host.getPrivateState('vip') as DdPrivateState).submitted).toHaveLength(SOLS['first-flip'].length);
    g.act('b', { type: 'SUBMIT', strokes: [{ pts: [300, 250, 600, 400] }] });
    expect(g.pub().submitted).toEqual(['vip', 'b']);
    g.act('c', { type: 'SUBMIT', strokes: [] }); // an empty track still hands in
    const s = g.pub();
    expect(s.phase).toBe('showcase');
    expect(s.runs.map((r) => r.playerId)).toEqual(['vip', 'b']);
    expect(s.runs[0].result.status).toBe('goal');
    expect(s.runs[0].score.total).toBeGreaterThan(400);
    expect(s.scores.vip).toBe(0); // points land when the run has been shown

    g.wait(runLength(s.runs[0]));
    expect(g.pub()).toMatchObject({ runIndex: 1 });
    expect(g.pub().scores.vip).toBe(s.runs[0].score.total);
    g.act('vip', { type: 'SKIP' });
    expect(g.pub().phase).toBe('roundEnd');
    expect(g.pub().roundScores).toEqual({ vip: s.runs[0].score.total, b: s.runs[1].score.total, c: 0 });

    g.act('vip', { type: 'NEXT_ROUND' });
    expect(g.pub()).toMatchObject({ phase: 'drawing', round: 2, levelId: 'stepping-stone' });
    // The leader goes last in the showcase.
    g.solve('vip');
    g.solve('b');
    g.solve('c');
    expect(g.pub().runs.map((r) => r.playerId).at(-1)).toBe('vip');
  });

  it('rejects tracks over budget or out of bounds', () => {
    const g = setup(['vip', 'b']);
    g.act('vip', { type: 'BEGIN' });
    g.act('vip', { type: 'SUBMIT', strokes: [{ pts: [0, 0, 1600, 900, 0, 900, 1600, 0] }] });
    g.act('vip', { type: 'SUBMIT', strokes: [{ pts: [0, 0, 5000, 0] }] });
    g.act('vip', { type: 'SUBMIT', strokes: [{ pts: [0.5, 0, 10, 10] }] });
    g.act('vip', { type: 'SUBMIT', strokes: 'nope' as never });
    expect(g.pub().submitted).toEqual([]);
  });

  it('ends drawing when time is up and lets players take a track back before that', () => {
    const g = setup(['vip', 'b']);
    g.act('vip', { type: 'BEGIN' });
    g.solve('b');
    g.act('b', { type: 'UNSUBMIT' });
    expect(g.pub().submitted).toEqual([]);
    g.solve('b');
    g.wait(90_000);
    expect(g.pub().phase).toBe('drawing');
    g.solve('vip'); // the phone's auto-submit may arrive a little late
    expect(g.pub().phase).toBe('showcase');
  });

  it('moves on after the grace period and skips players who never drew', () => {
    const g = setup(['vip', 'b']);
    g.act('vip', { type: 'BEGIN' });
    g.solve('b');
    g.wait(90_000 + GRACE_MS);
    expect(g.pub().phase).toBe('showcase');
    expect(g.pub().runs.map((r) => r.playerId)).toEqual(['b']);
  });

  it('does not wait for players who left', () => {
    const g = setup(['vip', 'b', 'c']);
    g.act('vip', { type: 'BEGIN' });
    g.solve('vip');
    g.solve('b');
    g.players[2].connected = false;
    g.host.onPlayersChanged();
    expect(g.pub().phase).toBe('showcase');
  });

  it('crowns the winner after the last round', () => {
    const g = setup(['vip', 'b']);
    g.act('vip', { type: 'BEGIN' });
    for (let round = 1; round <= 3; round++) {
      g.solve('vip');
      g.act('vip', { type: 'HURRY' });
      g.act('vip', { type: 'SKIP' });
      expect(g.pub().phase).toBe('roundEnd');
      g.act('vip', { type: 'NEXT_ROUND' });
    }
    expect(g.pub()).toMatchObject({ phase: 'gameOver', winners: ['vip'] });
    g.act('vip', { type: 'PLAY_AGAIN' });
    expect(g.pub().phase).toBe('setup');
  });
});
