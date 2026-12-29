import { CAST_NAMESPACE, type CastMessage } from '../core/protocol';

/* Google Cast Web Sender. Only works in Chrome (Android / desktop); elsewhere the button stays hidden. */
const SENDER_SDK = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
export const CAST_APP_ID = import.meta.env.VITE_CAST_APP_ID?.trim() || '';

export type CastState = 'unsupported' | 'no-devices' | 'available' | 'connecting' | 'connected';

type Win = Window & { cast?: any; chrome?: any; __onGCastApiAvailable?: (ok: boolean) => void };

let started = false;
let castContext: any = null;

export function initCastSender(onState: (s: CastState) => void, onRoomCode: (code: string) => void): void {
  const w = window as Win;
  if (started) return;
  if (!CAST_APP_ID || !('chrome' in w)) {
    onState('unsupported');
    return;
  }
  started = true;

  w.__onGCastApiAvailable = (ok) => {
    if (!ok) return onState('unsupported');
    const fw = w.cast.framework;
    castContext = fw.CastContext.getInstance();
    castContext.setOptions({
      receiverApplicationId: CAST_APP_ID,
      autoJoinPolicy: w.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
    });

    const mapState = (s: string): CastState =>
      s === fw.CastState.NO_DEVICES_AVAILABLE ? 'no-devices'
        : s === fw.CastState.CONNECTING ? 'connecting'
          : s === fw.CastState.CONNECTED ? 'connected'
            : 'available';

    const listenToSession = () => {
      const session = castContext.getCurrentSession();
      if (!session) return;
      session.addMessageListener(CAST_NAMESPACE, (_ns: string, message: string) => {
        try {
          const data = typeof message === 'string' ? JSON.parse(message) : message;
          if (data?.type === 'ROOM' && data.roomCode) onRoomCode(data.roomCode);
        } catch { /* ignore malformed */ }
      });
      session.sendMessage(CAST_NAMESPACE, { type: 'GET_ROOM' } satisfies CastMessage).catch(() => {});
    };

    castContext.addEventListener(fw.CastContextEventType.CAST_STATE_CHANGED, (e: any) => onState(mapState(e.castState)));
    castContext.addEventListener(fw.CastContextEventType.SESSION_STATE_CHANGED, (e: any) => {
      if (e.sessionState === fw.SessionState.SESSION_STARTED || e.sessionState === fw.SessionState.SESSION_RESUMED) {
        listenToSession();
      }
    });
    onState(mapState(castContext.getCastState()));
    listenToSession();
  };

  const script = document.createElement('script');
  script.src = SENDER_SDK;
  script.onerror = () => onState('unsupported');
  document.head.appendChild(script);
}

export function requestCast(): void {
  castContext?.requestSession().catch((err: unknown) => console.info('Cast cancelled', err));
}

export function stopCasting(): void {
  castContext?.endCurrentSession(true);
}
