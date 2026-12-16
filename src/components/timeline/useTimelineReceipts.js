import { useCallback, useMemo, useState } from 'react';
import { buildReceiptHtml } from '../../utils/receiptGenerator.js';
import * as api from '../../services/api.js';
import { format } from 'date-fns';
import { ReceiptPart, TimeboardType } from '../../enums/index.js';

// Extracted from VerticalTimeline.jsx (VerticalTimeline).
export function useTimelineReceipts({
  activeTimeboard,
  currentUser,
  language,
  onCorrectEvent,
  onDuplicateEvent,
  onReactivateEvent,
  onPatchEventLocal,
  persons,
  showToast,
  t,
  timeline,
  timelines
}) {
  const [receiptModalData, setReceiptModalData] = useState(null);
  const [isGeneratingReceipt, setIsGeneratingReceipt] = useState(false);
  const [generatingLabelKey, setGeneratingLabelKey] = useState('receipt.generatingReceipt');

  // Receipts are numbered by the event's own timeline (e.g. income), even when opened from the Balance view
  const resolveReceiptTimeline = useCallback((targetEvent) => {
    const ownTimelineId = targetEvent?.timelineOriginId || targetEvent?.timelineId || targetEvent?.timeline_id;
    return (timelines || []).find((tl) => String(tl.id) === String(ownTimelineId)) || timeline;
  }, [timelines, timeline]);

  // The open receipt written again with another number
  const withReceiptNumber = useCallback((data, receiptNumber) => ({
    ...data,
    receiptNumber,
    htmlContent: buildReceiptHtml({
      event: data.targetEvent,
      timeboard: activeTimeboard,
      timeline: resolveReceiptTimeline(data.targetEvent),
      receiptNumber,
      currentUser,
      obligationPerson: data.targetPerson,
      persons,
      language,
      t,
      paymentDate: data.receiptDate,
      receiptCode: data.receiptCode,
      parts: data.parts,
      verifyUrl: data.verifyUrl
    })
  }), [activeTimeboard, currentUser, persons, language, t, resolveReceiptTimeline]);

  // A payment day that moves money of a closed month needs the reason, which is written on the card
  const failureText = useCallback((err) => (
    err.code === 'CLOSED_DATE_REASON' ? t('monthLock.dateOnCard') : t('common.updateFailed', { message: err.message || '' })
  ), [t]);

  // Before printing: the number (and the payment date) written on the receipt is stored, so that no other receipt gets
  // it. Returns false when the receipt must not be printed: it was not stored, or its number was taken meanwhile.
  const handleReceiptPrint = useCallback(async () => {
    const { receiptNumber, timelineId, targetEvent, receiptDate } = receiptModalData || {};
    if (!receiptNumber || !timelineId || !targetEvent?.id) return true;
    const isStored = Number(targetEvent.cont_year ?? targetEvent.contYear) === Number(receiptNumber);
    if (isStored && (!receiptDate || receiptDate === targetEvent.receiptDate)) return true;
    try {
      await api.setEventStatus(targetEvent.id, {
        date: targetEvent.date,
        status: targetEvent.status,
        contYear: receiptNumber,
        cont_year: receiptNumber,
        checkReceiptNumber: true,
        ...(receiptDate ? { receiptDate } : {}),
        timelineId: targetEvent.timelineId || timelineId,
        timeboardId: activeTimeboard?.id
      });
    } catch (err) {
      if (err.code !== 'RECEIPT_NUMBER_TAKEN' || isStored) {
        showToast(failureText(err), 'error');
        return false;
      }
      const number = await api.fetchReceiptNumber(targetEvent.id).catch(() => null);
      if (number) setReceiptModalData((prev) => (prev ? withReceiptNumber(prev, number) : prev));
      showToast(t('receipt.numberTaken', { number: receiptNumber }), 'error');
      return false;
    }
    const stored = { contYear: receiptNumber, cont_year: receiptNumber, ...(receiptDate ? { receiptDate } : {}) };
    Object.assign(targetEvent, stored);
    // Show the receipt number / payment date on the card right away
    onPatchEventLocal?.(targetEvent.id, stored);
    return true;
  }, [receiptModalData, activeTimeboard, onPatchEventLocal, showToast, t, withReceiptNumber, failureText]);

  // "Enviar por email" (condominium fees): the receipt number is kept like when printing, then the server e-mails
  // the receipt link (now, or tomorrow when today's e-mail budget is used up)
  const handleReceiptSendEmail = useCallback(async (email) => {
    const { targetEvent, targetPerson } = receiptModalData || {};
    if (!targetEvent?.id || !targetPerson?.id) return false;
    try {
      if (!(await handleReceiptPrint())) return false;
      const result = await api.sendReceiptEmail(targetEvent.id, { date: targetEvent.date, personId: targetPerson.id, email });
      showToast(t(result?.sent ? 'receipt.sendEmailSent' : 'receipt.sendEmailQueued', { email }), 'success');
      return true;
    } catch (err) {
      showToast(err.message, 'error');
      return false;
    }
  }, [receiptModalData, handleReceiptPrint, showToast, t]);

  const isCondominium = activeTimeboard?.type === TimeboardType.CONDOFLOW;

  // Receipt code of a received condominium obligation: printed with a QR code; the server's receipt number wins
  const loadReceiptCode = useCallback(async (targetEvent, targetPerson) => {
    try {
      const result = await api.fetchReceiptCode(targetEvent.id, targetEvent.date);
      if (!result?.code) return;
      if (result.receiptNumber) {
        targetEvent.contYear = result.receiptNumber;
        targetEvent.cont_year = result.receiptNumber;
        onPatchEventLocal?.(targetEvent.id, { contYear: result.receiptNumber, cont_year: result.receiptNumber });
      }
      setReceiptModalData((prev) => {
        if (!prev || prev.targetEvent?.id !== targetEvent.id) return prev;
        const receiptNumber = result.receiptNumber || prev.receiptNumber;
        const html = buildReceiptHtml({
          event: targetEvent,
          timeboard: activeTimeboard,
          timeline: resolveReceiptTimeline(targetEvent),
          receiptNumber,
          currentUser,
          obligationPerson: targetPerson,
          persons,
          language,
          t,
          paymentDate: prev.receiptDate,
          receiptCode: result.code,
          verifyUrl: result.verifyUrl,
          parts: prev.parts
        });
        return {
          ...prev,
          htmlContent: html,
          receiptNumber,
          receiptCode: result.code,
          verifyUrl: result.verifyUrl
        };
      });
    } catch (err) {
      console.warn('Receipt code not loaded:', err.message);
    }
  }, [activeTimeboard, currentUser, persons, language, t, onPatchEventLocal, resolveReceiptTimeline]);

  const handleOpenReceipt = useCallback((targetEvent, targetPerson) => {
    setGeneratingLabelKey('receipt.generatingReceipt');
    setIsGeneratingReceipt(true);
    setTimeout(async () => {
      try {
        const receiptTimeline = resolveReceiptTimeline(targetEvent);
        // The stored number, or the next free one of its series (worked out by the server)
        const receiptNumber = Number(targetEvent?.cont_year ?? targetEvent?.contYear) || await api.fetchReceiptNumber(targetEvent.id);
        // Saved payment date of this occurrence (receipt_date), or the event date by default
        const receiptDate = targetEvent?.receiptDate || targetEvent?.date || format(new Date(), 'yyyy-MM-dd');
        const html = buildReceiptHtml({
          event: targetEvent,
          timeboard: activeTimeboard,
          timeline: receiptTimeline,
          receiptNumber,
          currentUser,
          obligationPerson: targetPerson,
          persons,
          language,
          t,
          paymentDate: receiptDate
        });
        setReceiptModalData({
          isOpen: true,
          htmlContent: html,
          title: t('receipt.printReceipt'),
          receiptNumber,
          timelineId: receiptTimeline?.id,
          targetEvent,
          targetPerson,
          receiptDate,
          // The receipt number can be changed at any time
          canEditReceiptNumber: true,
          // Receipt and stub by default; only the stub prints the administration's archive copy
          parts: ReceiptPart.BOTH
        });
        // Condominiums: the receipt's code (QR + verification) and the number the server already gave it
        if (isCondominium && targetEvent?.id) loadReceiptCode(targetEvent, targetPerson);
      } catch (err) {
        console.error('Error generating receipt HTML:', err);
        showToast(t('receipt.openFailed'), 'error');
      } finally {
        setIsGeneratingReceipt(false);
      }
    }, 450);
  }, [activeTimeboard, timeline, currentUser, language, t, persons, resolveReceiptTimeline, isCondominium, loadReceiptCode]);

  // The receipt date can be changed in the receipt modal header: rebuild the document with it
  const handleReceiptDateChange = useCallback((nextDate) => {
    setReceiptModalData((prev) => {
      if (!prev || !prev.targetEvent) return prev;
      const html = buildReceiptHtml({
        event: prev.targetEvent,
        timeboard: activeTimeboard,
        timeline,
        receiptNumber: prev.receiptNumber,
        currentUser,
        obligationPerson: prev.targetPerson,
        persons,
        language,
        t,
        paymentDate: nextDate,
        receiptCode: prev.receiptCode,
        parts: prev.parts,
        verifyUrl: prev.verifyUrl
      });
      return { ...prev, receiptDate: nextDate, htmlContent: html };
    });
  }, [activeTimeboard, timeline, currentUser, persons, language, t]);

  // Receipt / stub / both: rebuild the document with the chosen parts
  const handleReceiptPartsChange = useCallback((parts) => {
    setReceiptModalData((prev) => {
      if (!prev || !prev.targetEvent) return prev;
      const html = buildReceiptHtml({
        event: prev.targetEvent,
        timeboard: activeTimeboard,
        timeline: resolveReceiptTimeline(prev.targetEvent),
        receiptNumber: prev.receiptNumber,
        currentUser,
        obligationPerson: prev.targetPerson,
        persons,
        language,
        t,
        paymentDate: prev.receiptDate,
        receiptCode: prev.receiptCode,
        verifyUrl: prev.verifyUrl,
        parts
      });
      return { ...prev, parts, htmlContent: html };
    });
  }, [activeTimeboard, currentUser, persons, language, t, resolveReceiptTimeline]);

  // "Save" in the receipt modal: store the payment date in financial_event_status.receipt_date
  const handleSaveReceiptDate = useCallback(async (nextDate) => {
    const targetEvent = receiptModalData?.targetEvent;
    if (!targetEvent?.id || !nextDate) return;
    try {
      await api.setEventStatus(targetEvent.id, {
        date: targetEvent.date,
        status: targetEvent.status,
        receiptDate: nextDate,
        timelineId: targetEvent.timelineId || timeline?.id,
        timeboardId: activeTimeboard?.id
      });
      // Keep it in memory so the next time the receipt opens it already shows the saved date
      targetEvent.receiptDate = nextDate;
      onPatchEventLocal?.(targetEvent.id, { receiptDate: nextDate });
      setReceiptModalData((prev) => (prev ? { ...prev, receiptDate: nextDate } : prev));
    } catch (err) {
      showToast(failureText(err), 'error');
    }
  }, [receiptModalData, timeline, activeTimeboard, onPatchEventLocal, showToast, failureText]);

  // Receipt number changed in the receipt modal (at any time): stored on the event status; the server moves the counter.
  // Returns { error } with a translated message when it cannot be saved (e.g. number already used).
  const handleSaveReceiptNumber = useCallback(async (rawNumber) => {
    const targetEvent = receiptModalData?.targetEvent;
    const number = Number(rawNumber);
    if (!targetEvent?.id || !Number.isInteger(number) || number <= 0) {
      return { error: t('receipt.numberInvalid') };
    }
    try {
      await api.setEventStatus(targetEvent.id, {
        date: targetEvent.date,
        status: targetEvent.status,
        contYear: number,
        cont_year: number,
        receiptDate: receiptModalData.receiptDate,
        checkReceiptNumber: true,
        timelineId: receiptModalData.timelineId || targetEvent.timelineId || timeline?.id,
        timeboardId: activeTimeboard?.id
      });
    } catch (err) {
      return {
        error: err.code === 'RECEIPT_NUMBER_TAKEN'
          ? t('receipt.numberTaken', { number })
          : t('common.updateFailed', { message: err.message || '' })
      };
    }

    targetEvent.contYear = number;
    targetEvent.cont_year = number;
    onPatchEventLocal?.(targetEvent.id, { contYear: number, cont_year: number });
    setReceiptModalData((prev) => (prev ? withReceiptNumber(prev, number) : prev));
    return { ok: true };
  }, [receiptModalData, timeline, activeTimeboard, t, onPatchEventLocal, withReceiptNumber]);

  // Payment date changed directly on the event card (ticket): store it and refresh the card at once. `reason`: needed
  // when it moves money of a closed month
  const saveReceiptDate = useCallback(async (targetEvent, nextDate, reason = '') => {
    if (!targetEvent?.id || !nextDate) return false;
    try {
      await api.setEventStatus(targetEvent.id, {
        date: targetEvent.date,
        status: targetEvent.status,
        receiptDate: nextDate,
        ...(reason && { reason }),
        timelineId: targetEvent.timelineOriginId || targetEvent.timelineId || timeline?.id,
        timeboardId: activeTimeboard?.id
      });
      onPatchEventLocal?.(targetEvent.id, { receiptDate: nextDate });
      return true;
    } catch (err) {
      showToast(t('common.updateFailed', { message: err.message || '' }), 'error');
      return false;
    }
  }, [timeline, activeTimeboard, onPatchEventLocal, showToast, t]);

  // Next free receipt number for an event without a stored one, in its own series; null when it could not be read
  const getProposedReceiptNumber = useCallback(
    (targetEvent) => api.fetchReceiptNumber(targetEvent.id).catch((err) => {
      console.error('Error reading the next receipt number:', err);
      return null;
    }),
    []
  );

  // Receipt number added directly on the event card (ticket). Same rules as the receipt modal:
  // it must be unique in its series (the server moves the counter).
  // Returns { ok } or { error } with a translated message.
  const saveReceiptNumber = useCallback(async (targetEvent, rawNumber) => {
    const number = Number(rawNumber);
    if (!targetEvent?.id || !Number.isInteger(number) || number <= 0) {
      return { error: t('receipt.numberInvalid') };
    }
    const receiptTimeline = resolveReceiptTimeline(targetEvent);
    try {
      await api.setEventStatus(targetEvent.id, {
        date: targetEvent.date,
        status: targetEvent.status,
        contYear: number,
        cont_year: number,
        receiptDate: targetEvent.receiptDate || targetEvent.date,
        checkReceiptNumber: true,
        timelineId: receiptTimeline?.id || targetEvent.timelineId || timeline?.id,
        timeboardId: activeTimeboard?.id
      });
    } catch (err) {
      return {
        error: err.code === 'RECEIPT_NUMBER_TAKEN'
          ? t('receipt.numberTaken', { number })
          : t('common.updateFailed', { message: err.message || '' })
      };
    }
    onPatchEventLocal?.(targetEvent.id, { contYear: number, cont_year: number });
    return { ok: true };
  }, [t, resolveReceiptTimeline, timeline, activeTimeboard, onPatchEventLocal]);

  // Comments of one occurrence (year / month): stored in financial_event_notes, not on the event itself
  const addEventNote = useCallback(async (targetEvent, content) => {
    if (!targetEvent?.id || !content) return false;
    try {
      const note = await api.addEventNote(targetEvent.id, {
        date: targetEvent.date,
        content,
        timelineId: targetEvent.timelineOriginId || targetEvent.timelineId || timeline?.id,
        timeboardId: activeTimeboard?.id,
        authorId: currentUser?.id,
        authorName: currentUser?.name
      });
      const current = Array.isArray(targetEvent.monthNotes) ? targetEvent.monthNotes : [];
      onPatchEventLocal?.(targetEvent.id, { monthNotes: [...current, note] });
      return true;
    } catch (err) {
      showToast(t('common.updateFailed', { message: err.message || '' }), 'error');
      return false;
    }
  }, [timeline, activeTimeboard, currentUser, onPatchEventLocal, showToast, t]);

  const deleteEventNote = useCallback(async (targetEvent, noteId) => {
    if (!targetEvent?.id || !noteId) return false;
    try {
      await api.deleteEventNote(noteId);
      const current = Array.isArray(targetEvent.monthNotes) ? targetEvent.monthNotes : [];
      onPatchEventLocal?.(targetEvent.id, { monthNotes: current.filter((n) => n.id !== noteId) });
      return true;
    } catch (err) {
      showToast(t('common.updateFailed', { message: err.message || '' }), 'error');
      return false;
    }
  }, [onPatchEventLocal, showToast, t]);

  const eventActions = useMemo(
    () => ({
      saveReceiptDate,
      saveReceiptNumber,
      getProposedReceiptNumber,
      addEventNote,
      deleteEventNote,
      correctEvent: onCorrectEvent || null,
      duplicateEvent: onDuplicateEvent || null,
      reactivateEvent: onReactivateEvent || null,
      currentUserId: currentUser?.id || null
    }),
    [saveReceiptDate, saveReceiptNumber, getProposedReceiptNumber, addEventNote, deleteEventNote, onCorrectEvent, onDuplicateEvent, onReactivateEvent, currentUser?.id]
  );

  return {
    eventActions,
    generatingLabelKey,
    handleOpenReceipt,
    handleReceiptDateChange,
    handleReceiptPrint,
    handleReceiptSendEmail,
    handleReceiptPartsChange,
    handleSaveReceiptDate,
    handleSaveReceiptNumber,
    isGeneratingReceipt,
    receiptModalData,
    setGeneratingLabelKey,
    setIsGeneratingReceipt,
    setReceiptModalData
  };
}
