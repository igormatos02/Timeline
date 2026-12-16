import { beforeEach, expect, it, vi } from 'vitest';
import { EventStatus, EventType, TimelineType } from '../../../shared/enums/index.js';

// Nothing may reach the database: any call that is not replaced below fails the test
vi.mock('../../infrastructure/database/supabase/supabaseClient.js', () => ({
  supabase: new Proxy({}, { get: () => () => { throw new Error('Supabase is not available in tests'); } })
}));
const { ReceiptNumberService } = await import('./ReceiptNumberService.js');

const year = new Date().getFullYear();
const events = [
  { id: 'fee', timelineId: 'wallet', eventType: EventType.INCOME }, { id: 'fee2', timelineId: 'wallet', eventType: EventType.INCOME },
  { id: 'light', timelineId: 'wallet', eventType: EventType.EXPENSE }, { id: 'bank-fee', timelineId: 'account', eventType: EventType.INVESTMENT, isExternal: true },
  { id: 'bank-light', timelineId: 'account', eventType: EventType.POCKET_EXPENSE }
];
let timelines;
let statuses;
let service;
// What the app does with a receipt: takes the next number, stores it, and the counter moves
const issue = async (id, number = null, timelineId = null) => {
  const next = await service.next(id);
  const used = number || next;
  statuses.push({ event_id: id, year, month: 1, timeboard_id: 'b1', timeline_id: timelineId || events.find((ev) => ev.id === id).timelineId, cont_year: used, status: EventStatus.PAID });
  await service.used(id, used, next);
  return used;
};

beforeEach(() => {
  timelines = { wallet: { id: 'wallet', timeboardId: 'b1', type: TimelineType.WALLET }, account: { id: 'account', timeboardId: 'b1', type: TimelineType.INVESTMENT } };
  statuses = [];
  service = new ReceiptNumberService({
    statuses: { getAll: async (f) => statuses.filter((row) => (!f.timelineId || row.timeline_id === f.timelineId) && row.cont_year === f.contYear) },
    timelines: {
      getById: async (id) => timelines[id],
      setReceiptCounter: async (id, series, number) => { timelines[id][series === 'outflow' ? 'contYearOut' : 'contYear'] = number; }
    },
    movements: { rowOf: async (id) => events.find((ev) => ev.id === id) }
  });
});

it('the wallet and the account, coming in and going out, have four independent sequences', async () => {
  const first = Number(`${year}01`);
  expect([await issue('fee'), await issue('light'), await issue('bank-fee'), await issue('bank-light')]).toEqual([first, first, first, first]);
  expect(await service.next('fee2')).toBe(first + 1);
  expect(await service.next('light')).toBe(first + 1);
});

it('never repeats a number, even with the counter behind or with one typed by hand', async () => {
  await issue('fee');
  timelines.wallet.contYear = Number(`${year}01`);
  await issue('fee2', Number(`${year}02`));

  expect(await service.next('fee')).toBe(Number(`${year}03`));
  expect(await service.isTaken(events[0], Number(`${year}02`), { ids: ['fee'], date: `${year}-01-08` })).toBe(true);
  expect(await service.isTaken(events[1], Number(`${year}02`), { ids: ['fee2'], date: `${year}-01-08` })).toBe(false);
  expect(await service.isTaken(events[2], Number(`${year}02`), { ids: ['light'], date: `${year}-01-08` })).toBe(false);
});

it('sees the numbers of receipts made from the balance, stored with the balance as their timeline', async () => {
  await issue('fee', null, 'balance');
  timelines.wallet.contYear = null;
  expect(await service.next('fee2')).toBe(Number(`${year}02`));
  statuses.push({ event_id: 'other', timeboard_id: 'b2', timeline_id: 'x', cont_year: Number(`${year}02`) });
  expect(await service.next('fee2')).toBe(Number(`${year}02`));
});
