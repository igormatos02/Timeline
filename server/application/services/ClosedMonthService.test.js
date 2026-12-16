import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventDeletionMode, EventStatus, EventType, EventUpdateMode, PersonRole } from '../../../shared/enums/index.js';

// Nothing may reach the database: any call that is not replaced below fails the test
vi.mock('../../infrastructure/database/supabase/supabaseClient.js', () => ({
  supabase: new Proxy({}, { get: () => () => { throw new Error('Supabase is not available in tests'); } })
}));
const { ClosedMonthService } = await import('./ClosedMonthService.js');

const LOCKED = { code: 'MONTH_CLOSED', status: 423 };
let board;
let row;
let audit;
let service;
const fee = (date, status, extra = {}) => ({ id: `s1_${date}`, date, status, eventType: EventType.INCOME, ...extra });
// A fee of every month: paid up to October (October's in advance, in September), still to be paid after it
const occurrences = [
  fee('2026-09-08', EventStatus.RECEIVED), fee('2026-10-08', EventStatus.RECEIVED, { receiptDate: '2026-09-30' }),
  fee('2026-11-08', EventStatus.PENDING), fee('2026-12-08', EventStatus.RECEIVED, { receiptDate: '2026-12-10' }), fee('2027-01-08', EventStatus.PENDING)
];
const idOf = (month) => occurrences.find((ev) => ev.date.startsWith(month)).id;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-16T12:00:00Z'), toFake: ['Date'] });
  board = { id: 'b1', computeFrom: '2026-09-01', closedUntil: '2026-11' };
  audit = [];
  row = { id: 's1', eventId: 's1', timeboardId: 'b1', eventType: EventType.INCOME };
  service = new ClosedMonthService({
    timeboards: { getById: async () => board, setClosedUntil: async (id, month) => { board.closedUntil = month; return month; } },
    timelines: { getById: async () => ({ timeboardId: 'b1' }), getAllByTimeboardId: async () => [{ id: 'loan' }] },
    events: { getAll: async () => [{ id: 'i1', date: '2026-10-05', installmentNumber: 1 }, { id: 'i2', date: '2026-11-05', installmentNumber: 2 }] },
    statuses: { getForEvents: async () => [{ event_id: 'i1', year: 2026, month: 10, status: EventStatus.PAID }] },
    movements: {
      rowOf: async (id) => (String(id).startsWith('task') ? { ...row, eventType: EventType.TODO } : row),
      load: async (id, date) => {
        const occurrenceDate = date || String(id).split('_')[1];
        return { isSeries: true, occurrences, occurrenceDate, occurrence: occurrences.find((ev) => ev.date === occurrenceDate) };
      }
    },
    audit: { record: async (entry) => { audit.push(entry); } }
  });
});
afterEach(() => vi.useRealTimers());

describe('paying', () => {
  it('a fee of a closed month enters today, even if the app sends the due date', async () => {
    expect(await service.paymentDay(idOf('2026-11'), { status: EventStatus.RECEIVED })).toBe('2026-12-16');
    expect(await service.paymentDay(idOf('2026-11'), { status: EventStatus.RECEIVED, receiptDate: '2026-11-08' })).toBe('2026-12-16');
    expect(await service.paymentDay(idOf('2026-11'))).toBe('2026-12-16');
    expect(await service.paymentDay(idOf('2026-11'), { status: EventStatus.RECEIVED, receiptDate: '2026-12-03' })).toBe('2026-12-03');
    await expect(service.paymentDay(idOf('2026-11'), { status: EventStatus.RECEIVED, receiptDate: '2026-11-25' })).rejects.toMatchObject(LOCKED);
  });

  it('keeps the rule of always in an open month, and without closed months', async () => {
    expect(await service.paymentDay(idOf('2027-01'), { status: EventStatus.RECEIVED })).toBe('2027-01-08');
    board.closedUntil = null;
    expect(await service.paymentDay(idOf('2026-11'), { status: EventStatus.RECEIVED })).toBeUndefined();
  });

  it('the day of what is paid can change: in a closed month only by an admin, with the reason', async () => {
    const change = (month, receiptDate, extra) => service.paymentDay(idOf(month), { status: EventStatus.RECEIVED, receiptDate, ...extra });
    const admin = { role: PersonRole.ADMIN };
    await expect(change('2026-09', '2026-12-15', { reason: 'Paid yesterday', actor: { role: PersonRole.CONTRIBUTOR } })).rejects.toMatchObject(LOCKED);
    await expect(change('2026-09', '2026-12-15', { reason: ' ', actor: admin })).rejects.toMatchObject({ code: 'CLOSED_DATE_REASON' });
    expect(await change('2026-09', '2026-12-15', { reason: 'Paid yesterday', actor: admin })).toBe('2026-12-15');
    await expect(change('2026-12', '2026-11-30', { actor: admin })).rejects.toMatchObject({ code: 'CLOSED_DATE_REASON' });
    expect(await change('2026-12', '2026-12-09')).toBe('2026-12-09');
  });

  it('what entered in a closed month cannot be undone, but its receipt can get a number', async () => {
    await expect(service.paymentDay(idOf('2026-09'), { status: EventStatus.PENDING })).rejects.toMatchObject(LOCKED);
    await expect(service.paymentDay(idOf('2026-09'), { status: EventStatus.RECEIVED, receiptDate: '2026-12-01' })).rejects.toMatchObject(LOCKED);
    await expect(service.paymentDay(idOf('2026-12'), { status: EventStatus.RECEIVED, receiptDate: '2026-11-30' })).rejects.toMatchObject(LOCKED);
    expect(await service.paymentDay(idOf('2026-09'), { status: EventStatus.RECEIVED, receiptDate: '2026-09-08' })).toBe('2026-09-08');
    await service.paymentDay(idOf('2026-12'), { status: EventStatus.PENDING });
  });

  it('several installments at once: refused when one of a closed month is still to be paid', async () => {
    await service.assertPayUpTo({ timelineId: 'loan', installmentNumber: 1 });
    await expect(service.assertPayUpTo({ timelineId: 'loan', installmentNumber: 2 })).rejects.toMatchObject(LOCKED);
  });
});

describe('changing', () => {
  it('refuses entries, edits, cancellations and corrections of closed months', async () => {
    const data = { timeboardId: 'b1', eventType: EventType.EXPENSE };
    await expect(service.assertCreate({ ...data, date: '2026-11-30' })).rejects.toMatchObject(LOCKED);
    await service.assertCreate({ ...data, date: '2026-12-01' });
    await service.assertCreate({ ...data, date: '2026-11-30', eventType: EventType.TODO });
    await expect(service.paymentDay(idOf('2026-11'), { status: EventStatus.CANCELLED })).rejects.toMatchObject(LOCKED);
    await expect(service.assertUpdate(idOf('2026-11'), { amount: 1 })).rejects.toMatchObject(LOCKED);
    await expect(service.assertUpdate(idOf('2027-01'), { date: '2026-11-08' })).rejects.toMatchObject(LOCKED);
    await expect(service.assertCorrect(idOf('2026-10'), { updates: { amount: 1 } })).rejects.toMatchObject(LOCKED);
    await expect(service.assertCorrect(idOf('2026-12'), { updates: { date: '2026-11-08' } })).rejects.toMatchObject(LOCKED);
    await service.assertCorrect(idOf('2026-12'), { updates: { amount: 1 } });
    await service.assertUpdate('task_2026-10-08', { title: 'x' });
  });

  it('refuses them too for old movements, which only know their timeline', async () => {
    row = { ...row, timeboardId: null, timelineId: 't1' };
    await expect(service.assertDelete(idOf('2026-10'))).rejects.toMatchObject(LOCKED);
    await expect(service.assertUpdate(idOf('2026-11'), { amount: 1 })).rejects.toMatchObject(LOCKED);
    await expect(service.paymentDay(idOf('2026-11'), { status: EventStatus.CANCELLED })).rejects.toMatchObject(LOCKED);
  });

  it('a series changes or ends only from an open month on', async () => {
    await service.assertUpdate(idOf('2027-01'), { amount: 1, updateScope: EventUpdateMode.SUBSEQUENT });
    await expect(service.assertUpdate(idOf('2027-01'), { amount: 1, updateScope: EventUpdateMode.ALL_SERIES })).rejects.toMatchObject(LOCKED);
    await service.assertDelete(idOf('2027-01'), { deletionMode: EventDeletionMode.FROM_NOW_ON });
    await expect(service.assertDelete(idOf('2026-11'), { deletionMode: EventDeletionMode.FROM_NOW_ON })).rejects.toMatchObject(LOCKED);
    await expect(service.assertDelete(idOf('2027-01'), { deletionMode: EventDeletionMode.EVERYTHING })).rejects.toMatchObject(LOCKED);
  });

  it('the initial values and the start date stay while there are closed months', async () => {
    await expect(service.assertNoClosedMonths('b1')).rejects.toMatchObject(LOCKED);
    await expect(service.assertClearable('b1', [{ date: '2026-10-01', eventType: EventType.INCOME }])).rejects.toMatchObject(LOCKED);
    board.closedUntil = null;
    await service.assertNoClosedMonths('b1');
  });
});

describe('closing and reopening', () => {
  it('is recorded, and reopening asks for the reason', async () => {
    board.closedUntil = null;
    expect(await service.close('b1', '2026-11')).toEqual({ closedUntil: '2026-11' });
    await expect(service.close('b1', '2026-12')).rejects.toMatchObject({ code: 'MONTH_NOT_CLOSABLE' });
    await expect(service.reopen('b1', '2026-11', { reason: ' ' })).rejects.toMatchObject({ code: 'REASON_REQUIRED' });
    expect(await service.reopen('b1', '2026-11', { reason: 'Wrong bill' })).toEqual({ closedUntil: '2026-10' });
    expect(audit.map(({ action, entityName, details }) => [action, entityName, details?.reason])).toEqual([['close_month', '11/2026', undefined], ['reopen_month', '11/2026', 'Wrong bill']]);
  });

  it('goes one month at a time, both ways', async () => {
    board.closedUntil = '2026-09';
    await expect(service.close('b1', '2026-11')).rejects.toMatchObject({ code: 'MONTH_NOT_CLOSABLE' });
    expect(await service.close('b1', '2026-10')).toEqual({ closedUntil: '2026-10' });
    await expect(service.reopen('b1', '2026-09', { reason: 'x' })).rejects.toMatchObject({ code: 'MONTH_NOT_REOPENABLE' });
    expect(board.closedUntil).toBe('2026-10');
    await service.reopen('b1', '2026-10', { reason: 'x' });
    expect(await service.reopen('b1', '2026-09', { reason: 'x' })).toEqual({ closedUntil: null });
  });

  it('without a start date, nothing stays closed before the first month with money', async () => {
    board = { ...board, computeFrom: null, closedUntil: '2026-11' };
    await service.reopen('b1', '2026-11', { reason: 'x' });
    expect(await service.reopen('b1', '2026-10', { reason: 'x' })).toEqual({ closedUntil: null });
    // Nothing read may be a failure: the months before stay closed
    board.closedUntil = '2026-10';
    service.events.getAll = async () => [];
    expect(await service.reopen('b1', '2026-10', { reason: 'x' })).toEqual({ closedUntil: '2026-09' });
  });

  it('changes nothing when it cannot be recorded', async () => {
    service.audit.record = async () => { throw new Error('no audit'); };
    await expect(service.reopen('b1', '2026-11', { reason: 'x' })).rejects.toThrow('no audit');
    expect(board.closedUntil).toBe('2026-11');
  });
});
