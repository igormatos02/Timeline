import { describe, expect, it } from 'vitest';
import { AuditPeriod, auditInstants, auditPeriodDays } from './auditFilters.js';

const today = new Date(2026, 0, 31, 12);

describe('periods of the change history', () => {
  it('are whole months and years', () => {
    expect(auditPeriodDays(AuditPeriod.THIS_MONTH, today)).toEqual({ from: '2026-01-01', to: '2026-01-31' });
    expect(auditPeriodDays(AuditPeriod.LAST_MONTH, today)).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(auditPeriodDays(AuditPeriod.THIS_YEAR, today)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(auditPeriodDays(AuditPeriod.ALL, today)).toEqual({ from: '', to: '' });
  });

  it('count the last day until its end, in the time of the user', () => {
    expect(auditInstants({ from: '2026-01-31', to: '2026-01-31' })).toEqual({
      from: new Date(2026, 0, 31).toISOString(), to: new Date(2026, 1, 1).toISOString()
    });
    expect(auditInstants({ from: '', to: 'x' })).toEqual({ from: '', to: '' });
  });
});
