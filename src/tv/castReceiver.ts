import { CAST_NAMESPACE, type CastMessage } from '../core/protocol';

const RECEIVER_SDK = 'https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js';

let context: any = null;
let roomCode: string | null = null;
let watchHandler: ((code: string) => void) | null = null;

/** Called when a casting phone asks this TV to mirror another room. Returns an unsubscribe function. */
export function onWatchRequest(handler: (code: string) => void): () => void {
  watchHandler = handler;
  return () => {
    if (watchHandler === handler) watchHandler = null;
  };
}

/** True on a real Chromecast, or when the receiver URL has ?receiver (as registered in the Cast console). */
export function isCastReceiver(): boolean {
  return /CrKey/i.test(navigator.userAgent) || new URLSearchParams(location.search).has('receiver');
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

function sendRoom(senderId?: string): void {
  if (!context || !roomCode) return;
  try {
    context.sendCustomMessage(CAST_NAMESPACE, senderId, { type: 'ROOM', roomCode } satisfies CastMessage);
  } catch (err) {
    console.warn('cast sendCustomMessage failed', err);
  }
}

/**
 * Starts the CAF receiver without any media player: our page *is* the UI.
 * The casting phone asks for the room code over a custom message channel.
 */
export async function startCastReceiver(): Promise<void> {
  await loadScript(RECEIVER_SDK);
  const fw = (window as any).cast.framework;
  context = fw.CastReceiverContext.getInstance();

  context.addCustomMessageListener(CAST_NAMESPACE, (event: { senderId: string; data?: Partial<CastMessage> }) => {
    if (event.data?.type === 'GET_ROOM') sendRoom(event.senderId);
    if (event.data?.type === 'WATCH' && typeof event.data.roomCode === 'string') watchHandler?.(event.data.roomCode);
  });
  context.addEventListener(fw.system.EventType.SENDER_CONNECTED, (event: any) => sendRoom(event.senderId));

  const options = new fw.CastReceiverOptions();
  options.disableIdleTimeout = true; // otherwise the receiver closes after ~5 min without media
  options.skipPlayersLoad = true;
  options.customNamespaces = { [CAST_NAMESPACE]: fw.system.MessageType.JSON };
  context.start(options);
}

export function announceRoomCode(code: string): void {
  roomCode = code;
  sendRoom(undefined); // undefined sender = broadcast to all connected senders
}
