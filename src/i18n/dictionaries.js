import { createTranslator } from '../../shared/i18n/translator.js';

// The web app downloads only the language in use: each dictionary is its own file
const LANGUAGE_STORAGE_KEY = 'timeline_language';
const DEFAULT_LANGUAGE = 'pt';
const loaders = {
  pt: () => import('../../shared/i18n/pt.js').then((module) => module.pt),
  en: () => import('../../shared/i18n/en.js').then((module) => module.en)
};
const loaded = {};
const pending = {};

export const normalizeLanguage = (language) => (language in loaders ? language : DEFAULT_LANGUAGE);

export function getStoredLanguage() {
  try {
    return normalizeLanguage(localStorage.getItem(LANGUAGE_STORAGE_KEY) || DEFAULT_LANGUAGE);
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function storeLanguage(language) {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {}
}

/** The dictionary of a language, or null while it is not downloaded yet. */
export const getLoadedDictionary = (language) => loaded[normalizeLanguage(language)] || null;

/** Downloads a language once; later calls reuse it. */
export function loadDictionary(language) {
  const lang = normalizeLanguage(language);
  if (loaded[lang]) return Promise.resolve(loaded[lang]);
  pending[lang] ??= loaders[lang]()
    .then((dictionary) => (loaded[lang] = dictionary))
    .finally(() => { delete pending[lang]; });
  return pending[lang];
}

/** t() of the stored language, for code outside React (e.g. the API client). */
export const translateNow = (path, params) => createTranslator(getLoadedDictionary(getStoredLanguage()))(path, params);
