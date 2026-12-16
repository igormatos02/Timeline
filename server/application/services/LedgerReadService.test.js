import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Nothing may reach the database: any call that is not replaced below fails the test
vi.mock('../../infrastructure/database/supabase/supabaseClient.js', () => ({
  supabase: new Proxy({}, { get: () => () => { throw new Error('Supabase is not available in tests'); } })
}));

const { ledgerRepository } = await import('../../infrastructure/database/supabase/SupabaseLedgerRepository.js');
const { ledgerService } = await import('./LedgerService.js');
const { LedgerReadService } = await import('./LedgerReadService.js');

const service = new LedgerReadService();
const entry = (occurrence_date, amount) => ({ event_id: 's1', occurrence_date, kind: 'income', amount, is_external: false, pocket_id: null, target_pocket_id: null });

beforeEach(() => {
  vi.stubEnv('LEDGER_BALANCES', 'true');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(ledgerService, 'catchUp').mockResolvedValue({ written: 0, failed: 0 });
  vi.spyOn(ledgerRepository, 'entriesOfBoard').mockResolvedValue([entry('2026-03-08', '50.10'), entry('2026-03-22', '50.20'), entry('2026-04-08', 5)]);
  vi.spyOn(ledgerRepository, 'pending').mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the ledger sums for the screens', () => {
  it('are added up per month and kind', async () => {
    expect((await service.rowsOf('b1')).map((row) => [row.occurrence_date, row.kind, row.amount]))
      .toEqual([['2026-03-01', 'income', 100.3], ['2026-04-01', 'income', 5]]);
  });

  it('are not read while the switch is off, whatever else is there', async () => {
    for (const value of ['false', '', '1']) {
      vi.stubEnv('LEDGER_BALANCES', value);
      expect(await service.rowsOf('b1')).toBeNull();
    }
    expect(ledgerRepository.entriesOfBoard).not.toHaveBeenCalled();
  });

  it('are not given when something is still to be written, or the ledger fails', async () => {
    ledgerRepository.pending.mockResolvedValue([{ event_id: 's9', version: 1 }]);
    expect(await service.rowsOf('b1')).toBeNull();

    ledgerRepository.pending.mockResolvedValue([]);
    ledgerRepository.entriesOfBoard.mockRejectedValue(new Error('down'));
    expect(await service.rowsOf('b1')).toBeNull();
  });
});
