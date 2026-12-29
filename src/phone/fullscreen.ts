// Fullscreen and "install app" helpers for the phone controller.
// iPhone Safari has no Fullscreen API for pages; there "Add to Home Screen" gives a full-screen app instead.

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const listeners = new Set<() => void>();
let installPrompt: InstallPromptEvent | null = null;
let fullscreen = typeof document !== 'undefined' && document.fullscreenElement != null;

function emit() {
  listeners.forEach((l) => l());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // keep it for our own Install button instead of Chrome's mini-infobar
    installPrompt = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    emit();
  });
  document.addEventListener('fullscreenchange', () => {
    fullscreen = document.fullscreenElement != null;
    emit();
  });
}

export function subscribeDisplay(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True when running as an installed app (home screen), where the browser UI is already gone. */
export function isInstalled(): boolean {
  return (
    matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function canFullscreen(): boolean {
  return document.fullscreenEnabled === true && typeof document.documentElement.requestFullscreen === 'function' && !isInstalled();
}

export const isFullscreen = () => fullscreen;
export const canInstall = () => installPrompt != null;

/** Must be called inside a tap. Failures (e.g. the browser refuses) are ignored – the page just stays as it is. */
export function enterFullscreen(): void {
  if (!canFullscreen() || document.fullscreenElement) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}

export function toggleFullscreen(): void {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else enterFullscreen();
}

export async function installApp(): Promise<void> {
  const prompt = installPrompt;
  if (!prompt) return;
  installPrompt = null;
  emit();
  await prompt.prompt();
}
