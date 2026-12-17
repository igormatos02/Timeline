import { parseMoneyInput } from './initialValues.js';

const PLACES = ['account', 'wallet'];
const textOf = (amount) => (amount === null || amount === undefined ? '' : String(amount).replace('.', ','));

/** Texts of the fields for what was saved before (null = nothing). */
export const monthCheckDrafts = (check) => Object.fromEntries(PLACES.map((place) => [place, textOf(check?.[place])]));

/** Typed texts → { values, isValid, hasChanges }. An empty field is a place not checked (null), not a zero. */
export function readMonthCheck(drafts, check) {
  const values = Object.fromEntries(PLACES.map((place) => [place, drafts[place].trim() ? parseMoneyInput(drafts[place]) : null]));
  return {
    values,
    isValid: PLACES.every((place) => !drafts[place].trim() || values[place] !== null),
    hasChanges: PLACES.some((place) => values[place] !== (check?.[place] ?? null))
  };
}
