const KEY = 'partyhub.reloadedAt';
const MIN_GAP_MS = 30_000;

/**
 * Reloads the page to pick up a newer deploy – e.g. the TV started a game this (older) phone
 * build doesn't know, or a lazy chunk from the old build is gone. Rate-limited so it can't loop.
 * The phone rejoins its room automatically after the reload.
 */
export function reloadForNewBuild(): boolean {
  const last = Number(sessionStorage.getItem(KEY) ?? 0);
  if (Date.now() - last < MIN_GAP_MS) return false;
  sessionStorage.setItem(KEY, String(Date.now()));
  location.reload();
  return true;
}

export function reloadOnStaleChunks(): void {
  window.addEventListener('vite:preloadError', (e) => {
    if (reloadForNewBuild()) e.preventDefault();
  });
}