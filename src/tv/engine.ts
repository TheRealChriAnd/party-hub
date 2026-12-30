import type { DataConnection } from 'peerjs';
import { isLang, type Lang } from '../core/i18n';
import {
  MAX_DISPLAYS, MAX_PLAYERS, PROTOCOL_VERSION,
  type LobbyState, type PhoneToTv, type PlayerInfo, type RejectReason, type TvToPhone,
} from '../core/protocol';
import { sanitizeName } from '../core/ids';
import { playSound, type SoundName } from '../core/sound';
import { GAMES, getGame } from '../games/registry';
import type { GameHost, GameModule } from '../games/types';

/** Minimal connection surface so the engine can be tested without WebRTC. */
export type Conn = Pick<DataConnection, 'send' | 'close' | 'on' | 'open'>;

interface PlayerRecord {
  info: PlayerInfo;
  /** Private reconnect token known only to the player's phone. */
  secret: string;
  conn: Conn | null;
  lastSeen: number;
  disconnectedAt: number;
  lastPrivateJson: string | undefined;
}

export interface EngineSnapshot {
  lobby: LobbyState;
  game: unknown;
  gameModule: GameModule | null;
}

const HEARTBEAT_TIMEOUT_MS = 12_000;
const LOBBY_FORGET_MS = 90_000;
/** A VIP who refreshes or locks their phone keeps the crown for a while before it moves on. */
const VIP_GRACE_MS = 20_000;
/** Messages per second a single phone may send before the rest are dropped. */
const RATE_LIMIT_PER_SEC = 30;
const MAX_SECRET_LENGTH = 64;

/** The single source of truth for the room. Lives in the TV page. */
export class HostEngine {
  private players: PlayerRecord[] = [];
  private connToPlayer = new Map<Conn, string>();
  /** Second TVs, with when we last heard from them. */
  private displays = new Map<Conn, number>();
  private rate = new WeakMap<Conn, { windowStart: number; count: number }>();
  private selectedGameId: string | null = GAMES[0]?.id ?? null;
  private active: { module: GameModule; host: GameHost } | null = null;
  private starting = false;
  private nextColor = 0;
  private nextId = 1;
  private listeners = new Set<() => void>();
  private snapshot: EngineSnapshot;
  private watchdog: ReturnType<typeof setInterval>;

  constructor(
    readonly roomCode: string,
    private lang: Lang = 'en',
  ) {
    this.snapshot = this.buildSnapshot();
    this.watchdog = setInterval(() => this.checkHeartbeats(), 2000);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  attach(conn: Conn): void {
    conn.on('data', (raw) => this.onMessage(conn, raw));
    conn.on('close', () => this.onClose(conn));
    conn.on('error', () => this.onClose(conn));
  }

  dispose(): void {
    clearInterval(this.watchdog);
    this.active?.host.dispose();
  }

  private send(conn: Conn | null, msg: TvToPhone): void {
    if (!conn || !conn.open) return;
    try {
      conn.send(msg);
    } catch (err) {
      console.warn('send failed', err);
    }
  }

  private recordFor(conn: Conn): PlayerRecord | undefined {
    const id = this.connToPlayer.get(conn);
    return id ? this.players.find((p) => p.info.id === id) : undefined;
  }

  private overRateLimit(conn: Conn): boolean {
    const now = Date.now();
    const r = this.rate.get(conn);
    if (!r || now - r.windowStart >= 1000) {
      this.rate.set(conn, { windowStart: now, count: 1 });
      return false;
    }
    return ++r.count > RATE_LIMIT_PER_SEC;
  }

  /** Everything from a phone is untrusted: check shapes before acting on it. */
  private onMessage(conn: Conn, raw: unknown): void {
    if (!raw || typeof raw !== 'object' || typeof (raw as { type?: unknown }).type !== 'string') return;
    if (this.overRateLimit(conn)) return;
    const msg = raw as PhoneToTv;
    if (this.displays.has(conn)) {
      this.displays.set(conn, Date.now());
      if (msg.type === 'PING') this.send(conn, { type: 'PONG', tvNow: Date.now() });
      return;
    }
    const rec = this.recordFor(conn);
    if (rec) rec.lastSeen = Date.now();

    if (msg.type === 'PING') {
      this.send(conn, { type: 'PONG', tvNow: Date.now() });
      return;
    }
    if (msg.type === 'JOIN_ROOM') {
      this.handleJoin(conn, msg);
      return;
    }
    if (msg.type === 'JOIN_DISPLAY') {
      if (!rec) this.handleDisplay(conn, msg);
      return;
    }
    if (!rec) return;
    const isVip = rec.info.isVip;

    switch (msg.type) {
      case 'SELECT_GAME':
        if (isVip && !this.active && getGame(msg.gameId) && this.selectedGameId !== msg.gameId) {
          this.selectedGameId = msg.gameId;
          this.sound('select');
          this.update();
        }
        break;
      case 'START_GAME':
        if (isVip && !this.active) void this.startGame(msg.gameId, conn);
        break;
      case 'END_GAME':
        if (isVip && this.active) this.endGame();
        break;
      case 'SET_LANG':
        // Locked during a game: the word list is loaded in the room's language at start.
        if (isVip && !this.active && isLang(msg.lang) && msg.lang !== this.lang) {
          this.lang = msg.lang;
          this.update();
        }
        break;
      case 'KICK_PLAYER': {
        const target = this.players.find((p) => p.info.id === msg.playerId);
        if (isVip && target && target !== rec) this.removePlayer(target, 'kicked');
        break;
      }
      case 'PLAYER_ACTION':
        if (this.active && msg.action && typeof msg.action === 'object' && typeof msg.action.type === 'string') {
          try {
            this.active.host.handleAction(rec.info.id, msg.action);
          } catch (err) {
            console.error('Game action failed', msg.action, err);
          }
        }
        break;
      case 'LEAVE_ROOM':
        this.removePlayer(rec);
        break;
    }
  }

  private removePlayer(rec: PlayerRecord, reason?: RejectReason): void {
    const conn = rec.conn;
    if (conn) {
      this.connToPlayer.delete(conn);
      if (reason) this.send(conn, { type: 'JOIN_REJECTED', reason });
      setTimeout(() => conn.close(), 500);
    }
    this.players = this.players.filter((p) => p !== rec);
    this.playersChanged();
  }

  private handleJoin(conn: Conn, msg: Extract<PhoneToTv, { type: 'JOIN_ROOM' }>): void {
    const reject = (reason: RejectReason) => {
      this.send(conn, { type: 'JOIN_REJECTED', reason });
      setTimeout(() => conn.close(), 500);
    };
    if (msg.version !== PROTOCOL_VERSION) return reject('outdated');
    const name = sanitizeName(String(msg.name ?? ''));
    if (!name) return reject('noName');
    const secret = typeof msg.secret === 'string' ? msg.secret.slice(0, MAX_SECRET_LENGTH) : '';

    let rec = secret ? this.players.find((p) => p.secret === secret) : undefined;
    if (!rec) {
      // Same name as a disconnected player = that player coming back on a new tab/device.
      const sameName = this.players.find((p) => p.info.name.toLowerCase() === name.toLowerCase());
      if (sameName?.info.connected) return reject('nameTaken');
      rec = sameName;
    }
    if (!rec) {
      if (this.players.length >= MAX_PLAYERS) return reject('full');
      rec = {
        info: { id: `p${this.nextId++}`, name, connected: true, isVip: false, colorIdx: this.nextColor++ },
        secret,
        conn: null,
        lastSeen: 0,
        disconnectedAt: 0,
        lastPrivateJson: undefined,
      };
      this.players.push(rec);
      this.sound('join');
    }

    if (rec.conn && rec.conn !== conn) {
      const old = rec.conn;
      this.connToPlayer.delete(old);
      old.close();
    }
    rec.conn = conn;
    rec.secret = secret;
    rec.info.connected = true;
    rec.info.name = name;
    rec.lastSeen = Date.now();
    rec.lastPrivateJson = undefined;
    this.connToPlayer.set(conn, rec.info.id);

    this.send(conn, { type: 'JOIN_OK', playerId: rec.info.id });
    this.playersChanged();
  }

  private handleDisplay(conn: Conn, msg: Extract<PhoneToTv, { type: 'JOIN_DISPLAY' }>): void {
    const reason: RejectReason | null = msg.version !== PROTOCOL_VERSION ? 'outdated' : this.displays.size >= MAX_DISPLAYS ? 'full' : null;
    if (reason) {
      this.send(conn, { type: 'JOIN_REJECTED', reason });
      setTimeout(() => conn.close(), 500);
      return;
    }
    this.displays.set(conn, Date.now());
    this.send(conn, { type: 'DISPLAY_OK' });
    this.update();
  }

  /** Plays on this TV and on every second TV. */
  private sound = (name: SoundName): void => {
    playSound(name);
    for (const conn of this.displays.keys()) this.send(conn, { type: 'SOUND', name });
  };

  private onClose(conn: Conn): void {
    if (this.displays.delete(conn)) {
      this.update();
      return;
    }
    const rec = this.recordFor(conn);
    this.connToPlayer.delete(conn);
    if (!rec || rec.conn !== conn) return;
    rec.conn = null;
    rec.info.connected = false;
    rec.disconnectedAt = Date.now();
    this.playersChanged();
  }

  private checkHeartbeats(): void {
    const now = Date.now();
    for (const [conn, lastSeen] of this.displays) {
      if (now - lastSeen > HEARTBEAT_TIMEOUT_MS) {
        conn.close();
        this.onClose(conn);
      }
    }
    for (const rec of this.players) {
      if (rec.conn && now - rec.lastSeen > HEARTBEAT_TIMEOUT_MS) {
        const conn = rec.conn;
        conn.close();
        this.onClose(conn);
      }
    }
    if (!this.active) {
      const before = this.players.length;
      this.players = this.players.filter((p) => p.info.connected || now - p.disconnectedAt < LOBBY_FORGET_MS);
      if (this.players.length !== before) {
        this.playersChanged();
        return;
      }
    }
    if (this.ensureVip()) this.update();
  }

  /** Returns true if the VIP changed. */
  private ensureVip(): boolean {
    const vip = this.players.find((p) => p.info.isVip);
    if (vip && (vip.info.connected || Date.now() - vip.disconnectedAt < VIP_GRACE_MS)) return false;
    const next = this.players.find((p) => p.info.connected);
    if (!next || next === vip) return false;
    for (const p of this.players) p.info.isVip = p === next;
    return true;
  }

  private playersChanged(): void {
    this.ensureVip();
    try {
      this.active?.host.onPlayersChanged?.();
    } catch (err) {
      console.error('Game onPlayersChanged failed', err);
    }
    this.update();
  }

  private async startGame(gameId: unknown, conn: Conn): Promise<void> {
    const mod = getGame(typeof gameId === 'string' ? gameId : null);
    if (!mod || this.starting) return;
    const count = this.players.filter((p) => p.info.connected).length;
    if (count < mod.minPlayers) {
      this.send(conn, { type: 'NOTICE', notice: { code: 'tooFewPlayers', count: mod.minPlayers } });
      return;
    }
    if (count > mod.maxPlayers) {
      this.send(conn, { type: 'NOTICE', notice: { code: 'tooManyPlayers', count: mod.maxPlayers } });
      return;
    }
    this.starting = true;
    try {
      const createHost = await mod.loadHost(this.lang);
      this.active = {
        module: mod,
        host: createHost({
          players: () => this.players.map((p) => ({ ...p.info })),
          update: () => this.update(),
          sound: this.sound,
          now: () => Date.now(),
        }),
      };
      this.selectedGameId = mod.id;
      this.sound('start');
    } catch (err) {
      console.error('Failed to start game', err);
      this.send(conn, { type: 'NOTICE', notice: { code: 'startFailed' } });
    } finally {
      this.starting = false;
    }
    this.update();
  }

  private endGame(): void {
    this.active?.host.dispose();
    this.active = null;
    this.update();
  }

  private buildSnapshot(): EngineSnapshot {
    return {
      lobby: {
        roomCode: this.roomCode,
        lang: this.lang,
        players: this.players.map((p) => ({ ...p.info })),
        selectedGameId: this.selectedGameId,
        activeGameId: this.active?.module.id ?? null,
        displays: this.displays.size,
      },
      game: this.active ? structuredClone(this.active.host.getPublicState()) : null,
      gameModule: this.active?.module ?? null,
    };
  }

  /** Rebuilds state, re-renders the TV and syncs every phone. */
  update(): void {
    this.snapshot = this.buildSnapshot();
    const { lobby, game } = this.snapshot;
    for (const rec of this.players) {
      if (!rec.conn) continue;
      // Private payload first so the clue-giver's word is there when the public state says "playing".
      const priv = this.active ? (this.active.host.getPrivateState(rec.info.id) ?? null) : null;
      const json = JSON.stringify(priv);
      if (json !== rec.lastPrivateJson) {
        rec.lastPrivateJson = json;
        this.send(rec.conn, { type: 'PRIVATE_PAYLOAD', data: priv });
      }
      this.send(rec.conn, { type: 'STATE_SYNC', lobby, game, tvNow: Date.now() });
    }
    for (const conn of this.displays.keys()) this.send(conn, { type: 'STATE_SYNC', lobby, game, tvNow: Date.now() });
    for (const l of this.listeners) l();
  }
}
