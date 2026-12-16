import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditAction, EventRecurrence, EventStatus, EventType, PersonRole } from '../../../shared/enums/index.js';

// Nothing may reach the database: any call that is not replaced below fails the test
vi.mock('../../infrastructure/database/supabase/supabaseClient.js', () => ({
  supabase: new Proxy({}, { get: () => () => { throw new Error('Supabase is not available in tests'); } })
}));

const { eventRepository } = await import('../../infrastructure/database/supabase/SupabaseEventRepository.js');
const { timeboardRepository } = await import('../../infrastructure/database/supabase/SupabaseTimeboardRepository.js');
const { financialEventStatusRepository } = await import('../../infrastructure/database/supabase/SupabaseFinancialEventStatusRepository.js');
const { followupRepository } = await import('../../infrastructure/database/supabase/SupabaseFollowupRepository.js');
const { todoRepository } = await import('../../infrastructure/database/supabase/SupabaseTodoRepository.js');
const { diaryRepository } = await import('../../infrastructure/database/supabase/SupabaseDiaryRepository.js');
const { auditLogRepository } = await import('../../infrastructure/database/supabase/SupabaseAuditLogRepository.js');
const { EventService } = await import('./EventService.js');

const actor = { role: PersonRole.ADMIN };
const service = new EventService();
let statuses;
let audit;
let row;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-16T12:00:00Z'), toFake: ['Date'] });
  statuses = [];
  audit = [];
  row = { id: 'r1', eventId: 's1', timelineId: 't1', timeboardId: 'b1', date: '2026-11-05', title: 'Light', amount: 30, eventType: EventType.EXPENSE, recurrence: EventRecurrence.ONCE, isRecurring: false, status: EventStatus.PENDING };
  [followupRepository, todoRepository, diaryRepository].forEach((repo) => vi.spyOn(repo, 'getById').mockResolvedValue(null));
  vi.spyOn(auditLogRepository, 'create').mockImplementation(async ({ action, details }) => { audit.push([action, details]); });
  vi.spyOn(timeboardRepository, 'getById').mockResolvedValue({ id: 'b1', closedUntil: '2026-11' });
  vi.spyOn(eventRepository, 'getById').mockImplementation(async (id) => (id === row.id ? { ...row } : null));
  vi.spyOn(eventRepository, 'getSeriesRows').mockImplementation(async (id) => ([row.id, row.eventId].includes(id) ? [{ ...row }] : []));
  vi.spyOn(eventRepository, 'update').mockImplementation(async (id, patch) => { row = { ...row, ...patch }; return row; });
  vi.spyOn(financialEventStatusRepository, 'getAll').mockImplementation(async ({ year, month, eventId }) => statuses.filter((s) => s.year === year && s.month === month && s.event_id === eventId));
  vi.spyOn(financialEventStatusRepository, 'getForEvents').mockImplementation(async (ids) => statuses.filter((s) => ids.includes(s.event_id)));
  vi.spyOn(financialEventStatusRepository, 'upsertStatus').mockImplementation(async (year, month, id, status, options) => {
    const old = statuses.find((s) => s.year === year && s.month === month && s.event_id === id) || {};
    statuses = statuses.filter((s) => s !== old).concat({ ...old, year, month, event_id: id, status, receipt_date: options.receiptDate || old.receipt_date });
  });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('a bill of a closed month paid now', () => {
  it.each([['one-time', 'r1', EventRecurrence.ONCE], ['of a series', 's1_2026-11-05', EventRecurrence.RECURRING]])('%s: gets today, and then the day it was really paid', async (_, id, recurrence) => {
    row = { ...row, recurrence, isRecurring: recurrence === EventRecurrence.RECURRING };
    expect(await service.toggleEventPayment(id, EventStatus.PAID, actor)).toMatchObject({ receiptDate: '2026-12-16' });
    expect(statuses).toMatchObject([{ month: 11, status: EventStatus.PAID, receipt_date: '2026-12-16' }]);
    const change = (receiptDate, reason) => service.setEventStatus(id, { date: '2026-11-05', status: EventStatus.PAID, receiptDate, reason, actor });
    expect(await change('2026-12-15')).toMatchObject({ receiptDate: '2026-12-15' });
    expect(statuses).toMatchObject([{ month: 11, receipt_date: '2026-12-15' }]);
    await change('2026-12-15');
    // Into the closed month: with the reason
    await expect(change('2026-11-30')).rejects.toMatchObject({ code: 'CLOSED_DATE_REASON' });
    await change('2026-11-30', 'Paid at the end of the month');
    expect(statuses).toMatchObject([{ month: 11, receipt_date: '2026-11-30' }]);
    expect(row.date).toBe('2026-11-05');
    expect(audit).toEqual([
      [AuditAction.CHANGE_PAYMENT_DATE, { changes: [{ field: 'paymentDate', from: '2026-12-16', to: '2026-12-15' }] }],
      [AuditAction.CHANGE_PAYMENT_DATE, { changes: [{ field: 'paymentDate', from: '2026-12-15', to: '2026-11-30' }], reason: 'Paid at the end of the month' }]
    ]);
  });
});
