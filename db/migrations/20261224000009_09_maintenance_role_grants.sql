-- ============================================================================
-- Migration 09: Guarded Least-Privilege Maintenance Role (dropnote_maintenance)
-- Zero-table-privilege role dedicated to running public.purge_expired_data()
-- from external cron jobs, GitHub Actions, or local CLI (`npm run db:purge`).
-- No-op unless a `dropnote_maintenance` role exists in the cluster.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dropnote_maintenance') THEN
    RETURN;
  END IF;

  REVOKE ALL ON SCHEMA public FROM dropnote_maintenance;
  GRANT USAGE ON SCHEMA public TO dropnote_maintenance;

  REVOKE ALL ON ALL TABLES IN SCHEMA public FROM dropnote_maintenance;
  REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM dropnote_maintenance;
  REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM dropnote_maintenance;

  GRANT EXECUTE ON FUNCTION public.purge_expired_data(INT, INT) TO dropnote_maintenance;

  -- Dedicated timeouts decoupled from runtime dropnote_app (15s / 5s / 30s)
  BEGIN
    ALTER ROLE dropnote_maintenance SET statement_timeout = '60s';
    ALTER ROLE dropnote_maintenance SET lock_timeout = '10s';
    ALTER ROLE dropnote_maintenance SET idle_in_transaction_session_timeout = '60s';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping ALTER ROLE dropnote_maintenance timeout defaults (insufficient_privilege)';
  END;
END $$;
