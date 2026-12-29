import { MP4, WEBM } from './keepAwakeMedia';

/**
 * Keeps the phone screen on while playing.
 *
 * - Screen Wake Lock API where available (HTTPS, Android Chrome, iOS 16.4+). The browser
 *   releases it whenever the tab is hidden, and iOS sometimes releases it on its own,
 *   so it is re-requested on every release, visibility change and tap.
 * - A tiny muted looping video as a backup. iOS gets it too, because its wake lock is less
 *   reliable. It must be started synchronously inside a tap, so `keepScreenOn()` should be
 *   called from a tap handler when possible; later taps re-arm it as well.
 */
let wanted = false;
let lock: WakeLockSentinel | null = null;
let requesting = false;
let video: HTMLVideoElement | null = null;

const isIOS =
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const hasWakeLock = 'wakeLock' in navigator;
let wakeLockFailed = false;

function needsVideo(): boolean {
  return isIOS || !hasWakeLock || wakeLockFailed;
}

function fallbackVideo(): HTMLVideoElement {
  if (!video) {
    video = document.createElement('video');
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.setAttribute('aria-hidden', 'true');
    video.muted = true;
    video.loop = true;
    // Kept in the page but invisible: iOS ignores some detached media elements.
    Object.assign(video.style, {
      position: 'fixed', width: '1px', height: '1px', opacity: '0.01', pointerEvents: 'none', left: '0', top: '0',
    });
    for (const [type, src] of [['mp4', MP4], ['webm', WEBM]]) {
      const source = document.createElement('source');
      source.type = `video/${type}`;
      source.src = src;
      video.appendChild(source);
    }
    document.body.appendChild(video);
  }
  return video;
}

/** Synchronous so a tap still counts as the user gesture that allows video playback. */
function playVideo(): void {
  if (!needsVideo()) return;
  const v = fallbackVideo();
  if (v.paused) v.play().catch(() => {});
}

async function requestLock(): Promise<void> {
  if (!hasWakeLock || requesting || (lock && !lock.released)) return;
  requesting = true;
  try {
    const sentinel = await navigator.wakeLock.request('screen');
    if (!wanted) {
      void sentinel.release();
      return;
    }
    lock = sentinel;
    sentinel.addEventListener('release', () => {
      if (lock === sentinel) lock = null;
      if (wanted && document.visibilityState === 'visible') void requestLock();
    });
  } catch {
    // Not allowed (insecure context, battery saver…): fall back to the video.
    wakeLockFailed = true;
    playVideo();
  } finally {
    requesting = false;
  }
}

function arm(): void {
  if (!wanted || document.visibilityState !== 'visible') return;
  playVideo();
  void requestLock();
}

/** Call from a tap handler when possible: the video fallback needs a user gesture. */
export function keepScreenOn(): void {
  if (!wanted) {
    wanted = true;
    document.addEventListener('visibilitychange', arm);
    // Taps re-arm it if the first attempt happened without a gesture (e.g. auto-rejoin after refresh).
    document.addEventListener('click', arm, true);
    document.addEventListener('touchend', arm, true);
  }
  arm();
}

export function allowScreenOff(): void {
  if (!wanted) return;
  wanted = false;
  document.removeEventListener('visibilitychange', arm);
  document.removeEventListener('click', arm, true);
  document.removeEventListener('touchend', arm, true);
  const held = lock;
  lock = null;
  void held?.release();
  video?.pause();
}
