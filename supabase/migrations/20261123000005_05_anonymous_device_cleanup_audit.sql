-- ============================================================================
-- Migration 05: Expired Chat Audit & Anonymous Device Account Cleanup
-- 1. Tightens chat/QR expiration boundaries (<= now()) and unjoined slot checks.
-- 2. Adds public.cleanup_expired_anonymous_devices() to delete anonymous
--    device accounts (user_id IS NULL) once all of their associated chats
--    have expired and been removed (plus idle >48h unlinked anonymous devices).
-- 3. Updates public.purge_expired_data() to sweep orphaned messages, orphaned
--    contact_requests, exhausted/expired note QR codes, and anonymous devices.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tighten Linked Note QR Cleanup Trigger on Chat Delete
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cleanup_after_chat_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.qr_code_id IS NOT NULL THEN
    DELETE FROM public.qr_codes q
    WHERE q.id = OLD.qr_code_id
      AND q.kind = 'note'
      AND NOT EXISTS (
        SELECT 1 FROM public.chats c WHERE c.qr_code_id = OLD.qr_code_id
      )
      AND (
        q.claim_limit <= 1
        OR q.claims_used >= q.claim_limit
        OR q.expires_at <= now()
        OR q.locked = true
        OR (
          OLD.anon_token_b IS NULL
          AND OLD.device_b IS NULL
          AND OLD.participant_b_id IS NULL
        )
      );
  END IF;
  RETURN OLD;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cleanup_after_chat_delete() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Anonymous Device Account Cleanup (Once All Associated Chats Are Removed)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cleanup_expired_anonymous_devices(
  p_candidate_device_ids UUID[] DEFAULT NULL,
  p_candidate_anon_tokens TEXT[] DEFAULT NULL,
  p_include_idle BOOLEAN DEFAULT true
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted_devices INT := 0;
  v_deleted_tokens TEXT[] := '{}'::TEXT[];
BEGIN
  WITH eligible AS (
    SELECT d.id, d.legacy_anon_token
    FROM public.devices d
    WHERE d.user_id IS NULL
      AND (
        (p_candidate_device_ids IS NOT NULL AND d.id = ANY(p_candidate_device_ids))
        OR (
          p_candidate_anon_tokens IS NOT NULL
          AND d.legacy_anon_token IS NOT NULL
          AND d.legacy_anon_token = ANY(p_candidate_anon_tokens)
        )
        OR (p_include_idle = true AND d.last_seen_at < now() - INTERVAL '48 hours')
      )
      -- Must have zero remaining associated chats (by device ID or legacy anon token)
      AND NOT EXISTS (
        SELECT 1 FROM public.chats c
        WHERE c.device_a = d.id
           OR c.device_b = d.id
           OR (
             d.legacy_anon_token IS NOT NULL
             AND (c.anon_token_a = d.legacy_anon_token OR c.anon_token_b = d.legacy_anon_token)
           )
      )
      -- Must have zero active (unexpired) note QR codes / DrawCodes
      AND NOT EXISTS (
        SELECT 1 FROM public.qr_codes q
        WHERE q.kind = 'note'
          AND q.expires_at > now()
          AND (
            q.owner_device_id = d.id
            OR (d.legacy_anon_token IS NOT NULL AND q.owner_anon_token = d.legacy_anon_token)
          )
      )
      -- Must not host any spaces or have active pending contact requests
      AND NOT EXISTS (
        SELECT 1 FROM public.spaces s WHERE s.host_device_id = d.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.contact_requests cr
        WHERE cr.status = 'pending'
          AND (cr.from_device = d.id OR cr.to_device = d.id)
      )
  ),
  deleted AS (
    -- ON DELETE CASCADE removes device_challenges, pairing_codes (source),
    -- pool_checkins, push_subscriptions, owned qr_codes (incl. contact QRs),
    -- and contact_requests; ON DELETE SET NULL clears claimed_by_device & offer_redemptions.
    DELETE FROM public.devices d
    USING eligible e
    WHERE d.id = e.id
      AND d.user_id IS NULL
    RETURNING d.id, d.legacy_anon_token
  )
  SELECT
    count(*),
    COALESCE(array_remove(array_agg(DISTINCT legacy_anon_token), NULL), '{}'::TEXT[])
  INTO v_deleted_devices, v_deleted_tokens
  FROM deleted;

  -- Clean up any legacy token-only QR rows whose owner_device_id was NULL
  IF cardinality(v_deleted_tokens) > 0 THEN
    DELETE FROM public.qr_codes q
    WHERE q.owner_id IS NULL
      AND q.owner_device_id IS NULL
      AND q.owner_anon_token = ANY(v_deleted_tokens);
  END IF;

  RETURN v_deleted_devices;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cleanup_expired_anonymous_devices(UUID[], TEXT[], BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_anonymous_devices(UUID[], TEXT[], BOOLEAN)
  TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Unified Scheduled / On-Demand Purge (Chats, Orphans & Anonymous Devices)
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
  v_contact_requests INT := 0;
  v_push_subscriptions INT := 0;
  v_anonymous_devices INT := 0;
  v_candidate_device_ids UUID[] := '{}'::UUID[];
  v_candidate_anon_tokens TEXT[] := '{}'::TEXT[];
  v_qr_device_ids UUID[] := '{}'::UUID[];
  v_qr_anon_tokens TEXT[] := '{}'::TEXT[];
BEGIN
  -- 1. Timed-out ephemeral chats & inactive contact chats (30 days idle)
  --    ON DELETE CASCADE removes messages & contact_requests;
  --    chats_cleanup_orphaned_qr_after_delete removes linked single-use DrawCodes/Links.
  WITH deleted_chats AS (
    DELETE FROM public.chats c
    WHERE (c.expires_at IS NOT NULL AND c.expires_at <= now())
       OR (c.kind = 'contact' AND c.last_activity_at < now() - INTERVAL '30 days')
    RETURNING c.id, c.device_a, c.device_b, c.anon_token_a, c.anon_token_b
  )
  SELECT
    count(*),
    COALESCE(array_remove(array_agg(DISTINCT d_id), NULL), '{}'::UUID[]),
    COALESCE(array_remove(array_agg(DISTINCT a_tok), NULL), '{}'::TEXT[])
  INTO v_chats, v_candidate_device_ids, v_candidate_anon_tokens
  FROM (
    SELECT dc.device_a AS d_id, dc.anon_token_a AS a_tok FROM deleted_chats dc
    UNION ALL
    SELECT dc.device_b AS d_id, dc.anon_token_b AS a_tok FROM deleted_chats dc
  ) chat_candidates;

  -- 2. Defensive sweep for any orphaned messages whose parent chat no longer exists
  WITH deleted_msgs AS (
    DELETE FROM public.messages m
    WHERE NOT EXISTS (SELECT 1 FROM public.chats c WHERE c.id = m.chat_id)
    RETURNING m.id
  )
  SELECT count(*) INTO v_orphaned_messages FROM deleted_msgs;

  -- 3. Expired, locked, or fully-claimed orphaned Paper DrawCodes & Quick QR Links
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

  -- 4. Expired or already-claimed multi-device pairing links
  WITH deleted_pairing AS (
    DELETE FROM public.pairing_codes p
    WHERE p.expires_at <= now()
       OR (p.claimed_at IS NOT NULL AND p.claimed_at < now() - INTERVAL '24 hours')
    RETURNING p.code
  )
  SELECT count(*) INTO v_pairing_codes FROM deleted_pairing;

  -- 5. Expired or consumed cryptographic device login nonces
  WITH deleted_challenges AS (
    DELETE FROM public.device_challenges dc
    WHERE dc.expires_at <= now()
       OR (dc.used_at IS NOT NULL AND dc.created_at < now() - INTERVAL '1 hour')
    RETURNING dc.nonce
  )
  SELECT count(*) INTO v_device_challenges FROM deleted_challenges;

  -- 6. Stale Radar pool check-ins (>2 hours since last heartbeat)
  WITH deleted_checkins AS (
    DELETE FROM public.pool_checkins pc
    WHERE pc.last_seen_at < now() - INTERVAL '2 hours'
    RETURNING pc.space_id
  )
  SELECT count(*) INTO v_pool_checkins FROM deleted_checkins;

  -- 7. Timed-out or long-archived user-hosted spaces / pools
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

  -- 8. Handled, orphaned, or stale contact requests (>30 days)
  WITH deleted_requests AS (
    DELETE FROM public.contact_requests cr
    WHERE (cr.status <> 'pending' AND cr.updated_at < now() - INTERVAL '30 days')
       OR (cr.status = 'pending' AND cr.created_at < now() - INTERVAL '30 days')
       OR (cr.status = 'accepted' AND cr.chat_id IS NULL AND cr.updated_at < now() - INTERVAL '1 day')
       OR (cr.chat_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.chats c WHERE c.id = cr.chat_id))
    RETURNING cr.id
  )
  SELECT count(*) INTO v_contact_requests FROM deleted_requests;

  -- 9. Orphaned Web Push subscriptions with no device or user attached
  WITH deleted_push AS (
    DELETE FROM public.push_subscriptions ps
    WHERE ps.device_id IS NULL AND ps.user_id IS NULL
    RETURNING ps.id
  )
  SELECT count(*) INTO v_push_subscriptions FROM deleted_push;

  -- 10. Anonymous device accounts whose associated chats have all expired & been removed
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
    'spaces', v_spaces,
    'contact_requests', v_contact_requests,
    'push_subscriptions', v_push_subscriptions,
    'anonymous_devices', v_anonymous_devices
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purge_expired_data() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_data() TO service_role;
