import type { ComponentType, LazyExoticComponent } from 'react';
import type { Dictionary, Lang } from '../core/i18n';
import type { GameAction, LobbyState, PlayerInfo } from '../core/protocol';
import type { SoundName } from '../core/sound';

/** Services the TV engine gives a running game. */
export interface GameHostContext {
  /** Snapshot of all players in the room (including disconnected ones). */
  players(): PlayerInfo[];
  /** Call after any state change to re-broadcast public + private state. */
  update(): void;
  sound(name: SoundName): void;
  now(): number;
}

/**
 * Authoritative game logic. Runs only on the TV.
 * Treat every action as untrusted input: validate types and ranges before using them.
 */
export interface GameHost {
  getPublicState(): unknown;
  /** Secret data for one player, or null. Never put secrets in the public state. */
  getPrivateState(playerId: string): unknown;
  handleAction(playerId: string, action: GameAction): void;
  onPlayersChanged?(): void;
  dispose(): void;
}

export interface TVGameProps<Pub = any> {
  state: Pub;
  lobby: LobbyState;
  /** The TV's clock. On a second TV this is corrected for the difference to the main TV. */
  tvNow(): number;
}

export interface PhoneGameProps<Pub = any, Priv = any> {
  state: Pub;
  privateState: Priv | null;
  lobby: LobbyState;
  me: PlayerInfo;
  sendAction(action: GameAction): void;
  /** Current time on the TV's clock (use for countdowns). */
  tvNow(): number;
}

export interface GameModule {
  id: string;
  text: Dictionary<{ title: string; description: string }>;
  /** Line icon shown on the game card (e.g. from lucide-react). */
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  minPlayers: number;
  maxPlayers: number;
  /** Whether the TV should show how to join (room code) for this game state. Hidden when omitted. */
  showJoinInfo?(state: any): boolean;
  /** Lazily loaded so word lists etc. are only downloaded when the game is played, in the room's language. */
  loadHost(lang: Lang): Promise<(ctx: GameHostContext) => GameHost>;
  TVView: LazyExoticComponent<ComponentType<TVGameProps>>;
  PhoneView: LazyExoticComponent<ComponentType<PhoneGameProps>>;
}
