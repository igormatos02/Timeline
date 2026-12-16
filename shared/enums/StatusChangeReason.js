// Why a status changes (recorded in the audit log)
export const StatusChangeReason = Object.freeze({
  // Until 0.13 a correction cancelled the original and created another movement
  CORRECTION: 'correction',
  REACTIVATE: 'reactivate'
});
