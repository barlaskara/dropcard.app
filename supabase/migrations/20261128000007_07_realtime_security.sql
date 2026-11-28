-- ============================================================================
-- Migration 07: Realtime Private Channel RLS & Final Public Table Lockdown
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Restrict private user inbox broadcast channels via realtime.messages RLS
--    (Only authenticated users may subscribe to inbox:user:<auth.uid()>;
--     no authenticated INSERT policy -> only service_role REST broadcast writes.)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    -- realtime.messages is owned by supabase_realtime_admin and already has RLS enabled;
    -- supautils permits managing policies on it without ALTER TABLE ownership.
    DROP POLICY IF EXISTS "users receive own private inbox" ON realtime.messages;
    CREATE POLICY "users receive own private inbox"
      ON realtime.messages FOR SELECT TO authenticated
      USING (
        realtime.messages.extension = 'broadcast'
        AND (SELECT realtime.topic()) = 'inbox:user:' || (SELECT auth.uid())::text
      );
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Remove public.messages from supabase_realtime and revoke client SELECTs
--    (All chat & inbox updates now travel via server-driven Realtime broadcast.)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime DROP TABLE public.messages;
EXCEPTION WHEN undefined_object THEN
  NULL;
END $$;

REVOKE SELECT ON TABLE public.chats FROM anon, authenticated;
REVOKE SELECT ON TABLE public.messages FROM anon, authenticated;
