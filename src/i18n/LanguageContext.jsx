import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { pt, enUS } from 'date-fns/locale';
import { createTranslator } from '../../shared/i18n/translator.js';
import { getLoadedDictionary, getStoredLanguage, loadDictionary, normalizeLanguage, storeLanguage } from './dictionaries.js';

const LanguageContext = createContext({
  language: 'en',
  setLanguage: () => {},
  t: (key, fallback) => fallback || key
});

export const LanguageProvider = ({ children }) => {
  // The UI is primarily in Portuguese
  const [language, setLanguageState] = useState(getStoredLanguage);
  // The dictionary on screen: while another language downloads, the current one stays
  const [active, setActive] = useState(() => {
    const dictionary = getLoadedDictionary(language);
    return dictionary ? { language, dictionary } : null;
  });

  useEffect(() => {
    let isMounted = true;
    loadDictionary(language)
      .then((dictionary) => { if (isMounted) setActive({ language, dictionary }); })
      .catch((err) => console.error('[LanguageProvider] Failed to load the language:', err));
    return () => { isMounted = false; };
  }, [language]);

  const setLanguage = (lang) => {
    const validLang = normalizeLanguage(lang);
    setLanguageState(validLang);
    storeLanguage(validLang);
  };

  const shownLanguage = active?.language || language;
  const t = useMemo(() => createTranslator(active?.dictionary), [active]);
  // date-fns locale matching the UI language (used to format month / day names)
  const dateLocale = shownLanguage === 'pt' ? pt : enUS;

  // Nothing to show until the first language is downloaded (a few milliseconds)
  if (!active) return null;

  return (
    <LanguageContext.Provider value={{ language: shownLanguage, setLanguage, t, dateLocale }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useTranslation = () => useContext(LanguageContext);
