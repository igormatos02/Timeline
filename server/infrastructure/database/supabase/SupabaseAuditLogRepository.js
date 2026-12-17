import { supabase } from './supabaseClient.js';

const TABLE = 'audit_log';
const LIST_COLUMNS = 'id, timeboard_id, user_id, user_name, user_role, action, entity_type, entity_id, entity_name, occurrence_date, amount, details, created_at';

const toEntry = (row) => ({
  id: row.id,
  timeboardId: row.timeboard_id,
  userId: row.user_id,
  userName: row.user_name,
  userRole: row.user_role,
  action: row.action,
  entityType: row.entity_type,
  entityId: row.entity_id,
  entityName: row.entity_name,
  occurrenceDate: row.occurrence_date,
  amount: row.amount != null ? Number(row.amount) : null,
  details: row.details || null,
  snapshot: row.snapshot || null,
  createdAt: row.created_at
});

/** Audit log (table 'audit_log', migration 0010). */
export class SupabaseAuditLogRepository {
  async create(entry) {
    const { error } = await supabase.from(TABLE).insert({
      timeboard_id: entry.timeboardId || null,
      user_id: entry.userId || null,
      user_name: entry.userName || null,
      user_role: entry.userRole || null,
      action: entry.action,
      entity_type: entry.entityType || 'event',
      entity_id: entry.entityId ? String(entry.entityId) : null,
      entity_name: entry.entityName || null,
      occurrence_date: entry.occurrenceDate || null,
      amount: entry.amount ?? null,
      details: entry.details || null,
      snapshot: entry.snapshot || null
    });
    if (error) throw new Error(`Supabase create [${TABLE}]: ${error.message}`);
  }

  /** Last entry of one occurrence of an event (null when there is none). */
  async findLast(entityId, occurrenceDate) {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('entity_id', String(entityId))
      .eq('occurrence_date', occurrenceDate)
      .order('created_at', { ascending: false })
      .limit(1);
    if (error) throw new Error(`Supabase findLast [${TABLE}]: ${error.message}`);
    return data?.[0] ? toEntry(data[0]) : null;
  }

  /**
   * Newest first. `from` (included) and `to` / `before` (not included) are instants; `before` is the last entry already
   * shown. The copy kept of what changed (snapshot) is left out: it is large and the list does not show it.
   */
  async listByTimeboard(timeboardId, { limit = 200, from = null, to = null, before = null, actions = null, search = '' } = {}) {
    let query = supabase.from(TABLE).select(LIST_COLUMNS).eq('timeboard_id', timeboardId);
    if (from) query = query.gte('created_at', from);
    if (to) query = query.lt('created_at', to);
    if (before) query = query.lt('created_at', before);
    if (actions) query = query.in('action', actions);
    if (search) query = query.ilike('entity_name', `%${search.replace(/[\\%_]/g, '\\$&')}%`);
    const { data, error } = await query.order('created_at', { ascending: false }).limit(limit);
    if (error) throw new Error(`Supabase list [${TABLE}]: ${error.message}`);
    return (data || []).map(toEntry);
  }
}

export const auditLogRepository = new SupabaseAuditLogRepository();
