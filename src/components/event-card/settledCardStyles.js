import { TimelineColor } from '../../enums/index.js';
import { getPaletteGradient, getPaletteTheme } from '../../../shared/config/colorPalettes.js';

/** Settled cards: plain color on top, and the gradient of the same color under the dividing line. */
export const settledCardBackground = (color) => getPaletteTheme(color).cardColor;

/** Bottom part of a settled card, up to its edges (the card has 8px / 10px of padding). `isLast`: nothing comes under it. */
export const settledCardFooter = (color, { isLast = true } = {}) => ({
  background: getPaletteGradient(color),
  borderTop: `1px solid ${TimelineColor.WHITE}33`,
  borderRadius: isLast ? '0 0 7px 7px' : 0,
  // Side by side: the pending card sets marginTop / paddingTop, and React does not mix them with margin / padding
  marginTop: '2px',
  marginRight: '-10px',
  marginBottom: isLast ? '-8px' : 0,
  marginLeft: '-10px',
  paddingTop: '7px',
  paddingRight: '10px',
  paddingBottom: '7px',
  paddingLeft: '10px',
  color: TimelineColor.WHITE
});
