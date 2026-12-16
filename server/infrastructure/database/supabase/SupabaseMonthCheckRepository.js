import { supabase } from './supabaseClient.js';

const TABLE = 'month_checks';

const amountOf = (value) => (value === null || value === undefined ? null : Number(value));
const rowToEntity = (row) => ({ month: row.month, wallet: amountOf(row.wallet_amount), account: amountOf(row.account_amount), checkedAt: row.checked_at });

/** Real balances at the end of a month (month_checks, migration 0023). */
export class SupabaseMonthCheckRepository {
  async find(timeboardId, month) {
    const { data, error } = await supabase.from(TABLE).select('*').eq('timeboard_id', timeboardId).eq('month', month).maybeSingle();
    if (error) throw new Error(`Supabase find [${TABLE}]: ${error.message}`);
    return data ? rowToEntity(data) : null;
  }

  async save({ timeboardId, month, wallet, account, userId }) {
    const { data, error } = await supabase.from(TABLE).upsert({
      timeboard_id: timeboardId, month, wallet_amount: wallet, account_amount: account, checked_by: userId || null, checked_at: new Date().toISOString()
    }, { onConflict: 'timeboard_id,month' }).select().single();
    if (error) throw new Error(`Supabase save [${TABLE}]: ${error.message}`);
    return rowToEntity(data);
  }
}

export const monthCheckRepository = new SupabaseMonthCheckRepository();
