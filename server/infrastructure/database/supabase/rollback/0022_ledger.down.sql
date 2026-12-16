-- Undoes migrations/0022_ledger.sql. Only the ledger goes away: events, statuses and receipts are not touched, and the
-- API stops writing it by itself.
BEGIN;
DROP TRIGGER IF EXISTS ledger_status_changed ON public.financial_event_status;
DROP TRIGGER IF EXISTS ledger_event_changed ON public.financial_events;
DROP FUNCTION IF EXISTS public.ledger_on_status();
DROP FUNCTION IF EXISTS public.ledger_on_event();
DROP FUNCTION IF EXISTS public.ledger_apply(TEXT, BIGINT, JSONB);
DROP FUNCTION IF EXISTS public.ledger_release(TEXT, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.ledger_mark(TEXT);
DROP TABLE IF EXISTS public.ledger_pending;
DROP SEQUENCE IF EXISTS public.ledger_pending_version;
DROP TABLE IF EXISTS public.ledger_entries;
NOTIFY pgrst, 'reload schema';
COMMIT;
