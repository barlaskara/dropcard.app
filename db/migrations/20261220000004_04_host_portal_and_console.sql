-- ============================================================================
-- Migration 04: Isolated Host Portal & Admin Console Planes
-- Provider-independent Better Auth schemas for host.dropnote.ch (host_*) and
-- console.dropnote.ch (console_*), B2B host_organizations, and immutable
-- admin_audit_logs. Placed before Spaces so spaces reference host_organizations
-- and host_users directly at creation time.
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

DROP TRIGGER IF EXISTS host_users_touch_updated_at ON public.host_users;
CREATE TRIGGER host_users_touch_updated_at
  BEFORE UPDATE ON public.host_users
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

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

DROP TRIGGER IF EXISTS host_sessions_touch_updated_at ON public.host_sessions;
CREATE TRIGGER host_sessions_touch_updated_at
  BEFORE UPDATE ON public.host_sessions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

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

DROP TRIGGER IF EXISTS host_accounts_touch_updated_at ON public.host_accounts;
CREATE TRIGGER host_accounts_touch_updated_at
  BEFORE UPDATE ON public.host_accounts
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.host_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS host_verifications_identifier_idx
  ON public.host_verifications(identifier);
CREATE INDEX IF NOT EXISTS host_verifications_expires_at_idx
  ON public.host_verifications(expires_at);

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

DROP TRIGGER IF EXISTS host_organizations_touch_updated_at ON public.host_organizations;
CREATE TRIGGER host_organizations_touch_updated_at
  BEFORE UPDATE ON public.host_organizations
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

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

DROP TRIGGER IF EXISTS console_users_touch_updated_at ON public.console_users;
CREATE TRIGGER console_users_touch_updated_at
  BEFORE UPDATE ON public.console_users
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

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

DROP TRIGGER IF EXISTS console_sessions_touch_updated_at ON public.console_sessions;
CREATE TRIGGER console_sessions_touch_updated_at
  BEFORE UPDATE ON public.console_sessions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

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

DROP TRIGGER IF EXISTS console_accounts_touch_updated_at ON public.console_accounts;
CREATE TRIGGER console_accounts_touch_updated_at
  BEFORE UPDATE ON public.console_accounts
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.console_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS console_verifications_identifier_idx
  ON public.console_verifications(identifier);
CREATE INDEX IF NOT EXISTS console_verifications_expires_at_idx
  ON public.console_verifications(expires_at);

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
