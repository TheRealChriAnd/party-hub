import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION, type PhoneToTv, type TvToPhone } from '../core/protocol';
import { HostEngine, type Conn } from './engine';

class FakeConn {
  open = true;
  sent: TvToPhone[] = [];
  private handlers: Record<string, ((arg?: unknown) => void)[]> = {};
  on(event: string, fn: (arg?: unknown) => void) {
    (this.handlers[event] ??= []).push(fn);
    return this;
  }
  send(msg: TvToPhone) {
    this.sent.push(msg);
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }
  emit(event: string, arg?: unknown) {
    for (const fn of this.handlers[event] ?? []) fn(arg);
  }
  receive(msg: PhoneToTv) {
    this.emit('data', msg);
  }
  last<T extends TvToPhone['type']>(type: T) {
    return [...this.sent].reverse().find((m) => m.type === type) as Extract<TvToPhone, { type: T }> | undefined;
  }
}

let engine: HostEngine;
afterEach(() => engine.dispose());

function connect(secret: string, name: string) {
  const conn = new FakeConn();
  engine.attach(conn as unknown as Conn);
  conn.receive({ type: 'JOIN_ROOM', secret, name, version: PROTOCOL_VERSION });
  return conn;
}

describe('HostEngine', () => {
  it('lets a second TV watch without taking a seat or acting', () => {
    engine = new HostEngine('ABCD');
    const anna = connect('p1', 'Anna');
    const screen = new FakeConn();
    engine.attach(screen as unknown as Conn);
    screen.receive({ type: 'JOIN_DISPLAY', version: PROTOCOL_VERSION });

    expect(screen.last('DISPLAY_OK')).toBeDefined();
    expect(screen.last('STATE_SYNC')!.lobby.players.map((p) => p.name)).toEqual(['Anna']);
    expect(engine.getSnapshot().lobby.displays).toBe(1);

    // A display can't take player actions, and it hears the TV's sounds.
    screen.receive({ type: 'SELECT_GAME', gameId: 'everlands' });
    anna.receive({ type: 'SELECT_GAME', gameId: 'everlands' });
    expect(screen.sent.some((m) => m.type === 'SOUND' && m.name === 'select')).toBe(true);
    expect(screen.sent.some((m) => m.type === 'PRIVATE_PAYLOAD')).toBe(false);

    screen.close();
    expect(engine.getSnapshot().lobby.displays).toBe(0);

    const old = new FakeConn();
    engine.attach(old as unknown as Conn);
    old.receive({ type: 'JOIN_DISPLAY', version: PROTOCOL_VERSION - 1 });
    expect(old.last('JOIN_REJECTED')!.reason).toBe('outdated');
  });
  it('lets a player reclaim their spot, keeping VIP through a quick refresh but passing it on after a long absence', () => {
    vi.useFakeTimers();
    engine = new HostEngine('ABCD');
    const anna = connect('p1', 'Anna');
    const bo = connect('p2', 'Bo');
    const vipOf = () => engine.getSnapshot().lobby.players.find((p) => p.isVip)?.id;
    expect(vipOf()).toBe('p1');

    anna.close();
    expect(engine.getSnapshot().lobby.players.find((p) => p.id === 'p1')!.connected).toBe(false);
    vi.advanceTimersByTime(4000);
    expect(vipOf()).toBe('p1');

    const back = connect('p1', 'Anna');
    expect(back.last('JOIN_OK')!.playerId).toBe('p1');
    expect(engine.getSnapshot().lobby.players).toHaveLength(2);

    back.close();
    for (let i = 0; i < 6; i++) {
      bo.receive({ type: 'PING' });
      vi.advanceTimersByTime(4000);
    }
    expect(vipOf()).toBe('p2');
    vi.useRealTimers();
  });

  it('rejects a duplicate name while that player is online, but lets a new device take over an offline name', () => {
    engine = new HostEngine('ABCD');
    const bo = connect('p1', 'Bo');
    const dupe = connect('other', 'bo');
    expect(dupe.last('JOIN_REJECTED')).toBeDefined();

    bo.close();
    const newPhone = connect('new-id', 'Bo');
    expect(newPhone.last('JOIN_OK')!.playerId).toBe('p1');
  });

  it('removes a player who leaves, so the same phone can come back under a new name', () => {
    engine = new HostEngine('ABCD');
    const anna = connect('p1', 'Anna');
    connect('p2', 'Bo');
    anna.receive({ type: 'LEAVE_ROOM' });
    let players = engine.getSnapshot().lobby.players;
    expect(players.map((p) => p.name)).toEqual(['Bo']);
    expect(players[0].isVip).toBe(true);

    const again = connect('p3', 'Annie');
    expect(again.last('JOIN_OK')!.playerId).toBe('p3');
    players = engine.getSnapshot().lobby.players;
    expect(players.map((p) => p.name)).toEqual(['Bo', 'Annie']);
  });

  it('only accepts menu commands from the VIP', () => {
    engine = new HostEngine('ABCD');
    connect('p1', 'Anna');
    const bo = connect('p2', 'Bo');
    bo.receive({ type: 'SELECT_GAME', gameId: 'nope' });
    bo.receive({ type: 'START_GAME', gameId: 'word-rush' });
    expect(engine.getSnapshot().lobby.activeGameId).toBeNull();
  });

  it('does not let another phone take over a seat using the public player id', () => {
    engine = new HostEngine('ABCD');
    connect('secret-anna', 'Anna');
    const annaId = engine.getSnapshot().lobby.players[0].id;
    const eve = connect(annaId, 'Eve');
    expect(eve.last('JOIN_OK')!.playerId).not.toBe(annaId);
    expect(engine.getSnapshot().lobby.players.find((p) => p.id === annaId)!.name).toBe('Anna');
  });

  it('lets only the VIP kick players and change the room language', () => {
    engine = new HostEngine('ABCD', 'sv');
    const anna = connect('s1', 'Anna');
    const bo = connect('s2', 'Bo');
    const [annaId, boId] = engine.getSnapshot().lobby.players.map((p) => p.id);

    bo.receive({ type: 'SET_LANG', lang: 'en' });
    bo.receive({ type: 'KICK_PLAYER', playerId: annaId });
    anna.receive({ type: 'SET_LANG', lang: 'xx' as never });
    anna.receive({ type: 'KICK_PLAYER', playerId: annaId });
    expect(engine.getSnapshot().lobby.lang).toBe('sv');
    expect(engine.getSnapshot().lobby.players).toHaveLength(2);

    anna.receive({ type: 'SET_LANG', lang: 'en' });
    anna.receive({ type: 'KICK_PLAYER', playerId: boId });
    expect(engine.getSnapshot().lobby.lang).toBe('en');
    expect(engine.getSnapshot().lobby.players.map((p) => p.name)).toEqual(['Anna']);
    expect(bo.last('JOIN_REJECTED')!.reason).toBe('kicked');
  });

  it('ignores malformed messages and floods', () => {
    engine = new HostEngine('ABCD');
    const anna = connect('s1', 'Anna');
    for (const bad of [null, 42, 'x', {}, { type: 7 }, { type: 'PLAYER_ACTION', action: null }, { type: 'START_GAME', gameId: {} }]) {
      anna.emit('data', bad);
    }
    for (let i = 0; i < 100; i++) anna.receive({ type: 'PING' });
    expect(anna.sent.filter((m) => m.type === 'PONG').length).toBeLessThan(40);
    expect(engine.getSnapshot().lobby.players).toHaveLength(1);
  });
});
