import { createContext, useContext } from 'react';

/**
 * Actions available to event cards without prop drilling through every timeline view.
 * - saveReceiptDate(event, 'yyyy-MM-dd'): stores the payment date of a paid / received occurrence
 * - saveReceiptNumber(event, number): stores the receipt number of an occurrence -> { ok } | { error }
 * - getProposedReceiptNumber(event): promise of the next free receipt number of the event's series
 * - addEventNote(event, text) / deleteEventNote(event, noteId): comments of that occurrence (year / month)
 * - correctEvent(event): "Correct" an effective movement (pre-filled form; changed in place, with a reason)
 * - duplicateEvent(event): opens a pre-filled form to repeat a one-time movement in another month
 * - reactivateEvent(event): a cancelled movement is pending again
 * - currentUserId: id of the signed-in user (authors can delete their own comments)
 */
const EventActionsContext = createContext({
  saveReceiptDate: null,
  saveReceiptNumber: null,
  getProposedReceiptNumber: null,
  addEventNote: null,
  deleteEventNote: null,
  correctEvent: null,
  duplicateEvent: null,
  reactivateEvent: null,
  currentUserId: null
});

export const EventActionsProvider = EventActionsContext.Provider;

export function useEventActions() {
  return useContext(EventActionsContext);
}
