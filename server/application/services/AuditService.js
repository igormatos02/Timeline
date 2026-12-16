import { auditLogRepository } from '../../infrastructure/database/supabase/SupabaseAuditLogRepository.js';
import { createT } from '../../../shared/i18n/index.js';
import { userRepository } from '../../infrastructure/database/supabase/SupabaseUserRepository.js';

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

  async list(timeboardId) {
    return auditLogRepository.listByTimeboard(timeboardId);
  }
}

export const auditService = new AuditService();
