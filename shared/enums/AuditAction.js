// Actions recorded in the audit log (changes to money already recorded)
export const AuditAction = Object.freeze({
  DELETE_EVENT: 'delete_event', // one occurrence / one-time movement
  DELETE_SERIES: 'delete_series', // a whole recurring series
  END_SERIES: 'end_series', // a recurring series stops from a month onwards
  CHANGE_SERIES: 'change_series', // a series repeats in another period or ends in another month
  REVERT_TO_PENDING: 'revert_to_pending',
  CANCEL: 'cancel',
  REACTIVATE: 'reactivate', // a cancelled movement is pending again
  CORRECT: 'correct', // a movement already done gets the right data
  CHANGE_PAYMENT_DATE: 'change_payment_date', // a movement already done was paid on another day
  CLOSE_MONTH: 'close_month', // the month and the ones before it are locked
  REOPEN_MONTH: 'reopen_month'
});
