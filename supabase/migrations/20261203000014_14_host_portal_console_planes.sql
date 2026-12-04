-- ============================================================================
-- Migration 14: Isolated Host Portal & Admin Console Planes
-- Creates separate Better Auth tables for host.dropnote.ch (host_*) and
-- console.dropnote.ch (console_*), B2B host_organizations, admin_audit_logs,
-- links spaces -> host_organizations (preserving free consumer host_id), and
-- extends public.purge_expired_data() preserving all Migration 13 cleanup steps.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Host Portal Auth Tables (host.dropnote.ch)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.host_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL UNIQUE,
  email_verified BOOLEAN NOT NULL DEFAULT false,
  image TEXT,
  email_hmac TEXT UNIQUE,
  email_domain TEXT,
  banned_at TIMESTAMPTZ,
  ban_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS host_users_email_hmac_idx
  ON public.host_users(email_hmac) WHERE email_hmac IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.host_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expires_at TIMESTAMPTZ NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip_address TEXT,
  user_agent TEXT,
  user_id UUID NOT NULL REFERENCES public.host_users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS host_sessions_user_id_idx ON public.host_sessions(user_id);
CREATE INDEX IF NOT EXISTS host_sessions_expires_at_idx ON public.host_sessions(expires_at);

CREATE TABLE IF NOT EXISTS public.host_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES public.host_users(id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS host_accounts_user_id_idx ON public.host_accounts(user_id);

CREATE TABLE IF NOT EXISTS public.host_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS host_verifications_identifier_idx ON public.host_verifications(identifier);
CREATE INDEX IF NOT EXISTS host_verifications_expires_at_idx ON public.host_verifications(expires_at);

CREATE TABLE IF NOT EXISTS public.host_passkeys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT,
  public_key TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES public.host_users(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  counter BIGINT NOT NULL DEFAULT 0,
  device_type TEXT NOT NULL,
  backed_up BOOLEAN NOT NULL DEFAULT false,
  transports TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  aaguid TEXT
);

CREATE INDEX IF NOT EXISTS host_passkeys_user_id_idx ON public.host_passkeys(user_id);

-- ----------------------------------------------------------------------------
-- 2. Host Organizations & Verification Status
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.host_organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_host_user_id UUID NOT NULL UNIQUE REFERENCES public.host_users(id) ON DELETE CASCADE,
  business_name TEXT NOT NULL CHECK (char_length(business_name) BETWEEN 2 AND 120),
  business_type TEXT NOT NULL DEFAULT 'cafe'
    CHECK (business_type IN ('cafe', 'bar', 'university', 'festival', 'coworking', 'library', 'event', 'other')),
  address_line TEXT,
  city TEXT,
  country TEXT NOT NULL DEFAULT 'CH',
  website_url TEXT,
  contact_phone TEXT,
  tax_or_reg_id TEXT,
  plan_tier TEXT NOT NULL DEFAULT 'starter'
    CHECK (plan_tier IN ('starter', 'pro', 'enterprise')),
  subscription_status TEXT NOT NULL DEFAULT 'trialing'
    CHECK (subscription_status IN ('trialing', 'active', 'past_due', 'canceled')),
  verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified', 'verified', 'suspended')),
  verified_at TIMESTAMPTZ,
  verified_by_email TEXT,
  verification_note TEXT,
  pos_provider TEXT,
  erp_external_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS host_organizations_status_idx
  ON public.host_organizations(verification_status, created_at DESC);

ALTER TABLE public.spaces
  ADD COLUMN IF NOT EXISTS host_org_id UUID REFERENCES public.host_organizations(id) ON DELETE SET NULL;

ALTER TABLE public.spaces
  ADD COLUMN IF NOT EXISTS host_portal_user_id UUID REFERENCES public.host_users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS spaces_host_org_idx
  ON public.spaces(host_org_id) WHERE host_org_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS spaces_host_portal_user_idx
  ON public.spaces(host_portal_user_id) WHERE host_portal_user_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. Admin Console Auth Tables (console.dropnote.ch) & Audit Logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.console_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL UNIQUE,
  email_verified BOOLEAN NOT NULL DEFAULT false,
  image TEXT,
  email_hmac TEXT UNIQUE,
  banned_at TIMESTAMPTZ,
  ban_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.console_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expires_at TIMESTAMPTZ NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip_address TEXT,
  user_agent TEXT,
  user_id UUID NOT NULL REFERENCES public.console_users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS console_sessions_user_id_idx ON public.console_sessions(user_id);
CREATE INDEX IF NOT EXISTS console_sessions_expires_at_idx ON public.console_sessions(expires_at);

CREATE TABLE IF NOT EXISTS public.console_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES public.console_users(id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS console_accounts_user_id_idx ON public.console_accounts(user_id);

CREATE TABLE IF NOT EXISTS public.console_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS console_verifications_identifier_idx ON public.console_verifications(identifier);
CREATE INDEX IF NOT EXISTS console_verifications_expires_at_idx ON public.console_verifications(expires_at);

CREATE TABLE IF NOT EXISTS public.console_passkeys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT,
  public_key TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES public.console_users(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  counter BIGINT NOT NULL DEFAULT 0,
  device_type TEXT NOT NULL,
  backed_up BOOLEAN NOT NULL DEFAULT false,
  transports TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  aaguid TEXT
);

CREATE INDEX IF NOT EXISTS console_passkeys_user_id_idx ON public.console_passkeys(user_id);

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID,
  admin_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_audit_logs_created_at_idx
  ON public.admin_audit_logs(created_at DESC);

-- ----------------------------------------------------------------------------
-- 4. Triggers & Strict RLS Lockdown (service_role only)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'touch_updated_at' AND pronamespace = 'public'::regnamespace) THEN
    DROP TRIGGER IF EXISTS host_users_touch_updated_at ON public.host_users;
    CREATE TRIGGER host_users_touch_updated_at
      BEFORE UPDATE ON public.host_users
      FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

    DROP TRIGGER IF EXISTS host_sessions_touch_updated_at ON public.host_sessions;
    CREATE TRIGGER host_sessions_touch_updated_at
      BEFORE UPDATE ON public.host_sessions
      FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

    DROP TRIGGER IF EXISTS host_accounts_touch_updated_at ON public.host_accounts;
    CREATE TRIGGER host_accounts_touch_updated_at
      BEFORE UPDATE ON public.host_accounts
      FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

    DROP TRIGGER IF EXISTS host_organizations_touch_updated_at ON public.host_organizations;
    CREATE TRIGGER host_organizations_touch_updated_at
      BEFORE UPDATE ON public.host_organizations
      FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

    DROP TRIGGER IF EXISTS console_users_touch_updated_at ON public.console_users;
    CREATE TRIGGER console_users_touch_updated_at
      BEFORE UPDATE ON public.console_users
      FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

    DROP TRIGGER IF EXISTS console_sessions_touch_updated_at ON public.console_sessions;
    CREATE TRIGGER console_sessions_touch_updated_at
      BEFORE UPDATE ON public.console_sessions
      FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

    DROP TRIGGER IF EXISTS console_accounts_touch_updated_at ON public.console_accounts;
    CREATE TRIGGER console_accounts_touch_updated_at
      BEFORE UPDATE ON public.console_accounts
      FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
  END IF;
END $$;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'host_users', 'host_sessions', 'host_accounts', 'host_verifications', 'host_passkeys',
    'host_organizations',
    'console_users', 'console_sessions', 'console_accounts', 'console_verifications', 'console_passkeys',
    'admin_audit_logs'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 5. Update Unified Purge Function (preserves all Migration 13 cleanup)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_expired_data()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_chats INT := 0;
  v_orphaned_messages INT := 0;
  v_qr_codes INT := 0;
  v_pairing_codes INT := 0;
  v_device_challenges INT := 0;
  v_pool_checkins INT := 0;
  v_spaces INT := 0;
  v_space_posts INT := 0;
  v_space_mutes INT := 0;
  v_air_notes INT := 0;
  v_contact_requests INT := 0;
  v_push_subscriptions INT := 0;
  v_auth_verifications INT := 0;
  v_auth_sessions INT := 0;
  v_host_verifications INT := 0;
  v_host_sessions INT := 0;
  v_console_verifications INT := 0;
  v_console_sessions INT := 0;
  v_banned_email_hashes INT := 0;
  v_anonymous_devices INT := 0;
  v_candidate_device_ids UUID[] := '{}'::UUID[];
  v_candidate_anon_tokens TEXT[] := '{}'::TEXT[];
  v_qr_device_ids UUID[] := '{}'::UUID[];
  v_qr_anon_tokens TEXT[] := '{}'::TEXT[];
BEGIN
  WITH deleted_chats AS (
    DELETE FROM public.chats c
    WHERE (c.expires_at IS NOT NULL AND c.expires_at <= now())
       OR (c.kind = 'contact' AND c.last_activity_at < now() - INTERVAL '30 days')
    RETURNING c.id, c.device_a, c.device_b, c.anon_token_a, c.anon_token_b
  )
  SELECT
    count(DISTINCT chat_candidates.chat_id),
    COALESCE(array_remove(array_agg(DISTINCT chat_candidates.d_id), NULL), '{}'::UUID[]),
    COALESCE(array_remove(array_agg(DISTINCT chat_candidates.a_tok), NULL), '{}'::TEXT[])
  INTO v_chats, v_candidate_device_ids, v_candidate_anon_tokens
  FROM (
    SELECT dc.id AS chat_id, dc.device_a AS d_id, dc.anon_token_a AS a_tok FROM deleted_chats dc
    UNION ALL
    SELECT dc.id AS chat_id, dc.device_b AS d_id, dc.anon_token_b AS a_tok FROM deleted_chats dc
  ) chat_candidates;

  WITH deleted_msgs AS (
    DELETE FROM public.messages m
    WHERE NOT EXISTS (SELECT 1 FROM public.chats c WHERE c.id = m.chat_id)
    RETURNING m.id
  )
  SELECT count(*) INTO v_orphaned_messages FROM deleted_msgs;

  WITH deleted_qrs AS (
    DELETE FROM public.qr_codes q
    WHERE q.kind = 'note'
      AND (
        q.expires_at <= now()
        OR (
          NOT EXISTS (SELECT 1 FROM public.chats c WHERE c.qr_code_id = q.id)
          AND (q.locked = true OR q.claims_used >= q.claim_limit)
        )
      )
    RETURNING q.id, q.owner_device_id, q.owner_anon_token
  )
  SELECT
    count(*),
    COALESCE(array_remove(array_agg(DISTINCT owner_device_id), NULL), '{}'::UUID[]),
    COALESCE(array_remove(array_agg(DISTINCT owner_anon_token), NULL), '{}'::TEXT[])
  INTO v_qr_codes, v_qr_device_ids, v_qr_anon_tokens
  FROM deleted_qrs;

  v_candidate_device_ids := v_candidate_device_ids || v_qr_device_ids;
  v_candidate_anon_tokens := v_candidate_anon_tokens || v_qr_anon_tokens;

  WITH deleted_pairing AS (
    DELETE FROM public.pairing_codes p
    WHERE p.expires_at <= now()
       OR (p.claimed_at IS NOT NULL AND p.claimed_at < now() - INTERVAL '24 hours')
    RETURNING p.code
  )
  SELECT count(*) INTO v_pairing_codes FROM deleted_pairing;

  WITH deleted_challenges AS (
    DELETE FROM public.device_challenges dc
    WHERE dc.expires_at <= now()
       OR (dc.used_at IS NOT NULL AND dc.created_at < now() - INTERVAL '1 hour')
    RETURNING dc.nonce
  )
  SELECT count(*) INTO v_device_challenges FROM deleted_challenges;

  WITH deleted_checkins AS (
    DELETE FROM public.pool_checkins pc
    WHERE pc.last_seen_at < now() - INTERVAL '2 hours'
       OR (pc.expires_at IS NOT NULL AND pc.expires_at <= now())
    RETURNING pc.space_id
  )
  SELECT count(*) INTO v_pool_checkins FROM deleted_checkins;

  WITH deleted_posts AS (
    DELETE FROM public.space_posts sp
    WHERE sp.expires_at <= now()
    RETURNING sp.id
  )
  SELECT count(*) INTO v_space_posts FROM deleted_posts;

  WITH deleted_mutes AS (
    DELETE FROM public.space_member_mutes sm
    WHERE sm.expires_at IS NOT NULL AND sm.expires_at <= now()
    RETURNING sm.space_id
  )
  SELECT count(*) INTO v_space_mutes FROM deleted_mutes;

  WITH deleted_air_notes AS (
    DELETE FROM public.air_notes an
    WHERE an.expires_at <= now()
       OR (an.status = 'removed' AND an.updated_at < now() - INTERVAL '7 days')
    RETURNING an.id
  )
  SELECT count(*) INTO v_air_notes FROM deleted_air_notes;

  WITH deleted_spaces AS (
    DELETE FROM public.spaces s
    WHERE s.short_id <> 'open'
      AND (
        (s.ends_at IS NOT NULL AND s.ends_at < now() - INTERVAL '1 hour')
        OR (s.active = false AND s.updated_at < now() - INTERVAL '7 days')
      )
    RETURNING s.id
  )
  SELECT count(*) INTO v_spaces FROM deleted_spaces;

  WITH deleted_requests AS (
    DELETE FROM public.contact_requests cr
    WHERE (cr.status <> 'pending' AND cr.updated_at < now() - INTERVAL '30 days')
       OR (cr.status = 'pending' AND cr.created_at < now() - INTERVAL '30 days')
       OR (cr.status = 'accepted' AND cr.chat_id IS NULL AND cr.updated_at < now() - INTERVAL '1 day')
       OR (cr.chat_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.chats c WHERE c.id = cr.chat_id))
    RETURNING cr.id
  )
  SELECT count(*) INTO v_contact_requests FROM deleted_requests;

  WITH deleted_push AS (
    DELETE FROM public.push_subscriptions ps
    WHERE ps.device_id IS NULL AND ps.user_id IS NULL
    RETURNING ps.id
  )
  SELECT count(*) INTO v_push_subscriptions FROM deleted_push;

  WITH deleted_verifications AS (
    DELETE FROM public.auth_verifications av
    WHERE av.expires_at <= now()
    RETURNING av.id
  )
  SELECT count(*) INTO v_auth_verifications FROM deleted_verifications;

  WITH deleted_sessions AS (
    DELETE FROM public.auth_sessions s
    WHERE s.expires_at <= now()
    RETURNING s.id
  )
  SELECT count(*) INTO v_auth_sessions FROM deleted_sessions;

  WITH deleted_host_verifications AS (
    DELETE FROM public.host_verifications hv
    WHERE hv.expires_at <= now()
    RETURNING hv.id
  )
  SELECT count(*) INTO v_host_verifications FROM deleted_host_verifications;

  WITH deleted_host_sessions AS (
    DELETE FROM public.host_sessions hs
    WHERE hs.expires_at <= now()
    RETURNING hs.id
  )
  SELECT count(*) INTO v_host_sessions FROM deleted_host_sessions;

  WITH deleted_console_verifications AS (
    DELETE FROM public.console_verifications cv
    WHERE cv.expires_at <= now()
    RETURNING cv.id
  )
  SELECT count(*) INTO v_console_verifications FROM deleted_console_verifications;

  WITH deleted_console_sessions AS (
    DELETE FROM public.console_sessions cs
    WHERE cs.expires_at <= now()
    RETURNING cs.id
  )
  SELECT count(*) INTO v_console_sessions FROM deleted_console_sessions;

  WITH deleted_banned_hashes AS (
    DELETE FROM public.banned_email_hashes b
    WHERE b.expires_at IS NOT NULL AND b.expires_at <= now()
    RETURNING b.email_hmac
  )
  SELECT count(*) INTO v_banned_email_hashes FROM deleted_banned_hashes;

  v_anonymous_devices := public.cleanup_expired_anonymous_devices(
    v_candidate_device_ids,
    v_candidate_anon_tokens,
    true
  );

  RETURN jsonb_build_object(
    'chats', v_chats,
    'orphaned_messages', v_orphaned_messages,
    'qr_codes', v_qr_codes,
    'pairing_codes', v_pairing_codes,
    'device_challenges', v_device_challenges,
    'pool_checkins', v_pool_checkins,
    'space_posts', v_space_posts,
    'space_mutes', v_space_mutes,
    'air_notes', v_air_notes,
    'spaces', v_spaces,
    'contact_requests', v_contact_requests,
    'push_subscriptions', v_push_subscriptions,
    'auth_verifications', v_auth_verifications,
    'auth_sessions', v_auth_sessions,
    'host_verifications', v_host_verifications,
    'host_sessions', v_host_sessions,
    'console_verifications', v_console_verifications,
    'console_sessions', v_console_sessions,
    'banned_email_hashes', v_banned_email_hashes,
    'anonymous_devices', v_anonymous_devices
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purge_expired_data() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_data() TO service_role;
