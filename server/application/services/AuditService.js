import { auditLogRepository } from '../../infrastructure/database/supabase/SupabaseAuditLogRepository.js';
import { AUDIT_GROUP_ACTIONS } from '../../../shared/enums/index.js';
import { createT } from '../../../shared/i18n/index.js';
import { userRepository } from '../../infrastructure/database/supabase/SupabaseUserRepository.js';

const MAX_LIST = 200;
const MAX_SEARCH = 100;
const INSTANT = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/;

/**
 * Records the actions that change money already recorded (see shared/enums/AuditAction.js).
 * `required`: the entry is written before the action and a failure stops it (nothing changes without a trace).
 */
export class AuditService {
  async record({ actor = null, timeboardId, action, event = null, entityName = null, occurrenceDate = null, details = null, snapshot = null, required = false }) {
    try {
      let userName = actor?.name || null;
      if (!userName && actor?.userId) {
        const user = await userRepository.getById(actor.userId).catch(() => null);
        userName = user?.name || user?.email || null;
      }
      await auditLogRepository.create({
        timeboardId: timeboardId || event?.timeboardId || event?.timeboard_id || null,
        userId: actor?.userId || null,
        userName,
        userRole: actor?.role || null,
        action,
        entityType: 'event',
        entityId: event?.eventId || event?.id || null,
        entityName: event?.name || event?.title || entityName,
        occurrenceDate: occurrenceDate ? String(occurrenceDate).substring(0, 10) : null,
        amount: event ? Math.abs(Number(event.amount ?? event.installmentAmount ?? 0)) : null,
        details,
        snapshot
      });
    } catch (err) {
      console.warn('Audit log not recorded:', err.message);
      if (required) throw Object.assign(new Error(createT('en')('backend.validation.auditRequired')), { code: 'AUDIT_FAILED', status: 503 });
    }
  }

  async lastFor(entityId, occurrenceDate) {
    return auditLogRepository.findLast(entityId, occurrenceDate);
  }

  /** Entries of a timeboard, newest first. Filters as they come in the URL: what is not valid is ignored. */
  async list(timeboardId, { limit, from, to, before, group, search } = {}) {
    // Database instants have microseconds: they are passed on as they came, or entries would be repeated
    const instant = (value) => (INSTANT.test(String(value || '')) && !Number.isNaN(Date.parse(value)) ? String(value) : null);
    return auditLogRepository.listByTimeboard(timeboardId, {
      limit: Math.min(MAX_LIST, Math.max(1, Number.parseInt(limit, 10) || MAX_LIST)),
      from: instant(from),
      to: instant(to),
      before: instant(before),
      actions: Object.hasOwn(AUDIT_GROUP_ACTIONS, String(group)) ? AUDIT_GROUP_ACTIONS[group] : null,
      search: String(search || '').trim().substring(0, MAX_SEARCH)
    });
  }
}

export const auditService = new AuditService();
