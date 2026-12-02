-- ============================================================================
-- Migration 09: Server-Backed Blocking, Reporting, Auto-Suspension & Chat Leave
-- Adds silent chat freezing, user_blocks, abuse_reports (with message snapshot
-- and deduplicated reporter uniqueness), and strict RLS / privilege locks.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Silent Chat Freeze Columns on public.chats
-- ----------------------------------------------------------------------------
ALTER TABLE public.chats
  ADD COLUMN IF NOT EXISTS frozen_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS frozen_reason TEXT;

CREATE INDEX IF NOT EXISTS chats_frozen_at_idx
  ON public.chats(frozen_at) WHERE frozen_at IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. Peer-Blind Server-Backed User / Device Blocks
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  blocker_device_id UUID REFERENCES public.devices(id) ON DELETE CASCADE,
  blocked_user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  blocked_device_id UUID REFERENCES public.devices(id) ON DELETE CASCADE,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('chat', 'peer', 'note')),
  source_chat_id UUID REFERENCES public.chats(id) ON DELETE SET NULL,
  target_label TEXT NOT NULL DEFAULT 'Person',
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT user_blocks_blocker_present CHECK (
    blocker_user_id IS NOT NULL OR blocker_device_id IS NOT NULL
  ),
  CONSTRAINT user_blocks_blocked_present CHECK (
    blocked_user_id IS NOT NULL OR blocked_device_id IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS user_blocks_blocker_user_idx
  ON public.user_blocks(blocker_user_id) WHERE blocker_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS user_blocks_blocker_device_idx
  ON public.user_blocks(blocker_device_id) WHERE blocker_device_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS user_blocks_blocked_user_idx
  ON public.user_blocks(blocked_user_id) WHERE blocked_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS user_blocks_blocked_device_idx
  ON public.user_blocks(blocked_device_id) WHERE blocked_device_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS user_blocks_unique_user_pair
  ON public.user_blocks(blocker_user_id, blocked_user_id)
  WHERE blocker_user_id IS NOT NULL AND blocked_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS user_blocks_unique_device_pair
  ON public.user_blocks(blocker_device_id, blocked_device_id)
  WHERE blocker_device_id IS NOT NULL AND blocked_device_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. Abuse Reports & 3-Reporter Auto-Suspension Deduplication
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.abuse_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reporter_device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  reporter_key TEXT NOT NULL,
  reported_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reported_device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
  target_kind TEXT NOT NULL CHECK (target_kind IN ('chat', 'peer', 'note')),
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('harassment', 'sexual-content', 'spam', 'impersonation', 'other')),
  note TEXT,
  message_snapshot JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS abuse_reports_reported_user_idx
  ON public.abuse_reports(reported_user_id) WHERE reported_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS abuse_reports_reported_device_idx
  ON public.abuse_reports(reported_device_id) WHERE reported_device_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS abuse_reports_created_at_idx
  ON public.abuse_reports(created_at DESC);

-- One unique strike contribution per reporter against a given account.
CREATE UNIQUE INDEX IF NOT EXISTS abuse_reports_unique_reporter_user
  ON public.abuse_reports(reporter_key, reported_user_id)
  WHERE reported_user_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. Lock Down Safety Tables (Nitro service_role / DB owner only)
-- ----------------------------------------------------------------------------
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.abuse_reports ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  REVOKE ALL ON TABLE public.user_blocks FROM PUBLIC;
  REVOKE ALL ON TABLE public.abuse_reports FROM PUBLIC;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.user_blocks FROM anon;
    REVOKE ALL ON TABLE public.abuse_reports FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.user_blocks FROM authenticated;
    REVOKE ALL ON TABLE public.abuse_reports FROM authenticated;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE public.user_blocks TO service_role;
    GRANT ALL ON TABLE public.abuse_reports TO service_role;
  END IF;
END $$;
