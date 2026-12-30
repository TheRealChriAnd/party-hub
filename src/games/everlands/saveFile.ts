import type { ElSave } from './rules';
import { parseSave } from './save';

const MAX_FILE_BYTES = 2_000_000;

export function saveFileName(save: ElSave): string {
  const names = save.seats.map((s) => s.name).join('-').replace(/[^\p{L}\p{N}-]+/gu, '').slice(0, 60);
  const date = new Date(save.savedAt).toISOString().slice(0, 10);
  return `everlands-${names || 'game'}-turn${save.turn}-${date}.json`;
}

function toFile(save: ElSave): File {
  return new File([JSON.stringify(save)], saveFileName(save), { type: 'application/json' });
}

export function downloadSave(save: ElSave): void {
  const file = toFile(save);
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function canShareSave(): boolean {
  try {
    return !!navigator.canShare?.({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] });
  } catch {
    return false;
  }
}

/** Opens the phone's share sheet (send to a friend, Drive, …). Closing the sheet is not an error. */
export async function shareSave(save: ElSave): Promise<void> {
  const file = toFile(save);
  try {
    await navigator.share({ files: [file], title: file.name });
  } catch (err) {
    if ((err as DOMException).name !== 'AbortError') downloadSave(save);
  }
}

/** Reads and validates a save file picked by the user. Null when it isn't a usable save. */
export async function importSave(file: File): Promise<ElSave | null> {
  if (file.size > MAX_FILE_BYTES) return null;
  try {
    return parseSave(JSON.parse(await file.text()));
  } catch {
    return null;
  }
}
