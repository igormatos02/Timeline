import { describe, expect, it, vi } from 'vitest';

// Nothing may reach the database: any call to it fails the test
vi.mock('../../infrastructure/database/supabase/supabaseClient.js', () => ({
  supabase: new Proxy({}, { get: () => () => { throw new Error('Supabase is not available in tests'); } })
}));
const { normalizeReceiptCode } = await import('./ReceiptCodeService.js');

describe('normalizeReceiptCode', () => {
  it('accepts a code typed in any case, with or without dashes and prefix', () => {
    for (const typed of ['CF-ABCD-EFGH-JKMN', 'cf-abcd-efgh-jkmn', 'abcd efgh jkmn', 'CFABCDEFGHJKMN', ' cf abcd-efgh.jkmn ']) {
      expect(normalizeReceiptCode(typed)).toBe('CF-ABCD-EFGH-JKMN');
    }
  });

  it('refuses anything that cannot be a code', () => {
    for (const typed of ['', null, undefined, 'CF-ABCD-EFGH', 'CF-ABCD-EFGH-JKMN-P', '<script>']) {
      expect(normalizeReceiptCode(typed)).toBe('');
    }
  });
});
