/** URL players open on their phones. In dev, swap "localhost" for the PC's LAN IP so phones can reach it. */
export function phoneUrl(roomCode?: string): string {
  const url = new URL(import.meta.env.BASE_URL, location.origin);
  if (import.meta.env.DEV && __LAN_HOST__ && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    url.hostname = __LAN_HOST__;
  }
  if (roomCode) url.searchParams.set('room', roomCode);
  return url.toString();
}

export function displayUrl(): string {
  return phoneUrl().replace(/^https?:\/\//, '').replace(/\/$/, '');
}

/** Opens the TV page as a second TV that mirrors the room instead of hosting one. */
export function secondTvUrl(roomCode: string): string {
  return `${import.meta.env.BASE_URL}tv/?watch=${encodeURIComponent(roomCode)}`;
}