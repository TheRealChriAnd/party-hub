/** Saving a game to a file and reading it back (backup, or to continue on another phone). */

const MAX_FILE_BYTES = 2_000_000;

function toFile(name: string, data: unknown): File {
  return new File([JSON.stringify(data)], name, { type: 'application/json' });
}

/** A file name such as `everlands-Anna-Bo-turn12-2026-01-01.json`. */
export function saveFileName(game: string, names: string[], turn: number, savedAt: number): string {
  const who = names.join('-').replace(/[^\p{L}\p{N}-]+/gu, '').slice(0, 60);
  const date = new Date(savedAt).toISOString().slice(0, 10);
  return `${game}-${who || 'game'}-turn${turn}-${date}.json`;
}

export function downloadJson(name: string, data: unknown): void {
  const file = toFile(name, data);
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function canShareFiles(): boolean {
  try {
    return !!navigator.canShare?.({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] });
  } catch {
    return false;
  }
}

/** Opens the phone's share sheet (send to a friend, Drive, …). Closing the sheet is not an error. */
export async function shareJson(name: string, data: unknown): Promise<void> {
  const file = toFile(name, data);
  try {
    await navigator.share({ files: [file], title: file.name });
  } catch (err) {
    if ((err as DOMException).name !== 'AbortError') downloadJson(name, data);
  }
}

/** Reads a picked file and checks it with `parse`. Null when it isn't usable. */
export async function readJsonFile<T>(file: File, parse: (raw: unknown) => T | null): Promise<T | null> {
  if (file.size > MAX_FILE_BYTES) return null;
  try {
    return parse(JSON.parse(await file.text()));
  } catch {
    return null;
  }
}
