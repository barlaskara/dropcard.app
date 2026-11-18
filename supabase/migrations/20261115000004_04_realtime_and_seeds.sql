-- ============================================================================
-- Migration 04: Unified Data Cleanup Function, Optional pg_cron & Realtime
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Unified Scheduled / On-Demand Purge of Expired & Timed-Out Records
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_expired_data()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_chats INT := 0;
  v_qr_codes INT := 0;
  v_pairing_codes INT := 0;
  v_device_challenges INT := 0;
  v_pool_checkins INT := 0;
  v_spaces INT := 0;
  v_contact_requests INT := 0;
  v_push_subscriptions INT := 0;
BEGIN
  -- 1. Timed-out ephemeral chats & inactive contact chats (30 days idle)
  --    (ON DELETE CASCADE removes messages & contact_requests;
  --     chats_cleanup_orphaned_qr_after_delete removes linked single-use DrawCodes/Links)
  WITH deleted_chats AS (
    DELETE FROM public.chats c
    WHERE (c.expires_at IS NOT NULL AND c.expires_at < now())
       OR (c.kind = 'contact' AND c.last_activity_at < now() - INTERVAL '30 days')
    RETURNING c.id
  )
  SELECT count(*) INTO v_chats FROM deleted_chats;

  -- 2. Expired or orphaned locked Paper DrawCodes & Quick QR Links
  WITH deleted_qrs AS (
    DELETE FROM public.qr_codes q
    WHERE q.kind = 'note'
      AND (
        q.expires_at < now()
        OR (
          q.locked = true
          AND NOT EXISTS (SELECT 1 FROM public.chats c WHERE c.qr_code_id = q.id)
        )
      )
    RETURNING q.id
  )
  SELECT count(*) INTO v_qr_codes FROM deleted_qrs;

  -- 3. Expired or already-claimed multi-device pairing links
  WITH deleted_pairing AS (
    DELETE FROM public.pairing_codes p
    WHERE p.expires_at < now()
       OR (p.claimed_at IS NOT NULL AND p.claimed_at < now() - INTERVAL '24 hours')
    RETURNING p.code
  )
  SELECT count(*) INTO v_pairing_codes FROM deleted_pairing;

  -- 4. Expired or consumed cryptographic device login nonces
  WITH deleted_challenges AS (
    DELETE FROM public.device_challenges dc
    WHERE dc.expires_at < now()
       OR (dc.used_at IS NOT NULL AND dc.created_at < now() - INTERVAL '1 hour')
    RETURNING dc.nonce
  )
  SELECT count(*) INTO v_device_challenges FROM deleted_challenges;

  -- 5. Stale Radar pool check-ins (>2 hours since last heartbeat)
  WITH deleted_checkins AS (
    DELETE FROM public.pool_checkins pc
    WHERE pc.last_seen_at < now() - INTERVAL '2 hours'
    RETURNING pc.space_id
  )
  SELECT count(*) INTO v_pool_checkins FROM deleted_checkins;

  -- 6. Timed-out or long-archived user-hosted spaces / pools
  --    (Cascades to remaining pool_checkins, space_offers, offer_redemptions)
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

  -- 7. Handled or stale contact requests (>30 days)
  WITH deleted_requests AS (
    DELETE FROM public.contact_requests cr
    WHERE (cr.status <> 'pending' AND cr.updated_at < now() - INTERVAL '30 days')
       OR (cr.status = 'pending' AND cr.created_at < now() - INTERVAL '30 days')
    RETURNING cr.id
  )
  SELECT count(*) INTO v_contact_requests FROM deleted_requests;

  -- 8. Orphaned Web Push subscriptions with no device or user attached
  WITH deleted_push AS (
    DELETE FROM public.push_subscriptions ps
    WHERE ps.device_id IS NULL AND ps.user_id IS NULL
    RETURNING ps.id
  )
  SELECT count(*) INTO v_push_subscriptions FROM deleted_push;

  RETURN jsonb_build_object(
    'chats', v_chats,
    'qr_codes', v_qr_codes,
    'pairing_codes', v_pairing_codes,
    'device_challenges', v_device_challenges,
    'pool_checkins', v_pool_checkins,
    'spaces', v_spaces,
    'contact_requests', v_contact_requests,
    'push_subscriptions', v_push_subscriptions
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purge_expired_data() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_data() TO service_role;

-- Backwards-compatible alias calling unified purge
CREATE OR REPLACE FUNCTION public.purge_stale_chats()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.purge_expired_data();
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purge_stale_chats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_stale_chats() TO service_role;

-- Optional pg_cron schedule when extension is available (no-op otherwise)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('matchbox-purge-expired-data')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'matchbox-purge-expired-data');

    PERFORM cron.schedule(
      'matchbox-purge-expired-data',
      '*/15 * * * *',
      'SELECT public.purge_expired_data();'
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Supabase Realtime Publication
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.chats;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.space_offers;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.pool_checkins;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;
