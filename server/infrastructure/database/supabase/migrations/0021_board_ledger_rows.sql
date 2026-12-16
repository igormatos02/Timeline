-- ============================================================
-- Migration: 0021_board_ledger_rows.sql
-- One call with everything the API needs to build a timeboard: its events, reminders, occurrence statuses and
-- comments. The answer is a single JSON value, so it never mixes timeboards and is never cut by the API row limit
-- (1000), which could show paid months as pending without any error.
-- It only reads: no stored row is changed. The API keeps working without it (it reads as before), so it may be
-- applied before or after the code is deployed. To undo: ../rollback/0021_board_ledger_rows.down.sql
-- ============================================================

BEGIN;

CREATE INDEX IF NOT EXISTS idx_financial_event_status_timeboard_id ON public.financial_event_status (timeboard_id);
-- event_id is a uuid in the real database and text in 0001: compared as text, it works with both
CREATE INDEX IF NOT EXISTS idx_financial_event_status_event_text ON public.financial_event_status ((event_id::text));

CREATE OR REPLACE FUNCTION public.board_ledger_rows(p_timeboard_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_timelines UUID[];
  v_ids TEXT[];
BEGIN
  SELECT COALESCE(array_agg(id), '{}') INTO v_timelines FROM timelines WHERE timeboard_id = p_timeboard_id;

  SELECT COALESCE(array_agg(DISTINCT x.id), '{}') INTO v_ids FROM (
    SELECT unnest(ARRAY[e.id::text, e.event_id::text]) AS id FROM financial_events e
      WHERE e.timeboard_id = p_timeboard_id OR e.timeline_id = ANY (v_timelines)
    UNION ALL
    SELECT unnest(ARRAY[r.id::text, r.event_id::text]) FROM reminders r
      WHERE r.timeboard_id = p_timeboard_id OR r.timeline_id = ANY (v_timelines)
  ) x;

  RETURN jsonb_build_object(
    'events', (SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY e.date), '[]'::jsonb) FROM financial_events e
      WHERE e.timeboard_id = p_timeboard_id OR e.timeline_id = ANY (v_timelines)),
    'reminders', (SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.date), '[]'::jsonb) FROM reminders r
      WHERE r.timeboard_id = p_timeboard_id OR r.timeline_id = ANY (v_timelines)),
    'statuses', (SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb) FROM financial_event_status s
      WHERE s.timeboard_id = p_timeboard_id
        OR s.timeline_id = ANY (v_timelines)
        OR s.event_id::text = ANY (v_ids)),
    'notes', (SELECT COALESCE(jsonb_agg(to_jsonb(n) ORDER BY n.created_at), '[]'::jsonb) FROM financial_event_notes n
      WHERE n.timeboard_id = p_timeboard_id)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.board_ledger_rows(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.board_ledger_rows(UUID) TO service_role;

-- Runs it once on a timeboard that does not exist: if any column has an unexpected type, nothing above is applied
DO $$ BEGIN PERFORM public.board_ledger_rows('00000000-0000-0000-0000-000000000000'); END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
