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
  CHANGE_CATEGORY: 'change_category', // a movement already done gets another category (no money moves)
  CLOSE_MONTH: 'close_month', // the month and the ones before it are locked
  REOPEN_MONTH: 'reopen_month'
});

// Kinds of change the history can be filtered by, with the actions of each one
export const AuditActionGroup = Object.freeze({
  DELETED: 'deleted',
  CANCELLED: 'cancelled',
  CORRECTED: 'corrected',
  REVERTED: 'reverted',
  PAYMENT_DATE: 'payment_date',
  MONTHS: 'months'
});

export const AUDIT_GROUP_ACTIONS = Object.freeze({
  [AuditActionGroup.DELETED]: [AuditAction.DELETE_EVENT, AuditAction.DELETE_SERIES, AuditAction.END_SERIES],
  [AuditActionGroup.CANCELLED]: [AuditAction.CANCEL, AuditAction.REACTIVATE],
  [AuditActionGroup.CORRECTED]: [AuditAction.CORRECT, AuditAction.CHANGE_SERIES, AuditAction.CHANGE_CATEGORY],
  [AuditActionGroup.REVERTED]: [AuditAction.REVERT_TO_PENDING],
  [AuditActionGroup.PAYMENT_DATE]: [AuditAction.CHANGE_PAYMENT_DATE],
  [AuditActionGroup.MONTHS]: [AuditAction.CLOSE_MONTH, AuditAction.REOPEN_MONTH]
});
