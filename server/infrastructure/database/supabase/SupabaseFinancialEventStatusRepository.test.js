import { beforeEach, describe, expect, it, vi } from 'vitest';

// event_id is a uuid column in the real database: like Postgres, the whole call fails when one id is not a uuid
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
let rows;
const builder = (isDelete = false, filters = []) => {
  let error = null;
  const where = (column, values, test) => {
    if (column === 'event_id' && values.some((v) => !UUID.test(v))) error = { message: 'invalid input syntax for type uuid' };
    filters.push(test);
    return self;
  };
  const self = {
    select: () => self,
    delete: () => builder(true),
    eq: (c, v) => where(c, [v], (r) => r[c] === v),
    gt: (c, v) => where(c, [], (r) => r[c] > v),
    gte: (c, v) => where(c, [], (r) => r[c] >= v),
    in: (c, vs) => where(c, vs, (r) => vs.includes(r[c])),
    then: (resolve) => {
      const found = rows.filter((r) => filters.every((f) => f(r)));
      if (!error && isDelete) rows = rows.filter((r) => !found.includes(r));
      return Promise.resolve(error ? { data: null, error } : { data: found, error: null }).then(resolve);
    }
  };
  return self;
};
vi.mock('./supabaseClient.js', () => ({ supabase: { from: () => builder() } }));

const { financialEventStatusRepository: repository } = await import('./SupabaseFinancialEventStatusRepository.js');

const series = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const occurrence = `${series}_2026-12-08`; // a month of the series, as the app sends it
const left = () => rows.map((r) => `${r.event_id === series ? 'series' : 'other'} ${r.month}`);

beforeEach(() => {
  rows = [[series, 11], [series, 12], [other, 12]].map(([event_id, month]) => ({ event_id, year: 2026, month, status: 'received' }));
});

describe('ids of one month of a series ("<uuid>_<date>") next to the stored ids', () => {
  it('do not stop the statuses of the series from being read', async () => {
    expect(await repository.getForEvents([series, occurrence])).toHaveLength(2);
    expect(await repository.getForEvents([occurrence])).toEqual([]);
  });

  it('do not stop the statuses from being deleted, nor delete more than what was asked', async () => {
    await repository.deleteStatus(2026, 12, [occurrence]);
    expect(left()).toEqual(['series 11', 'series 12', 'other 12']);
    await repository.deleteStatus(2026, 12, [series, occurrence]);
    expect(left()).toEqual(['series 11', 'other 12']);
    await repository.deleteStatusFromMonthOnward(2026, 1, [series, occurrence]);
    expect(left()).toEqual(['other 12']);
    await repository.deleteAllStatusForEvent([other, occurrence]);
    expect(left()).toEqual([]);
  });
});
