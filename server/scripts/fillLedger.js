/**
 * Fills the ledger with the movements already done (phase 2, after migration 0022).
 *
 *   node server/scripts/fillLedger.js                    simulation of every timeboard: reads, writes nothing
 *   node server/scripts/fillLedger.js --board <id>       only one timeboard
 *   node server/scripts/fillLedger.js --board <id> --apply   writes it in the ledger
 *
 * It uses the database of server/.env (the real one). It only writes in ledger_entries and ledger_pending: events,
 * statuses and receipts are never changed. To start again: TRUNCATE public.ledger_entries, public.ledger_pending;
 */
import { supabase } from '../infrastructure/database/supabase/supabaseClient.js';
import { ledgerFillService } from '../application/services/LedgerFillService.js';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const boardId = args.includes('--board') ? args[args.indexOf('--board') + 1] : null;
const money = (value) => Number(value).toFixed(2);

let query = supabase.from('timeboards').select('id, name').order('name');
if (boardId) query = query.eq('id', boardId);
const { data: boards, error } = await query;
if (error) throw new Error(error.message);
console.log(`${apply ? 'WRITING' : 'SIMULATION (nothing is written)'} — ${boards.length} timeboard(s)`);

let failures = 0;
for (const board of boards) {
  try {
    const plan = await ledgerFillService.plan(board.id);
    if (plan.entries.length === 0 && plan.extra.length === 0) continue;
    const totals = plan.entries.reduce((sum, { kind, amount }) => ({ ...sum, [kind]: (sum[kind] || 0) + amount }), {});
    console.log(`\n${board.name} (${board.id})`);
    console.log(`  done ${plan.entries.length} | missing ${plan.missing.length} | left over ${plan.extra.length} | different ${plan.different.length}`);
    console.log(`  ${Object.entries(totals).map(([kind, total]) => `${kind} ${money(total)}`).join(' | ')}`);
    plan.different.forEach((d) => console.log(`  different: ${d.event_id} ${d.occurrence_date} ledger ${d.ledgerKind} ${money(d.ledgerAmount)}, app ${d.kind} ${money(d.amount)}`));
    if (apply && (plan.missing.length > 0 || plan.extra.length > 0)) {
      const result = await ledgerFillService.apply(plan);
      const after = await ledgerFillService.plan(board.id);
      console.log(`  written ${result.written} series, failed ${result.failed}; now missing ${after.missing.length}, left over ${after.extra.length}`);
      if (after.missing.length > 0 || after.extra.length > 0) failures += 1;
    }
  } catch (err) {
    failures += 1;
    console.error(`\n${board.name} (${board.id}) FAILED: ${err.message}`);
  }
}
process.exit(failures > 0 ? 1 : 0);
