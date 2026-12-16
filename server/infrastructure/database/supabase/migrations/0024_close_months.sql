-- ============================================================
-- Migration: 0024_close_months.sql
-- 1. Closed months: a timeboard keeps the last closed month ('yyyy-MM'); that month and the ones before it are locked.
-- 2. The ledger keeps the day each movement was paid: the balances count the money on that day, not on the due date.
-- 3. Receipts: what comes in and what goes out get separate counters in each timeline. Both go on from the current
--    number, so no receipt already issued is repeated.
-- No movement, status or value is changed.
-- ============================================================
BEGIN;

ALTER TABLE public.timeboards ADD COLUMN IF NOT EXISTS closed_until TEXT
  CHECK (closed_until IS NULL OR closed_until ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');

ALTER TABLE public.ledger_entries ADD COLUMN IF NOT EXISTS paid_on DATE; -- null = on the occurrence date

-- Same as in migration 0022, with the day of the payment
CREATE OR REPLACE FUNCTION public.ledger_apply(p_event_id TEXT, p_version BIGINT, p_entries JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM 1 FROM ledger_pending p WHERE p.event_id = p_event_id AND p.version = p_version FOR UPDATE;
  IF NOT FOUND THEN RETURN FALSE; END IF;

  DELETE FROM ledger_entries e
  WHERE e.event_id = p_event_id
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_to_recordset(p_entries) AS n(occurrence_date DATE) WHERE n.occurrence_date = e.occurrence_date
    );

  INSERT INTO ledger_entries AS e
    (event_id, occurrence_date, paid_on, timeboard_id, timeline_id, kind, amount, is_external, pocket_id, target_pocket_id, category, person_id, status)
  SELECT p_event_id, n.occurrence_date, n.paid_on, n.timeboard_id, n.timeline_id, n.kind, n.amount, COALESCE(n.is_external, FALSE),
         n.pocket_id, n.target_pocket_id, n.category, n.person_id, n.status
  FROM jsonb_to_recordset(p_entries) AS n(
    occurrence_date DATE, paid_on DATE, timeboard_id UUID, timeline_id UUID, kind TEXT, amount NUMERIC, is_external BOOLEAN,
    pocket_id TEXT, target_pocket_id TEXT, category TEXT, person_id TEXT, status TEXT
  )
  ON CONFLICT (event_id, occurrence_date) DO UPDATE SET
    paid_on = EXCLUDED.paid_on, timeline_id = EXCLUDED.timeline_id, category = EXCLUDED.category, person_id = EXCLUDED.person_id,
    status = EXCLUDED.status, updated_at = now();

  DELETE FROM ledger_pending p WHERE p.event_id = p_event_id AND p.version = p_version;
  RETURN TRUE;
END;
$$;
REVOKE ALL ON FUNCTION public.ledger_apply(TEXT, BIGINT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ledger_apply(TEXT, BIGINT, JSONB) TO service_role;

ALTER TABLE public.timelines ADD COLUMN IF NOT EXISTS cont_year_out BIGINT; -- next receipt number of the outflows
UPDATE public.timelines SET cont_year_out = cont_year WHERE cont_year_out IS NULL AND cont_year IS NOT NULL;

-- Movements already paid in another month than the one they were due in: the app writes their entries again, with the day
SELECT count(public.ledger_mark(s.event_id)) AS series_to_update
FROM (
  SELECT DISTINCT event_id::text AS event_id FROM public.financial_event_status
  WHERE receipt_date IS NOT NULL
    AND (extract(year FROM receipt_date::date) <> year OR extract(month FROM receipt_date::date) <> month)
) s;

NOTIFY pgrst, 'reload schema';

COMMIT;
