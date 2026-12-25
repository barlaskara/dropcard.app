-- ============================================================================
-- Migration 12: Console RBAC Roles & DB-Backed Email Settings
-- 1. Adds `role` ('super_admin' | 'moderator') to public.console_users.
--    Existing console_users rows are backfilled to 'super_admin' ONLY when
--    the column is first created so subsequent moderators stay moderators.
-- 2. Creates public.email_settings for runtime-editable SMTP/email settings
--    with strict secret exclusivity (AES-256-GCM ciphertext in encrypted_value),
--    RLS, and least-privilege dropnote_app grants (0 grants to dropnote_maintenance).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Console Admin Roles (super_admin vs. moderator)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'console_users'
      AND column_name = 'role'
  ) THEN
    ALTER TABLE public.console_users
      ADD COLUMN role TEXT NOT NULL DEFAULT 'moderator'
      CHECK (role IN ('super_admin', 'moderator'));

    UPDATE public.console_users SET role = 'super_admin';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. DB-Backed Email / SMTP Settings (non-email config stays in env)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.email_settings (
  setting_key TEXT PRIMARY KEY CHECK (
    setting_key IN (
      'provider',
      'smtp_host',
      'smtp_port',
      'smtp_secure',
      'smtp_user',
      'smtp_pass',
      'email_from',
      'email_reply_to',
      'email_audit_bcc',
      'safety_appeal_email'
    )
  ),
  value_text TEXT,
  encrypted_value TEXT,
  is_secret BOOLEAN NOT NULL DEFAULT false,
  key_version SMALLINT NOT NULL DEFAULT 1,
  updated_by_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT email_settings_secret_exclusivity_chk CHECK (
    (is_secret = true AND value_text IS NULL AND encrypted_value IS NOT NULL)
    OR (is_secret = false AND encrypted_value IS NULL)
  )
);

DROP TRIGGER IF EXISTS email_settings_touch_updated_at ON public.email_settings;
CREATE TRIGGER email_settings_touch_updated_at
  BEFORE UPDATE ON public.email_settings
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ----------------------------------------------------------------------------
-- 3. RLS & Least-Privilege Grants (zero grants to dropnote_maintenance)
-- ----------------------------------------------------------------------------
ALTER TABLE public.email_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_settings FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.email_settings FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.email_settings FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE public.email_settings TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dropnote_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.email_settings TO dropnote_app;
    DROP POLICY IF EXISTS dropnote_app_all ON public.email_settings;
    CREATE POLICY dropnote_app_all ON public.email_settings
      FOR ALL TO dropnote_app USING (true) WITH CHECK (true);
  END IF;
END $$;
