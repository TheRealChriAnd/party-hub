import { CAST_NAMESPACE, type CastMessage } from '../core/protocol';

/* Google Cast Web Sender. Only works in Chrome (Android / desktop); elsewhere the button stays hidden. */
const SENDER_SDK = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
export const CAST_APP_ID = import.meta.env.VITE_CAST_APP_ID?.trim() || '';

export type CastState = 'unsupported' | 'loading' | 'available' | 'connecting' | 'connected';
/** Why the last cast attempt failed, if it did. */
export type CastError = 'no-receiver' | 'failed' | null;

export interface CastSnapshot {
  state: CastState;
  error: CastError;
  /** Room code reported by the Chromecast we're casting to. */
  roomCode: string | null;
}

type Win = Window & { cast?: any; chrome?: any; __onGCastApiAvailable?: (ok: boolean) => void };

let snapshot: CastSnapshot = { state: 'unsupported', error: null, roomCode: null };
const listeners = new Set<() => void>();
let started = false;
let castContext: any = null;

function set(patch: Partial<CastSnapshot>): void {
  snapshot = { ...snapshot, ...patch };
  listeners.forEach((l) => l());
}

export function subscribeCast(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getCastSnapshot(): CastSnapshot {
  return snapshot;
}

/** Loads the Cast SDK once. Safe to call from every mount. */
export function initCastSender(): void {
  const w = window as Win;
  if (started) return;
  started = true;
  if (!CAST_APP_ID || !('chrome' in w)) return;
  set({ state: 'loading' });

  w.__onGCastApiAvailable = (ok) => {
    if (!ok || !w.cast?.framework) return set({ state: 'unsupported' });
    const fw = w.cast.framework;
    castContext = fw.CastContext.getInstance();
    castContext.setOptions({
      receiverApplicationId: CAST_APP_ID,
      autoJoinPolicy: w.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
    });

    // Chrome often reports "no devices" until its picker has been opened (and always for
    // test devices that aren't registered yet), so the button stays visible regardless.
    const mapState = (s: string): CastState =>
      s === fw.CastState.CONNECTING ? 'connecting' : s === fw.CastState.CONNECTED ? 'connected' : 'available';

    const listenToSession = () => {
      const session = castContext.getCurrentSession();
      if (!session) return;
      session.addMessageListener(CAST_NAMESPACE, (_ns: string, message: string) => {
        try {
          const data = typeof message === 'string' ? JSON.parse(message) : message;
          if (data?.type === 'ROOM' && typeof data.roomCode === 'string') set({ roomCode: data.roomCode });
        } catch { /* ignore malformed */ }
      });
      session.sendMessage(CAST_NAMESPACE, { type: 'GET_ROOM' } satisfies CastMessage).catch(() => {});
    };

    castContext.addEventListener(fw.CastContextEventType.CAST_STATE_CHANGED, (e: any) => set({ state: mapState(e.castState) }));
    castContext.addEventListener(fw.CastContextEventType.SESSION_STATE_CHANGED, (e: any) => {
      if (e.sessionState === fw.SessionState.SESSION_STARTED || e.sessionState === fw.SessionState.SESSION_RESUMED) {
        set({ error: null });
        listenToSession();
      }
    });
    set({ state: mapState(castContext.getCastState()) });
    listenToSession();
  };

  const script = document.createElement('script');
  script.src = SENDER_SDK;
  script.onerror = () => set({ state: 'unsupported' });
  document.head.appendChild(script);
}

/** Asks the Chromecast we're casting to to show another room as a second screen (it refuses if its own room has players). */
export function castWatch(code: string): void {
  if (snapshot.state !== 'connected' || !snapshot.roomCode || snapshot.roomCode === code) return;
  castContext?.getCurrentSession()?.sendMessage(CAST_NAMESPACE, { type: 'WATCH', roomCode: code } satisfies CastMessage).catch(() => {});
}

export function requestCast(): void {
  if (!castContext) return;
  set({ error: null });
  castContext.requestSession().catch((code: unknown) => {
    console.info('Cast request failed:', code);
    if (code === 'cancel') return;
    set({ error: code === 'receiver_unavailable' ? 'no-receiver' : 'failed' });
  });
}
