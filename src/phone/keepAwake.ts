import { MP4, WEBM } from './keepAwakeMedia';

/**
 * Keeps the phone screen on while playing. Uses the Screen Wake Lock API where it works
 * (HTTPS, modern Android/iOS); otherwise falls back to a silent looping video.
 * Both are released by the browser when the tab is hidden, so we re-acquire on return.
 */
let wanted = false;
let lock: WakeLockSentinel | null = null;
let video: HTMLVideoElement | null = null;

function fallbackVideo(): HTMLVideoElement {
  if (!video) {
    video = document.createElement('video');
    video.setAttribute('playsinline', '');
    video.setAttribute('title', 'Keeps the screen on');
    video.muted = true;
    video.loop = true;
    for (const [type, src] of [['webm', WEBM], ['mp4', MP4]]) {
      const source = document.createElement('source');
      source.type = `video/${type}`;
      source.src = src;
      video.appendChild(source);
    }
  }
  return video;
}

async function acquire(): Promise<void> {
  if (!wanted || document.visibilityState !== 'visible') return;
  if (lock && !lock.released) return;
  if ('wakeLock' in navigator) {
    try {
      lock = await navigator.wakeLock.request('screen');
      if (!wanted) void lock.release();
      return;
    } catch {
      // Not allowed (insecure context, battery saver, iOS quirks) → use the video instead.
    }
  }
  const v = fallbackVideo();
  if (v.paused) await v.play().catch(() => {});
}

function onVisibility(): void {
  if (document.visibilityState === 'visible') void acquire();
}

/** Call from a tap handler when possible: the video fallback needs a user gesture. */
export function keepScreenOn(): void {
  if (!wanted) {
    wanted = true;
    document.addEventListener('visibilitychange', onVisibility);
    // Taps re-arm it if the first attempt happened without a gesture (e.g. auto-rejoin after refresh).
    document.addEventListener('click', onVisibility, true);
  }
  void acquire();
}

export function allowScreenOff(): void {
  if (!wanted) return;
  wanted = false;
  document.removeEventListener('visibilitychange', onVisibility);
  document.removeEventListener('click', onVisibility, true);
  void lock?.release();
  lock = null;
  video?.pause();
}
