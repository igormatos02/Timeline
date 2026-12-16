-- Undoes migrations/0021_board_ledger_rows.sql. No stored row is touched: the API goes back to its previous reads.
DROP FUNCTION IF EXISTS public.board_ledger_rows(UUID);
DROP INDEX IF EXISTS public.idx_financial_event_status_event_text;
DROP INDEX IF EXISTS public.idx_financial_event_status_timeboard_id;

NOTIFY pgrst, 'reload schema';
