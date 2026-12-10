BEGIN;

CREATE INDEX IF NOT EXISTS audit_log_action_at_audit_id_idx
    ON public.audit_log (action_at, audit_id);
DROP INDEX IF EXISTS public.audit_log_action_by_action_at_idx;
CREATE INDEX audit_log_action_by_action_at_idx
    ON public.audit_log (LOWER(action_by), action_at, audit_id);
DROP INDEX IF EXISTS public.audit_log_table_record_action_at_idx;
CREATE INDEX audit_log_table_record_action_at_idx
    ON public.audit_log (LOWER(table_name), record_key, action_at, audit_id);
CREATE INDEX IF NOT EXISTS audit_log_action_action_at_idx
    ON public.audit_log (action, action_at, audit_id);

CREATE OR REPLACE FUNCTION public.report_audit_log(
    p_action_by VARCHAR DEFAULT NULL,
    p_action VARCHAR DEFAULT NULL,
    p_table_name VARCHAR DEFAULT NULL,
    p_record_key TEXT DEFAULT NULL,
    p_start_at TIMESTAMPTZ DEFAULT NULL,
    p_end_at TIMESTAMPTZ DEFAULT NULL,
    p_limit INTEGER DEFAULT 100
)
RETURNS TABLE (
    audit_id BIGINT,
    table_name VARCHAR,
    action VARCHAR,
    record_key TEXT,
    action_by TEXT,
    action_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_action_by TEXT := NULLIF(LOWER(BTRIM(p_action_by)), '');
    v_action TEXT := NULLIF(UPPER(BTRIM(p_action)), '');
    v_table_name TEXT := NULLIF(LOWER(BTRIM(p_table_name)), '');
    v_record_key TEXT := NULLIF(BTRIM(p_record_key), '');
BEGIN
    IF p_start_at IS NOT NULL AND p_end_at IS NOT NULL
       AND p_start_at > p_end_at THEN
        RAISE EXCEPTION 'Start timestamp must be on or before end timestamp.';
    END IF;

    IF p_limit IS NULL OR p_limit < 1 OR p_limit > 1000 THEN
        RAISE EXCEPTION 'Limit must be between 1 and 1000.';
    END IF;

    IF v_action IS NOT NULL
       AND v_action NOT IN ('ADD', 'EDIT', 'DELETE', 'RESTORE') THEN
        RAISE EXCEPTION 'Action must be ADD, EDIT, DELETE, or RESTORE.';
    END IF;

    RETURN QUERY
    SELECT
        al.audit_id,
        al.table_name::varchar,
        al.action::varchar,
        al.record_key::text,
        al.action_by::text,
        al.action_at
    FROM public.audit_log AS al
    WHERE (v_action_by IS NULL OR LOWER(al.action_by::text) = v_action_by)
      AND (v_action IS NULL OR al.action::text = v_action)
      AND (v_table_name IS NULL OR LOWER(al.table_name::text) = v_table_name)
      AND (v_record_key IS NULL OR al.record_key::text = v_record_key)
      AND (p_start_at IS NULL OR al.action_at >= p_start_at)
      AND (p_end_at IS NULL OR al.action_at <= p_end_at)
    ORDER BY al.action_at ASC, al.audit_id ASC
    LIMIT p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.report_audit_log(
    VARCHAR,
    VARCHAR,
    VARCHAR,
    TEXT,
    TIMESTAMPTZ,
    TIMESTAMPTZ,
    INTEGER
) FROM PUBLIC, anon, authenticated;

COMMIT;
