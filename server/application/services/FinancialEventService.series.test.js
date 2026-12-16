import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventDeletionMode, EventPeriodicity, EventRecurrence, EventStatus, EventType, EventUpdateMode, PersonRole } from '../../../shared/enums/index.js';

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
const { auditService } = await import('./AuditService.js');
const { FinancialEventService } = await import('./FinancialEventService.js');
const { projectEvents } = await import('../../domain/services/ProjectionEngine.js');

const service = new FinancialEventService();
let rows;
let statuses;

const month = (key) => projectEvents(rows, { endDate: '2027-12-31', today: '2026-12-16' }).find((ev) => ev.date.startsWith(key));
// The app sends the whole card with the changed fields
const save = (key, changes) => service.updateEvent(month(key).id, { ...month(key), ...changes });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-16T12:00:00Z'), toFake: ['Date'] });
  rows = [{
    id: 'r0', eventId: 's1', timelineId: 't1', timeboardId: 'b1', date: '2026-01-08', title: 'Fee', name: 'Fee', amount: 50,
    category: 'fees', isExternal: false, eventType: EventType.INCOME, recurrence: EventRecurrence.RECURRING, isRecurring: true,
    status: EventStatus.PENDING, version: 0
  }];
  statuses = new Map();
  let nextId = 1;
  [followupRepository, todoRepository, diaryRepository].forEach((repo) => vi.spyOn(repo, 'getById').mockResolvedValue(null));
  vi.spyOn(eventRepository, 'getAll').mockImplementation(async () => rows.map((row) => ({ ...row })));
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
  vi.spyOn(financialEventStatusRepository, 'getStatusMap').mockImplementation(async () => statuses);
  vi.spyOn(financialEventStatusRepository, 'getAll').mockResolvedValue([]);
  vi.spyOn(financialEventStatusRepository, 'deleteStatus').mockResolvedValue(null);
  vi.spyOn(financialEventStatusRepository, 'upsertStatus').mockResolvedValue(null);
  vi.spyOn(financialEventStatusRepository, 'deleteStatusFromMonthOnward').mockResolvedValue(true);
  vi.spyOn(financialEventNoteRepository, 'deleteAllForEvent').mockResolvedValue(true);
  vi.spyOn(auditService, 'record').mockResolvedValue(null);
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
    statuses.set('2027_2_s1', EventStatus.RECEIVED);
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
    statuses.set('2027_1_s1', EventStatus.RECEIVED);

    await expect(save('2027-01', { status: EventStatus.RECEIVED, amount: 70 })).rejects.toThrow();
    await save('2027-01', { status: EventStatus.RECEIVED, title: 'Quota', name: 'Quota' });
    expect(month('2027-01')).toMatchObject({ title: 'Quota', amount: 60 });
  });
});

describe('deleteEvent on a recurring series', () => {
  const remove = (key, deletionMode, options = {}) => {
    const card = month(key);
    return service.deleteEvent(card.id, { deletionMode, deleteScope: deletionMode, eventId: card.eventId, date: card.date, ...options });
  };
  const shown = (from, to) => projectEvents(rows, { endDate: '2027-12-31', today: '2026-12-16' })
    .filter((ev) => ev.date.substring(0, 7) >= from && ev.date.substring(0, 7) <= to)
    .map((ev) => `${ev.date.substring(0, 7)}=${ev.amount}`);

  it('deletes only the chosen month: past, first, current or future', async () => {
    const before = shown('2026-01', '2027-12');
    for (const key of ['2026-03', '2026-01', '2026-12', '2027-05']) await remove(key, EventDeletionMode.ONLY_THIS);

    expect(shown('2026-01', '2027-12')).toEqual(before.filter((m) => !/^(2026-03|2026-01|2026-12|2027-05)=/.test(m)));
  });

  it('deletes only the month where a raise starts, and the raise goes on', async () => {
    await save('2026-12', { amount: 60, updateScope: EventUpdateMode.SUBSEQUENT });
    await remove('2026-12', EventDeletionMode.ONLY_THIS);

    expect(shown('2026-11', '2027-02')).toEqual(['2026-11=50', '2027-01=60', '2027-02=60']);
  });

  it('deletes only a month that had been changed on its own', async () => {
    await save('2026-03', { amount: 45 });
    await remove('2026-03', EventDeletionMode.ONLY_THIS);

    expect(shown('2026-02', '2026-04')).toEqual(['2026-02=50', '2026-04=50']);
  });

  it('deletes a month and the following ones, even after a later raise, and keeps the months before', async () => {
    await save('2027-03', { amount: 60, updateScope: EventUpdateMode.SUBSEQUENT });
    await remove('2026-12', EventDeletionMode.FROM_NOW_ON);

    expect(shown('2026-10', '2027-12')).toEqual(['2026-10=50', '2026-11=50']);
  });

  it('deletes from a month that had been moved to a later day', async () => {
    await save('2026-12', { date: '2026-12-20' });
    await remove('2026-12', EventDeletionMode.FROM_NOW_ON);

    expect(shown('2026-11', '2027-03')).toEqual(['2026-11=50']);
  });

  it('keeps the other occurrence of the same month in a series of every two weeks', async () => {
    rows = rows.map((row) => ({ ...row, periodicity: EventPeriodicity.BIWEEKLY }));
    await remove('2026-01', EventDeletionMode.ONLY_THIS);

    expect(month('2026-01')?.date).toBe('2026-01-22');
  });

  it('deleting a paid month needs an admin', async () => {
    statuses.set('2026_3_s1', EventStatus.RECEIVED);

    await expect(remove('2026-03', EventDeletionMode.ONLY_THIS)).rejects.toThrow();
    await remove('2026-03', EventDeletionMode.ONLY_THIS, { actor: { role: PersonRole.ADMIN } });
    expect(shown('2026-02', '2026-04')).toEqual(['2026-02=50', '2026-04=50']);
  });
});
