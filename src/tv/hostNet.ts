import Peer from 'peerjs';
import type { Lang } from '../core/i18n';
import { PEER_PREFIX } from '../core/protocol';
import { randomRoomCode } from '../core/ids';
import { HostEngine } from './engine';

const STORED_CODE_KEY = 'partyhub.tv.roomCode';

/**
 * Registers the TV on the free PeerJS signaling server as `partyhub-v1-<CODE>`.
 * Phones then open a direct WebRTC data channel to it. After a TV refresh we try to
 * reclaim the same code so phones reconnect on their own.
 */
export function startHost(lang: Lang, onReady: (engine: HostEngine) => void, onFatal: () => void): () => void {
  let peer: Peer | null = null;
  let engine: HostEngine | null = null;
  let stopped = false;
  let attempts = 0;
  const storedCode = sessionStorage.getItem(STORED_CODE_KEY);

  const open = () => {
    if (stopped) return;
    // The signaling server may hold the old id for a few seconds after a refresh.
    const code = storedCode && attempts < 3 ? storedCode : randomRoomCode();
    attempts++;
    const p = new Peer(PEER_PREFIX + code, { debug: 1 });
    peer = p;

    // PeerJS fires 'open' again after every signaling reconnect. The engine (and its connection
    // listener) must only be made once, or each phone gets attached twice and every action runs twice.
    p.on('connection', (conn) => engine?.attach(conn));
    p.on('open', () => {
      if (engine) return;
      sessionStorage.setItem(STORED_CODE_KEY, code);
      engine = new HostEngine(code, lang);
      onReady(engine);
    });

    p.on('error', (err) => {
      const type = (err as { type?: string }).type;
      if (!engine) {
        p.destroy();
        if (type === 'unavailable-id' && attempts < 8) {
          setTimeout(open, storedCode && attempts < 3 ? 2000 : 0);
        } else if (attempts < 8) {
          setTimeout(open, 2000);
        } else {
          onFatal();
        }
        return;
      }
      // peer-unavailable etc. after we're up are harmless for the host.
      console.warn('peer error', type, err);
    });

    p.on('disconnected', () => {
      // Lost the signaling server (not the players). Reconnect so new phones can still join.
      if (!stopped && !p.destroyed) setTimeout(() => !p.destroyed && p.reconnect(), 1500);
    });
  };

  open();

  return () => {
    stopped = true;
    engine?.dispose();
    peer?.destroy();
  };
}
