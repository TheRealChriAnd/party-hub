import Peer, { type DataConnection } from 'peerjs';
import {
  PEER_PREFIX, PROTOCOL_VERSION,
  type GameAction, type LobbyState, type Notice, type PhoneToTv, type RejectReason, type TvToPhone,
} from '../core/protocol';
import { randomId } from '../core/ids';
import { playSound } from '../core/sound';
import type { Lang } from '../core/i18n';
import type { STRINGS } from '../core/strings';

export type ClientStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export type ClientError =
  | { code: RejectReason | 'noWebrtc' }
  /** `server`: never reached the connection server. `tv`: reached it, but no direct link to the TV. */
  | { code: 'connectFailed'; stage: 'server' | 'tv' }
  | { code: 'roomNotFound'; roomCode: string };

export function errorText(t: (typeof STRINGS)[Lang], error: ClientError): string {
  if (error.code === 'roomNotFound') return t.roomNotFound(error.roomCode);
  if (error.code === 'connectFailed') return error.stage === 'server' ? t.connectFailedServer : t.connectFailedTv;
  if (error.code === 'noWebrtc') return t.noWebrtc;
  return t.reject[error.code];
}

export interface ClientState {
  status: ClientStatus;
  error: ClientError | null;
  notice: Notice | null;
  roomCode: string | null;
  playerId: string | null;
  lobby: LobbyState | null;
  game: unknown;
  privateData: unknown;
}

interface StoredSession {
  roomCode: string;
  name: string;
  /** Private reconnect token; see JOIN_ROOM in protocol.ts. */
  secret: string;
}

const SESSION_KEY = 'partyhub.session';
const DISPLAY_SESSION_KEY = 'partyhub.display';
export const LAST_ROOM_KEY = 'partyhub.lastRoom';
const PING_MS = 3000;
const SILENCE_TIMEOUT_MS = 10_000;
const CONNECT_TIMEOUT_MS = 12_000;

export function loadSession(key = SESSION_KEY): StoredSession | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    return s && typeof s.roomCode === 'string' && typeof s.name === 'string' && typeof s.secret === 'string' ? s : null;
  } catch {
    return null;
  }
}

function saveSession(key: string, s: StoredSession | null): void {
  if (s) sessionStorage.setItem(key, JSON.stringify(s));
  else sessionStorage.removeItem(key);
}

export class GameClient {
  private state: ClientState = {
    status: 'idle', error: null, notice: null, roomCode: null, playerId: null, lobby: null, game: null, privateData: null,
  };
  private listeners = new Set<() => void>();
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private session: StoredSession | null = null;
  private everJoined = false;
  /** How far the latest connection attempt got. */
  private reachedServer = false;
  private generation = 0;
  private retries = 0;
  private lastHeard = 0;
  private tvOffset = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly sessionKey: string;

  /** `display`: join as a second TV (public state + sounds) instead of as a player. */
  constructor(private readonly display = false) {
    this.sessionKey = display ? DISPLAY_SESSION_KEY : SESSION_KEY;
    document.addEventListener('visibilitychange', () => {
      // Phones freeze background tabs; when we come back, reconnect at once if the link died.
      if (document.visibilityState !== 'visible' || !this.session) return;
      if (this.state.status === 'connected' && Date.now() - this.lastHeard > SILENCE_TIMEOUT_MS) this.connect();
      if (this.state.status === 'reconnecting') this.connect();
    });
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getState = () => this.state;

  tvNow = () => Date.now() + this.tvOffset;

  private set(patch: Partial<ClientState>): void {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  /** Room this client was in before a refresh, if any. */
  storedSession(): StoredSession | null {
    return loadSession(this.sessionKey);
  }

  join(roomCode: string, name: string): void {
    const prev = loadSession(this.sessionKey);
    const secret = prev && prev.roomCode === roomCode ? prev.secret : randomId();
    this.session = { roomCode, name, secret };
    saveSession(this.sessionKey, this.session);
    this.everJoined = false;
    this.reachedServer = false;
    this.retries = 0;
    this.set({ roomCode, error: null, lobby: null, game: null, privateData: null });
    this.connect();
  }

  /** Starts a fresh connection attempt right away, e.g. after the user allowed local network access. */
  retryNow(): void {
    if (!this.session || this.state.status === 'connected') return;
    this.retries = 0;
    this.set({ error: null });
    this.connect();
  }

  /** Tells the TV we're leaving for good, so the same phone can rejoin later with a new name. */
  leave(): void {
    this.send({ type: 'LEAVE_ROOM' });
    if (this.session) sessionStorage.setItem(LAST_ROOM_KEY, this.session.roomCode);
    this.session = null;
    saveSession(this.sessionKey, null);
    // Give the LEAVE message a moment to go out before closing the connection.
    const { conn, peer } = this;
    this.conn = null;
    this.peer = null;
    this.teardown();
    setTimeout(() => {
      conn?.close();
      peer?.destroy();
    }, 400);
    this.set({ status: 'idle', roomCode: null, playerId: null, lobby: null, game: null, privateData: null, error: null });
  }

  send(msg: PhoneToTv): void {
    if (this.conn?.open) this.conn.send(msg);
  }

  sendAction = (action: GameAction) => this.send({ type: 'PLAYER_ACTION', action });

  private teardown(): void {
    this.generation++;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
    this.conn?.close();
    this.conn = null;
    this.peer?.destroy();
    this.peer = null;
  }

  private connect(): void {
    if (!this.session) return;
    this.teardown();
    const gen = this.generation;
    const { roomCode } = this.session;
    this.set({ status: this.everJoined ? 'reconnecting' : 'connecting' });
    if (typeof RTCPeerConnection === 'undefined') {
      this.fail({ code: 'noWebrtc' });
      return;
    }

    const alive = () => gen === this.generation;
    const peer = new Peer({ debug: 1 });
    this.peer = peer;

    peer.on('open', () => {
      if (!alive()) return;
      this.reachedServer = true;
      const conn = peer.connect(PEER_PREFIX + roomCode, { reliable: true });
      this.conn = conn;
      conn.on('open', () => {
        if (!alive() || !this.session) return;
        this.lastHeard = Date.now();
        conn.send(
          (this.display
            ? { type: 'JOIN_DISPLAY', version: PROTOCOL_VERSION }
            : { type: 'JOIN_ROOM', secret: this.session.secret, name: this.session.name, version: PROTOCOL_VERSION }) satisfies PhoneToTv,
        );
        this.pingTimer = setInterval(() => {
          if (Date.now() - this.lastHeard > SILENCE_TIMEOUT_MS) this.lost(gen);
          else this.send({ type: 'PING' });
        }, PING_MS);
      });
      conn.on('data', (d) => alive() && this.onData(d as TvToPhone));
      conn.on('close', () => this.lost(gen));
      conn.on('error', () => this.lost(gen));
    });

    peer.on('error', (err) => {
      const type = (err as { type?: string }).type;
      if (type === 'peer-unavailable' && !this.everJoined) {
        this.fail({ code: 'roomNotFound', roomCode });
        return;
      }
      if (type === 'browser-incompatible') {
        this.fail({ code: 'noWebrtc' });
        return;
      }
      console.warn('Peer error', type, err);
      this.lost(gen);
    });

    this.timers.push(setTimeout(() => this.state.status !== 'connected' && this.lost(gen), CONNECT_TIMEOUT_MS));
  }

  private lost(gen: number): void {
    if (gen !== this.generation || !this.session) return;
    if (!this.everJoined && this.retries >= 2) {
      this.fail({ code: 'connectFailed', stage: this.reachedServer ? 'tv' : 'server' });
      return;
    }
    this.teardown();
    const delay = Math.min(1000 * 2 ** this.retries, 5000);
    this.retries++;
    this.set({ status: this.everJoined ? 'reconnecting' : 'connecting' });
    this.timers.push(setTimeout(() => this.connect(), delay));
  }

  private fail(error: ClientError): void {
    this.teardown();
    this.set({ status: 'error', error });
  }

  private onData(msg: TvToPhone): void {
    this.lastHeard = Date.now();
    switch (msg.type) {
      case 'JOIN_OK':
        this.everJoined = true;
        this.retries = 0;
        this.set({ status: 'connected', playerId: msg.playerId, error: null });
        break;
      case 'DISPLAY_OK':
        this.everJoined = true;
        this.retries = 0;
        this.set({ status: 'connected', playerId: null, error: null });
        break;
      case 'SOUND':
        if (this.display) playSound(msg.name);
        break;
      case 'JOIN_REJECTED':
        this.session = null;
        saveSession(this.sessionKey, null);
        this.fail({ code: msg.reason });
        break;
      case 'STATE_SYNC':
        this.tvOffset = msg.tvNow - Date.now();
        this.set({ lobby: msg.lobby, game: msg.game });
        break;
      case 'PRIVATE_PAYLOAD':
        this.set({ privateData: msg.data });
        break;
      case 'PONG':
        this.tvOffset = msg.tvNow - Date.now();
        break;
      case 'NOTICE':
        this.set({ notice: msg.notice });
        if (this.noticeTimer) clearTimeout(this.noticeTimer);
        this.noticeTimer = setTimeout(() => this.set({ notice: null }), 4000);
        break;
    }
  }
}
