-- ============================================================================
-- Migration 11: Structured Email Template Overrides
-- Stores optional Admin Console overrides for transactional & reminder email
-- templates (escaped text + validated placeholders only; built-in code remains
-- the fallback). Zero grants to dropnote_maintenance.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.email_templates (
  template_key TEXT PRIMARY KEY CHECK (
    template_key IN (
      'otp_login',
      'welcome',
      'passkey_changed',
      'account_deleted',
      'enforcement_notice',
      'unread_reminder'
    )
  ),
  subject TEXT NOT NULL,
  eyebrow TEXT NOT NULL,
  heading TEXT NOT NULL,
  body_text TEXT NOT NULL,
  footer_note TEXT,
  updated_by_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS email_templates_touch_updated_at ON public.email_templates;
CREATE TRIGGER email_templates_touch_updated_at
  BEFORE UPDATE ON public.email_templates
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_templates FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.email_templates FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.email_templates FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE public.email_templates TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dropnote_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.email_templates TO dropnote_app;
    DROP POLICY IF EXISTS dropnote_app_all ON public.email_templates;
    CREATE POLICY dropnote_app_all ON public.email_templates
      FOR ALL TO dropnote_app USING (true) WITH CHECK (true);
  END IF;
END $$;
