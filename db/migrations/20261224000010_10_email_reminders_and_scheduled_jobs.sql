-- ============================================================================
-- Migration 10: Email Unread Reminders, Read Cursors & Scheduled Job Configs
-- Adds per-slot chat read cursors (never touching last_activity_at), user
-- reminder opt-out/cooldown/activity columns, and admin-controlled
-- scheduled_job_configs with RLS & least-privilege dropnote_app grants.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Expand public.chats with per-slot read cursors
-- ----------------------------------------------------------------------------
ALTER TABLE public.chats ADD COLUMN IF NOT EXISTS last_read_a_at TIMESTAMPTZ;
ALTER TABLE public.chats ADD COLUMN IF NOT EXISTS last_read_b_at TIMESTAMPTZ;

-- Backfill existing chats so historical threads do not trigger a Day-1 storm
UPDATE public.chats
SET
  last_read_a_at = COALESCE(last_read_a_at, last_activity_at),
  last_read_b_at = COALESCE(last_read_b_at, last_activity_at)
WHERE last_read_a_at IS NULL OR last_read_b_at IS NULL;

-- ----------------------------------------------------------------------------
-- 2. Expand public.users with email reminder & activity tracking columns
-- ----------------------------------------------------------------------------
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS email_reminders_enabled BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS last_unread_reminder_at TIMESTAMPTZ;
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ;

UPDATE public.users u
SET last_active_at = COALESCE(
  (SELECT max(d.last_seen_at) FROM public.devices d WHERE d.user_id = u.id),
  u.created_at
)
WHERE u.last_active_at IS NULL;

CREATE INDEX IF NOT EXISTS users_unread_reminder_candidates_idx
  ON public.users(last_active_at, last_unread_reminder_at)
  WHERE email_verified = true AND banned_at IS NULL AND email_reminders_enabled = true;

-- ----------------------------------------------------------------------------
-- 3. Admin-Controlled Scheduled Job Configs (no email bodies stored)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.scheduled_job_configs (
  job_key TEXT PRIMARY KEY CHECK (job_key IN ('email_unread_reminders', 'db_purge')),
  label TEXT NOT NULL,
  description TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT false,
  schedule_kind TEXT NOT NULL DEFAULT 'interval_minutes'
    CHECK (schedule_kind IN ('interval_minutes', 'daily_utc')),
  interval_minutes INT NOT NULL DEFAULT 60 CHECK (interval_minutes BETWEEN 15 AND 10080),
  run_hour_utc INT CHECK (run_hour_utc IS NULL OR run_hour_utc BETWEEN 0 AND 23),
  batch_size INT NOT NULL DEFAULT 20 CHECK (batch_size BETWEEN 1 AND 50),
  params JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_run_at TIMESTAMPTZ,
  last_status TEXT CHECK (last_status IS NULL OR last_status IN ('ok', 'partial', 'error', 'skipped')),
  last_summary JSONB,
  next_run_at TIMESTAMPTZ,
  updated_by_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS scheduled_job_configs_touch_updated_at ON public.scheduled_job_configs;
CREATE TRIGGER scheduled_job_configs_touch_updated_at
  BEFORE UPDATE ON public.scheduled_job_configs
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

INSERT INTO public.scheduled_job_configs (
  job_key,
  label,
  description,
  enabled,
  schedule_kind,
  interval_minutes,
  run_hour_utc,
  batch_size,
  params
)
VALUES
  (
    'email_unread_reminders',
    'Unread Email Reminders',
    'Sends batched peer-blind digest emails to inactive registered users with unread messages or pending requests.',
    false,
    'interval_minutes',
    60,
    NULL,
    20,
    '{"inactiveDays":7,"cooldownDays":7}'::jsonb
  ),
  (
    'db_purge',
    'Expired Data Purge',
    'Runs public.purge_expired_data() to prune expired pending notes, inactive anonymous devices, sessions, and stale push subscriptions.',
    false,
    'daily_utc',
    1440,
    3,
    1,
    '{}'::jsonb
  )
ON CONFLICT (job_key) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. RLS & Least-Privilege Grants (zero grants to dropnote_maintenance)
-- ----------------------------------------------------------------------------
ALTER TABLE public.scheduled_job_configs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.scheduled_job_configs FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.scheduled_job_configs FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.scheduled_job_configs FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE public.scheduled_job_configs TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dropnote_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.scheduled_job_configs TO dropnote_app;
    DROP POLICY IF EXISTS dropnote_app_all ON public.scheduled_job_configs;
    CREATE POLICY dropnote_app_all ON public.scheduled_job_configs
      FOR ALL TO dropnote_app USING (true) WITH CHECK (true);
  END IF;
END $$;
