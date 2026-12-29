import type { Lang } from '../../core/i18n';

/**
 * Optional Everlands rules on top of the base game. Each feature is added in its own commit
 * and can be switched on/off by the VIP before the game starts, so unbalanced ones are easy
 * to disable (toggle) or remove (revert the commit).
 *
 * The host reads `settings.features[id]`; nothing here should change the base rules when off.
 */
export interface Feature {
  id: string;
  defaultOn: boolean;
  text: Record<Lang, { name: string; description: string }>;
}

export const FEATURES: Feature[] = [];

export function defaultFeatures(): Record<string, boolean> {
  return Object.fromEntries(FEATURES.map((f) => [f.id, f.defaultOn]));
}
