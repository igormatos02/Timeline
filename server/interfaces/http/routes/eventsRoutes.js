import { Router } from 'express';
import { resourceAccessParam } from '../middleware/timeboardAccess.js';
import { eventService } from '../../../application/services/EventService.js';
import { ledgerReadService } from '../../../application/services/LedgerReadService.js';
import { meService } from '../../../application/services/MeService.js';
import { condoNotificationService } from '../../../application/services/CondoNotificationService.js';
import { receiptCodeService } from '../../../application/services/ReceiptCodeService.js';
import { receiptNumberService } from '../../../application/services/ReceiptNumberService.js';
import { PersonRole } from '../../../../shared/enums/index.js';
import { withinFutureHorizon } from '../../../../shared/finance/futureHorizon.js';
import { requireCapability, actorOf } from '../middleware/requireCapability.js';
import { can } from '../../../../shared/permissions.js';
import { EventStatus, isCancelledStatus } from '../../../../shared/enums/index.js';
import { createT } from '../../../../shared/i18n/index.js';

const t = createT('en');

// Cancelling / deleting through a status change is an edit (contributors only mark movements as done)
const deniesStatusChange = (req, status) => (
  Boolean(status) && (isCancelledStatus(status) || status === EventStatus.DELETED) &&
  Boolean(req.timeboardAccess) && !can(req.timeboardAccess.role, Capability.EDIT)
);
const noPermission = (res) => res.status(403).json({ error: t('backend.validation.noPermission'), code: 'NO_PERMISSION' });
import { Capability } from '../../../../shared/permissions.js';

export const eventsRouter = Router();

// Access to the timeboard of the resource in the URL
eventsRouter.param('id', resourceAccessParam('event'));
eventsRouter.param('noteId', resourceAccessParam('note'));

// GET /api/events
eventsRouter.get('/', async (req, res) => {
  try {
    // Events are always read within a timeboard the user can access (resolved by the access middleware)
    if (!req.timeboardId) return res.status(400).json({ error: 'timeboardId or timelineId is required' });
    // futureUntil ('yyyy-MM-dd'): without the calculated months after it. Applied to the answer, so the board is still
    // calculated once for the requests that arrive together
    const { futureUntil, ...filter } = req.query;
    const allEvents = await eventService.getAllEvents({ ...filter, timeboardId: filter.timeboardId || req.timeboardId });
    const events = withinFutureHorizon(allEvents, /^\d{4}-\d{2}-\d{2}$/.test(futureUntil || '') ? futureUntil : null);
    // Individual members only receive their own obligations and the shared notices
    if (req.timeboardAccess?.role === PersonRole.INDIVIDUAL) {
      return res.json(await meService.filterEventsForIndividual(events, req.timeboardId, req.timeboardAccess));
    }
    res.json(events);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// GET /api/events/ledger (sums of the movements done; rows null = calculate the balances from the events)
eventsRouter.get('/ledger', async (req, res) => {
  if (!req.timeboardId) return res.status(400).json({ error: 'timeboardId is required' });
  // They cover the whole timeboard: individual members only see their own movements
  if (req.timeboardAccess?.role === PersonRole.INDIVIDUAL) return res.json({ rows: null });
  res.json({ rows: await ledgerReadService.rowsOf(req.timeboardId) });
});

// GET /api/events/:id (fetches single event with full details including description)
eventsRouter.get('/:id', async (req, res) => {
  try {
    const event = await eventService.getEventById(req.params.id);
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }
    res.json(event);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// POST /api/events
eventsRouter.post('/', requireCapability(Capability.EDIT), async (req, res) => {
  try {
    const newEvent = await eventService.createEvent(req.body);
    res.status(201).json(newEvent);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message, code: err.code });
  }
});

// POST /api/events/pay-up-to
eventsRouter.post('/pay-up-to', requireCapability(Capability.CHANGE_STATUS), async (req, res) => {
  try {
    const result = await eventService.payUpTo(req.body);
    res.json(result);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

// PUT /api/events/:id
eventsRouter.put('/:id', requireCapability(Capability.EDIT), async (req, res) => {
  try {
    const updated = await eventService.updateEvent(req.params.id, req.body, { actor: actorOf(req) });
    res.json(updated);
  } catch (err) {
    // `key` / `params`: the message in the language of the screen
    res.status(err.status || 400).json({ error: err.message, code: err.code, key: err.key, params: err.params });
  }
});

// POST /api/events/:id/toggle-payment
eventsRouter.post('/:id/toggle-payment', requireCapability(Capability.CHANGE_STATUS), async (req, res) => {
  try {
    if (deniesStatusChange(req, req.body?.status)) return noPermission(res);
    const updated = await eventService.toggleEventPayment(req.params.id, req.body?.status, actorOf(req));
    // Condominiums: a received obligation gets its receipt code and number (a reverted one loses the code), and the
    // owner its receipt (when the condominium turned it on)
    const receipt = await receiptCodeService.onStatusChanged({ id: req.params.id, date: updated?.date, status: updated?.status });
    await condoNotificationService.onFeeStatusChanged({ id: req.params.id, date: updated?.date, status: updated?.status });
    // The number given to the receipt, so that the card shows it at once
    res.json(receipt?.receiptNumber ? { ...updated, contYear: receipt.receiptNumber, cont_year: receipt.receiptNumber } : updated);
  } catch (err) {
    res.status(err.status || (err.code === 'EVENT_LOCKED' ? 409 : 400)).json({ error: err.message, code: err.code });
  }
});

// POST /api/events/:id/notes (adds a comment to one occurrence: year / month of the given date)
eventsRouter.post('/:id/notes', requireCapability(Capability.NOTE), async (req, res) => {
  try {
    const { date, content, timelineId, timeboardId, authorId, authorName } = req.body || {};
    const note = await eventService.addEventNote(req.params.id, { date, content, timelineId, timeboardId, authorId, authorName });
    res.status(201).json(note);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

// DELETE /api/events/notes/:noteId
eventsRouter.delete('/notes/:noteId', requireCapability(Capability.NOTE), async (req, res) => {
  try {
    await eventService.deleteEventNote(req.params.noteId);
    res.status(204).end();
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

// POST /api/events/:id/status (Updates or sets status and options like cont_year in financial_event_status)
eventsRouter.post('/:id/status', requireCapability(Capability.CHANGE_STATUS), async (req, res) => {
  try {
    const { date, status, contYear, cont_year, receiptDate, receipt_date, timelineId, timeboardId, checkReceiptNumber, reason } = req.body;
    if (deniesStatusChange(req, status)) return noPermission(res);
    const receiptNumber = Number(contYear ?? cont_year) || null;
    const expectedNumber = receiptNumber ? await receiptNumberService.next(req.params.id) : null;
    const result = await eventService.setEventStatus(req.params.id, {
      actor: actorOf(req),
      reason,
      date,
      status,
      contYear: contYear !== undefined ? contYear : cont_year,
      cont_year: cont_year !== undefined ? cont_year : contYear,
      receiptDate: receiptDate !== undefined ? receiptDate : receipt_date,
      checkReceiptNumber: Boolean(checkReceiptNumber),
      timelineId,
      timeboardId
    });
    if (receiptNumber) await receiptNumberService.used(req.params.id, receiptNumber, expectedNumber).catch((err) => console.warn('Receipt counter not updated:', err.message));
    await receiptCodeService.onStatusChanged({ id: req.params.id, date, status: result?.status || status });
    await condoNotificationService.onFeeStatusChanged({ id: req.params.id, date, status: result?.status || status });
    res.json(result);
  } catch (err) {
    const httpStatus = err.status || (err.code === 'RECEIPT_NUMBER_TAKEN' || err.code === 'EVENT_LOCKED' ? 409 : 400);
    res.status(httpStatus).json({ error: err.message, code: err.code });
  }
});

// GET /api/events/:id/receipt-number — next free number for the receipt of the event, in its own series
eventsRouter.get('/:id/receipt-number', requireCapability(Capability.PRINT), async (req, res) => {
  try {
    res.json({ number: await receiptNumberService.next(req.params.id) });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// GET /api/events/:id/receipt-code?date — the receipt code of a received condominium obligation (created when
// missing) and its receipt number, printed on the receipt with a QR code
eventsRouter.get('/:id/receipt-code', async (req, res) => {
  try {
    res.json(await receiptCodeService.codeForOccurrence({ id: req.params.id, date: req.query.date }) || {});
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// POST /api/events/:id/send-receipt { date, personId, email } — the receipt of a paid fee by e-mail (condominiums)
eventsRouter.post('/:id/send-receipt', requireCapability(Capability.EDIT), async (req, res) => {
  try {
    const { date, personId, email } = req.body || {};
    res.json(await condoNotificationService.sendReceiptByEmail({ id: req.params.id, date, personId, email }));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// POST /api/events/:id/correct { date, reason, updates } — fixes a movement already done, in place (recorded). The old
// receipt is voided and, when there was one, the movement gets a new code and number
eventsRouter.post('/:id/correct', requireCapability(Capability.EDIT), async (req, res) => {
  try {
    const { date, reason, updates } = req.body || {};
    const corrected = await eventService.correctEvent(req.params.id, { date, reason, updates, actor: actorOf(req) });
    await receiptCodeService.onStatusChanged({ id: req.params.id, date: corrected.previousDate, status: EventStatus.PENDING });
    if (corrected.hadReceipt) await receiptCodeService.onStatusChanged({ id: req.params.id, date: corrected.date, status: corrected.status });
    res.json(corrected);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message, code: err.code });
  }
});

// GET /api/events/:id/deletion-impact?date&deletionMode — months already done that a deletion would take away
eventsRouter.get('/:id/deletion-impact', requireCapability(Capability.EDIT), async (req, res) => {
  try {
    const { date, deletionMode } = req.query;
    const { doneCount, doneTotal, receiptCount } = await eventService.deletionImpact(req.params.id, { date, deletionMode });
    res.json({ doneCount, doneTotal, receiptCount });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message, code: err.code });
  }
});

// DELETE /api/events/:id
eventsRouter.delete('/:id', requireCapability(Capability.EDIT), async (req, res) => {
  try {
    const options = { ...req.query, ...req.body, actor: actorOf(req) };
    const deleted = await eventService.deleteEvent(req.params.id, options);
    res.json({ success: deleted });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message, code: err.code });
  }
});
