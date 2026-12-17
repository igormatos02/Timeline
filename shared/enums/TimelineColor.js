import { TimelineType, normalizeTimelineType } from './TimelineType.js';

export const TimelineColor = Object.freeze({
  BALANCE: '#0ea5e9',
  INCOME: '#10b981',
  EXPENSE: '#f43f5e',
  INVESTMENT: '#8b5cf6',
  LOAN: '#6366f1',
  PROJECT: '#a855f7',
  REMINDER: '#f59e0b',
  DIARY: '#ec4899',
  TODO: '#3b82f6',
  FOLLOWUP: '#06b6d4',
  GOALS: '#10b981',
  CUSTOM: '#6366f1',
  CONDOFLOW: '#bf9780',
  EMPTY: '#64748b',
  FINANCIAL: '#10b981',

  // Palette & Status Colors
  PRIMARY: '#6366f1',
  PRIMARY_LIGHT: '#818cf8',
  SUCCESS: '#10b981',
  DANGER: '#f43f5e',
  WARNING: '#f59e0b',
  INFO: '#0ea5e9',
  CYAN: '#06b6d4',
  BLUE: '#3b82f6',
  PURPLE: '#a855f7',
  VIOLET: '#8b5cf6',
  ROSE: '#f43f5e',
  EMERALD: '#10b981',
  AMBER: '#f59e0b',
  SKY: '#0ea5e9',
  PINK: '#ec4899',
  PINK_SOFT: '#c999af',
  SLATE: '#64748b',
  SLATE_LIGHT: '#94a3b8',
  TEAL: '#14b8a6',
  ORANGE: '#f97316',
  BROWN: '#bf9780',
  INDIGO: '#6366f1',
  LIGHT_BLUE: '#96c4c4',
  NAVY: '#1e3a5f',
  WHITE: '#ffffff'
});

export const TIMELINE_COLOR_PRESETS = Object.freeze([
  TimelineColor.LOAN,       // Indigo (#6366f1)
  TimelineColor.BALANCE,    // Sky Blue (#0ea5e9)
  TimelineColor.INCOME,     // Emerald (#10b981)
  TimelineColor.EXPENSE,    // Rose (#f43f5e)
  TimelineColor.INVESTMENT, // Violet (#8b5cf6)
  TimelineColor.REMINDER,   // Amber (#f59e0b)
  TimelineColor.DIARY,      // Pink (#ec4899)
  TimelineColor.TODO,       // Blue (#3b82f6)
  TimelineColor.FOLLOWUP,   // Cyan (#06b6d4)
  TimelineColor.PROJECT,    // Purple (#a855f7)
  '#8f7193',                // Purple Custom
  '#bf9780',                // Brown
  '#5086c1',                // Blue Custom
  TimelineColor.NAVY,       // Navy (the bank account)
  '#96c4c4',                // Light Blue
  '#c63637',                // Red
  TimelineColor.PINK_SOFT,  // Pink Custom
  '#756f4b'                 // Caqui
]);

// The cards of the balance, wallet and savings (investment) timelines always use these palettes, whatever
// color was chosen for the timeline: that one only colors its header bar (Timeline.barColor)
const FIXED_TIMELINE_COLORS = Object.freeze({
  [TimelineType.BALANCE]: TimelineColor.LIGHT_BLUE,
  [TimelineType.WALLET]: TimelineColor.BROWN,
  // Legacy income timelines are the wallet (see isWalletTimelineType)
  [TimelineType.INCOME]: TimelineColor.BROWN,
  [TimelineType.INVESTMENT]: TimelineColor.INDIGO
});

// The color a new timeline gets (its header bar): the colors agreed for a new CondoFlow
const NEW_TIMELINE_COLORS = Object.freeze({
  [TimelineType.BALANCE]: TimelineColor.INDIGO,
  [TimelineType.WALLET]: TimelineColor.BROWN,
  [TimelineType.INCOME]: TimelineColor.BROWN,
  [TimelineType.INVESTMENT]: TimelineColor.PINK,
  [TimelineType.DIARY]: TimelineColor.PINK_SOFT
});

/**
 * Returns the color a new timeline of a type gets, the one of its header bar.
 * @param {string} type
 * @returns {string}
 */
export function getNewTimelineColor(type) {
  return NEW_TIMELINE_COLORS[normalizeTimelineType(type)] || getDefaultTimelineColor(type);
}

/**
 * Returns the fixed card color of a timeline type, or null when its cards take the timeline's color.
 * @param {string} type
 * @returns {string|null}
 */
export function getFixedTimelineColor(type) {
  return FIXED_TIMELINE_COLORS[normalizeTimelineType(type)] || null;
}

/**
 * Returns default color for a given TimelineType enum.
 * @param {string} type
 * @returns {string}
 */
export function getDefaultTimelineColor(type) {
  const fixedColor = getFixedTimelineColor(type);
  if (fixedColor) return fixedColor;
  switch (type) {
    case TimelineType.EXPENSE:
      return TimelineColor.EXPENSE;
    case TimelineType.LOAN:
      return TimelineColor.LOAN;
    case TimelineType.REMINDER:
      return TimelineColor.REMINDER;
    case TimelineType.DIARY:
      return TimelineColor.DIARY;
    case TimelineType.TODO:
      return TimelineColor.TODO;
    case TimelineType.FOLLOWUP:
      return TimelineColor.FOLLOWUP;
    default:
      return TimelineColor.PRIMARY;
  }
}

