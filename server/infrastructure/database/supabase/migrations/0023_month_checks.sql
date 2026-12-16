-- ============================================================
-- Migration: 0023_month_checks.sql
-- Month checks: the real money at the end of a month (bank statement and counted cash), typed by the admin in the
-- month closing and compared there with the calculated balances. One row per timeboard and month.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.month_checks (
  timeboard_id UUID NOT NULL REFERENCES public.timeboards(id) ON DELETE CASCADE,
  month TEXT NOT NULL CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  wallet_amount NUMERIC(14, 2),    -- null = not checked
  account_amount NUMERIC(14, 2),
  checked_by UUID,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (timeboard_id, month)
);

ALTER TABLE public.month_checks ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.month_checks TO service_role;

NOTIFY pgrst, 'reload schema';
