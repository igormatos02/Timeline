import { translations } from './translations.js';
import { createTranslator } from './translator.js';

// Server and tools: both languages are loaded, English fills any missing key
export function createT(language = 'en') {
  return createTranslator(translations[language], translations.en);
}
