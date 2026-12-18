import { describe, expect, it, vi } from 'vitest';
import { AmortizationEventCategory } from '../../../../shared/enums/index.js';

// Only the mapping is tested here: no call reaches the database
vi.mock('./supabaseClient.js', () => ({ supabase: new Proxy({}, { get: () => { throw new Error('Supabase is not available in tests'); } }) }));
const { SupabaseFinancialEventRepository } = await import('./SupabaseFinancialEventRepository.js');
const repository = new SupabaseFinancialEventRepository();

describe('financial event rows written on update', () => {
  it('an empty amortization strategy (every card carries one) never becomes the category', () => {
    // A whole-series rewrite: the card's fields without its category
    const row = repository._partialToRow({ name: 'Retirada de entulho', strategy: null, amortizationStrategy: null });
    expect(row).not.toHaveProperty('category');
  });

  it('a real amortization strategy still sets the amortization category', () => {
    expect(repository._partialToRow({ strategy: AmortizationEventCategory.REDUCE_INSTALLMENT }).category)
      .toBe(AmortizationEventCategory.REDUCE_INSTALLMENT);
    expect(repository._partialToRow({ amortizationStrategy: AmortizationEventCategory.REDUCE_TERM }).category)
      .toBe(AmortizationEventCategory.REDUCE_TERM);
  });
});
