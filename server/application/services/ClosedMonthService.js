import { format } from 'date-fns';
import { timeboardRepository } from '../../infrastructure/database/supabase/SupabaseTimeboardRepository.js';
import { timelineRepository } from '../../infrastructure/database/supabase/SupabaseTimelineRepository.js';
import { eventRepository } from '../../infrastructure/database/supabase/SupabaseEventRepository.js';
import { financialEventStatusRepository } from '../../infrastructure/database/supabase/SupabaseFinancialEventStatusRepository.js';
import { recordedMovementService } from './RecordedMovementService.js';
import { auditService } from './AuditService.js';
import { AuditAction, EventDeletionMode, EventStatus, EventUpdateMode, PersonRole, isPositiveStatus } from '../../../shared/enums/index.js';
import { accountingStartMonthOf, isMoneyEvent } from '../../../shared/finance/accountingStart.js';
import { canCloseMonth, canReopenMonth, closedUntilAfterReopen, closedUntilOf, isInClosedMonth, movesClosedMoney, paymentDayFor } from '../../../shared/finance/closedMonths.js';
import { createT } from '../../../shared/i18n/index.js';

const t = createT('en');
const fail = (key, code, status) => Object.assign(new Error(t(`backend.validation.${key}`)), { code, status });
const refuse = () => { throw fail('monthClosed', 'MONTH_CLOSED', 423); };
const dayOf = (date) => String(date || '').substring(0, 10);
const paidDayOf = (occurrence) => dayOf(occurrence.receiptDate || occurrence.date);
const nameOf = (month) => month.split('-').reverse().join('/');

/**
 * Closed months: closing and opening them, and the checks that keep their balances as they were. A check does nothing
 * for a timeboard without closed months. What is still to be paid in a closed month can be paid: it counts today.
 */
export class ClosedMonthService {
  constructor({ timeboards = timeboardRepository, timelines = timelineRepository, events = eventRepository, statuses = financialEventStatusRepository, movements = recordedMovementService, audit = auditService } = {}) {
    Object.assign(this, { timeboards, timelines, events, statuses, movements, audit });
  }

  _today() {
    return format(new Date(), 'yyyy-MM-dd');
  }

  async _closedUntil(timeboardId) {
    return timeboardId ? closedUntilOf(await this.timeboards.getById(timeboardId)) : null;
  }

  async _boardOf(timelineId) {
    return timelineId ? (await this.timelines.getById(timelineId))?.timeboardId : null;
  }

  async close(timeboardId, month, { actor = null } = {}) {
    const timeboard = await this.timeboards.getById(timeboardId);
    const closedUntil = closedUntilOf(timeboard);
    if (!canCloseMonth(month, { closedUntil, startMonth: accountingStartMonthOf(timeboard), currentMonth: this._today().substring(0, 7) })) {
      throw fail('monthNotClosable', 'MONTH_NOT_CLOSABLE', 400);
    }
    await this.audit.record({ actor, required: true, timeboardId, action: AuditAction.CLOSE_MONTH, entityName: nameOf(month) });
    return { closedUntil: await this.timeboards.setClosedUntil(timeboardId, month) };
  }

  async reopen(timeboardId, month, { reason = '', actor = null } = {}) {
    const timeboard = await this.timeboards.getById(timeboardId);
    if (!isInClosedMonth(month, closedUntilOf(timeboard))) throw fail('monthNotClosed', 'MONTH_NOT_CLOSED', 400);
    if (!canReopenMonth(month, closedUntilOf(timeboard))) throw fail('monthNotReopenable', 'MONTH_NOT_REOPENABLE', 400);
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) throw fail('reasonRequired', 'REASON_REQUIRED', 400);
    const startMonth = accountingStartMonthOf(timeboard) || (await this._hasMoneyBefore(timeboardId, month) ? null : month);
    await this.audit.record({ actor, required: true, timeboardId, action: AuditAction.REOPEN_MONTH, entityName: nameOf(month), details: { reason: cleanReason } });
    return { closedUntil: await this.timeboards.setClosedUntil(timeboardId, closedUntilAfterReopen(month, { startMonth })) };
  }

  // Without a start date, the first month with money is the first one that can stay closed. No movement at all may be
  // a failed read: the months before stay closed.
  async _hasMoneyBefore(timeboardId, month) {
    const timelineIds = (await this.timelines.getAllByTimeboardId(timeboardId)).map(({ id }) => id);
    const days = (await this.events.getAll({ timeboardId, timelineIds })).filter(isMoneyEvent).map((ev) => dayOf(ev.date));
    return days.length === 0 || days.some((day) => day < `${month}-01`);
  }

  // The movement with its series, only when it is money of a timeboard with closed months
  async _load(id, date = null) {
    const row = await this.movements.rowOf(id);
    if (!row || !isMoneyEvent(row)) return null;
    // Old movements only know their timeline
    const closedUntil = await this._closedUntil(row.timeboardId || await this._boardOf(row.timelineId));
    return closedUntil ? { closedUntil, ...await this.movements.load(id, date) } : null;
  }

  async assertDateOpen({ timeboardId = null, timelineId = null }, date) {
    const boardId = timeboardId || await this._boardOf(timelineId);
    if (isInClosedMonth(date, await this._closedUntil(boardId))) refuse();
  }

  async assertCreate(data) {
    if (!isMoneyEvent(data)) return;
    await this.assertDateOpen({ timeboardId: data.timeboardId || data.timeboard_id, timelineId: data.timelineId || data.timeline_id }, data.date);
  }

  /**
   * Checks a change of status and answers the day of the payment to store (undefined = as asked). The day of what is
   * already paid can always change; when it moves money of a closed month, only by an admin and with the reason.
   */
  async paymentDay(id, { date = null, status = null, receiptDate, reason = '', actor = null } = {}) {
    const found = await this._load(id, date);
    if (!found) return receiptDate;
    const { closedUntil, occurrence, occurrenceDate } = found;
    const isDone = isPositiveStatus(occurrence.status);
    const isPaying = status ? isPositiveStatus(status) : !isDone;
    const asked = receiptDate ? dayOf(receiptDate) : null;

    if (isDone) {
      const paid = paidDayOf({ ...occurrence, date: occurrence.receiptDate || occurrenceDate });
      if (!isPaying && isInClosedMonth(paid, closedUntil)) refuse();
      if (isPaying && movesClosedMoney(paid, asked, closedUntil)) {
        if (actor?.role !== PersonRole.ADMIN) refuse();
        if (!String(reason || '').trim()) throw fail('reasonRequired', 'CLOSED_DATE_REASON', 400);
      }
      return receiptDate;
    }
    if (!isPaying) {
      if (status !== (occurrence.status || EventStatus.PENDING) && isInClosedMonth(occurrenceDate, closedUntil)) refuse();
      return receiptDate;
    }
    // The app proposes the due date: only another day was really chosen
    const day = asked && asked !== dayOf(occurrenceDate) ? asked : paymentDayFor(occurrenceDate, closedUntil, this._today());
    if (isInClosedMonth(day, closedUntil)) refuse();
    return day;
  }

  async assertUpdate(id, updates = {}) {
    const found = await this._load(id);
    if (!found) return;
    const { closedUntil, occurrence, occurrenceDate, occurrences } = found;
    const isClosed = (ev) => isInClosedMonth(ev.date, closedUntil) || (isPositiveStatus(ev.status) && isInClosedMonth(paidDayOf(ev), closedUntil));
    if (isClosed({ ...occurrence, date: occurrenceDate }) || isInClosedMonth(updates.date, closedUntil)) refuse();
    if (updates.updateScope === EventUpdateMode.ALL_SERIES && occurrences.some(isClosed)) refuse();
  }

  async assertDelete(id, { date = null, deletionMode, deleteScope } = {}) {
    const found = await this._load(id, date);
    if (!found) return;
    const { closedUntil, isSeries, occurrences, occurrence, occurrenceDate } = found;
    const mode = deletionMode || deleteScope || EventDeletionMode.ONLY_THIS;
    let affected = [{ ...occurrence, date: occurrenceDate }];
    if (isSeries && mode === EventDeletionMode.EVERYTHING) affected = occurrences;
    if (isSeries && mode === EventDeletionMode.FROM_NOW_ON) affected = affected.concat(occurrences.filter((ev) => ev.date >= occurrenceDate));
    if (affected.some((ev) => isInClosedMonth(ev.date, closedUntil) || (isPositiveStatus(ev.status) && isInClosedMonth(paidDayOf(ev), closedUntil)))) refuse();
  }

  async assertCorrect(id, { date = null, updates = {} } = {}) {
    const found = await this._load(id, date);
    if (!found) return;
    const { closedUntil, occurrence, occurrenceDate } = found;
    const newDate = updates.date ? dayOf(updates.date) : null;
    if (isInClosedMonth(occurrence.receiptDate || occurrenceDate, closedUntil)) refuse();
    if (newDate && newDate !== dayOf(occurrenceDate) && isInClosedMonth(newDate, closedUntil)) refuse();
  }

  /** Many installments paid at once get their due date: not for the ones still to be paid in a closed month. */
  async assertPayUpTo({ timelineId, date, installmentNumber }) {
    const timeline = timelineId ? await this.timelines.getById(timelineId) : null;
    const closedUntil = await this._closedUntil(timeline?.timeboardId);
    if (!closedUntil) return;
    const isIncluded = (ev) => (Number(installmentNumber) > 0 ? Number(ev.installmentNumber) <= Number(installmentNumber) : !date || ev.date <= date);
    const closed = (await this.events.getAll({ timelineId })).filter((ev) => isIncluded(ev) && isInClosedMonth(ev.date, closedUntil));
    if (closed.length === 0) return;
    const statuses = await this.statuses.getForEvents([...new Set(closed.flatMap((ev) => [ev.id, ev.eventId]).filter(Boolean).map(String))]);
    const isPaid = (ev) => statuses.some((row) => (
      [String(ev.id), String(ev.eventId)].includes(String(row.event_id)) && isPositiveStatus(row.status)
      && `${row.year}-${String(row.month).padStart(2, '0')}` === ev.date.substring(0, 7)
    ));
    if (!closed.every(isPaid)) refuse();
  }

  /** Initial values and start date: they move every balance, closed ones too. */
  async assertNoClosedMonths(timeboardId) {
    if (await this._closedUntil(timeboardId)) refuse();
  }

  /** Before taking away every movement of a timeline. */
  async assertClearable(timeboardId, events) {
    const closedUntil = await this._closedUntil(timeboardId);
    if (closedUntil && events.some((ev) => isMoneyEvent(ev) && isInClosedMonth(ev.date, closedUntil))) refuse();
  }
}

export const closedMonthService = new ClosedMonthService();
