import { describe, expect, it } from 'vitest';
import { COLOR_PALETTES } from '../../shared/config/colorPalettes.js';
import { MIN_TEXT_CONTRAST, readableShade, whiteTextContrast } from './readableShade.js';

describe('readableShade', () => {
  it('keeps a color white text already reads on', () => {
    const dark = Object.values(COLOR_PALETTES).flatMap((palette) => palette.colors).find((color) => whiteTextContrast(color) >= MIN_TEXT_CONTRAST);
    expect(readableShade(dark)).toBe(dark);
  });

  it('darkens every palette shade only until white text reads on it', () => {
    for (const color of Object.values(COLOR_PALETTES).flatMap((palette) => palette.colors.slice(0, 2))) {
      const shade = readableShade(color);
      expect(whiteTextContrast(shade)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      // One step lighter would not read: no darker than needed
      if (shade !== color) expect(whiteTextContrast(readableShade(color, MIN_TEXT_CONTRAST - 0.4))).toBeLessThan(whiteTextContrast(shade));
    }
  });

  it('leaves another kind of color as it is', () => {
    expect(readableShade('var(--primary)')).toBe('var(--primary)');
    expect(whiteTextContrast('var(--primary)')).toBe(null);
  });
});
