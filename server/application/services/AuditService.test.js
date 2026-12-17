import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditAction, AuditActionGroup, AUDIT_GROUP_ACTIONS } from '../../../shared/enums/index.js';

// Records the query instead of reaching the database
const calls = [];
vi.mock('../../infrastructure/database/supabase/supabaseClient.js', () => {
  const query = new Proxy({}, {
    get: (_, name) => (name === 'then' ? (resolve) => resolve({ data: [], error: null }) : (...args) => { calls.push([name, ...args]); return query; })
  });
  return { supabase: { from: () => query } };
});
const { auditService } = await import('./AuditService.js');
const call = (name, column = null) => calls.find(([method, first]) => method === name && (column === null || first === column))?.slice(1);

beforeEach(() => { calls.length = 0; });

describe('list of the change history', () => {
  it('filters in the database, always inside the timeboard', async () => {
    const last = '2026-12-16T23:37:52.559256+00:00';
    await auditService.list('b1', { limit: '101', from: '2026-12-01T00:00:00.000Z', before: last, group: AuditActionGroup.MONTHS, search: ' 50%_a ' });

    expect(call('eq')).toEqual(['timeboard_id', 'b1']);
    expect(call('gte')).toEqual(['created_at', '2026-12-01T00:00:00.000Z']);
    // With its microseconds: cut, the last entry would come again
    expect(call('lt')).toEqual(['created_at', last]);
    expect(call('in')).toEqual(['action', [AuditAction.CLOSE_MONTH, AuditAction.REOPEN_MONTH]]);
    expect(call('ilike')).toEqual(['entity_name', '%50\\%\\_a%']);
    expect(call('limit')).toEqual([101]);
    expect(call('select')[0]).not.toContain('snapshot');
  });

  it('ignores filters that are not valid, and never reads everything', async () => {
    await auditService.list('b1', { limit: '99999', from: 'yesterday', group: 'constructor', search: '  ' });

    expect(calls.map(([name]) => name)).toEqual(['select', 'eq', 'order', 'limit']);
    expect(call('limit')).toEqual([200]);
  });

  it('every action is in one kind of change', () => {
    expect(Object.values(AUDIT_GROUP_ACTIONS).flat().sort()).toEqual(Object.values(AuditAction).sort());
  });
});
