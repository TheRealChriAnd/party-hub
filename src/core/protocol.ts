import type { Lang } from './i18n';
import type { SoundName } from './sound';

/** Bump when phone ↔ TV messages change, so stale phones are told to reload. */
export const PROTOCOL_VERSION = 3;
/** Prefix for the TV's PeerJS id; the 4-letter room code is appended. */
export const PEER_PREFIX = 'partyhub-v1-';
/** Custom Cast message channel between the casting phone and the TV. */
export const CAST_NAMESPACE = 'urn:x-cast:se.partyhub.room';
export const MAX_PLAYERS = 16;
export const MAX_NAME_LENGTH = 14;
/** Extra screens (e.g. at a friend's place) that mirror the TV without taking a player seat. */
export const MAX_DISPLAYS = 8;

export interface PlayerInfo {
  /** Public id assigned by the TV. Safe to share with everyone. */
  id: string;
  name: string;
  connected: boolean;
  isVip: boolean;
  colorIdx: number;
}

export interface LobbyState {
  roomCode: string;
  lang: Lang;
  players: PlayerInfo[];
  /** Game highlighted in the main menu by the VIP. */
  selectedGameId: string | null;
  activeGameId: string | null;
  /** How many second TVs are watching. */
  displays: number;
}

export interface GameAction {
  type: string;
  [key: string]: unknown;
}

export type RejectReason = 'outdated' | 'noName' | 'nameTaken' | 'full' | 'kicked';

export type Notice =
  | { code: 'tooFewPlayers'; count: number }
  | { code: 'tooManyPlayers'; count: number }
  | { code: 'startFailed' };

export type PhoneToTv =
  /**
   * `secret` is a random token only this phone knows. Sending it again reclaims the same seat
   * after a refresh. It is never shared with other players (unlike the public player id).
   */
  | { type: 'JOIN_ROOM'; secret: string; name: string; version: number }
  /** A second TV: receives the public state and the TV's sounds, never private data. */
  | { type: 'JOIN_DISPLAY'; version: number }
  /** Player leaves for good (frees their name and team spot). */
  | { type: 'LEAVE_ROOM' }
  | { type: 'SELECT_GAME'; gameId: string }
  | { type: 'START_GAME'; gameId: string }
  | { type: 'END_GAME' }
  | { type: 'SET_LANG'; lang: Lang }
  | { type: 'KICK_PLAYER'; playerId: string }
  | { type: 'PLAYER_ACTION'; action: GameAction }
  | { type: 'PING' };

export type TvToPhone =
  | { type: 'JOIN_OK'; playerId: string }
  | { type: 'DISPLAY_OK' }
  /** Sound the TV played, so second TVs can play it too. */
  | { type: 'SOUND'; name: SoundName }
  | { type: 'JOIN_REJECTED'; reason: RejectReason }
  /** Public state, sent to everyone. `tvNow` lets phones sync their clocks to the TV's. */
  | { type: 'STATE_SYNC'; lobby: LobbyState; game: unknown; tvNow: number }
  /** Secret state (e.g. the word to describe), sent only to its owner. */
  | { type: 'PRIVATE_PAYLOAD'; data: unknown }
  | { type: 'PONG'; tvNow: number }
  | { type: 'NOTICE'; notice: Notice };

/** Messages on the Cast channel (phone that started casting ↔ Chromecast). */
export type CastMessage =
  | { type: 'GET_ROOM' }
  | { type: 'ROOM'; roomCode: string }
  /** Phone → Chromecast: become a second screen for this room (if nobody has joined the TV's own room). */
  | { type: 'WATCH'; roomCode: string };
