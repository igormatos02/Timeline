import { describe, expect, it } from 'vitest';
import { en } from './en.js';
import { pt } from './pt.js';
import { createTranslator } from './translator.js';

const keysOf = (dictionary, prefix = '') => Object.entries(dictionary).flatMap(([key, value]) => (
  value && typeof value === 'object' && !Array.isArray(value) ? keysOf(value, `${prefix}${key}.`) : [`${prefix}${key}`]
));

describe('translations', () => {
  // The web app loads one language only: a key missing there would show its path on screen
  it('has every key in both languages', () => {
    const enKeys = keysOf(en);
    const ptKeys = new Set(keysOf(pt));
    expect(enKeys.filter((key) => !ptKeys.has(key))).toEqual([]);
    expect([...ptKeys].filter((key) => !enKeys.includes(key))).toEqual([]);
  });
});

describe('createTranslator', () => {
  const dictionary = { greeting: 'Olá {{name}}', nested: { count: '{n} itens' } };

  it('reads nested keys and fills the params', () => {
    const t = createTranslator(dictionary);
    expect(t('greeting', { name: 'Ana' })).toBe('Olá Ana');
    expect(t('nested.count', { n: 3 })).toBe('3 itens');
  });

  it('uses the fallback dictionary, then the path', () => {
    const t = createTranslator(dictionary, { only: { here: 'fallback' } });
    expect(t('only.here')).toBe('fallback');
    expect(t('missing.key')).toBe('missing.key');
    expect(t('')).toBe('');
  });

  it('returns the path when no dictionary is loaded yet', () => {
    expect(createTranslator(null)('greeting')).toBe('greeting');
  });
});
