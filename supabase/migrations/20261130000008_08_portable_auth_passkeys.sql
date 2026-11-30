-- ============================================================================
-- Migration 08: Portable Auth (Better Auth + Passkeys + Standard PG public.users)
-- Decouples application identity from Supabase's auth.users so the schema works
-- identically on Supabase Postgres, Neon, or self-hosted PostgreSQL.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Core Portable Users Table & Auth / Passkey Tables
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL UNIQUE,
  email_verified BOOLEAN NOT NULL DEFAULT false,
  image TEXT,
  email_hmac TEXT UNIQUE,
  email_domain TEXT,
  region_code TEXT,
  role TEXT NOT NULL DEFAULT 'user',
  strike_count INT NOT NULL DEFAULT 0,
  banned_at TIMESTAMPTZ,
  ban_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT users_role_check CHECK (role IN ('user', 'admin'))
);

CREATE INDEX IF NOT EXISTS users_email_hmac_idx
  ON public.users(email_hmac) WHERE email_hmac IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.auth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expires_at TIMESTAMPTZ NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip_address TEXT,
  user_agent TEXT,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS auth_sessions_user_id_idx
  ON public.auth_sessions(user_id);

CREATE TABLE IF NOT EXISTS public.auth_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  access_token TEXT,
  refresh_token TEXT,
  id_token TEXT,
  access_token_expires_at TIMESTAMPTZ,
  refresh_token_expires_at TIMESTAMPTZ,
  scope TEXT,
  password TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auth_accounts_user_id_idx
  ON public.auth_accounts(user_id);

CREATE TABLE IF NOT EXISTS public.auth_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auth_verifications_identifier_idx
  ON public.auth_verifications(identifier);
CREATE INDEX IF NOT EXISTS auth_verifications_expires_at_idx
  ON public.auth_verifications(expires_at);

CREATE TABLE IF NOT EXISTS public.user_passkeys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT,
  public_key TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  counter BIGINT NOT NULL DEFAULT 0,
  device_type TEXT NOT NULL,
  backed_up BOOLEAN NOT NULL DEFAULT false,
  transports TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  aaguid TEXT
);

CREATE INDEX IF NOT EXISTS user_passkeys_user_id_idx
  ON public.user_passkeys(user_id);

CREATE TABLE IF NOT EXISTS public.banned_email_hashes (
  email_hmac TEXT PRIMARY KEY,
  reason TEXT,
  banned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ
);

-- Keep updated_at fresh on mutable auth tables
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'touch_updated_at' AND pronamespace = 'public'::regnamespace) THEN
    DROP TRIGGER IF EXISTS users_touch_updated_at ON public.users;
    CREATE TRIGGER users_touch_updated_at
      BEFORE UPDATE ON public.users
      FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

    DROP TRIGGER IF EXISTS auth_sessions_touch_updated_at ON public.auth_sessions;
    CREATE TRIGGER auth_sessions_touch_updated_at
      BEFORE UPDATE ON public.auth_sessions
      FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

    DROP TRIGGER IF EXISTS auth_accounts_touch_updated_at ON public.auth_accounts;
    CREATE TRIGGER auth_accounts_touch_updated_at
      BEFORE UPDATE ON public.auth_accounts
      FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

    DROP TRIGGER IF EXISTS auth_verifications_touch_updated_at ON public.auth_verifications;
    CREATE TRIGGER auth_verifications_touch_updated_at
      BEFORE UPDATE ON public.auth_verifications
      FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Guarded Backfill from Supabase auth.users -> public.users (if present)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  INSERT INTO public.users (id, email, email_verified, email_domain, created_at, updated_at)
  SELECT
    au.id,
    lower(trim(au.email)),
    (au.email_confirmed_at IS NOT NULL),
    split_part(lower(trim(au.email)), '@', 2),
    COALESCE(au.created_at, now()),
    COALESCE(au.updated_at, now())
  FROM auth.users au
  WHERE au.email IS NOT NULL AND trim(au.email) <> ''
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN undefined_table OR invalid_schema_name OR insufficient_privilege THEN
  NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 3. Repoint Existing Foreign Keys from auth.users(id) -> public.users(id)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  fk_rec RECORD;
BEGIN
  IF to_regclass('auth.users') IS NOT NULL THEN
    FOR fk_rec IN
      SELECT c.conname, cls.relname AS table_name
      FROM pg_constraint c
      JOIN pg_class cls ON cls.oid = c.conrelid
      JOIN pg_namespace nsp ON nsp.oid = cls.relnamespace
      WHERE c.contype = 'f'
        AND nsp.nspname = 'public'
        AND c.confrelid = 'auth.users'::regclass
    LOOP
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', fk_rec.table_name, fk_rec.conname);
    END LOOP;
  END IF;
END $$;

DO $$
BEGIN
  ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_id_fkey;
  ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_id_fkey
    FOREIGN KEY (id) REFERENCES public.users(id) ON DELETE CASCADE;

  ALTER TABLE public.devices DROP CONSTRAINT IF EXISTS devices_user_id_fkey;
  ALTER TABLE public.devices
    ADD CONSTRAINT devices_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

  ALTER TABLE public.qr_codes DROP CONSTRAINT IF EXISTS qr_codes_owner_id_fkey;
  ALTER TABLE public.qr_codes
    ADD CONSTRAINT qr_codes_owner_id_fkey
    FOREIGN KEY (owner_id) REFERENCES public.users(id) ON DELETE SET NULL;

  ALTER TABLE public.chats DROP CONSTRAINT IF EXISTS chats_participant_a_id_fkey;
  ALTER TABLE public.chats
    ADD CONSTRAINT chats_participant_a_id_fkey
    FOREIGN KEY (participant_a_id) REFERENCES public.users(id) ON DELETE SET NULL;

  ALTER TABLE public.chats DROP CONSTRAINT IF EXISTS chats_participant_b_id_fkey;
  ALTER TABLE public.chats
    ADD CONSTRAINT chats_participant_b_id_fkey
    FOREIGN KEY (participant_b_id) REFERENCES public.users(id) ON DELETE SET NULL;

  ALTER TABLE public.contact_requests DROP CONSTRAINT IF EXISTS contact_requests_from_user_fkey;
  ALTER TABLE public.contact_requests
    ADD CONSTRAINT contact_requests_from_user_fkey
    FOREIGN KEY (from_user) REFERENCES public.users(id) ON DELETE SET NULL;

  ALTER TABLE public.contact_requests DROP CONSTRAINT IF EXISTS contact_requests_to_user_fkey;
  ALTER TABLE public.contact_requests
    ADD CONSTRAINT contact_requests_to_user_fkey
    FOREIGN KEY (to_user) REFERENCES public.users(id) ON DELETE SET NULL;

  ALTER TABLE public.spaces DROP CONSTRAINT IF EXISTS spaces_host_id_fkey;
  ALTER TABLE public.spaces
    ADD CONSTRAINT spaces_host_id_fkey
    FOREIGN KEY (host_id) REFERENCES public.users(id) ON DELETE CASCADE;

  ALTER TABLE public.pool_checkins DROP CONSTRAINT IF EXISTS pool_checkins_user_id_fkey;
  ALTER TABLE public.pool_checkins
    ADD CONSTRAINT pool_checkins_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

  ALTER TABLE public.offer_redemptions DROP CONSTRAINT IF EXISTS offer_redemptions_redeemed_by_user_fkey;
  ALTER TABLE public.offer_redemptions
    ADD CONSTRAINT offer_redemptions_redeemed_by_user_fkey
    FOREIGN KEY (redeemed_by_user) REFERENCES public.users(id) ON DELETE SET NULL;

  ALTER TABLE public.push_subscriptions DROP CONSTRAINT IF EXISTS push_subscriptions_user_id_fkey;
  ALTER TABLE public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
END $$;

-- ----------------------------------------------------------------------------
-- 4. Move Profile Auto-Provision Trigger from auth.users -> public.users
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
EXCEPTION WHEN undefined_table OR invalid_schema_name OR insufficient_privilege THEN
  NULL;
END $$;

DROP TRIGGER IF EXISTS on_public_user_created ON public.users;
CREATE TRIGGER on_public_user_created
  AFTER INSERT ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 5. Lock Down Auth / Passkey Tables (Nitro service_role / DB owner only)
-- ----------------------------------------------------------------------------
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_passkeys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.banned_email_hashes ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  REVOKE ALL ON TABLE public.users FROM PUBLIC;
  REVOKE ALL ON TABLE public.auth_sessions FROM PUBLIC;
  REVOKE ALL ON TABLE public.auth_accounts FROM PUBLIC;
  REVOKE ALL ON TABLE public.auth_verifications FROM PUBLIC;
  REVOKE ALL ON TABLE public.user_passkeys FROM PUBLIC;
  REVOKE ALL ON TABLE public.banned_email_hashes FROM PUBLIC;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.users FROM anon;
    REVOKE ALL ON TABLE public.auth_sessions FROM anon;
    REVOKE ALL ON TABLE public.auth_accounts FROM anon;
    REVOKE ALL ON TABLE public.auth_verifications FROM anon;
    REVOKE ALL ON TABLE public.user_passkeys FROM anon;
    REVOKE ALL ON TABLE public.banned_email_hashes FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.users FROM authenticated;
    REVOKE ALL ON TABLE public.auth_sessions FROM authenticated;
    REVOKE ALL ON TABLE public.auth_accounts FROM authenticated;
    REVOKE ALL ON TABLE public.auth_verifications FROM authenticated;
    REVOKE ALL ON TABLE public.user_passkeys FROM authenticated;
    REVOKE ALL ON TABLE public.banned_email_hashes FROM authenticated;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE public.users TO service_role;
    GRANT ALL ON TABLE public.auth_sessions TO service_role;
    GRANT ALL ON TABLE public.auth_accounts TO service_role;
    GRANT ALL ON TABLE public.auth_verifications TO service_role;
    GRANT ALL ON TABLE public.user_passkeys TO service_role;
    GRANT ALL ON TABLE public.banned_email_hashes TO service_role;
  END IF;
END $$;
