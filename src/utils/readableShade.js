// WCAG contrast needed by small text (the buttons of a header bar)
export const MIN_TEXT_CONTRAST = 4.5;
const DARKEN_STEP = 0.02;
const DARKEST = 0.3;

const channelsOf = (color) => {
  const hex = String(color || '').trim().replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(hex)) return null;
  return [0, 2, 4].map((i) => parseInt(hex.substring(i, i + 2), 16));
};

const toHex = (channels) => `#${channels.map((value) => value.toString(16).padStart(2, '0')).join('')}`;

const luminanceOf = (channels) => {
  const [r, g, b] = channels.map((value) => value / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Contrast of white text on a color ('#rrggbb'), or null for another kind of color. */
export function whiteTextContrast(color) {
  const channels = channelsOf(color);
  return channels ? 1.05 / (luminanceOf(channels) + 0.05) : null;
}

/**
 * The shade of a color ('#rrggbb') where white text reads well: the color itself when it already does, else it
 * darkened only as much as needed. Another kind of color (a CSS variable…) is returned as it is.
 */
export function readableShade(color, minContrast = MIN_TEXT_CONTRAST) {
  const channels = channelsOf(color);
  if (!channels) return color;
  for (let factor = 1; factor >= DARKEST; factor -= DARKEN_STEP) {
    const shade = channels.map((value) => Math.round(value * factor));
    if (1.05 / (luminanceOf(shade) + 0.05) >= minContrast) return factor === 1 ? color : toHex(shade);
  }
  return toHex(channels.map((value) => Math.round(value * DARKEST)));
}
