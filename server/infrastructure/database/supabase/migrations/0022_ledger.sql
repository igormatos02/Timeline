-- ============================================================
-- Migration: 0022_ledger.sql
-- The ledger: one row per movement already done, with its own value. Phase 1 only writes it, nothing reads it yet.
-- - ledger_entries: what was received, paid, deposited...
-- - ledger_pending: series (or one-time movements) whose entries must be worked out again. Two triggers add them in the
--   same transaction as the change, whoever makes it, so a change is never missed; the API then writes the entries.
-- No stored row of the app is changed, and a failure of the ledger never stops a payment (it is only logged).
-- To undo: ../rollback/0022_ledger.down.sql
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.ledger_entries (
  event_id TEXT NOT NULL, -- series, or one-time movement
  occurrence_date DATE NOT NULL,
  timeboard_id UUID NOT NULL REFERENCES public.timeboards(id) ON DELETE CASCADE,
  timeline_id UUID,
  kind TEXT NOT NULL, -- shared/enums/MovementKind.js
  amount NUMERIC(14, 2) NOT NULL,
  is_external BOOLEAN NOT NULL DEFAULT FALSE,
  pocket_id TEXT,
  target_pocket_id TEXT,
  category TEXT,
  person_id TEXT,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, occurrence_date)
);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_board_date ON public.ledger_entries (timeboard_id, occurrence_date);

CREATE SEQUENCE IF NOT EXISTS public.ledger_pending_version;
CREATE TABLE IF NOT EXISTS public.ledger_pending (
  event_id TEXT PRIMARY KEY,
  version BIGINT NOT NULL DEFAULT nextval('public.ledger_pending_version'), -- changes with every new change
  marked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_pending ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ledger_entries, public.ledger_pending FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ledger_entries, public.ledger_pending TO service_role;
GRANT USAGE ON SEQUENCE public.ledger_pending_version TO service_role;

CREATE OR REPLACE FUNCTION public.ledger_mark(p_event_id TEXT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO ledger_pending (event_id) VALUES (p_event_id)
  ON CONFLICT (event_id) DO UPDATE SET version = nextval('public.ledger_pending_version'), marked_at = now();
$$;

-- The month is no longer done, or it was corrected: its entries leave and are written again with the new value
CREATE OR REPLACE FUNCTION public.ledger_release(p_event_id TEXT, p_year INTEGER, p_month INTEGER)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM ledger_entries
  WHERE event_id = p_event_id
    AND occurrence_date >= make_date(p_year, p_month, 1)
    AND occurrence_date < (make_date(p_year, p_month, 1) + interval '1 month')::date;
$$;

-- Writes the entries of one series, all or nothing. An entry already there keeps its value: only ledger_release frees
-- it. Answers false, and writes nothing, when the series changed after it was read (it stays pending).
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
    (event_id, occurrence_date, timeboard_id, timeline_id, kind, amount, is_external, pocket_id, target_pocket_id, category, person_id, status)
  SELECT p_event_id, n.occurrence_date, n.timeboard_id, n.timeline_id, n.kind, n.amount, COALESCE(n.is_external, FALSE),
         n.pocket_id, n.target_pocket_id, n.category, n.person_id, n.status
  FROM jsonb_to_recordset(p_entries) AS n(
    occurrence_date DATE, timeboard_id UUID, timeline_id UUID, kind TEXT, amount NUMERIC, is_external BOOLEAN,
    pocket_id TEXT, target_pocket_id TEXT, category TEXT, person_id TEXT, status TEXT
  )
  ON CONFLICT (event_id, occurrence_date) DO UPDATE SET
    timeline_id = EXCLUDED.timeline_id, category = EXCLUDED.category, person_id = EXCLUDED.person_id,
    status = EXCLUDED.status, updated_at = now();

  DELETE FROM ledger_pending p WHERE p.event_id = p_event_id AND p.version = p_version;
  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.ledger_on_status()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  BEGIN
    IF TG_OP = 'INSERT' THEN
      PERFORM ledger_release(NEW.event_id::text, NEW.year::integer, NEW.month::integer);
      PERFORM ledger_mark(NEW.event_id::text);
    ELSE
      -- A new receipt number or date leaves the value alone
      IF TG_OP = 'DELETE' OR (OLD.event_id, OLD.year, OLD.month, OLD.status) IS DISTINCT FROM (NEW.event_id, NEW.year, NEW.month, NEW.status) THEN
        PERFORM ledger_release(OLD.event_id::text, OLD.year::integer, OLD.month::integer);
      END IF;
      PERFORM ledger_mark(OLD.event_id::text);
      IF TG_OP = 'UPDATE' THEN
        PERFORM ledger_mark(NEW.event_id::text);
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'ledger_on_status: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.ledger_on_event()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  BEGIN
    IF TG_OP <> 'INSERT' THEN PERFORM ledger_mark(OLD.event_id::text); END IF;
    IF TG_OP <> 'DELETE' THEN PERFORM ledger_mark(NEW.event_id::text); END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'ledger_on_event: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.ledger_mark(TEXT), public.ledger_release(TEXT, INTEGER, INTEGER),
  public.ledger_apply(TEXT, BIGINT, JSONB), public.ledger_on_status(), public.ledger_on_event() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ledger_mark(TEXT), public.ledger_release(TEXT, INTEGER, INTEGER),
  public.ledger_apply(TEXT, BIGINT, JSONB) TO service_role;

-- Tries everything once with an invented movement, and takes it out: if anything fails, nothing above is applied
DO $$
DECLARE
  v_board UUID;
  v_version BIGINT;
BEGIN
  PERFORM s.event_id::text, s.year::integer, s.month::integer, s.status FROM public.financial_event_status s LIMIT 0;
  PERFORM f.event_id::text FROM public.financial_events f LIMIT 0;
  PERFORM public.ledger_mark('self-check');
  SELECT version INTO v_version FROM public.ledger_pending WHERE event_id = 'self-check';
  SELECT id INTO v_board FROM public.timeboards LIMIT 1;
  IF v_board IS NOT NULL THEN
    IF NOT public.ledger_apply('self-check', v_version, jsonb_build_array(jsonb_build_object(
      'occurrence_date', '2000-01-08', 'timeboard_id', v_board, 'kind', 'income', 'amount', 1.5, 'status', 'received'))) THEN
      RAISE EXCEPTION 'ledger_apply did not write';
    END IF;
    PERFORM public.ledger_release('self-check', 2000, 1);
    IF EXISTS (SELECT 1 FROM public.ledger_entries WHERE event_id = 'self-check') THEN
      RAISE EXCEPTION 'ledger_release did not remove';
    END IF;
  END IF;
  DELETE FROM public.ledger_pending WHERE event_id = 'self-check';
END $$;

DROP TRIGGER IF EXISTS ledger_status_changed ON public.financial_event_status;
CREATE TRIGGER ledger_status_changed AFTER INSERT OR UPDATE OR DELETE ON public.financial_event_status
  FOR EACH ROW EXECUTE FUNCTION public.ledger_on_status();
DROP TRIGGER IF EXISTS ledger_event_changed ON public.financial_events;
CREATE TRIGGER ledger_event_changed AFTER INSERT OR UPDATE OR DELETE ON public.financial_events
  FOR EACH ROW EXECUTE FUNCTION public.ledger_on_event();

NOTIFY pgrst, 'reload schema';

COMMIT;
