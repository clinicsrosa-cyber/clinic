import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  getDateLocale,
  readStoredLanguage,
  setCurrentLanguage,
  TRANSLATIONS,
  type AppLanguage,
  type TranslationTree,
} from '../lib/i18n';
import { formatArabicDate, formatArabicDateTime, formatEgp } from '../lib/money';
import type { Role } from '../types/domain';

interface I18nContextValue {
  lang: AppLanguage;
  dir: 'rtl' | 'ltr';
  isRtl: boolean;
  locale: string;
  t: TranslationTree;
  setLang: (lang: AppLanguage) => void;
  toggleLang: () => void;
  formatCurrency: (piasters: number) => string;
  formatDate: (isoOrYmd: string) => string;
  formatDateTime: (iso: string) => string;
  roleLabel: (role: Role) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function syncDocumentMetadata(lang: AppLanguage) {
  const tree = TRANSLATIONS[lang];
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = tree.meta.title;

  const setMeta = (selector: string, content: string) => {
    const el = document.querySelector(selector);
    if (el) el.setAttribute('content', content);
  };
  setMeta('meta[name="description"]', tree.meta.description);
  setMeta('meta[property="og:title"]', tree.meta.title);
  setMeta('meta[property="og:description"]', tree.meta.description);
  setMeta('meta[name="apple-mobile-web-app-title"]', tree.meta.appName);
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>(() => {
    const initial = readStoredLanguage();
    setCurrentLanguage(initial);
    return initial;
  });

  useEffect(() => {
    setCurrentLanguage(lang);
    syncDocumentMetadata(lang);
  }, [lang]);

  const setLang = useCallback((next: AppLanguage) => {
    setCurrentLanguage(next);
    setLangState(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: AppLanguage = prev === 'ar' ? 'en' : 'ar';
      setCurrentLanguage(next);
      return next;
    });
  }, []);

  const value = useMemo<I18nContextValue>(() => {
    const t = TRANSLATIONS[lang];
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    const locale = getDateLocale(lang);
    return {
      lang,
      dir,
      isRtl: lang === 'ar',
      locale,
      t,
      setLang,
      toggleLang,
      formatCurrency: (piasters: number) => formatEgp(piasters, lang),
      formatDate: (isoOrYmd: string) => formatArabicDate(isoOrYmd, lang),
      formatDateTime: (iso: string) => formatArabicDateTime(iso, lang),
      roleLabel: (role: Role) => t.roles[role]?.label || role,
    };
  }, [lang, setLang, toggleLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
