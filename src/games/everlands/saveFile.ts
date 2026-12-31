import { canShareFiles, downloadJson, readJsonFile, saveFileName as fileName, shareJson } from '../../core/saveFile';
import type { ElSave } from './rules';
import { parseSave } from './save';

export function saveFileName(save: ElSave): string {
  return fileName('everlands', save.seats.map((s) => s.name), save.turn, save.savedAt);
}

export const downloadSave = (save: ElSave): void => downloadJson(saveFileName(save), save);
export const canShareSave = canShareFiles;
export const shareSave = (save: ElSave): Promise<void> => shareJson(saveFileName(save), save);
export const importSave = (file: File): Promise<ElSave | null> => readJsonFile(file, parseSave);