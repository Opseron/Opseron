-- Migration: auth_audit_logs structural immutability (R02)
--
-- Makes the "no API DELETE route" guarantee structural instead of
-- convention-only: a BEFORE UPDATE OR DELETE trigger raises for every write
-- against auth_audit_logs unless the session flag app.audit_retention is 'on'.
-- The retention/archival path (internal/audit/retention.go) sets
--   SET LOCAL app.audit_retention = 'on'
-- inside its transaction before marking rows archived and purging them; every
-- other path is rejected at the database level.

CREATE OR REPLACE FUNCTION audit_prevent_update_delete()
RETURNS TRIGGER AS $$
DECLARE
  retention_guc TEXT;
BEGIN
  retention_guc := current_setting('app.audit_retention', true);
  IF retention_guc = 'on' THEN
    -- Authorised retention path: mark-archived + purge.
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'auth_audit_logs is append-only: UPDATE is forbidden (set app.audit_retention=on for the retention path)'
      USING ERRCODE = '55000', HINT = 'Use the retention job to archive and purge expired rows.';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'auth_audit_logs is append-only: DELETE is forbidden (set app.audit_retention=on for the retention path)'
      USING ERRCODE = '55000', HINT = 'Use the retention job to archive and purge expired rows.';
  END IF;

  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_immutable ON auth_audit_logs;

CREATE TRIGGER trg_audit_immutable
  BEFORE UPDATE OR DELETE ON auth_audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_prevent_update_delete();

-- =============================================================================
-- DOWN
-- =============================================================================

DROP TRIGGER IF EXISTS trg_audit_immutable ON auth_audit_logs;
DROP FUNCTION IF EXISTS audit_prevent_update_delete();
