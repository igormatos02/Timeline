/**
 * Compares the balances of the screens with the ledger (phase 3). Reads only: it never writes anything.
 *
 *   node server/scripts/compareLedger.js                 every timeboard
 *   node server/scripts/compareLedger.js --board <id>    only one
 *
 * It uses the database of server/.env (the real one). Ends with an error when there is any difference.
 */
import { supabase } from '../infrastructure/database/supabase/supabaseClient.js';
import { diaryRepository } from '../infrastructure/database/supabase/SupabaseDiaryRepository.js';
import { ledgerRepository } from '../infrastructure/database/supabase/SupabaseLedgerRepository.js';
import { ledgerCompareService } from '../application/services/LedgerCompareService.js';

// The diary is part of a board but has no money: it is not read here
diaryRepository.getByTimeboardId = async () => [];
diaryRepository.getByTimelineId = async () => [];

const args = process.argv.slice(2);
const boardId = args.includes('--board') ? args[args.indexOf('--board') + 1] : null;
const MAX_LINES = 15;
const money = (value) => Number(value).toFixed(2);
const side = (value) => (value ? `${value.kind} ${money(value.amount)}` : '-');

let query = supabase.from('timeboards').select('id, name').order('name');
if (boardId) query = query.eq('id', boardId);
const { data: boards, error } = await query;
if (error) throw new Error(error.message);
console.log(`Series still to be written in the ledger: ${(await ledgerRepository.pending(1000)).length}`);

let bad = 0;
for (const board of boards) {
  try {
    const { checks, months, differences, movements, current } = await ledgerCompareService.compare(board.id);
    const ok = differences.length === 0 && movements.problems.length === 0;
    if (!ok) bad += 1;
    console.log(`\n${ok ? 'OK  ' : 'DIFF'} ${board.name}: ${checks} values in ${months} month(s), ${differences.length} different; movements app ${movements.app}, ledger ${movements.ledger}, ${movements.problems.length} with a problem`);
    console.log(`  now: available app ${money(current.available.app)} ledger ${money(current.available.ledger)} | account app ${money(current.account.app)} ledger ${money(current.account.ledger)}`);
    movements.problems.slice(0, MAX_LINES).forEach((p) => console.log(`  ${p.problem}: ${p.key} | app ${side(p.app)} | ledger ${side(p.ledger)}`));
    differences.slice(0, MAX_LINES).forEach((d) => console.log(`  ${d.month} ${d.what}: app ${money(d.app)}, ledger ${money(d.ledger)}`));
  } catch (err) {
    bad += 1;
    console.error(`\nFAILED ${board.name}: ${err.message}`);
  }
}
process.exit(bad > 0 ? 1 : 0);
