-- ============================================================================
-- Migration 01: Core Utilities, User Profiles, Device Identity & Storage
-- Squashed baseline covering profiles, on-device cryptographic identities,
-- device challenges, pairing codes, and avatar storage.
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
  SELECT 2 * 6371000 * asin(sqrt(
    sin(radians((lat2 - lat1) / 2))^2 +
    cos(radians(lat1)) * cos(radians(lat2)) * sin(radians((lon2 - lon1) / 2))^2
  ));
$$;

-- ----------------------------------------------------------------------------
-- 2. User Profiles (Authenticated Supabase Accounts)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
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

REVOKE ALL ON TABLE public.profiles FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users manage own profile" ON public.profiles;
CREATE POLICY "users manage own profile"
  ON public.profiles FOR ALL TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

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

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 3. Cryptographic Device Identities & Challenges (Zero-Account Core)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_key_jwk JSONB NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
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

REVOKE ALL ON TABLE public.devices FROM anon;
GRANT SELECT ON public.devices TO authenticated;
GRANT ALL ON public.devices TO service_role;

ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own devices" ON public.devices;
CREATE POLICY "Users can view their own devices"
  ON public.devices FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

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

REVOKE ALL ON TABLE public.device_challenges FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.device_challenges TO service_role;

ALTER TABLE public.device_challenges ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 4. Multi-Device Pairing
-- ----------------------------------------------------------------------------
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

REVOKE ALL ON TABLE public.pairing_codes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.pairing_codes TO service_role;

ALTER TABLE public.pairing_codes ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.cleanup_revoked_device_artifacts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL THEN
    DELETE FROM public.device_challenges WHERE device_id = NEW.id;
    DELETE FROM public.pairing_codes WHERE source_device = NEW.id;
    DELETE FROM public.pool_checkins WHERE device_id = NEW.id;
    DELETE FROM public.push_subscriptions WHERE device_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cleanup_revoked_device_artifacts() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS devices_cleanup_on_revoke ON public.devices;
CREATE TRIGGER devices_cleanup_on_revoke
  AFTER UPDATE OF revoked_at ON public.devices
  FOR EACH ROW
  WHEN (NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL)
  EXECUTE FUNCTION public.cleanup_revoked_device_artifacts();

-- ----------------------------------------------------------------------------
-- 5. Profile Photos Storage Bucket & Owner-Scoped Policies
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('profile-photos', 'profile-photos', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "users upload own profile photo" ON storage.objects;
CREATE POLICY "users upload own profile photo"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "users update own profile photo" ON storage.objects;
CREATE POLICY "users update own profile photo"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "users delete own profile photo" ON storage.objects;
CREATE POLICY "users delete own profile photo"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "users read own profile photos" ON storage.objects;
CREATE POLICY "users read own profile photos"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = auth.uid()::text);
