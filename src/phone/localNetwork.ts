/**
 * Chrome (142+) asks the user before a site may talk to devices on the local network ("Local Network Access").
 * On some phones/networks the direct WebRTC link to the TV only works once that permission is granted, but
 * WebRTC itself doesn't show the prompt – so we trigger it on purpose with a tiny request to a private address.
 * The request is aborted as soon as the user answers; its result is irrelevant.
 */

/** Must stay in sync with the phone page's CSP `connect-src` in vite.config.ts. */
export const LNA_PROBE_URL = 'http://10.255.255.254/';

const LOCAL_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$)|\.local$/;

async function queryPermission(): Promise<PermissionStatus | null> {
  // The permission was split/renamed during Chrome's rollout; try the current name first.
  for (const name of ['local-network', 'local-network-access']) {
    try {
      return await navigator.permissions.query({ name } as unknown as PermissionDescriptor);
    } catch {
      // Unknown permission name in this browser.
    }
  }
  return null;
}

/**
 * Shows the browser's local network prompt if it hasn't been answered yet. Calls `onAsking` when the prompt is
 * (probably) on screen and resolves with the final permission state, or `null` when there was nothing to ask.
 */
export async function requestLocalNetworkAccess(onAsking: () => void, timeoutMs = 60_000): Promise<PermissionState | null> {
  // Pages served from the local network itself (dev server) don't need the permission.
  if (!window.isSecureContext || !navigator.permissions || LOCAL_HOST.test(location.hostname)) return null;
  const status = await queryPermission();
  if (!status || status.state !== 'prompt') return null;

  onAsking();
  const abort = new AbortController();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      status.onchange = null;
      abort.abort();
      resolve(status.state);
    };
    const timer = setTimeout(done, timeoutMs);
    status.onchange = () => {
      if (status.state !== 'prompt') done();
    };
    // Rejects at once if the prompt is dismissed; otherwise stays pending until the user answers.
    fetch(LNA_PROBE_URL, { mode: 'no-cors', cache: 'no-store', signal: abort.signal, targetAddressSpace: 'local' } as RequestInit)
      .catch(() => {})
      .finally(done);
  });
}
