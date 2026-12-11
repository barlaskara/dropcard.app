-- ============================================================================
-- Migration 17: Immediate DropCode / Note QR Cleanup
-- Ensures public.qr_codes (kind = 'note') invite rows are removed immediately
-- once claimed/exhausted, locked, expired, frozen, or left by the creator (or
-- either party on a 1-to-1 chat) so hand-drawn DropCodes can be re-captured
-- and assigned to new chats without waiting for peers to delete old chats.
-- ============================================================================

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
        OR NOT EXISTS (
          SELECT 1 FROM public.chats c WHERE c.qr_code_id = OLD.qr_code_id
        )
      );
  END IF;
  RETURN OLD;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cleanup_after_chat_delete() FROM PUBLIC, anon, authenticated;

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
       OR (
         c.kind = 'note'
         AND c.expires_at IS NULL
         AND c.anon_token_b IS NULL
         AND c.device_b IS NULL
         AND c.participant_b_id IS NULL
         AND (
           c.qr_code_id IS NULL
           OR EXISTS (
             SELECT 1 FROM public.qr_codes q
             WHERE q.id = c.qr_code_id AND q.expires_at <= now()
           )
         )
       )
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
        OR q.locked = true
        OR q.claims_used >= q.claim_limit
        OR EXISTS (
          SELECT 1 FROM public.chats c
          WHERE c.qr_code_id = q.id
            AND (
              c.left_a_at IS NOT NULL
              OR (q.claim_limit <= 1 AND (c.left_b_at IS NOT NULL OR c.frozen_at IS NOT NULL))
            )
        )
        OR (
          q.created_at < now() - INTERVAL '5 minutes'
          AND NOT EXISTS (SELECT 1 FROM public.chats c WHERE c.qr_code_id = q.id)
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
