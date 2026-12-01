import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { Locale } from '../types/quiz';
import { uz, type TranslationDict } from './uz';
import { en } from './en';
import { ru } from './ru';

const STORAGE_KEY = 'cspu_finals_locale';

const DICTIONARIES: Record<Locale, TranslationDict> = { uz, en, ru };

interface I18nContextValue {
  locale: Locale;
  setLocale: (loc: Locale) => void;
  t: TranslationDict;
  errorText: (err: unknown) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocaleState] = useState<Locale>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'uz' || saved === 'en' || saved === 'ru') return saved;
    return 'uz';
  });

  const setLocale = (loc: Locale) => {
    setLocaleState(loc);
    localStorage.setItem(STORAGE_KEY, loc);
  };

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo<I18nContextValue>(() => {
    const t = DICTIONARIES[locale];
    const errorText = (err: unknown): string => {
      const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
      const rlMatch = msg.match(/RATE_LIMITED:(\d+)/);
      if (rlMatch) {
        return t.errors.RATE_LIMITED_SEC.replace('{sec}', rlMatch[1]);
      }
      const errorsMap = t.errors as Record<string, string>;
      for (const code of Object.keys(errorsMap)) {
        if (code !== 'GENERIC' && code !== 'RATE_LIMITED_SEC' && msg.includes(code)) {
          return errorsMap[code];
        }
      }
      return msg || t.errors.GENERIC;
    };
    return { locale, setLocale, t, errorText };
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
