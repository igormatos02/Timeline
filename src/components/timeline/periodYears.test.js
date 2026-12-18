import { describe, expect, it } from 'vitest';
import { periodYearsOf } from './periodYears.js';

describe('years of the period filter', () => {
  it('goes from the first event up to the current year when no future month is shown', () => {
    expect(periodYearsOf({ currentYear: 2026, eventDates: ['2025-03-01', '2027-02-01'] })).toEqual([2026, 2025]);
  });

  it('adds the years of the future months loaded', () => {
    expect(periodYearsOf({ currentYear: 2026, computeFromMonth: '2026-11', lastShownYear: 2027 })).toEqual([2027, 2026]);
    expect(periodYearsOf({ currentYear: 2026, computeFromMonth: '2024-01', lastShownYear: 2028 })).toEqual([2028, 2027, 2026, 2025, 2024]);
  });
});
