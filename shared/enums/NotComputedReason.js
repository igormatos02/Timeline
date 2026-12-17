// Why a movement is shown but counted nowhere (markNotComputed): the initial values already stand for it
export const NotComputedReason = Object.freeze({
  BEFORE_START: 'before_start', // dated before the accounting start
  PAID_BEFORE_START: 'paid_before_start' // dated after it, but the money moved before it (e.g. a quota paid ahead)
});
