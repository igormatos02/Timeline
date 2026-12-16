import { describe, expect, it } from 'vitest';
import { MonthCheckService } from './MonthCheckService.js';

const build = () => {
  const rows = new Map();
  return new MonthCheckService({
    repository: {
      find: async (board, month) => rows.get(`${board}|${month}`) || null,
      save: async ({ timeboardId, month, wallet, account }) => { rows.set(`${timeboardId}|${month}`, { month, wallet, account }); return rows.get(`${timeboardId}|${month}`); }
    }
  });
};

describe('month check', () => {
  it('keeps one check per board and month; a place not checked is not zero', async () => {
    const service = build();
    await service.save('b1', '2026-12', { wallet: 10, account: 100.005 });
    await service.save('b1', '2026-12', { account: 0 });

    expect(await service.get('b1', '2026-12')).toEqual({ month: '2026-12', wallet: null, account: 0 });
    expect(await service.get('b2', '2026-12')).toBeNull();
  });

  it('refuses a wrong month or amount', async () => {
    const service = build();
    await expect(service.save('b1', '2026-13', { wallet: 1 })).rejects.toMatchObject({ status: 400 });
    await expect(service.save('b1', '2026-12', { wallet: '12' })).rejects.toMatchObject({ status: 400 });
    await expect(service.get('b1', 'x')).rejects.toMatchObject({ status: 400 });
  });
});
