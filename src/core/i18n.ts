import { createContext, useContext } from 'react';

export type Lang = 'en' | 'sv';
export const LANGS: readonly Lang[] = ['en', 'sv'];
export const LANG_LABELS: Record<Lang, string> = { en: '🇬🇧 English', sv: '🇸🇪 Svenska' };

/** A set of strings in every supported language. Use `typeof en` as the shape so no language can miss a key. */
export type Dictionary<T> = Record<Lang, T>;

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (LANGS as readonly string[]).includes(value);
}

/** Swedish for Swedish browsers, English for everyone else. */
export function detectLang(languages: readonly string[] = navigator.languages ?? [navigator.language]): Lang {
  for (const l of languages) {
    const base = l.toLowerCase().split('-')[0];
    if (isLang(base)) return base;
  }
  return 'en';
}

export const LangContext = createContext<Lang>('en');

export function useLang(): Lang {
  return useContext(LangContext);
}

/** Picks the strings for the current language: `const t = useT(STRINGS)`. */
export function useT<T>(dict: Dictionary<T>): T {
  return dict[useContext(LangContext)];
}
