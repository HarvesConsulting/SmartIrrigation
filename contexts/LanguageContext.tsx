import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';

export type Language = 'ua' | 'en';

interface LanguageContextValue {
  lang: Language;
  isEn: boolean;
  locale: string;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: (ua: string, en: string) => string;
}

const STORAGE_KEY = 'app_language';

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'ua',
  isEn: false,
  locale: 'uk-UA',
  setLang: () => {},
  toggleLang: () => {},
  t: (ua: string) => ua,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'ua') return saved;
    } catch {
      // ignore storage errors
    }
    return 'ua';
  });

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'ua' ? 'en' : 'ua');
  }, [lang, setLang]);

  useEffect(() => {
    document.documentElement.lang = lang === 'en' ? 'en' : 'uk';
    document.title = lang === 'en' ? 'Smart Irrigation' : 'Розумний полив';
  }, [lang]);

  const t = useCallback(
    (ua: string, en: string) => (lang === 'en' ? en : ua),
    [lang]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      isEn: lang === 'en',
      locale: lang === 'en' ? 'en-US' : 'uk-UA',
      setLang,
      toggleLang,
      t,
    }),
    [lang, setLang, toggleLang, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export const useLanguage = () => useContext(LanguageContext);

export const LanguageSwitcher: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { lang, setLang } = useLanguage();

  return (
    <div
      className={`inline-flex items-center p-0.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-800 shadow-sm shrink-0 ${
        compact ? '' : 'h-9 sm:h-[38px]'
      }`}
      role="group"
      aria-label="Language switcher"
    >
      <button
        type="button"
        onClick={() => setLang('ua')}
        className={`px-2 sm:px-2.5 py-1 rounded-lg text-[10px] sm:text-[11px] font-black uppercase tracking-wider transition-all ${
          lang === 'ua'
            ? 'bg-blue-600 text-white shadow-sm'
            : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
        }`}
      >
        UA
      </button>
      <button
        type="button"
        onClick={() => setLang('en')}
        className={`px-2 sm:px-2.5 py-1 rounded-lg text-[10px] sm:text-[11px] font-black uppercase tracking-wider transition-all ${
          lang === 'en'
            ? 'bg-blue-600 text-white shadow-sm'
            : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
        }`}
      >
        EN
      </button>
    </div>
  );
};
