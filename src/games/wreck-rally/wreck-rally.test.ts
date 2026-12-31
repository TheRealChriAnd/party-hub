import { describe, expect, it } from 'vitest';
import type { PlayerInfo } from '../../core/protocol';
import type { GameHostContext } from '../types';
import type { Course, Hazard } from './courses';
import { WreckRallyHost } from './host';
import { COUNTDOWN_MS, KILL_POINTS, PLACE_POINTS, type WrAction } from './rules';
import { RaceWorld } from './world';

/** A flat strip with the finish at x = 30. */
function strip(hazards: Hazard[] = []): Course {
  return {
    id: 'test', chains: [[[-14, 12], [-14, 0], [80, 0], [80, 12]]], hazards, spawns: [0, 4, 8, 12, 16, 20, 24], startX: 0, finishX: 30,
    theme: { sky: ['#000', '#000'], hills: '#000', ground: '#000', edge: '#000' },
  };
}

function run(w: RaceWorld, seconds: number, each?: () => void) {
  w.goAt = 0;
  for (let i = 0; i < seconds * 60; i++) {
    each?.();
    w.step();
  }
}

describe('Wreck Rally world', () => {
  it('drives to the finish on gas and records the place', () => {
    const w = new RaceWorld(strip(), [{ id: 'a', color: '#f00', vehicle: 'wheelchair' }, { id: 'b', color: '#0f0', vehicle: 'cart' }]);
    w.started = true;
    w.setInput('a', 1, 0);
    run(w, 8);
    const a = w.racer('a')!;
    expect(a.status).toBe('done');
    expect(a.place).toBe(1);
    expect(w.finishes).toEqual(['a']);
    // b never pressed gas: left behind by the camera, it is brought back to the pack rather than killed.
    expect(w.racer('b')!).toMatchObject({ status: 'ride', place: 0, deaths: 0 });
  });

  it('an explosion kills riders and credits the owner', () => {
    const w = new RaceWorld(strip(), [{ id: 'a', color: '#f00', vehicle: 'wheelchair' }, { id: 'b', color: '#0f0', vehicle: 'segway' }]);
    w.started = true;
    run(w, 0.5);
    const p = w.racer('b')!.rig!.chassis.getPosition();
    w.explode(p.x, p.y, 'a');
    run(w, 0.2);
    expect(w.racer('b')!.status).toBe('dead');
    expect(w.racer('a')!.kills).toBe(1);
    expect(w.deaths).toContainEqual({ victim: 'b', killer: 'a', cause: 'boom' });
    expect(w.fx.some((f) => f.t === 'blood')).toBe(true);
  });

  it('a saw blade cuts riders apart', () => {
    const w = new RaceWorld(strip([{ t: 'saw', x: 6, y: 1.4, r: 0.9 }]), [{ id: 'a', color: '#f00', vehicle: 'wheelchair' }]);
    w.started = true;
    w.setInput('a', 1, 0);
    run(w, 4);
    const a = w.racer('a')!;
    expect(a.deaths).toBeGreaterThan(0);
    expect(w.deaths[0]).toMatchObject({ victim: 'a', cause: 'saw' });
  });

  it('respawns a dead rider and keeps the old body as a corpse', () => {
    const w = new RaceWorld(strip(), [{ id: 'a', color: '#f00', vehicle: 'wheelchair' }]);
    w.started = true;
    run(w, 0.5);
    const first = w.racer('a')!.rig;
    const p = first!.chassis.getPosition();
    w.explode(p.x, p.y, null);
    run(w, 3.5);
    const a = w.racer('a')!;
    expect(a.status).toBe('ride');
    expect(a.rig).not.toBe(first);
    expect(a.corpses).toContain(first);
  });
});

function setup(names: string[]) {
  const players: PlayerInfo[] = names.map((n, i) => ({ id: n, name: n, connected: true, isVip: i === 0, colorIdx: i }));
  let now = 1000;
  const ctx: GameHostContext = { players: () => players, update: () => {}, sound: () => {}, now: () => now };
  const host = new WreckRallyHost(ctx);
  const act = (id: string, a: WrAction) => host.handleAction(id, a);
  const pub = () => host.getPublicState();
  const wait = (ms: number) => {
    for (let t = 0; t < ms; t += 100) {
      now += 100;
      host.tick();
    }
  };
  return { host, act, pub, wait, players };
}

describe('Wreck Rally host', () => {
  it('runs setup → countdown → race → results → game over', () => {
    const g = setup(['vip', 'b']);
    g.act('b', { type: 'BEGIN' });
    expect(g.pub().phase).toBe('setup');
    g.act('b', { type: 'PICK_VEHICLE', vehicle: 'toilet' });
    g.act('b', { type: 'PICK_VEHICLE', vehicle: 'tank' as never });
    expect(g.pub().vehicles.b).toBe('toilet');
    g.act('vip', { type: 'SET_SETTINGS', settings: { rounds: 4 } });
    expect(g.pub().settings.rounds).toBe(3);
    g.act('vip', { type: 'SET_SETTINGS', settings: { rounds: 5 } });
    g.act('vip', { type: 'BEGIN' });
    expect(g.pub()).toMatchObject({ phase: 'countdown', round: 1, courseId: 'sunday' });
    expect(Object.keys(g.pub().live).sort()).toEqual(['b', 'vip']);
    expect(g.host.world!.racer('b')!.vehicle).toBe('toilet');

    g.wait(COUNTDOWN_MS + 100);
    expect(g.pub().phase).toBe('race');
    g.act('vip', { type: 'INPUT', gas: 7, lean: 'x' as never });
    expect(g.host.world!.racer('vip')).toMatchObject({ gas: 0, lean: 0 });
    g.act('vip', { type: 'INPUT', gas: 1, lean: -1 });
    expect(g.host.world!.racer('vip')).toMatchObject({ gas: 1, lean: -1 });

    // Fake a finish and a kill, then let the VIP end the race.
    const w = g.host.world!;
    const b = w.racer('b')!;
    b.status = 'done';
    b.place = 1;
    w.racer('vip')!.kills = 2;
    w.finishes.push('b');
    g.wait(100);
    expect(g.pub().closeAt).toBeGreaterThan(0);
    g.act('b', { type: 'END_RACE' });
    expect(g.pub().phase).toBe('race');
    g.act('vip', { type: 'END_RACE' });
    const s = g.pub();
    expect(s.phase).toBe('roundEnd');
    expect(s.results.map((r) => r.id)).toEqual(['b', 'vip']);
    expect(s.scores).toEqual({ b: PLACE_POINTS[0], vip: 2 * KILL_POINTS });

    for (let r = 2; r <= 5; r++) {
      g.act('vip', { type: 'NEXT_ROUND' });
      expect(g.pub()).toMatchObject({ phase: 'countdown', round: r });
      g.wait(COUNTDOWN_MS + 100);
      g.act('vip', { type: 'END_RACE' });
    }
    g.act('vip', { type: 'NEXT_ROUND' });
    expect(g.pub().phase).toBe('gameOver');
    expect(g.pub().winners).toEqual(['b']);
    expect(g.host.world).toBeNull();
    g.act('vip', { type: 'PLAY_AGAIN' });
    expect(g.pub()).toMatchObject({ phase: 'setup', round: 0, scores: {} });
    g.host.dispose();
  });

  it('ends the race when everyone still connected has finished', () => {
    const g = setup(['vip', 'b']);
    g.act('vip', { type: 'BEGIN' });
    g.wait(COUNTDOWN_MS + 100);
    const w = g.host.world!;
    g.players[1].connected = false;
    g.host.onPlayersChanged();
    expect(w.racer('b')!.active).toBe(false);
    const v = w.racer('vip')!;
    v.status = 'done';
    v.place = 1;
    g.wait(100);
    expect(g.pub().phase).toBe('roundEnd');
    g.host.dispose();
  });
});
