import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { en, type TranslationDict } from './en';
import { fr } from './fr';

export type Lang = 'en' | 'fr';

export const LANG_STORAGE_KEY = 'tiwi-lang';

const DICTS: Record<Lang, TranslationDict> = { en, fr };

function requestedLang(): Lang | null {
  const asked = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('lang') : null;
  return asked === 'fr' || asked === 'en' ? asked : null;
}

export function detectInitialLang(): Lang {
  const asked = requestedLang();
  // A visit from the public site is an explicit choice; the desktop shell just supplies a default.
  if (asked && typeof window !== 'undefined' && !window.atelierInstaller) return asked;
  try {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(LANG_STORAGE_KEY) ?? localStorage.getItem('kibo-lang') : null;
    if (stored === 'fr' || stored === 'en') return stored;
  } catch {
    // Ignore storage access failures.
  }
  if (asked) return asked;
  if (typeof navigator !== 'undefined' && navigator.language?.startsWith('fr')) {
    return 'fr';
  }
  return 'en';
}

export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key) => (key in vars ? String(vars[key]) : match));
}

export interface I18nContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: TranslationDict;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  setLang: () => undefined,
  t: en,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => detectInitialLang());

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota / privacy errors.
    }
  }, []);

  useEffect(() => {
    if (window.atelierInstaller) return;
    const asked = requestedLang();
    if (!asked) return;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, asked);
      // A later reload must not undo an in-app language change.
      const url = new URL(window.location.href);
      url.searchParams.delete('lang');
      window.history.replaceState(window.history.state, '', url);
    } catch {
      // Keep the address as a fallback if storage is blocked.
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang,
      t: DICTS[lang],
    }),
    [lang, setLang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
