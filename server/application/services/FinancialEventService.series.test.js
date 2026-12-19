import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditAction, EventDeletionMode, EventPeriodicity, EventRecurrence, EventStatus, EventType, EventUpdateMode, PersonRole, StatusChangeReason } from '../../../shared/enums/index.js';

// Nothing may reach the database: any call that is not replaced below fails the test
vi.mock('../../infrastructure/database/supabase/supabaseClient.js', () => ({
  supabase: new Proxy({}, { get: () => () => { throw new Error('Supabase is not available in tests'); } })
}));

const { eventRepository } = await import('../../infrastructure/database/supabase/SupabaseEventRepository.js');
const { financialEventStatusRepository } = await import('../../infrastructure/database/supabase/SupabaseFinancialEventStatusRepository.js');
const { followupRepository } = await import('../../infrastructure/database/supabase/SupabaseFollowupRepository.js');
const { todoRepository } = await import('../../infrastructure/database/supabase/SupabaseTodoRepository.js');
const { diaryRepository } = await import('../../infrastructure/database/supabase/SupabaseDiaryRepository.js');
const { financialEventNoteRepository } = await import('../../infrastructure/database/supabase/SupabaseFinancialEventNoteRepository.js');
const { auditLogRepository } = await import('../../infrastructure/database/supabase/SupabaseAuditLogRepository.js');
const { receiptCodeRepository } = await import('../../infrastructure/database/supabase/SupabaseReceiptCodeRepository.js');
const { recordedMovementService } = await import('./RecordedMovementService.js');
const { FinancialEventService } = await import('./FinancialEventService.js');
const { projectEvents } = await import('../../domain/services/ProjectionEngine.js');

const service = new FinancialEventService();
let rows;
let statuses;
let audit;

const month = (key) => projectEvents(rows, { endDate: '2027-12-31', today: '2026-12-16' }).find((ev) => ev.date.startsWith(key));
const pay = (year, m, extra = {}) => statuses.push({ year, month: m, event_id: 's1', status: EventStatus.RECEIVED, ...extra });
const admin = { role: PersonRole.ADMIN };
const editor = { role: PersonRole.CONTRIBUTOR };
// The app sends the whole card with the changed fields
const save = (key, changes) => service.updateEvent(month(key).id, { ...month(key), ...changes });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-16T12:00:00Z'), toFake: ['Date'] });
  rows = [{
    id: 'r0', eventId: 's1', timelineId: 't1', timeboardId: 'b1', date: '2026-01-08', title: 'Fee', name: 'Fee', amount: 50,
    category: 'fees', isExternal: false, eventType: EventType.INCOME, recurrence: EventRecurrence.RECURRING, isRecurring: true,
    status: EventStatus.PENDING, version: 0
  }];
  statuses = [];
  audit = [];
  let nextId = 1;
  [followupRepository, todoRepository, diaryRepository].forEach((repo) => vi.spyOn(repo, 'getById').mockResolvedValue(null));
  // Editing or deleting one series must never read the whole table (it grows with every timeboard)
  const wholeTable = async () => { throw new Error('whole table read'); };
  vi.spyOn(eventRepository, 'getAll').mockImplementation(wholeTable);
  vi.spyOn(eventRepository, 'getById').mockImplementation(async (id) => rows.find((row) => row.id === id) || null);
  vi.spyOn(eventRepository, 'create').mockImplementation(async ({ sobrepositionOver: _noColumn, ...row }) => {
    // Same default as the real repository (_toRow)
    const recurrence = row.recurrence || (row.isRecurring ? EventRecurrence.RECURRING : EventRecurrence.ONCE);
    const saved = { ...row, recurrence, id: `n${nextId++}` };
    rows.push(saved);
    return saved;
  });
  vi.spyOn(eventRepository, 'update').mockImplementation(async (id, patch) => {
    rows = rows.map((row) => (row.id === id ? { ...row, ...JSON.parse(JSON.stringify(patch)), id } : row));
    return rows.find((row) => row.id === id);
  });
  vi.spyOn(eventRepository, 'delete').mockImplementation(async (id) => { rows = rows.filter((row) => row.id !== id); });
  vi.spyOn(eventRepository, 'getSeriesRows').mockImplementation(async (id) => rows.filter((row) => row.eventId === id || row.id === id).map((row) => ({ ...row })));
  vi.spyOn(eventRepository, 'deleteByEventId').mockImplementation(async (ids) => { rows = rows.filter((row) => !ids.includes(row.eventId) && !ids.includes(row.id)); });
  const isMonth = (row, year, rowMonth) => row.year === Number(year) && row.month === Number(rowMonth);
  vi.spyOn(financialEventStatusRepository, 'getForEvents').mockImplementation(async (ids) => statuses.filter((s) => ids.includes(s.event_id)));
  vi.spyOn(financialEventStatusRepository, 'getAll').mockImplementation(async (f) => statuses.filter((s) => isMonth(s, f.year, f.month) && s.event_id === f.eventId));
  vi.spyOn(financialEventStatusRepository, 'deleteStatus').mockImplementation(async (year, m, ids) => { statuses = statuses.filter((s) => !(isMonth(s, year, m) && [ids].flat().includes(s.event_id))); });
  vi.spyOn(financialEventStatusRepository, 'upsertStatus').mockImplementation(async (year, m, id, status, o = {}) => {
    const old = statuses.find((s) => isMonth(s, year, m) && s.event_id === id) || {};
    statuses = statuses.filter((s) => s !== old);
    statuses.push({ ...old, year, month: m, event_id: id, status, receipt_date: o.receiptDate || old.receipt_date, cont_year: o.contYear ?? old.cont_year });
  });
  vi.spyOn(financialEventStatusRepository, 'deleteStatusFromMonthOnward').mockResolvedValue(true);
  vi.spyOn(financialEventStatusRepository, 'deleteAllStatusForEvent').mockResolvedValue(true);
  vi.spyOn(financialEventNoteRepository, 'getForEvents').mockResolvedValue([]);
  vi.spyOn(financialEventNoteRepository, 'moveMonth').mockResolvedValue(null);
  vi.spyOn(eventRepository, 'getAllWithStatuses').mockImplementation(wholeTable);
  vi.spyOn(receiptCodeRepository, 'voidActive').mockResolvedValue(null);
  vi.spyOn(financialEventNoteRepository, 'deleteAllForEvent').mockResolvedValue(true);
  vi.spyOn(auditLogRepository, 'create').mockImplementation(async (entry) => { audit.push(entry); });
  vi.spyOn(auditLogRepository, 'findLast').mockImplementation(async (id, date) => [...audit].reverse().find((e) => e.entityId === id && e.occurrenceDate === date) || null);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('updateEvent on a recurring series', () => {
  it('raises the value from the current month on', async () => {
    await save('2026-12', { amount: 60, updateScope: EventUpdateMode.SUBSEQUENT });

    expect([month('2026-11').amount, month('2026-12').amount, month('2027-06').amount]).toEqual([50, 60, 60]);
  });

  it('a correction in the past stays in that month, even if the app asks for the following ones', async () => {
    await save('2026-03', { amount: 45, updateScope: EventUpdateMode.SUBSEQUENT });

    expect([month('2026-02').amount, month('2026-03').amount, month('2026-04').amount, month('2027-01').amount]).toEqual([50, 45, 50, 50]);
  });

  it('respects the switch turned off', async () => {
    await save('2026-12', { amount: 60, propagateForward: false });

    expect([month('2026-12').amount, month('2027-01').amount]).toEqual([60, 50]);
  });

  it('never changes a later month already paid', async () => {
    pay(2027, 2);
    await save('2026-12', { amount: 60, updateScope: EventUpdateMode.SUBSEQUENT });

    expect([month('2027-01').amount, month('2027-02').amount, month('2027-03').amount]).toEqual([60, 50, 60]);
  });

  it('keeps the category and the origin of the money of the other months', async () => {
    await save('2026-03', { category: 'other', isExternal: true });

    expect(month('2026-03')).toMatchObject({ category: 'other', isExternal: true });
    ['2026-01', '2026-04', '2027-01'].forEach((key) => expect(month(key)).toMatchObject({ category: 'fees', isExternal: false }));
  });

  it('renames the whole series without changing any value', async () => {
    await save('2026-12', { amount: 60, updateScope: EventUpdateMode.SUBSEQUENT });
    await save('2027-03', { title: 'Quota', name: 'Quota', updateScope: EventUpdateMode.SUBSEQUENT });

    expect([month('2026-05').title, month('2027-05').title]).toEqual(['Quota', 'Quota']);
    expect([month('2026-05').amount, month('2027-05').amount]).toEqual([50, 60]);
  });

  it('a paid month is locked, but can still be renamed after a raise', async () => {
    await save('2026-06', { amount: 55 });
    await save('2026-12', { amount: 60, updateScope: EventUpdateMode.SUBSEQUENT });
    pay(2027, 1);

    await expect(save('2027-01', { status: EventStatus.RECEIVED, amount: 70 })).rejects.toThrow();
    await save('2027-01', { status: EventStatus.RECEIVED, title: 'Quota', name: 'Quota' });
    expect(month('2027-01')).toMatchObject({ title: 'Quota', amount: 60 });
  });

  it('a month takes a category that the month before it already took on its own', async () => {
    await save('2026-06', { category: 'reserve', updateScope: EventUpdateMode.SINGLE });
    await save('2026-07', { category: 'reserve', updateScope: EventUpdateMode.SINGLE });

    expect(['2026-05', '2026-06', '2026-07', '2026-08'].map((key) => month(key).category)).toEqual(['fees', 'reserve', 'reserve', 'fees']);
  });

  it('a paid month can change its category (it moves no money), recorded in the history', async () => {
    pay(2027, 1);

    await save('2027-01', { status: EventStatus.RECEIVED, category: 'reserve' });

    expect(month('2027-01')).toMatchObject({ category: 'reserve', amount: 50 });
    expect(audit.at(-1)).toMatchObject({ action: AuditAction.CHANGE_CATEGORY, occurrenceDate: '2027-01-08' });
    expect(audit.at(-1).details.changes).toEqual([{ field: 'category', from: 'fees', to: 'reserve' }]);
    await expect(save('2027-01', { status: EventStatus.RECEIVED, amount: 70 })).rejects.toThrow();
  });
});

const remove = (key, deletionMode, options = {}) => {
  const card = month(key);
  return service.deleteEvent(card.id, { deletionMode, eventId: card.eventId, date: card.date, actor: editor, ...options });
};
const shown = (from, to) => projectEvents(rows, { endDate: '2027-12-31', today: '2026-12-16' })
  .filter((ev) => ev.date.substring(0, 7) >= from && ev.date.substring(0, 7) <= to)
  .map((ev) => `${ev.date.substring(0, 7)}=${ev.amount}`);
const { ONLY_THIS, FROM_NOW_ON, EVERYTHING } = EventDeletionMode;

describe('deleteEvent on a recurring series', () => {
  it('never deletes one month of recorded money: it is cancelled instead', async () => {
    const before = shown('2026-01', '2027-12');

    await expect(remove('2026-03', ONLY_THIS, { actor: admin })).rejects.toMatchObject({ code: 'SERIES_MONTH' });
    expect(shown('2026-01', '2027-12')).toEqual(before);
  });

  it('ends the series from a month on, even after a later raise, and keeps the months before', async () => {
    await save('2027-03', { amount: 60, updateScope: EventUpdateMode.SUBSEQUENT });
    pay(2026, 10);
    await remove('2026-12', FROM_NOW_ON);

    expect(shown('2026-10', '2027-12')).toEqual(['2026-10=50', '2026-11=50']);
    expect(audit.at(-1)).toMatchObject({ action: AuditAction.END_SERIES, details: { doneCount: 0 } });
  });

  it('ends the series from a month that had been moved to a later day', async () => {
    await save('2026-12', { date: '2026-12-20' });
    await remove('2026-12', FROM_NOW_ON);

    expect(shown('2026-11', '2027-03')).toEqual(['2026-11=50']);
  });

  it('deletes a whole series without paid months, with a record', async () => {
    await remove('2026-12', EVERYTHING);

    expect(rows).toEqual([]);
    expect(audit).toHaveLength(1);
  });

  it('with paid months only an admin deletes it, with a reason', async () => {
    pay(2026, 1);

    await expect(remove('2026-12', EVERYTHING, { reason: 'x' })).rejects.toMatchObject({ code: 'EVENT_LOCKED' });
    await expect(remove('2026-12', EVERYTHING, { actor: admin, reason: ' ' })).rejects.toMatchObject({ code: 'REASON_REQUIRED' });
    expect(rows).toHaveLength(1);
    expect(audit).toEqual([]);
  });

  it('keeps a full copy before deleting: rows, statuses, the value of each paid month and its receipt', async () => {
    await save('2026-12', { amount: 60, updateScope: EventUpdateMode.SUBSEQUENT });
    pay(2026, 1, { cont_year: 7, receipt_date: '2026-01-09' });
    pay(2026, 12);
    const stored = rows.length;
    await remove('2026-06', EVERYTHING, { actor: admin, reason: 'Created by mistake' });

    expect(rows).toEqual([]);
    expect(audit.at(-1)).toMatchObject({
      action: AuditAction.DELETE_SERIES,
      details: { reason: 'Created by mistake', doneCount: 2, doneTotal: 110, receiptCount: 1 },
      snapshot: { done: [{ date: '2026-01-08', amount: 50, receiptNumber: 7, receiptDate: '2026-01-09' }, { date: '2026-12-08', amount: 60 }] }
    });
    expect(audit.at(-1).snapshot.rows).toHaveLength(stored);
    expect(receiptCodeRepository.voidActive).toHaveBeenCalledWith('s1', '2026-01-08');
  });

  it('deletes nothing when the record cannot be written', async () => {
    auditLogRepository.create.mockRejectedValue(new Error('down'));

    await expect(remove('2026-12', EVERYTHING)).rejects.toMatchObject({ code: 'AUDIT_FAILED' });
    expect(rows).toHaveLength(1);
  });

  it('a one-time movement follows the same rule', async () => {
    rows = [{ ...rows[0], recurrence: EventRecurrence.ONCE, isRecurring: false }];
    pay(2026, 1);

    await expect(remove('2026-01', EVERYTHING)).rejects.toMatchObject({ code: 'EVENT_LOCKED' });
    await remove('2026-01', EVERYTHING, { actor: admin, reason: 'Duplicated' });
    expect(rows).toEqual([]);
  });

  it('a change of one occurrence of a series of every two weeks keeps the other of the same month', async () => {
    rows = rows.map((row) => ({ ...row, periodicity: EventPeriodicity.BIWEEKLY }));
    await save('2026-01', { amount: 45, updateScope: EventUpdateMode.SINGLE });

    expect(shown('2026-01', '2026-01')).toEqual(['2026-01=45', '2026-01=50']);
  });
});

describe('correcting a movement already done', () => {
  const correct = (key, updates, reason = 'Wrong value') => recordedMovementService.correct(month(key).id, { date: month(key).date, updates, reason, actor: editor });

  it('changes that month in place, still paid, and records before and after', async () => {
    pay(2026, 3, { cont_year: 9, receipt_date: '2026-03-10' });
    const result = await correct('2026-03', { amount: 45 });

    expect(shown('2026-02', '2026-04')).toEqual(['2026-02=50', '2026-03=45', '2026-04=50']);
    expect(statuses).toEqual([expect.objectContaining({ month: 3, status: EventStatus.RECEIVED, receipt_date: '2026-03-10', cont_year: undefined })]);
    expect(result.hadReceipt).toBe(true);
    expect(audit).toEqual([expect.objectContaining({
      action: AuditAction.CORRECT, entityId: 's1', occurrenceDate: '2026-03-08',
      details: { reason: 'Wrong value', changes: [{ field: 'amount', from: 50, to: 45 }], receiptNumber: 9 }
    })]);
  });

  it('can be corrected again', async () => {
    pay(2026, 3);
    await correct('2026-03', { amount: 45 });
    await correct('2026-03', { amount: 48 });

    expect(shown('2026-03', '2026-04')).toEqual(['2026-03=48', '2026-04=50']);
  });

  it('needs a reason, a real change, a movement already done and the same month', async () => {
    await expect(correct('2026-03', { amount: 45 })).rejects.toMatchObject({ code: 'NOT_DONE' });
    pay(2026, 3);
    await expect(correct('2026-03', { amount: 45 }, ' ')).rejects.toMatchObject({ code: 'REASON_REQUIRED' });
    await expect(correct('2026-03', { amount: 50 })).rejects.toMatchObject({ code: 'NOTHING_CHANGED' });
    await expect(correct('2026-03', { date: '2026-04-08' })).rejects.toMatchObject({ code: 'OTHER_MONTH' });
    expect(audit).toEqual([]);
  });

  it('changes nothing when the record cannot be written', async () => {
    pay(2026, 3);
    auditLogRepository.create.mockRejectedValue(new Error('down'));

    await expect(correct('2026-03', { amount: 45 })).rejects.toMatchObject({ code: 'AUDIT_FAILED' });
    expect(shown('2026-03', '2026-03')).toEqual(['2026-03=50']);
  });

  it('a one-time movement may move to another month, with its payment', async () => {
    rows = [{ ...rows[0], recurrence: EventRecurrence.ONCE, isRecurring: false }];
    pay(2026, 1);
    await correct('2026-01', { date: '2026-02-03' });

    expect(shown('2026-01', '2026-12')).toEqual(['2026-02=50']);
    expect(statuses).toEqual([expect.objectContaining({ month: 2, status: EventStatus.RECEIVED })]);
  });
});

describe('cancelling and reactivating a month', () => {
  const setStatus = (status, reason) => service.setEventStatus('s1_2026-12-08', { date: '2026-12-08', status, reason, actor: editor });

  it('records both, with the value of that month, and only comes back when asked on purpose', async () => {
    await save('2026-12', { amount: 60, updateScope: EventUpdateMode.SUBSEQUENT });
    await setStatus(EventStatus.CANCELLED);
    await expect(setStatus(EventStatus.PENDING)).rejects.toMatchObject({ code: 'EVENT_CANCELLED' });
    await setStatus(EventStatus.PENDING, StatusChangeReason.REACTIVATE);

    expect(statuses).toEqual([]);
    expect(audit.map(({ action, amount }) => [action, amount])).toEqual([[AuditAction.CANCEL, 60], [AuditAction.REACTIVATE, 60]]);
  });

  it('does not bring back a movement replaced by an old correction', async () => {
    await setStatus(EventStatus.CANCELLED, StatusChangeReason.CORRECTION);

    await expect(setStatus(EventStatus.PENDING, StatusChangeReason.REACTIVATE)).rejects.toMatchObject({ code: 'REPLACED' });
    expect(statuses).toHaveLength(1);
  });
});

describe('choosing "one-time" in a month of a series', () => {
  const once = { recurrence: EventRecurrence.ONCE, isRecurring: false, limitDate: null, endDate: null, recurrenceEndDate: null };
  const toOnce = (key, changes = {}) => service.updateEvent(month(key).id, { ...month(key), ...once, ...changes }, { actor: editor });
  const amounts = (...keys) => keys.map((key) => month(key)?.amount);

  it('makes it the last month: the past stays, the following months leave', async () => {
    pay(2026, 2);
    await toOnce('2026-12');

    expect(amounts('2026-01', '2026-02', '2026-11', '2026-12', '2027-01', '2027-08')).toEqual([50, 50, 50, 50, undefined, undefined]);
    expect(statuses).toHaveLength(1);
    expect(audit.map((entry) => entry.action)).toEqual([AuditAction.END_SERIES]);
  });

  it('also removes the changes already planned for later, and saves what was edited', async () => {
    await save('2027-02', { amount: 60, updateScope: EventUpdateMode.SUBSEQUENT });
    await save('2027-05', { amount: 70, updateScope: EventUpdateMode.SUBSEQUENT });
    await toOnce('2027-03', { amount: 65 });

    expect(amounts('2026-01', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-09')).toEqual([50, 50, 60, 65, undefined, undefined, undefined]);
  });

  it('works on the first month of a series and can be edited again', async () => {
    rows[0].date = '2026-12-08';
    await toOnce('2026-12');
    expect(amounts('2026-12', '2027-01')).toEqual([50, undefined]);

    await toOnce('2026-12', { amount: 80 });
    expect(amounts('2026-12', '2027-01')).toEqual([80, undefined]);
    expect(audit).toHaveLength(1);
  });

  it('changes nothing when it would hide months: a past month, or later months already done', async () => {
    pay(2027, 2);
    const before = JSON.stringify(rows);

    await expect(toOnce('2026-03')).rejects.toMatchObject({ code: 'ONCE_PAST_MONTH' });
    await expect(toOnce('2026-12', { title: 'New' })).rejects.toMatchObject({ code: 'ONCE_LATER_DONE', params: { count: 1 } });
    await expect(toOnce('2026-12', { date: '2027-01-08' })).rejects.toMatchObject({ code: 'ONCE_OTHER_MONTH' });
    expect(JSON.stringify(rows)).toBe(before);
    expect(audit).toEqual([]);
  });
});

describe('changing how often a series repeats, or when it ends', () => {
  const SUBSEQUENT = EventUpdateMode.SUBSEQUENT;
  const limited = (end) => ({ recurrence: EventRecurrence.LIMITED, isRecurring: true, limitDate: end, limit_date: end, recurrenceEndDate: end, endDate: end });
  const change = (key, changes) => service.updateEvent(month(key).id, { ...month(key), updateScope: SUBSEQUENT, ...changes }, { actor: editor });
  const shown = (from, to) => projectEvents(rows, { endDate: `${to}-28`, today: '2026-12-16' }).map((ev) => ev.date.substring(0, 7)).filter((key) => key >= from);

  it('a new period is worth from that month on: the past keeps every month', async () => {
    pay(2026, 10);
    await save('2027-03', { amount: 60, updateScope: SUBSEQUENT });
    await change('2026-12', { periodicity: EventPeriodicity.BIMONTHLY });

    expect(shown('2026-09', '2027-06')).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-02', '2027-04', '2027-06']);
    expect([month('2026-12').amount, month('2027-02').amount, month('2027-04').amount]).toEqual([50, 50, 60]);
    expect(audit).toEqual([expect.objectContaining({
      action: AuditAction.CHANGE_SERIES,
      details: { changes: [{ field: 'periodicity', from: EventPeriodicity.MONTHLY, to: EventPeriodicity.BIMONTHLY }] }
    })]);
  });

  it('a new end is worth for the whole series, with the changes planned for later', async () => {
    await save('2027-03', { amount: 60, updateScope: SUBSEQUENT });
    await save('2027-09', { amount: 70, updateScope: SUBSEQUENT });
    await change('2026-12', limited('2027-05'));
    expect(shown('2026-12', '2027-12')).toEqual(['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05']);
    expect(month('2026-01').amount).toBe(50);

    await change('2027-04', { recurrence: EventRecurrence.RECURRING, limitDate: null, limit_date: null, recurrenceEndDate: null, endDate: null });
    expect(shown('2027-10', '2027-12')).toHaveLength(3);
    expect(month('2027-10').amount).toBe(60);
  });

  it('changes nothing when the past or a month already done would disappear', async () => {
    pay(2027, 1);
    pay(2027, 3);
    const before = JSON.stringify(rows);

    await expect(change('2026-03', { periodicity: EventPeriodicity.BIMONTHLY })).rejects.toMatchObject({ code: 'SERIES_PAST_MONTH' });
    await expect(change('2026-12', { title: 'New', periodicity: EventPeriodicity.BIMONTHLY })).rejects.toMatchObject({ code: 'SERIES_HIDES_DONE', params: { count: 2 } });
    await expect(change('2026-12', limited('2027-02'))).rejects.toMatchObject({ code: 'SERIES_HIDES_DONE', params: { count: 1 } });
    await expect(change('2026-12', limited('2026-06'))).rejects.toMatchObject({ code: 'SERIES_END_EARLY' });
    expect(JSON.stringify(rows)).toBe(before);
    expect(audit).toEqual([]);
  });

  it('saving a month without touching the period or the end is not a change of the series', async () => {
    Object.assign(rows[0], limited('2027-06-30'), { periodicity: EventPeriodicity.MONTHLY });
    await change('2026-03', { ...limited('2027-06'), amount: 45, updateScope: EventUpdateMode.SINGLE });
    await change('2026-12', { ...limited('2027-06'), title: 'New name' });

    expect([month('2026-03').amount, month('2026-04').amount, month('2027-06').title, month('2027-07')]).toEqual([45, 50, 'New name', undefined]);
    expect(rows[0].limitDate).toBe('2027-06-30');
    expect(audit).toEqual([]);
  });
});
