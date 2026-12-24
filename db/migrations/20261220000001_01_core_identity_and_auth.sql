-- ============================================================================
-- Migration 01: Core Utilities, Consumer Identity & Auth, Profiles, Devices
-- Provider-independent PostgreSQL schema for shared utility functions,
-- consumer Better Auth (public.users, sessions, accounts, verifications,
-- passkeys, banned email hashes), user profiles, cryptographic device
-- identities, pairing codes, and optional Supabase profile-photos bucket.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Shared Utility Functions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.haversine_m(
  lat1 DOUBLE PRECISION,
  lon1 DOUBLE PRECISION,
  lat2 DOUBLE PRECISION,
  lon2 DOUBLE PRECISION
)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT 2 * 6371000 * asin(LEAST(1.0::DOUBLE PRECISION, sqrt(
    sin(radians((lat2 - lat1) / 2))^2 +
    cos(radians(lat1)) * cos(radians(lat2)) * sin(radians((lon2 - lon1) / 2))^2
  )));
$$;

-- ----------------------------------------------------------------------------
-- 2. Consumer Better Auth & Passkeys (dropnote.ch)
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

DROP TRIGGER IF EXISTS users_touch_updated_at ON public.users;
CREATE TRIGGER users_touch_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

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
CREATE INDEX IF NOT EXISTS auth_sessions_expires_at_idx
  ON public.auth_sessions(expires_at);

DROP TRIGGER IF EXISTS auth_sessions_touch_updated_at ON public.auth_sessions;
CREATE TRIGGER auth_sessions_touch_updated_at
  BEFORE UPDATE ON public.auth_sessions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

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

DROP TRIGGER IF EXISTS auth_accounts_touch_updated_at ON public.auth_accounts;
CREATE TRIGGER auth_accounts_touch_updated_at
  BEFORE UPDATE ON public.auth_accounts
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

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

DROP TRIGGER IF EXISTS auth_verifications_touch_updated_at ON public.auth_verifications;
CREATE TRIGGER auth_verifications_touch_updated_at
  BEFORE UPDATE ON public.auth_verifications
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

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

CREATE INDEX IF NOT EXISTS banned_email_hashes_expires_at_idx
  ON public.banned_email_hashes(expires_at)
  WHERE expires_at IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. User Profiles & Auto-Provision Trigger
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  first_name TEXT,
  age INT,
  photo_url TEXT,
  gender TEXT,
  bio TEXT,
  cartoon_url TEXT,
  avatar_mode TEXT NOT NULL DEFAULT 'photo',
  interests TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT profiles_avatar_mode_check CHECK (avatar_mode IN ('photo', 'cartoon')),
  CONSTRAINT profiles_gender_check CHECK (gender IS NULL OR gender IN ('woman', 'man', 'nonbinary', 'other'))
);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_public_user_created ON public.users;
CREATE TRIGGER on_public_user_created
  AFTER INSERT ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Guarded Supabase Storage bucket provisioning (no-op on vanilla PostgreSQL)
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'profile-photos',
      'profile-photos',
      false,
      5242880,
      ARRAY['image/jpeg', 'image/png', 'image/webp']
    )
    ON CONFLICT (id) DO UPDATE
    SET
      public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 4. Cryptographic Device Identities, Challenges & Multi-Device Pairing
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_key_jwk JSONB NOT NULL,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  platform TEXT,
  label TEXT,
  legacy_anon_token TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS devices_user_id_idx ON public.devices(user_id);
CREATE INDEX IF NOT EXISTS devices_legacy_token_idx ON public.devices(legacy_anon_token);
CREATE INDEX IF NOT EXISTS devices_anon_last_seen_idx
  ON public.devices(last_seen_at) WHERE user_id IS NULL;

DROP TRIGGER IF EXISTS devices_touch_updated_at ON public.devices;
CREATE TRIGGER devices_touch_updated_at
  BEFORE UPDATE ON public.devices
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.device_challenges (
  nonce TEXT PRIMARY KEY,
  device_id UUID NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '60 seconds'),
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS device_challenges_expiry_idx ON public.device_challenges(expires_at);
CREATE INDEX IF NOT EXISTS device_challenges_device_idx ON public.device_challenges(device_id);

CREATE TABLE IF NOT EXISTS public.pairing_codes (
  code TEXT PRIMARY KEY,
  source_device UUID NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  claimed_by_device UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '10 minutes')
);

CREATE INDEX IF NOT EXISTS pairing_codes_source_device_idx ON public.pairing_codes(source_device);
CREATE INDEX IF NOT EXISTS pairing_codes_expires_at_idx ON public.pairing_codes(expires_at);
